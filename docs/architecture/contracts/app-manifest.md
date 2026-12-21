# C1 · 应用清单 `xingyu.app.json` 与能力清单 `capability-manifest.json`（W1-01）

- owner：曹操 + 后羿（review，W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**
- 落点：`docs/architecture/contracts/app-manifest.md`；Zod 实现：`packages/generator-core/src/schema.ts`（2026-12-21 说明性更正：原写 `packages/app-sdk/src/manifest.ts`，W2 实现在 generator-core）
- 正样例：`examples/xingyu.app.json`、`examples/capability-manifest.json`（由 generator-core 生成，也是 fixture；其中 `templateVersion` `0.1.0+sha256.a4d54d27d0f1` 为固定 2 文件 fixture 测试向量，实际产物填当前模板版本，说明见 [README.md](README.md) 约定 6）

## 1. `xingyu.app.json`（应用 manifest，放在产物根目录）

字段**全部必填**（除注明外）：

| 字段 | 类型 | 规则 / 校验 |
|---|---|---|
| `schemaVersion` | number | 固定 `1` |
| `key` | string | `^[a-z][a-z0-9-]{1,40}$`；租户内唯一（= `applications.key`）；不得为保留字 `api|admin|portal|login|app|internal` |
| `name` | string | 1–60 字符，非空白 |
| `version` | string | semver（`^\d+\.\d+\.\d+$`）；生成器默认 `1.0.0`；手改可升；**部署版本以 `code_version_id` 为准** |
| `templateVersion` | string | `^\d+\.\d+\.\d+\+sha256\.[0-9a-f]{12}$`；必须是平台已安装镜像版本（否则 validator 拒） |
| `entry` | object | `{ api: string, web: string, port: number }`；`api`/`web` 必须是 `artifact_manifest.files` 中存在的路径（相对路径，无 `..`，无前导 `/`）；`port` 1024–65535 |
| `migrations` | string[] | 按序执行的相对路径；每项匹配 `^migrations/\d{4}_[a-z0-9_]+\.sql$`；可为空数组 `[]` |
| `healthcheck` | object | `{ path: "/healthz", timeoutSeconds: int 1–120, intervalMs: int 200–5000 }`；`path` 固定 `/healthz` |
| `capabilities` | string | 指向 `capability-manifest.json` 的相对路径，必须在产物清单内 |
| `permissions` | string[] | 权限码列表，去重；必须 ⊆ 对应 ModuleSpec 的权限码（生成时校验）；**P1 权限码由种子预置（24 码），部署只校验 ⊆ 已注册权限码、不新增权限码**（P2 支持应用新增权限码时再放开） |

**禁止字段**：任何 `scripts`、`preinstall/postinstall`、`dependencies` 之外的钩子、命令/入口覆盖（例如 `startCommand`、`postDeploy`）——generator/validator 遇到直接拒（`artifact_out_of_scope`）。

**校验顺序（部署时）**：① JSON schema（Zod）→ ② 路径/大小/依赖白名单（artifact-validator 已做，部署时复验 `templateVersion` 与 `key`）→ ③ `permissions` ⊆ 平台已注册权限码（种子预置 24 码；P1 不新增权限码）→ ④ `capabilities` 校验 → ⑤ 别名冲突检测（见 §2）→ 失败则部署 `failed`，旧版不动。

## 2. `capability-manifest.json`

> 示例节选（1 page + 1 tool；完整 7 个能力见 `examples/capability-manifest.json`）。

```json
{
  "schemaVersion": 1,
  "capabilities": [
    {
      "key": "trip.request.list",
      "type": "page",
      "name": "我的出差申请",
      "description": "查看我提交的出差申请与审批进度",
      "examples": ["我想看我的出差申请", "我的出差申请列表"],
      "aliases": ["我的出差申请", "出差申请列表"],
      "permissionCode": "trip.request.create",
      "inputSchema": {},
      "outputSchema": {},
      "binding": { "route": "/app/trip-request/trips" }
    },
    {
      "key": "trip.request.approve",
      "type": "tool",
      "name": "通过出差申请",
      "description": "审批通过待我审批的出差申请并填写审批意见",
      "examples": ["通过一下这张出差申请"],
      "aliases": ["通过出差申请", "批准出差申请"],
      "permissionCode": "trip.request.approve",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": { "type": "string", "format": "uuid" },
          "approvalComment": { "type": "string", "maxLength": 500 }
        },
        "required": ["id"]
      },
      "outputSchema": {
        "type": "object",
        "properties": { "id": { "type": "string" }, "status": { "type": "string" } }
      },
      "binding": { "toolPath": "/app/trip-request/internal/tools/trip.request.approve" }
    }
  ]
}
```

| 字段 | 规则 |
|---|---|
| `capabilities[].key` | `^[a-z][a-z0-9.]{2,63}$`；manifest 内唯一；**租户内全局唯一，不与 `appKey` 字面绑定**（如 appKey `trip-request` 的能力 key 为 `trip.request.*`；与 C3 §1.2 一致）；`toolPath` 须包含该 key |
| `type` | `page` 或 `tool` |
| `name` / `description` | `name` 1–60；`description` 1–200，用于门户词法召回与 LLM 候选（**不含权限判断信息**） |
| `examples` | string[]，1–8 条，每条 1–100 字符；门户 golden set 与召回语料来源 |
| `aliases` | string[]，0–8 条；规范化 = trim + NFKC + 小写 + 压缩空白；**租户内已发布能力别名不得冲突**；同一 manifest 内不得重复 |
| `permissionCode` | 必填；`page` 可为用户有权访问该页面的最小权限码；`tool` 必须是执行动作所需权限码；必须 ∈ manifest `permissions` |
| `inputSchema` / `outputSchema` | 合法 JSON Schema（Ajv 2020-12 编译通过）；`page` 允许 `{}`；`tool.inputSchema` 必须 `type: "object"` |
| `binding` | `page`：`{ route }`，`route` 以 `/app/<key>/` 开头；`tool`：`{ toolPath }`，`toolPath` 以 `/app/<key>/internal/tools/<capabilityKey>` 结尾且与 `key` 一致 |
| 能力数量（出差样例） | 4 个 `page`（列表、待我审批 `trip.request.approve.list`、新建 `trip.request.create`、详情 `trip.request.detail`）+ 3 个 `tool`（`trip.request.approve` / `trip.request.reject` / `trip.request.cancel`）；`trip.request.create` 在 PRD 勘误后为 page（新建表单页），manifest 保持 page |

**别名冲突规则（部署切换时检测，D2 同事务）**：对本次 manifest 的每个 `aliases[]` 规范化后，若已存在于**其他应用**的已发布能力（`capability_aliases` 归属不同 `capability_id`）→ 该部署失败（`failed`，reason=`alias_conflict`，审计 `app.deploy.failed`），旧版继续服务。同一应用升级时自己旧的别名可继承/替换（先删本应用旧别名后插新别名，同事务）；应用下线时删除本应用别名行（释放别名，C8 §2.7），因此已下线能力不参与别名冲突检测。

**能力状态**：`draft → published → deprecated`；部署成功 → `published`；下线 → `deprecated`（门户不再匹配）。

## 3. 正 / 反样例清单（W2 转单测）

正样例：`examples/xingyu.app.json`、`examples/capability-manifest.json`。

| 反样例 | 期望错误码（validator / 部署） |
|---|---|
| `key` 大写或含 `_` | `validation_failed` |
| `templateVersion` 不在已安装镜像列表 | `validation_failed`（`templateVersion`） |
| `entry.web` 不在产物文件清单 | `validation_failed` |
| `migrations` 路径越界或命名不符 | `artifact_out_of_scope` |
| `permissions` 含规约外权限码 | `artifact_out_of_scope` |
| `capabilities[].permissionCode` ∉ `permissions` | `validation_failed` |
| `binding.toolPath` 与 `key` 不一致 | `validation_failed` |
| `inputSchema` 非法 JSON Schema | `validation_failed` |
| 别名与另一已发布应用冲突 | 部署 `failed`（`alias_conflict`） |
| 出现 `scripts`/`startCommand` 等禁止字段 | `artifact_out_of_scope` |
