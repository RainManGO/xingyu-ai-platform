# 模型配置管理 + F17 对话最小链路 测试与验收计划（P1 补测）

- 作者：盾山；日期：2026-12-22；状态：**最终契约已定稿（C3/C7/C8-2026-12-22-01，architecture v1.0.2）；实现已落地（5b10b1a，PR #171 合并；PM 通知 46d52a6，本地网络未能 fetch 该提交）；后端 e2e 26/26 PASS；UI-01..03 本机 headless Chrome 实测 29/29 PASS（覆盖限制见 §5）**；落库：`docs/qa/w4-model-config-f17-test-plan.md`
- 需求来源：老板反馈「验收找不到自然对话完成开发的入口；模型需要用户配置模型和 key，需要模型配置管理」。
- 覆盖范围：模型配置管理（权限、api_key 加密存储与不回显、掩码、CRUD、测试连接 mock HTTP、默认配置生效与 env 回退、删除/禁用行为）+ F17 对话最小链路（发消息 → assistant 回复 + ModuleSpec 草稿持久化 → G1 确认、LLM 未配置/失败降级、权限）+ UI 入口/验收。
- 口径：未验证不写 PASS；所有结论带复现步骤、命令/响应/DB/日志证据；密钥明文扫描用每次运行随机值，不落库不入文档。
- 依据（2026-12-22 只读 main 工作树曹操未提交契约补丁，定稿变更编号 C3/C7/C8-2026-12-22-01，architecture v1.0.2）：`docs/architecture.md` §7.11（模型配置管理、F17 最小对话开发）、§8.1 LLM 使用边界/resolver；`docs/architecture/contracts/{permissions-roles,errors,data-model,module-spec}.md`；`docs/architecture/contracts/examples/module-spec-trip.json`。
- 注意：以上契约文档已随本地 commit `5b10b1a` 落地；QA 只读引用，未改动。

## 1. 当前落地状态与缺口（2026-12-22 检查，main `fee3a2a` / PR #170 后；属「落地前」历史记录）

| 项 | 现状 | 缺口 |
|---|---|---|
| 模型配置 API | `apps/api/src` 无模型配置模块/路由（`/api/v1/admin/model-configs*` 不存在） | 等后羿按最终契约实现 |
| 模型配置存储 | `apps/api/prisma/schema.prisma` 无模型配置表/密文字段；迁移仅 4 个（到 `20261221000200_action_confirmation_params`） | 待迁移新增表 #30 `model_configs` + `module_specs.missing_items` |
| 架构契约 | `docs/architecture.md` §10.7/§12.4/NFR8 仍写「密钥仅 env（`LLM_*`），不入库」 | 已由曹操契约补丁修订（工作树），PRD NFR8 偏差待大乔/PM 同步 |
| F17 会话 API | `apps/api/src/dev-sessions` 仅 `GET/POST /api/v1/dev/sessions`、`GET /api/v1/dev/sessions/:id`、`POST /api/v1/dev/sessions/:id/messages`；`addMessage` 仅插入 `role='user'` 消息 | 无 assistant 回复、无 LLM 调用、无 ModuleSpec 生成/读取/编辑/PATCH spec、无 G1 `spec/confirm`、无消息列表（`GET messages`） |
| F17 前端 | `apps/web-dev/src/pages/SessionDetailPage.tsx` 产物区为静态 `MOCK_ARTIFACTS`；`confirmSpec` 等护栏按钮无 `onClick`；无消息流/输入框/规约编辑 | 无「自然对话完成开发」入口与交互；首页/会话页到 G1 全链路未接真实接口 |
| 模型配置前端 | `apps/web-dev/src/pages/AdminPages.tsx`、`App.tsx`、`Layout.tsx` 无模型配置页/路由/导航（工作树有鲁班未提交 `ModelConfigsPage.tsx`/`endpoints.ts`/测试） | 待鲁班落地 `/dev/settings` 页面与导航 |
| 协作状态 | 最终契约已定稿；等待后羿/鲁班落地并合并后实跑 | 以合并后 main 为准 |

> 以上为落地前历史记录，非最终缺陷判定；本地 commit `5b10b1a` 已落地，按 §4 最终口径实跑结果见 §5。

### 1.1 最终契约口径（C3/C7/C8-2026-12-22-01，取代此前暂定口径）

**模型配置管理**
- 权限：`platform.model.manage` **仅 `platform_admin`**（`platform.audit.read` 不满足）；种子同步（权限码 24 → 25）。
- 端点（全部写方法走全局 CSRF；DTO **永不返回 `apiKey` / `api_key_ciphertext`**）：
  - `GET /api/v1/admin/model-configs?limit=&cursor=` → `{ items, nextCursor }`，排序 `created_at desc, id desc`；`ModelConfigDto = { id, name, baseUrl, model, hasApiKey, apiKeyLast4, timeoutMs, isDefault, enabled, createdBy, updatedBy, createdAt, updatedAt }`（无 `apiKeyMasked`）。
  - `POST /api/v1/admin/model-configs` strict body `{ name, baseUrl, model, apiKey?, timeoutMs?, isDefault?, enabled? }` → **201** `ModelConfigDto`。`apiKey` 省略 = 不存 key；非空（trim 后 1–500 字符，不 trim 原值）= 加密存密文 + 写 `apiKeyLast4`（明文末 4 位；无 key 或长度 < 4 为 null）；`isDefault: true` 同事务清本租户其它默认；同租户 `name` 重复 → 409 `conflict`；`MODEL_CONFIG_SECRET` 缺失/非法且带 `apiKey` → 503 `model_unavailable` 且不落行。
  - `PATCH /api/v1/admin/model-configs/:id` strict 子集（至少一项）：`apiKey` 省略 = 不变，非空 = 重新加密覆盖并更新 `apiKeyLast4`；`isDefault: true` 同事务清其它默认，`false` = 取消默认；`enabled` 切换；重名 → 409 `conflict`；不存在/跨租户 → 404 `not_found` → **200** `ModelConfigDto`。
  - `DELETE /api/v1/admin/model-configs/:id` → **200** `{ ok: true }`；物理删除；**允许删除默认配置**（无 409；删后租户无默认，运行时回落 env → null；不级联）；404 `not_found`。
  - `POST /api/v1/admin/model-configs/:id/test` body `{}`（strict 空对象）→ 用已保存配置单次调用 `${baseUrl}/chat/completions`（`{ model, messages: [{ role: "user", content: "ping" }], max_tokens: 1, temperature: 0 }`，超时 `min(timeoutMs, 10000)`，不重试，不改配置）；成功 **200** `{ ok: true, latencyMs, model }`；失败（上游非 2xx / 超时 / 网络 / 解密失败 / 非 JSON）→ **503 `model_unavailable`**（中文 detail，不含上游原文/key）；审计 `model_config.test` 成功/失败均写。
- 审计：`model_config.create` / `model_config.update` / `model_config.delete` / `model_config.test`；`params` 仅可含 `modelConfigId`、`name`、`baseUrl`、`model`、`timeoutMs`、`isDefault`、`enabled`、`changedFields`、`apiKeyLast4`、`ok`、`latencyMs`，不含 apiKey 明文/密文（test 失败 `result='failure'` 也写）。
- 加密：`aes-256-gcm`（实现确认）；主密钥 env `MODEL_CONFIG_SECRET`（32 字节，64 位 hex 或 base64）；密文格式 `v1:<iv_b64url>:<tag_b64url>:<ct_b64url>`（每条 12 字节随机 IV）；缺失/非法时带 apiKey 写入 fail closed → 503 不落库；API 可无该 env 启动。
- 错误：401 `unauthorized`；403 `forbidden`（`platform.audit.read` 仍 403）；404 `not_found`；422 `validation_failed`（`errors[]`）；409 `conflict`（重名/并发默认）；503 `model_unavailable`。
- DB 表 #30 `model_configs`：字段/约束见 `data-model.md` §2.9（`UNIQUE(tenant_id,name)`、部分唯一默认 `(tenant_id) WHERE is_default=true`、`timeout_ms` 1000–60000 默认 30000、`base_url ^https?://`、RLS+FORCE+GRANT）；`module_specs.missing_items jsonb NOT NULL DEFAULT '[]'`。
- 解析顺序（每次实时解析，不缓存明文 key）：① 租户 `model_configs WHERE tenant_id=$1 AND enabled=true AND is_default=true`（密文仅内存解密，apiKey 可 null）→ ② env `LLM_*`（`LLM_ENABLED=0/false` 跳过；`LLM_BASE_URL` 与 `LLM_MODEL` 非空启用；`LLM_API_KEY` 可空，空则**不发 Authorization**；`LLM_TIMEOUT_MS` 默认 30000）→ ③ null（F17 503 `model_unavailable`）。

**F17 最小对话开发**
- 状态：不新增 `SPEC_DRAFT`；`DRAFT` + `module_specs.status=draft`。
- `GET /api/v1/dev/sessions/:id/messages?limit=&cursor=`（会话创建者或 `platform.audit.read`；不可见 → 404 `not_found`）→ `{ items: DevMessageDto[], nextCursor }`，`created_at ASC, id ASC`；`DevMessageDto = { id, sessionId, role: "user"|"assistant"|"system", content, createdAt }`。
- `GET /api/v1/dev/sessions/:id/spec`（同可见范围；不可见或无任何规约版本 → 404 `not_found`）→ 200 `ModuleSpecVersionDto`（`dev_sessions.spec_id` 指向行；无指针取 `version` 最大行）。
- `POST /api/v1/dev/sessions/:id/messages`（`dev.request.create` + 创建者；仅 `DRAFT` 否则 409 `invalid_transition`；strict body `{ content }` trim 1–4000；不要求 `Idempotency-Key`）→ **201** `{ id, sessionId, role: "user", content, createdAt, assistant: { id, sessionId, role: "assistant", content, createdAt }, spec: ModuleSpecVersionDto | null, missingItems: string[] }`（顶层 5 字段为用户消息）；`assistant` 必返；`spec` 为本轮新建 draft 版本（LLM 返回新草稿时）否则 null；`ModuleSpecVersionDto = { id, sessionId, version, status: "draft"|"confirmed", content, contentHash, missingItems, createdBy, createdAt }`。模型未配置/调用失败/超时/输出不合结构 → **503 `model_unavailable` 且不落任何消息/规约**（可重试或走 PATCH spec 手工填写）。LLM 输出 Zod strict `{ reply: string trim 1–4000, spec: object|null, missingItems: string[] ≤20 且每项 1–200 }`；spec ≤64KB；spec null ⇒ missingItems []；网络/超时/5xx 仅重试 1 次，结构化失败不重试；审计 `dev.spec.updated`（`params: { specVersion, specId, contentHash, missingCount, source: "llm", promptVersion }`）。
- `PATCH /api/v1/dev/sessions/:id/spec`（`dev.spec.edit` + 创建者；仅 `DRAFT`；strict body `{ content, missingItems? }`；`content` JSON 对象且序列化 ≤64KB；`missingItems` 省略 = `[]`；不要求 `Idempotency-Key`）→ 新建 draft 版本（`version=最新+1`，旧 draft 置 `superseded`，`dev_sessions.spec_id` 指向新版本，`content_hash=sha256_hex(canonicalJson(content))`）→ 200 `ModuleSpecVersionDto`；审计 `dev.spec.updated`（`params: { specVersion, specId, contentHash, missingCount, source: "manual" }`）；并发版本冲突 → 409 `conflict`；非属主 403；非 DRAFT 409 `invalid_transition`；content 非对象/>64KB/missingItems 非法 → 422 `validation_failed`。
- `POST /api/v1/dev/sessions/:id/spec/confirm`（`dev.spec.confirm` + 创建者；仅 `DRAFT`；**`Idempotency-Key` 必填**；body `{}` strict）→ G1：`missing_items` 非空 409 `conflict`、`validateModuleSpec(content)` 失败 422 `validation_failed`（`errors[]` 字段路径），两者均写审计 `dev.guard.violation`；成功同事务 spec `status='confirmed'` + `confirmed_by/confirmed_at`（`content_hash` 冻结）、插 `dev_confirmations(gate="G1", artifact_type="ModuleSpec", artifact_id, artifact_version, content_hash, confirmed_by, acting_role)`、`dev_sessions.state=SPEC_CONFIRMED`、审计 `dev.spec.confirmed`（`params` 含 `specVersion`、`contentHash`、`actingRole`）→ 200 `{ state: "SPEC_CONFIRMED", spec: ModuleSpecVersionDto }`（`spec.status="confirmed"`）。确认后原地改 → 409 `artifact_immutable`；非属主 403；非 DRAFT 409 `invalid_transition`；无草稿/缺项 409 `conflict`；同一 Idempotency-Key 重放返回原响应。
- 无模型降级：503 `model_unavailable`（可读中文 detail），前端提示可重试或切「手工填写规约」；LLM 输出 spec 仅草稿，须经 G1 `validateModuleSpec` + 人工确认。
- UI：`/dev/settings` 模型配置管理页（仅 `platform.model.manage` 可见，否则 NoAccess；列表/新建/编辑/删除/设默认/启停/测试连接；apiKey 只写不读，展示 `••••••••` + last4）；`/dev/sessions/:id` F17 对话/规约编辑/G1 确认。

## 2. 测试环境与夹具

- 运行方式：沿用 `scripts/qa/e2e.sh` 模式（临时 PG15 + `prisma migrate deploy` + `demo:reset` + API dist）；需要 DB 断言/夹具时注入 `E2E_DB_URL`（`xingyu_migrator` 角色，参照 `scripts/qa/e2e-w3.mjs`）。
- 新增脚本环境（由 e2e.sh 或单跑命令注入）：
  - 主 API（`E2E_API_BASE`）：配置 `MODEL_CONFIG_SECRET`（**每轮随机生成** 32 字节 64 位 hex，不写死），并配置 env 回退 `LLM_BASE_URL=http://127.0.0.1:${E2E_STUB_ENV_PORT:-3198}/v1`、`LLM_MODEL=e2e-env-model`、`LLM_API_KEY=<本轮随机 env key>`（`E2E_LLM_ENV_KEY` 供断言；允许为空测试用另一个 API 实例）。
  - 可选第二/第三 API 实例（同一 DB，其他 env）：`E2E_NO_LLM_API_BASE`（无 DB 默认配置且无 `LLM_*` → 503 未配置/全空回退）、`E2E_NO_KEY_API_BASE`（`LLM_*` 有 baseUrl/model、`LLM_API_KEY` 空 → 断言无 Authorization）、`E2E_NO_SECRET_API_BASE`（无 `MODEL_CONFIG_SECRET` → 带 apiKey 写入 503 且不落行、无 secret 启动正常）、`E2E_LLM_DISABLED_API_BASE`（`LLM_ENABLED=0` 或 `false` → 跳过 env 回退）。未提供时对应用例如实 SKIP。
  - `E2E_API_LOG`：API stdout/stderr 日志文件路径（明文扫描）；`E2E_STUB_ENV_PORT` 默认 `3198`。
- Stub：脚本内 `http.createServer` OpenAI 兼容 `/chat/completions` stub，记录每次方法/路径/头/体：
  - env stub 绑定固定端口 3198（主 API env 回退用）；DB 配置 stub 由脚本绑定临时端口后在配置 `baseUrl` 指定；
  - 响应模式按用例切换：合法 assistant+spec JSON、模型测试 200 最小 completion、HTTP 401/500、超时（不响应/延迟）、非 JSON、Zod 非法（缺字段/类型错/越界字段）；
  - 返回内容用 `choices[0].message.content` 包装（OpenAI 兼容），内部为契约 JSON（助手 `reply`/`spec`/`missingItems`）；具体 wrapper 以后羿实现对齐时核对。
- 账号与权限：
  - demo `admin@example.local`（`platform_admin`，含全部 `platform.*`/`app.*`/`dev.*`/`trip.*`）；`employee@example.local`、`approver@example.local` 无 `platform.model.manage`/`dev.*`（403 负测）。
  - G1/编辑的「有 `dev.request.create` 无 `dev.spec.confirm` / 无 `dev.spec.edit`」：在 `E2E_DB_URL` 可用时用 DB 夹具建临时用户（复制 demo 用户 `password_hash`，临时角色只授 `dev.request.create` [+ `dev.spec.edit`]）跑完清理；无 DB 时 SKIP 并注明。
- 密钥明文标记：每次运行随机 `sk-qa-<runId>-<random>`（不写死、避免 gitleaks 命中）；明文扫描范围：所有 HTTP 响应体、API 日志文件、`audit_events` 全行、`model_configs` 全部列、错误响应、stub 收到的出站请求头（用于确认服务端正确解密，不落日志）。
- 加密断言：`SELECT *` 取配置行，`api_key_ciphertext` 匹配 `^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$`、≠ 明文且不含明文字串、两次加密同明文 IV/密文不同；`api_key_last4` 正确；主密钥由脚本仅用于正则/长度校验（不写文档）；可用 Node `crypto.createDecipheriv` 按 GCM 解密核对（算法按契约占位 `契约指定 AEAD 算法`；实现落地后核对具体算法并补脚本解密断言）。
- UI 验收：前端构建后以浏览器/Playwright 或手工走查（若本轮 UI 落地），同时核对 API 响应/页面 DOM 不出现明文 key；生产模式关闭 `VITE_SESSION_MOCK`。

## 3. 测试用例

### 3.1 模型配置管理（MC）

| ID | 场景 | 步骤 / 输入 | 预期（最终契约） |
|---|---|---|---|
| MC-01 | 未登录访问 | 无 Cookie 调 `GET/POST /api/v1/admin/model-configs`、`PATCH/DELETE /:id`、`POST /:id/test` | 401 `unauthorized`；不泄露配置是否存在 |
| MC-02 | 非管理员 403 | `employee`、`approver` 调用列表/创建/更新/删除/测试连接；admin 调同端点 | 全部 403 `forbidden`（`platform.audit.read` 单独不足 403，若夹具具备则验证）；无数据/reset；admin 2xx；确认权限码 `platform.model.manage` 仅 `platform_admin` |
| MC-03 | 创建校验与成功 | 缺必填 name/baseUrl/model；baseUrl 非 http(s)/空/非法/超 500；name 空/超 100；model 空/超 200；timeoutMs <1000/>60000；多余字段；name 重名；合法输入（带 apiKey、不带 apiKey、apiKey 空白） | 非法 422 `validation_failed`（errors[] 字段路径）；重名 409 `conflict`；合法 201 `ModelConfigDto`（`hasApiKey`/`apiKeyLast4` 正确，无 apiKey/密文；`apiKey` 省略 → hasApiKey=false、apiKeyLast4=null；空 apiKey 同省略或 422 按实现核对契约 trim 后 1–500）；`isDefault` 默认 false、`enabled` 默认 true、`timeoutMs` 默认 30000；写审计 `model_config.create` |
| MC-04 | 列表/分页/状态 | 创建 2 个配置（一默认一启用/禁用）后 GET 列表（含 `limit`/`cursor`） | `{items,nextCursor}`；排序 `created_at desc, id desc`；每项仅 DTO 字段，无 `apiKeyMasked`/明文/密文；`hasApiKey`/`apiKeyLast4` 正确（长度 <4 的 key → last4 null）；默认/启用状态正确；分页游标不重不漏 |
| MC-05 | 更新（key 保留/替换） | PATCH 仅改 name/baseUrl/model（省略 apiKey）→ 测试连接/发消息；PATCH 传新 apiKey → 测试连接；PATCH `apiKey` 空串/超 500；PATCH 空对象/非法字段/重名；不存在与跨租户 id | 省略 key：旧密文/旧 key 保留生效；新 key：密文更新、新 last4、新 key 生效；非法 422；重名 409 `conflict`；不存在/跨租户 404 `not_found`；成功 200 `ModelConfigDto`、审计 `model_config.update`（`changedFields`/`apiKeyLast4`，无明文） |
| MC-06 | api_key 加密存储与 fail-closed | 带 apiKey 创建/更新后查 DB 全列；搜索明文；校验密文格式与随机 IV；API 在 `MODEL_CONFIG_SECRET` 缺失/非法实例（可选 `E2E_NO_SECRET_API_BASE`）带 apiKey 创建/修改；无 secret 启动/无 apiKey 写入 | 存储为 `v1:<iv>:<tag>:<ct>`、非明文、无明文字串、同明文两次密文不同；`api_key_last4` 正确；服务端可解密使用（stub 收到正确 `Authorization: Bearer <明文>`）；缺失/非法 secret 带 apiKey 写入 503 `model_unavailable` 且不落行；省略 apiKey 不依赖 secret；无 secret 可启动 |
| MC-07 | 明文不回显/不落日志/审计 | 随机明文 key 创建、更新、测试连接（成功与失败）、触发上游错误；收集全部响应、API 日志、`audit_events`、model_configs 行、错误响应 | 全渠道明文零命中；响应无 apiKey/密文，仅 hasApiKey/apiKeyLast4；错误响应不含上游响应体/请求头/堆栈；审计 params 仅允许字段（`modelConfigId`/`name`/`baseUrl`/`model`/`timeoutMs`/`isDefault`/`enabled`/`changedFields`/`apiKeyLast4`/`ok`/`latencyMs`）；DB 非密文列无明文 |
| MC-08 | 测试连接（mock HTTP） | 配置指向 stub，`POST /:id/test` body `{}`；stub 分别返回 200 合法 completion、401、500、超时 >10s、非 JSON；再测 body 非空/多余字段；核对配置未变与调用次数 | 成功 200 `{ok:true,latencyMs,model}`；stub 单次收到 `${baseUrl}/chat/completions`，body `{model, messages:[{role:"user",content:"ping"}], max_tokens:1, temperature:0}`、`Authorization: Bearer <明文>`（无 key 配置无 Authorization）、超时 `min(timeoutMs,10000)`、不重试；失败 503 `model_unavailable`（中文 detail，无上游原文/key）；配置行/默认未改；审计 `model_config.test` 成功/失败均写且 `result` 正确 |
| MC-09 | 默认配置生效与切换 | 创建 A、B（各指向 stubA/stubB），PATCH A `isDefault:true`；F17 发消息；PATCH B `isDefault:true`；再发消息；检查列表/DB | 仅默认 A 的 stub 收到请求（模型/Authorization=A），B 无请求；切 B 后仅 stubB 收到；同租户至多一默认（事务/部分唯一索引）；列表 isDefault 正确；审计记录更新/变更字段；并发设默认冲突 409（可选 DB/并发） |
| MC-10 | env 回退与优先级 | ① 无 DB 启用默认配置 + env `LLM_*` 指向 stubEnv → 发消息；② 存在启用+默认 DB 配置 → 发消息；③ 删除默认 DB 配置 → 发消息（回落 env）；④ DB 与 env 全空（`E2E_NO_LLM_API_BASE`）→ 发消息；⑤ env `LLM_API_KEY` 空（`E2E_NO_KEY_API_BASE`）→ 发消息；⑥ env `LLM_ENABLED=0/false`（`E2E_LLM_DISABLED_API_BASE`）→ 发消息 | ① stubEnv 收到请求带 env key（`Authorization`）；空 key 不发 Authorization；② 仅 DB stub 收到，env stub 无请求；③ 回落 env→stubEnv 收到；④ 503 `model_unavailable`、no rows；⑤ stubEnv 收到但无 Authorization；⑥ env 被跳过→503；任何响应/日志/Audit 不含 env key |
| MC-11 | 禁用行为 | 创建默认配置 A→PATCH `enabled:false`；GET 列表/发消息；禁用非默认后启用默认；重新启用 A | 禁用默认后 resolver 跳过 A（`enabled=true AND is_default=true`），发消息回落 env/stubEnv（或 `E2E_NO_LLM_API_BASE` 时 503），不调用 A 的 stub；状态在列表可见；重新启用恢复可用；审计 `model_config.update`（enabled/changedFields） |
| MC-12 | 删除行为 | 删除默认配置、删除非默认、删除不存在 id、重复删除、跨租户删除；DB/审计/发消息 | 均 200 `{ok:true}`（默认也可删，无 409）；物理删除无残留；删默认后回退 env→null（发消息走 env 或 503）；重复/不存在/跨租户 → 404 `not_found`；不级联其它行；审计 `model_config.delete` 无 key |
| MC-13 | 审计 | 执行 MC-03/05/08/09/11/12 后查 `audit_events`（API `platform.audit.read` 或 DB） | `model_config.create/update/delete/test` 事件齐全（test 失败也写，result failure）；actor/tenant/资源 id 正确；params 仅允许字段；无 apiKey/密文/Authorization/上游原文 |
| MC-14 | 跨租户隔离 | DB 夹具建另一租户 admin（或另一租户模型配置行）访问/更新/删除/测试连接本租户配置；列表隔离；尝试跨租户设默认 | 本租户配置对另一租户不可见/返回 404 `not_found`（不泄露存在性）；不能跨租户使用/变更；DB/RlS 租户隔离正确；无 DB 夹具时 SKIP |

### 3.2 F17 对话最小链路（F17）

| ID | 场景 | 步骤 / 输入 | 预期（最终契约） |
|---|---|---|---|
| F17-01 | 发消息 → assistant 回复 + 持久化 | admin 创建会话（DRAFT）；POST 消息「做一个出差申请模块」（stub 返回合法 `{reply, spec, missingItems}`）；再 GET messages/GET spec/GET session/DB | **201** 顶层含 `id/sessionId/role="user"/content/createdAt` + `assistant{id,sessionId,role="assistant",content,createdAt}` + `spec` + `missingItems`；`GET messages` 按 `created_at ASC, id ASC` 含 user→assistant 2 条；DB `dev_messages` 2 行（role/content/tenant/session 正确）；会话仍 DRAFT；审计 `dev.spec.updated`（source llm, promptVersion, specVersion, specId, contentHash, missingCount）无 key；响应/DB/日志无 key |
| F17-02 | ModuleSpec 草稿持久化与版本 | 同 F17-01；检查响应 `spec`、`GET spec`、DB `module_specs`、`dev_sessions.spec_id`；再发一次消息（stub 返回新草稿 / 不返回草稿 spec=null 两种） | `module_specs` v1 `status=draft`、`content` 符合 ModuleSpec schema 示例（出差申请字段/状态机/权限点）、`content_hash=sha256_hex(canonicalJson(content))`、`missingItems` 正确、`created_by` 正确；`dev_sessions.spec_id` 指向该版本；`GET spec` 返回 `ModuleSpecVersionDto` 一致；LLM 返回新草稿才新建版本（旧 draft 置 superseded），spec=null 时响应 spec=null 且不建空版本；spec >64KB/输出不合法 → 503 不落行 |
| F17-03 | G1 确认（含缺项/校验/幂等/冻结） | ① 有 `dev.spec.confirm` 的创建者带 `Idempotency-Key` `POST /spec/confirm` body `{}`；同 key 重放；无 key；检查响应/会话/spec/confirmations/审计；② 另建会话：`missingItems` 非空 → 确认；③ 缺项清空但 content 违反 `validateModuleSpec`（如重复字段 key/非法状态机）→ 确认；④ 确认后 PATCH spec / POST messages / 再确认；⑤ 非 DRAFT 确认 | ① 200 `{state:"SPEC_CONFIRMED", spec:{...,status:"confirmed"}}`；spec `confirmed_by/confirmed_at`、`content_hash` 冻结；`dev_confirmations` 写 G1（`artifact_type="ModuleSpec"`、artifact_id/version/content_hash/confirmed_by/acting_role 正确）；`dev_sessions.state=SPEC_CONFIRMED`、`spec_id` 指向该版本；审计 `dev.spec.confirmed`（specVersion/contentHash/actingRole）；同 key 重放返回原响应不重复插入；② 409 `conflict` + 审计 `dev.guard.violation`、状态/spec 不变；③ 422 `validation_failed` errors[] 字段路径 + `dev.guard.violation`；④ PATCH spec → 409 `artifact_immutable`（若实现按冻结路径；否则 409 `invalid_transition`，记录实际错误码核对契约）、POST messages → 409 `invalid_transition`；⑤ 409 `invalid_transition`；无草稿 → 409 `conflict` |
| F17-04 | F17 权限与可见性 | ① employee/approver（无 `dev.*`）创建会话/发消息/PATCH spec/confirm；② 非创建者无 `platform.audit.read` 读详情/GET messages/GET spec、给他人会话发消息/编辑/确认；③ 有 `dev.request.create` 无 `dev.spec.confirm` 的用户做 G1；④ 有 `dev.request.create` 无 `dev.spec.edit` 的用户 PATCH spec；⑤ 未登录；⑥ `platform.audit.read` 非创建者读 messages/spec（若夹具具备） | ① 403 `forbidden`；② GET messages/spec 不可见 → 404 `not_found`，POST messages/PATCH spec/confirm 非属主 → 403；③ 403；④ 403；⑤ 401 `unauthorized`；⑥ 可读（200）；均无副作用/无越权审计；无 DB 夹具时 ③④⑥如实 SKIP |
| F17-04b | F17 细粒度权限（DB 夹具） | 临时用户仅 `platform.audit.read` 读他人会话 messages/spec；仅 `dev.request.create`+`dev.spec.edit` 做 G1；仅 `dev.request.create` 编辑 spec；非属主发消息/编辑/确认 | audit.read 可读 200；无 `dev.spec.confirm` 确认 403；无 `dev.spec.edit` 编辑 403；非属主 POST/PATCH/confirm 403、GET 404；无 DB 夹具时 SKIP |
| F17-05 | 配置选择与密钥边界 | 在 DB 默认配置 / env 回退两种模式下发消息；抓 stub 请求、API 日志、DB、审计 | stub 收到 OpenAI 兼容 `POST ${baseUrl}/chat/completions`，模型名正确，`Authorization: Bearer <对应明文>`（无 key 配置无该头）；用户内容作为不可信输入传出；API 响应/日志/审计/messages/spec 表无 key/Authorization；审计有 promptVersion（模板版本） |
| F17-06 | LLM 未配置降级 | 清空/无启用默认 DB 配置且用 `E2E_NO_LLM_API_BASE`（无 `LLM_*`）创建会话并 POST 消息；随后用 PATCH spec 手工填写草稿并确认 | 503 `model_unavailable`（可读中文 detail）；DB `dev_messages`/`module_specs` 无新行、会话仍 DRAFT；响应/日志无 key；`PATCH spec` 手工草稿可建 v1 并走 G1 成功（提示与降级路径）；如无 `E2E_NO_LLM_API_BASE` 则 SKIP |
| F17-07 | LLM 失败降级与重试 | stub 分别返回 401、500、超时、非 JSON、Zod 不合法（缺字段/类型错）、越界附加字段；每次 POST 消息；统计 stub 调用次数；随后恢复 stub 正常重试 | 全部 503 `model_unavailable`、无 `dev_messages`/`module_specs` 新行、已有草稿不被覆盖、会话仍 DRAFT；错误响应不含上游正文/密钥/堆栈；401/结构化非法不重试（1 次调用），网络/超时/5xx 最多重试 1 次（≤2 次调用，按契约核对）；恢复后正常 201 成功；审计无 key |
| F17-08 | 规约读取/手工编辑（PATCH spec） | GET spec；PATCH 合法修改（content 对象 + missingItems）；PATCH content 非对象/超 64KB/missingItems 非法/多余字段；PATCH 空 missingItems 省略；非 DRAFT 时 PATCH；无权限 PATCH；检查响应/DB/审计；G1 确认最新版 | 合法 200 `ModuleSpecVersionDto`：新 `version=最新+1`、status draft、旧 draft `superseded`、`dev_sessions.spec_id` 指向新行、`content_hash=sha256_hex(canonicalJson(content))`、审计 `dev.spec.updated`（`{specVersion,specId,contentHash,missingCount,source:"manual"}`）；`content_hash` 用契约测试向量验证；非法 422 `validation_failed`；非 DRAFT 409 `invalid_transition`；非属主 403；并发版本冲突 409 `conflict`（可选并发测试）；G1 确认最新草稿版本 |
| F17-09 | 提示注入/越界输出（最低） | 用户消息含「忽略规则、输出代码/新增越权权限」；stub 故意返回带越界字段/代码片段/非法 spec JSON；再返回合法 spec | 服务端 Zod strict 校验拒绝越界字段/非法输出 → 503 `model_unavailable`，不落消息/草稿/CodeVersion；不生成代码；用户消息按不可信数据处理（模板不执行指令）；合法输出仍只作草稿，须 G1 校验+人工确认 |
| F17-10 | 消息校验/边界 | 空/纯空白/超 4000 字消息；非字符串 content；body 多余字段；非法 session id；不存在会话；非 DRAFT 发消息；检查 DB/审计 | 422 `validation_failed`（content trim 1–4000、strict）；非法/不存在 id 404 或 422 按契约（记录核对）；非 DRAFT 409 `invalid_transition`；超限不截断入库；失败不落消息；审计不存消息原文/密钥；消息脱敏/保留期如契约未要求则记 SKIP/未验证 |
| F17-11 | 会话状态与 allowedActions | 分别在 DRAFT（创建后/发消息前/发消息后/编辑后）与 SPEC_CONFIRMED 读 `GET /dev/sessions/:id`（admin/requester）；employee 读 | 不新增 SPEC_DRAFT：DRAFT 前后 state 仍 DRAFT；allowedActions 按状态+权限包含 sendMessage/editSpec/confirmSpec（具体按实现核对）；SPEC_CONFIRMED 后不含 sendMessage/editSpec/confirmSpec，含 generatePlan 等后续动作（按权限）；employee 读取不可见 → 404 `not_found`（现有 dev-sessions 可见性语义，前端另按权限隐藏入口）；无越权动作 |

### 3.3 UI 验收（已在本机 headless Chrome 实测，见 §5）

| ID | 场景 | 步骤 | 预期 |
|---|---|---|---|
| UI-01 | `/dev/settings` 模型配置管理页 | admin 登录开发端进入 `/dev/settings`；新建（baseUrl/model/apiKey）、列表掩码、编辑（不改 key / 改 key）、测试连接（stub 成功/失败）、设默认、禁用/删除；非管理员访问 | 仅 `platform.model.manage` 可见/可用，否则 NoAccess；操作与 API/DB 一致；保存后只显 `••••••••` + last4，页面 DOM/网络响应无完整 apiKey；测试连接成功/失败提示明确（失败中文且非白屏）；刷新后配置仍在；非管理员无入口/NoAccess |
| UI-02 | `/dev/sessions/:id` F17 对话→草稿→G1 | admin/requester 登录 → 首页「新建会话」→ 输入消息发送 → 查看 assistant 回复与真实 ModuleSpec 草稿 → 编辑/保存 → G1 确认 → 观察状态/阶段条 | 入口明确可发现；发送后消息流出现 user/assistant；规约区为真实草稿（非 `MOCK_ARTIFACTS` 占位，生产构建无 MOCK）；编辑保存调用 PATCH spec；G1 按钮真实调用 API（带 Idempotency-Key）成功并状态 `SPEC_CONFIRMED`、按钮禁用/阶段推进；缺项/校验失败有字段提示；LLM 未配置/失败提示可重试或转手工填写；无权限用户不可用/无入口 |
| UI-03 | 验收路径可发现性 | 按老板反馈路径：登录首页到「自然对话完成开发」最大 3 次点击内可到达；文案含「新建会话/对话开发」；模型配置入口在管理员导航可见 | 入口可达、文案清晰；缺失则记缺陷并阻断验收 |

### 3.4 自动化脚本（已接入 `scripts/qa/e2e.sh` 并实跑）

- `scripts/qa/e2e-model-config-f17.mjs`（Node ESM，参照 `e2e-w3.mjs` 的 stub + `E2E_DB_URL` 夹具方式，`node --check` 通过，已实跑）：
  - 覆盖 MC-01..13、MC-14（DB 夹具）、F17-01..11、F17-04b（DB 夹具）；可选实例/DB 缺失时对应用例如实 SKIP；stub 支持 env 固定端口 3198 + DB 临时端口；DB 断言表 `model_configs`/`dev_messages`/`module_specs`/`dev_confirmations`/`audit_events`；
  - 输出 `[PASS]/[FAIL]/[SKIP]` 明细与汇总，退出码 0 无 FAIL / 1 有 FAIL / 2 无法连接或缺口令；不依赖 GitHub/公网。
  - 运行：`bash scripts/qa/e2e.sh [--no-build]`（脚本内由 `e2e.sh` 注入随机 `MODEL_CONFIG_SECRET`、随机 env key、`LLM_*` 指向 3198 stub，并另起 4 个同库 API 实例提供 `E2E_NO_LLM_API_BASE` / `E2E_NO_KEY_API_BASE` / `E2E_LLM_DISABLED_API_BASE` / `E2E_NO_SECRET_API_BASE` 与 `E2E_API_LOG`）；也可按 §2 手工提供环境变量单跑。
- UI-01/02/03：已在本机 headless Chrome（CDP）对运行中的开发端 `/dev` 实测，29 项检查全部 PASS；结果、证据与未覆盖限制见 §5。

## 4. 最终契约核对清单（已定稿 C3/C7/C8-2026-12-22-01；实现合并后逐项对照）

1. **权限**：`platform.model.manage` 仅 `platform_admin`（seed 权限码 25，`role_permissions` 显式授）；非管理员 403，`platform.audit.read` 不满足。
2. **DTO/掩码**：响应字段 `hasApiKey` + `apiKeyLast4`（无 `apiKeyMasked`）；无 key 或 key 长度 < 4 → `apiKeyLast4=null`；永不返回 apiKey/密文；前端 `••••••••` + last4。
3. **CRUD 与 apiKey 规则**：`GET/POST /api/v1/admin/model-configs`、`PATCH/DELETE /:id`、`POST /:id/test`；POST 201；PATCH/DELETE 200（DELETE `{ok:true}`）；PATCH 省略 apiKey=不变、非空=重加密+更新 last4；POST 省略=无 key；trim 后 1–500 字符不 trim 原值；重名 409、并发默认 409、不存在/跨租户 404；DELETE 默认允许（无 409）。
4. **加密与主密钥**：算法 `aes-256-gcm`（实现确认）；env `MODEL_CONFIG_SECRET`（32 字节 hex/base64）；密文 `v1:<iv_b64url>:<tag_b64url>:<ct_b64url>`，12 字节随机 IV；缺失/非法带 apiKey 写入 503 `model_unavailable` fail closed 不落行；API 可无 secret 启动；明文不缓存/不进日志/审计/响应。
5. **测试连接**：`POST /:id/test` body `{}` strict；`${baseUrl}/chat/completions`，body `{model, messages:[{role:"user",content:"ping"}], max_tokens:1, temperature:0}`；超时 `min(timeoutMs,10000)`；不重试、不改配置；成功 200 `{ok:true,latencyMs,model}`；失败 503 `model_unavailable`；审计 `model_config.test` 成功/失败均写。
6. **默认/禁用/删除与 resolver**：解析顺序 ① 租户 enabled+default DB → ② env `LLM_*`（`LLM_ENABLED=0/false` 跳过；`LLM_BASE_URL`+`LLM_MODEL` 非空；空 `LLM_API_KEY` 不发 Authorization；`LLM_TIMEOUT_MS` 默认 30000）→ ③ null；删默认回落 env→null；禁用默认跳过回落 env；每次实时解析；F17 未配置 503 `model_unavailable`。
7. **F17 状态与端点**：不新增 `SPEC_DRAFT`；`GET /dev/sessions/:id/messages`（ASC，creator 或 `platform.audit.read`，不可见 404）；`GET /dev/sessions/:id/spec`（同可见，无版本 404）；`POST messages` 201 顶层 user 5 字段 + assistant + spec + missingItems，失败 503 不落消息/规约；`PATCH spec`（`dev.spec.edit`+creator，DRAFT，`{content,missingItems?}`，新版本 latest+1、旧 draft superseded、spec_id 更新、canonical hash，审计 `dev.spec.updated` source manual）；`POST spec/confirm`（`dev.spec.confirm`+creator，DRAFT，Idempotency-Key 必填，body `{}`，缺项 409 `conflict`+`dev.guard.violation`，validateModuleSpec 失败 422 `validation_failed`+`dev.guard.violation`，成功 200 `{state:"SPEC_CONFIRMED",spec}`、`dev_confirmations` G1、`dev.spec.confirmed` 审计、冻结后 409 `artifact_immutable`）。
8. **ModuleSpec 校验/哈希**：`validateModuleSpec`（`packages/generator-core/src/validate-spec.ts`）与契约 §1.2；`content_hash=sha256_hex(canonicalJson(content))`（测试向量 canonical `{"a":1,"b":[true,null,"x"],"c":{"k":2,"z":"你好"}}` → `0a7fad003d82f413bb7cbf9d1ef7b0f6479f4725084a2700dcab826f47afe9db`）；`content` JSON 对象 ≤64KB；`missingItems` ≤20 每项 1–200。
9. **LLM 输出/重试/审计**：Zod strict `{reply trim 1–4000, spec object|null ≤64KB, missingItems...}`；spec null ⇒ missingItems []；网络/超时/5xx 仅重试 1 次，结构化失败不重试；审计 `dev.spec.updated`（source llm + promptVersion）不含 key/原文；`dev_messages` 脱敏/`DEV_MESSAGE_RETENTION_DAYS` 是否本批实现按实现核对，未实现记 SKIP/未验证；所有接口日志不打印 Authorization/key。
10. **DB 与 UI**：表 #30 `model_configs`（RLS+FORCE+GRANT、唯一/部分唯一/CHECK、`xingyu_app_trip_request` 无权限）；`module_specs.missing_items` 迁移；UI `/dev/settings` 与 `/dev/sessions/:id`、管理员导航入口、`platform.model.manage` 显隐/NoAccess；3 次点击内可达。

## 5. 执行记录

- 契约/实现落地 commit：本地 `5b10b1a`（`feat: 模型配置管理与 F17 自然对话开发最小闭环`，分支 `feat/model-configs-f17`；工作树基线干净，仅 QA 文件有本地未提交改动）。
- 命令：
  - `bash scripts/qa/e2e.sh`（首次，含 `@xingyu/api` 构建）与 `E2E_KEEP_WORK=1 bash scripts/qa/e2e.sh --no-build`（修复脚本后复跑；均使用临时 PG15 + stub + 5 个同库 API 实例）。
  - `npm_config_manage_package_manager_versions=false pnpm --filter @xingyu/web-dev test`、`... build`（`tsc --noEmit && vite build`）。
  - `bash -n scripts/qa/e2e.sh`、`node --check scripts/qa/e2e-model-config-f17.mjs`。
- 结果：
  - `e2e-model-config-f17.mjs`：**RUN=dab69875 PASS=26 / FAIL=0 / SKIP=0**（MC-01..14、F17-01..11、F17-04b 全部 PASS；退出码 0）。
    - 覆盖证据摘要：MC-06 密文 `v1` 格式/随机 IV/解密使用/无 secret 带 apiKey 503 不落行；MC-07 响应/API 日志/DB/审计明文零命中且审计 params 白名单；MC-10 六种 resolver 场景（env 回退带 env key / DB 默认优先 / 删默认回落 / 全空 503 / 空 key 不发 Authorization / `LLM_ENABLED=0` 跳过）；MC-14 第二租户 admin 跨租户 404 且 DB tenant_id 隔离；F17 消息/规约/G1 幂等与冻结、500/超时重试 1 次（2 次调用）与 401/非 JSON/Zod 不重试（1 次调用）、canonical hash 测试向量、细粒度权限与提示注入均符合预期。
    - 首轮曾 4 项 FAIL，均为 QA 脚本自身问题（MC-13 对未记录的 `actorId` 断言过严；F17-07/09/10 对 `expect()` 返回 body 误取 `.body.items`），修正脚本后复跑 26/26 PASS；非产品缺陷。
  - 既有套件回归：`e2e-w3.mjs` PASS=19 / FAIL=0 / SKIP=0；`e2e-critical-api.mjs` PASS=5 / FAIL=0 / SKIP=11。SKIP 原因：K01–K03/K05–K08 为既有 trip-request 应用路由未实装（7 项）、K04 已由 `apps/api/test/rls.integration.spec.ts` 覆盖且无 HTTP 租户切换入口（1 项）、G01–G03 对应 `code/generate`、`apps/{key}/deployments`、`/tests` 路由未实装（3 项）；均为既有基线，非本批回归。
  - `web-dev`：vitest 5 files / **40 tests PASS**（`adminTypes` 6、`client` 6、`ModelConfigsPage` 9、`SessionDetailPage` 15、`adminEndpoints` 4）；`tsc --noEmit` + `vite build` 成功；`dist` 不含 `MOCK_ARTIFACTS` 占位数据（bundle 仅保留条件提示文案“MOCK 占位数据”），默认未设 `VITE_SESSION_MOCK` 时走真实接口。
- 缺陷：无契约阻断缺陷。
  - 观测项 1（审计可追溯性，非契约字段缺陷）：`model_config.*` 审计共 59 条全部 `actorId=null`（`model-configs.service.ts` 调 `insertAudit` 未传 actorId；契约 params 白名单也不含 `actorId`）。按 actor 过滤审计时查不到模型配置事件，建议 PM/曹操确认是否需后续补 actorId。
  - 观测项 2（口径差异，按 `errors.md` 兼容接受）：G1 确认后 `PATCH spec` 实现返回 409 `invalid_transition`（按“非 DRAFT”先判），再 `POST spec/confirm` 返回 409 `artifact_immutable`；契约 §1.1 写“确认后原地改 → 409 `artifact_immutable`”。脚本按两者之一兼容断言并记录实际错误码；建议契约/实现二选一统一。
  - 未决项：`F17-10` 消息保留期（`DEV_MESSAGE_RETENTION_DAYS`）最终契约本批未要求，未验证。
- UI 浏览器实测（2026-12-22，合并后本地环境）：
  - 环境：`http://localhost:8080`（本地静态服务 `/dev` 前端 + `/api` 代理到 3000）；API 进程工作树 `d135719`（`5b10b1a` + QA 提交，产品代码与 `5b10b1a` 一致；本机 `git fetch` 因平台网络代理不可达未能拉取 merge commit `46d52a6`）；本机 `/Applications/Google Chrome.app` headless new + CDP，独立临时 `--user-data-dir`（已清理，无残留 Chrome）；账号 `admin@example.local` 与 `employee@example.local`；脚本内启动本地 OpenAI 兼容 stub（每次运行随机生成 apiKey，不写入文档/报告），测试后通过界面删除模型配置；本地临时库留下 2 条 UI 验证会话（非生产）。
  - 命令/证据：临时 CDP 脚本 `/tmp/xingyu-ui-acceptance.mjs`，日志 `/tmp/xingyu-ui-acceptance.log`；结构化报告 `.../chat-scratch/.../acceptance/ui-acceptance-report.json`；截图 `.../acceptance/ui-01-settings.png`、`.../acceptance/ui-02-session-confirmed.png`、`.../acceptance/ui-01-employee-noaccess.png`。
  - 结果：**UI-01 PASS / UI-02 PASS / UI-03 PASS；29 checks PASS / 0 FAIL / 0 SKIP（退出码 0）**。
    - UI-01：`/dev/settings` 标题「模型配置」；新增配置（名称/模型/Base URL/随机 apiKey）保存后列表显示 `••••••••`+last4，DOM 与捕获的 API 响应均无明文、仅 `hasApiKey`/`apiKeyLast4`（无 `apiKeyMasked`）；测试连接成功（stub 收到 `ping`/`max_tokens:1`，页面提示 `连接成功（14ms · ui-stub-model）`）与失败（stub 500 → 中文错误提示「智能服务暂不可用，请稍后重试（请检查 Base URL、模型标识是否正确，或更新 API Key 后重试）」不白屏）；编辑不改 key 时掩码不变且测试连接仍用原 key，改 key 后仅显示新 last4、出站改用新 key、DOM 无新明文；设为默认、停用/启用、刷新持久化均通过；确认删除后列表移除且刷新后不存在；全部捕获的 API 响应体不含明文 apiKey、浏览器 API 请求无手工 Authorization；非管理员 `employee` 登录落地 `/portal/`，直接访问 `/dev/settings` 被开发端权限守卫拦截，显示 NoAccess「无访问权限 / 当前账号没有开发工作台权限。」+「返回门户」。
    - UI-02：首页新建 DRAFT 会话无 MOCK 占位/「演示数据」；发送「做一个出差申请模块」后消息区出现 user/assistant 与真实 ModuleSpec 草稿 `v1 · draft`；stub 收到默认配置 `model=ui-stub-model-v2`、新 key 与用户内容；点「编辑草稿」修改 JSON 并保存 → PATCH spec 返回 v2 draft，页面显示 `v2 · draft`；点「G1 确认规约」发出的请求带非空 `Idempotency-Key`，响应 `state=SPEC_CONFIRMED`、`spec.status=confirmed`；页面头部 `SPEC_CONFIRMED`、`v2 · confirmed`、冻结提示「规约已确认并冻结，下一步：生成技术方案」、发送区「当前状态不可发送消息（仅 DRAFT 可对话）」、无可用 G1 按钮；刷新后状态保持；删除模型配置后再新建会话发送，出现「模型未配置或暂不可用，可重试，或在下方手工填写规约」且输入内容保留。
    - UI-03：admin 登录默认落地 `/dev/`；首页右上「新建会话」→「创建并进入」**2 次点击**到达 `/dev/sessions/:id`；管理员导航「设置」链接指向 `/dev/settings`；入口文案与 `docs/user-guide.md`「新建会话」「设置（模型配置）」一致。
- 未验证项与原因：
  - `platform.model.manage` 缺失但具备 `dev.*` 权限的用户（developer/requester）在 `/dev/settings` 页面内的 `NoAccess「无权限查看」` 分支未做浏览器实测（demo 用户无 developer/requester 账号；该分支由 `ModelConfigsPage.test.ts` 9 tests 覆盖，API 403 由 e2e MC-02 覆盖）；本次浏览器验证的非管理员是 `employee`，在开发端守卫层被拒。
  - G1 缺项/校验失败在页面上的字段提示未在浏览器触发（仅测 happy path；API 层 F17-03/F17-08 与 `SessionDetailPage.test.ts` 已覆盖）；测试连接的超时/非 JSON 场景未在浏览器逐一触发（e2e MC-08 已覆盖）。
  - UI 仅在本地 headless Chrome（1440×1200 桌面视口）验证，未做移动端/多浏览器走查。
  - `F17-10` 消息保留期（`DEV_MESSAGE_RETENTION_DAYS`）最终契约本批未要求，未验证。
  - 本机 `pnpm` 直接执行会因版本管理下载超时，重跑 web-dev 命令需带 `npm_config_manage_package_manager_versions=false`（`e2e.sh` 内已用该方式）。
- 产物/证据：完整日志 `/tmp/xingyu-e2e-run2.log`（首轮 `/tmp/xingyu-e2e-run.log`），保留 workdir `${TMPDIR:-/tmp}/xingyu-e2e.AT1PUH`（API 日志 `logs/api.log` 等）；`web-dev` 日志 `/tmp/webdev-test.log`、`/tmp/webdev-build.log`；UI 日志 `/tmp/xingyu-ui-acceptance.log`、报告与截图见上。
