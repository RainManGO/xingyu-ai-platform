# 星宇 AI 开发平台 · W1 契约（C1–C8 + 线框 DSL）

- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字；C1–C8 + W1-04 冻结，ADR-10 采纳、ADR-11 / ADR-12 确认）**；依据 `docs/prd.md` v1.4（2026-12-22 E22–E23 增补；997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`）与 `docs/architecture.md` v1.0.2（W1-10 定稿冻结 + 2026-12-22 契约补丁）
- 主笔：曹操；评审：后羿、鲁班、小乔、大乔、盾山；签字：W1-10（PM 主持）
- 契约变更走变更记录（日期 / 条款 / 原因 / 影响方）并知会 PM

## 契约索引

| 契约 | Issue | 内容 | 文件 | Owner / 评审 |
|---|---|---|---|---|
| C1 应用清单与能力清单 | W1-01 | `xingyu.app.json`、`capability-manifest.json` schema 与校验 | [app-manifest.md](app-manifest.md)、`examples/xingyu.app.json`、`examples/capability-manifest.json` | 曹操 + 后羿 |
| C2 网关上下文与 SDK / 内部 tool | W1-02 | 签名头、每应用派生密钥、`@xingyu/app-sdk`、内部 tool 协议 | [gateway-app-sdk.md](gateway-app-sdk.md) | 曹操 + 后羿 |
| C3 规约 / 方案 / 哈希 / 权限 | W1-03 | ModuleSpec、DesignPlan、`content_hash`、25 权限码 + 5 角色种子 | [module-spec.md](module-spec.md)、[design-plan.md](design-plan.md)、[permissions-roles.md](permissions-roles.md) | 曹操（小乔 / 大乔 / 后羿 review） |
| W1-04 线框 DSL | W1-04 | 4 类固定页面、7 块白名单、`PageRenderer` 约定 | [wireframe-dsl.md](wireframe-dsl.md)、`examples/wireframe-trip.json` | 小乔 + 鲁班 + 曹操 |
| C4 迁移与 RLS | W1-05 | 每应用 schema / 角色、迁移约定、RLS GUC、GRANT | [migrations-rls.md](migrations-rls.md) | 曹操 + 后羿（盾山 review） |
| C5 队列 / 报告 / 镜像 | W1-06 | 队列 payload、`report.json`、9 失败枚举、`templateVersion`、容器与目录 | [jobs-and-images.md](jobs-and-images.md)、`examples/report.json` | 曹操 + 后羿（盾山 review） |
| C6 网关路由 | W1-07 | 路由表、认证 / CSRF / 头 / 缓存 / 错误 / 验收 | [gateway.md](gateway.md) | 曹操 + 后羿 |
| C7 错误格式 / 分页 / 幂等 | W1-08 | RFC 7807、22 错误码、游标分页、`Idempotency-Key`、OpenAPI | [errors.md](errors.md) | 后羿 + 曹操 |
| C8 数据模型 | W1-09 | 30 平台表 + 1 视图 + 2 应用表、字段、枚举、索引、事件名 | [data-model.md](data-model.md) | 曹操 + 后羿（盾山 review） |

**示例（`examples/`）**：`xingyu.app.json`、`capability-manifest.json`、`module-spec-trip.json`、`wireframe-trip.json`、`report.json`（出差申请单示例应用，P1 平台验收用例）。

**相关**：ADR 见 `docs/architecture/adr/`；系统架构见 `docs/architecture.md` §7（接口与契约摘要）；需求基线见 `docs/prd.md`。

## 约定

1. **契约优先**：W1 签字后，C1–C8 为 W2 起实现依据；变更必须走「变更记录（日期 / 条款 / 原因 / 影响方）」并知会 PM。
2. **可执行 schema**：`packages/generator-core/src/schema.ts`（C1 + C3；2026-12-21 说明性更正：C1 原写 `packages/app-sdk/src/manifest.ts`）、`packages/generator-core/src/hash.ts`（C3）、`packages/app-sdk/src/types.ts`（C2）在 W2 落实现；**测试向量以本目录文档为准**（C2 签名向量、C3 hash 向量见各文件）。
3. **单测对应**：每个契约的验收样例（正 / 反）在 W2 实现包时逐条转成单测。
4. **默认值可 env 覆盖**（D6）：文中数值均为起点值，未验证部分标「需实测」。
5. **文档之间约定**：术语、表名与枚举以 [data-model.md](data-model.md) 为准；状态机与护栏见 `docs/architecture.md` §8.1；审计 / 埋点事件名见 C8 §5。
6. **示例里的 `templateVersion` 是测试向量，不是当前版本**（2026-12-21 说明性补充，不改契约语义）：`examples/xingyu.app.json` 与 `examples/report.json` 里的 `0.1.0+sha256.a4d54d27d0f1` 是 C3 §4.2 / C5 §4 的固定 2 文件 fixture 向量（用于校验规则与单测，保持不变）；仓库实际模板版本由 `node scripts/template-version.mjs` 按 `templates/app-base/**` + `packages/app-sdk/**` 计算（2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`，随模板变更）。真实产物 / 报告 / 镜像 tag 必须填对应模板镜像的实际 `templateVersion`（= `test_runs.template_version`）；不等于已安装模板版本 → 部署拒（`validation_failed`）/ `template_version_mismatch`。
7. **2026-12-22 契约补丁（模型配置管理 + F17 对话开发最小入口）**：C3-2026-12-22-01（`permissions-roles.md` 增 `platform.model.manage`，权限码 24 → 25）、C7-2026-12-22-01（`errors.md` §2 / §3 / §4，错误码仍 22 项）、C8-2026-12-22-01（`data-model.md` 增表 #30 `model_configs`，平台表 29 → 30；`module_specs.missing_items`）；架构 `docs/architecture.md` v1.0.2 §7.8 / §7.11 / §8.1 同步（含「模型配置管理」「F17 最小对话开发」端点 / DTO 块）。**PRD v1.4（大乔 2026-12-22）已同步**：E22 模型配置管理 / E23 自然对话开发最小闭环入口（NFR8「密钥不明文入库」增例外口径：租户模型 key 仅 AES-256-GCM 密文存 `model_configs`）、OS6 / NFR1、§2.5 权限清单增 `platform.model.manage`（25 权限码）；字段 / 接口 / 存储 / 加密 / env 优先级以本契约为准。
