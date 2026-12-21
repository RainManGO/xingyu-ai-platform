# ADR-08 · 门户 P1：别名快路径 + pg_trgm 词法 + LLM 仅在授权候选内选（含 denied）

- 状态：**已采纳（架构 v1.1；降级 / 熔断口径 2026-12-20 PM 裁定；确认单 5 分钟 / `pending\|used\|expired` 2026-12-20 已定）**
- 主笔：曹操；相关：后羿（portal 模块 / LLM 适配）、大乔（PRD F4 / F5）、盾山（越权 / denied / 降级验收）、PM
- 落点：`docs/architecture/adr/ADR-08-portal-alias-trgm-llm-candidates.md`；契约：C7 `docs/architecture/contracts/errors.md`（`/portal/*` 路径、幂等）、C8 `data-model.md`（`capability_aliases` / `action_confirmations`）；架构 §8.4 / §10.3

## 1. 背景与约束

- PRD F4（超级门户）/ F5（动作确认）：用户用自然语言（⌘K 或菜单兜底）找应用 / 页面 / 动作；五态 `navigate | confirm_action | clarify | denied | fallback`；无权不能泄露能力存在；任何写动作必须一次性确认；路由阶段绝不写业务数据。
- 约束：P1 不引入向量服务（pgvector 仅 P2 预留，不建 embedding 列 / HNSW）；LLM 2s 超时；权限先于召回（候选 SQL 先按权限过滤）；模型故障 / 超时可降级、**绝不 500**；单机 Compose；P1-M 不设独立熔断器（降级即熔断语义 + 限流 429）。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **路由管线（`POST /api/v1/portal/route`）** | 规范化输入（trim / 全半角 / 小写 / 去标点）→ 加载当前用户权限（DB 实时）→ 确定性别名快路径 → `denied` 判定 → 词法召回 → LLM 仅授权候选内选 → 决策（`navigate` / `confirm_action` / `clarify` / `fallback`）；审计 `portal.route`（`candidate_keys`、`chosen_key`、`route_kind`、`confidence`、`model`、`latency_ms`、`degraded`；utterance 存哈希 / 长度） |
| D-2 | **别名快路径（确定性）** | `capability_aliases.normalized` 精确匹配且能力 `published`、所属应用 `active`：有权 → `page` 直接 `navigate`；`tool` → 校验 / 补参数后 `prepare` → `confirm_action`（不调 LLM）；唯一 `(tenant_id, alias_normalized)`，部署时冲突 → 部署 `failed`（`alias_conflict`） |
| D-3 | **词法召回（pg_trgm）** | SQL 过滤 `tenant_id + published + 应用 active + permission_code = ANY(:permissions)`，按 `similarity(search_text, :q)`（pg_trgm，阈值初值 0.15，golden set 校准）或 `search_text ILIKE` 取 top 10；`search_text` 由 name / description / examples / aliases 拼成；无候选 → `fallback`（带授权菜单）；**不接 embedding、不建 HNSW**（P2 F25 再加） |
| D-4 | **LLM 只在授权候选内选** | 只给候选的 `key / type / name / description / examples` + 用户话语（不可信数据区）；要求 JSON `{decision: "capability"\|"clarify"\|"none", capabilityKey?, confidence, missingParams?}`；Zod 严格校验 + `capabilityKey ∈ candidates` 强校验；2s 超时；temperature 0；**绝不 500**；提示注入：用户话语作数据，输出只能从授权候选中选 |
| D-5 | **降级与熔断（P1-M）** | 不设独立熔断器——LLM 超时 / 失败即降级到确定性路径（别名快路径 → 词法召回 → 授权菜单 `fallback` + `degraded=true`，**降级即熔断语义**），并配合限流 429（`rate_limited`）；词法 top1 similarity ≥ 高阈值（初值 0.45）则按该候选给出 `navigate` / `confirm_action`（仍需确认），否则 `fallback`；独立熔断器（连续失败阈值 / 半开）列 P1.5 / P2 评估 |
| D-6 | **`denied` 不泄露能力存在** | 别名 / 名称规范化匹配到 `published` 能力但用户无 `permission_code`，且无授权候选 → `denied`（通用文案；**响应不含 capability key / name / route / params**；审计内部记录 matched key）；`denied` 不是错误，不返回 403 |
| D-7 | **确认单与动作执行** | `tool` 且参数齐全 → Ajv 校验 `inputSchema`（缺必填 → `clarify` 列缺字段）→ `ActionsService.prepare`：一次性确认单 `action_confirmations`（绑定 `tenant_id`、`user_id`、`capability_key`、`params_hash = sha256_hex(canonicalJson(params))`、`status ∈ pending \| used \| expired`、`expires_at = created_at + 5 minutes`；摘要服务端生成）；`POST /api/v1/portal/actions/execute`（`Idempotency-Key` 必填）校验本人 / 能力 / `params_hash` / `pending` / 未过期 + 二次权限 → 签名头 + `X-Xingyu-Confirmation-Id` 调应用内部 tool（超时 5s，平台不自动重试）→ 成功（200）后同事务置 `used` + `used_at` + 审计 `action.execute`；失败不核销可重试至过期；`POST /api/v1/portal/actions/confirmations/:id/cancel` 取消无副作用；过期由清理任务标 `expired` |
| D-8 | **五态返回契约** | `navigate` `{ type, capability: { key, name }, route }`；`confirm_action` `{ type, confirmation: { confirmationId, capabilityKey, params, summary, expiresAt } }`；`clarify` `{ type, options: [{ label, capabilityKey?, params? }], missingParams? }`；`denied` `{ type, message }`（无能力细节）；`fallback` `{ type, menu: [...], degraded?: true }`；`GET /api/v1/portal/menu` 始终可用（按权限过滤的授权能力列表；tool 仅展示不直接执行）；`POST /portal/feedback`（F8）P1.5 |
| D-9 | **请求级幂等与错误** | `execute` 同 key 同 body 重放原响应；同 key 不同 body → 409 `conflict`；业务错误（409「已被审批」、422 校验）原样透出 RFC 7807 `code`；超时 / 网络错误标失败（`error_code = timeout \| upstream_error`），提示核对结果后再试；重复执行由业务状态机 / 乐观锁保证无二次副作用 |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 / 成本 | 风险 | 结论 |
|---|---|---|---|---|
| **① 别名快路径 + pg_trgm 词法 + LLM 授权候选内选（采纳）** | 高：简单可控、权限先于召回、模型故障可降级 | 低：PG 扩展 pg_trgm，无向量服务 | 词法对口语化描述弱于向量（别名 + golden set 补足） | **采纳** |
| ② 向量检索（pgvector embedding + HNSW） | 中 | 中–高：需 embedding 模型 / 维度 / 索引调参 / 增量更新 | P1 引入模型依赖与调参面；漏召回未知 | 不采纳（pgvector 仅 P2 预留；按漏召回集决定） |
| ③ 纯 LLM 从全量能力选 | 低：越权 / 幻觉 / 泄露未授权能力 | 低 | 不可控：模型可提示出未授权能力；2s 超时不可靠 | 不采纳（LLM 仅在授权候选内选） |
| ④ 仅菜单 / 关键字精确匹配 | 低：不满足 F4 自然语言 | 低 | 体验不达标 | 不采纳（作为 `fallback` 兜底） |

## 4. 代价与风险

**代价**：词法召回对口语化描述弱于向量（P1 用别名与 golden set 补足，P2 按词法漏召回集决定是否上向量）；LLM 2s 超时与降级频繁时体验受限（`degraded=true` 提示）；无独立熔断器（P1-M 降级即熔断 + 限流）。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 越权召回 / 泄露未授权能力 | 候选 SQL 先过滤 `permission_code = ANY(:permissions)`；LLM 仅见授权候选且 `capabilityKey ∈ candidates`；`denied` 通用文案不含能力细节 |
| 提示注入（用户话语） | 话语作不可信数据区；输出 JSON Zod 严格校验 + 候选内强校验；temperature 0 |
| 模型故障 / 超时 | 2s 超时 → 词法 top1 ≥ 0.45 降级给出（仍需确认）否则 `fallback` + `degraded=true`；绝不 500；`/portal/menu` 始终可用 |
| 确认单重放 / 他人使用 / 过期 | 绑定 `user_id` + `capability_key` + `params_hash` + `pending` + 5 分钟 TTL；成功同事务 `used`；失败不核销；`Idempotency-Key` 防重放 |
| 路由阶段写业务数据 | 路由只读候选与写确认单 / 审计；业务写只发生在用户 `execute` 确认后 |
| LLM 限流 / 滥用 | 限流 429 `rate_limited`；独立熔断器 P1.5 / P2 评估 |

## 5. 落地与验收

- **契约**：C7（`/api/v1/portal/route`、`/portal/actions/prepare`、`/portal/actions/execute`、`/portal/actions/confirmations/:id/cancel`、`/portal/menu` 等路径与幂等 / 错误码）；C8（`capability_aliases`、`action_confirmations`、`capabilities`）。
- **实现 / issue**：W1-08（C7）、W1-09（C8）；W2 portal 模块 + LLM 适配 + golden set 校准；W4 门禁 ①（`confirm_action` 执行成功）与 ②（绕过 UI 直调被拒）。
- **验收**：
  - 别名快路径 `navigate` / `confirm_action` 不调 LLM；词法召回授权候选 top10；LLM 失败 / 超时降级 `degraded=true` 且不 500；
  - 无权用户问「待我审批的出差申请」→ `denied`（通用文案，无能力细节）；
  - 确认单 5 分钟过期、`pending | used | expired` 三态、本人 / `params_hash` 校验、取消无副作用；`execute` 幂等重放原响应、同 key 不同 body → 409 `conflict`；
  - 五态返回字段符合 C7 / C8。

## 6. 复审条件

- P2 按词法漏召回集评估是否上 pgvector / embedding；
- 出现连续失败需要独立熔断器（半开 / 阈值）→ P1.5 / P2 评估并另出 ADR；
- 门户需支持多轮对话 / 反馈学习（F8 / F25）→ 复审召回与 LLM 边界；
- 若开放外部租户 → 重评 `denied` 文案与限流策略。
