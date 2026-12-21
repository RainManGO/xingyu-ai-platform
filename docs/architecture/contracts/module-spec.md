# C3 · ModuleSpec 与 content_hash（W1-03）

- owner：曹操（小乔、大乔、后羿 review；W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**
- 落点：`docs/architecture/contracts/module-spec.md`、`design-plan.md`、`permissions-roles.md`；Zod：`packages/generator-core/src/schema.ts`；hash 工具：`packages/generator-core/src/hash.ts`
- 本文为 C3 拆分文件之一（原 C3 一体稿）：§1 ModuleSpec、§4 content_hash 规则与测试向量、§5 哈希绑定与冻结语义在 [module-spec.md](module-spec.md)；§2 DesignPlan 在 [design-plan.md](design-plan.md)；§3 权限码与角色种子在 [permissions-roles.md](permissions-roles.md)。章节号沿用原 C3，跨文档引用（C3 §x）不变。
- 线框 DSL 单独见 [wireframe-dsl.md](wireframe-dsl.md)

## 1. ModuleSpec（模块规约）

```jsonc
{
  "schemaVersion": 1,
  "module": { "key": "trip-request", "name": "出差申请", "appKey": "trip-request" },
  "fields": [ /* FieldDef[]，见 §1.1 */ ],
  "permissions": [ /* 权限码 + 中文名 + 说明，见 §3 */ ],
  "stateMachine": {
    "field": "status",
    "initial": "PENDING",
    "states": ["PENDING", "APPROVED", "REJECTED", "WITHDRAWN"],
    "transitions": [
      { "action": "approve", "from": ["PENDING"], "to": "APPROVED", "permission": "trip.request.approve", "commentField": "approvalComment", "commentRequired": false },
      { "action": "reject",  "from": ["PENDING"], "to": "REJECTED",  "permission": "trip.request.reject",  "commentField": "approvalComment", "commentRequired": true },
      { "action": "cancel",  "from": ["PENDING"], "to": "WITHDRAWN", "permission": "trip.request.cancel",  "commentRequired": false, "ownerOnly": true }
    ]
  },
  "pages": [ /* 页面清单：{ key, type, title, capabilityKey } */ ],
  "capabilities": [ /* 与 capability-manifest 对齐的能力声明 */ ]
}
```

### 1.1 FieldDef

| 字段 | 类型 | 规则 |
|---|---|---|
| `key` | string | `^[a-z][a-zA-Z0-9_]{1,40}$`（**放宽为允许 camelCase**，2026-12-20 会前评审大乔/PM 定；如 `startDate`）；spec 内唯一 |
| `label` | string | 1–40 字符 |
| `type` | enum | `string \| text \| date \| datetime \| money \| integer \| boolean \| enum \| userRef \| departmentRef \| fileRef` |
| `required` | boolean | — |
| `maxLength` | number? | 仅 `string`/`text`；string 默认 200，text 默认 2000，上限 5000 |
| `min` / `max` | number? | 仅 `money`/`integer` |
| `options` | `{ value, label }[]?` | 仅 `enum`，必填，1–50 项；`stateMachine.field` 对应字段的 options 值集合必须等于 `stateMachine.states` |
| `fileOptions` | `{ multiple?: boolean, maxCount?: number }?` | 仅 `fileRef`；**独立字段，不复用 `options`**（2026-12-20 后羿评审修正）；`maxCount` 1–5，默认 5（D6 ①） |
| `default` | unknown? | 必须通过类型校验 |
| `readonly` | boolean? | 默认 false（如 `status` 系统字段） |
| `system` | boolean? | true 表示平台/模板自动维护，**系统字段白名单固定：`id`、`status`、`version`、`createdAt`、`updatedAt`**（与 C8 `trip_requests` 列 `id/status/version/created_at/updated_at` 对齐）；`system:true` 字段不允许生成表单输入（线框 `fields` 可引用但不可作为可编辑输入） |

**约束**：`userId`/`departmentId` 类字段由 `userRef`/`departmentRef` 生成；附件字段为 `fileRef`（`multiple`/`maxCount` 见独立 `fileOptions`：`{ multiple: true, maxCount: 5 }`）。**P1 固定 1 个主实体 + 可选 1 个事件表（`<module>_events`，由模板自动生成）**，不支持多实体关联（P2）。

**命名映射（2026-12-20 后羿/DTO 结论）**：ModuleSpec / API DTO / 线框渲染器统一使用 camelCase（如 `startDate`、`estimatedCost`）；DB 列用 snake_case（`start_date`、`estimated_cost`）；**转换收敛在应用 Prisma `@map` 层**（`@map("start_date")`），网关透明不改写请求/响应 body，渲染器只认 camelCase；`@xingyu/app-sdk` 只提供类型与可选辅助函数（`camelToSnake`/`snakeToCamel`），模板必用 `@map`（与 C2 §4 对齐）。

### 1.2 校验规则（Zod 之外）

- `stateMachine.transitions[].from` 必须是 `states` 子集；`to` ∈ `states`；`initial` ∈ `states`；每个 `permission` ∈ `permissions[].code`。
- `stateMachine.transitions[].commentField`（可选）必须是 spec `fields[].key`；`commentRequired?: boolean`（默认 false）为 true 时 API/DTO 校验与模板页面强制该字段非空（**reject=true、approve=false**，与 `approvalComment` placeholder「可选」一致）。
- `ownerOnly: true` 的转移只允许记录创建人本人操作（用 `createdBy`/`created_by` 字段判断，模板生成的 SQL 策略与业务校验都要覆盖）。
- **`stateMachine.field` 必须是 `type: "enum"` 的 FieldDef，且其 `options[].value` 集合必须严格等于 `stateMachine.states`**（生成期校验，否则 `validation_failed`）。
- `pages[].capabilityKey` ∈ `capabilities[].key`；能力 key 不与 `appKey` 字面绑定（如 appKey `trip-request` 的能力为 `trip.request.*`），租户内全局唯一。出差样例能力共 4 page + 3 tool，`trip.request.create` 为 page（PRD 勘误由大乔同步）。
- spec 冻结（`confirmed/frozen`）后 `content_hash` 不再变化；修改只能生成新版本（新 `module_specs` 行）。
- **完整 fixture**：`examples/module-spec-trip.json`（出差申请单 ModuleSpec，与 `examples/wireframe-trip.json`、`examples/capability-manifest.json` 对齐，供 F18 生成与 W2 单测使用）。

## 4. content_hash 规则与测试向量（W2 单测固定）

### 4.1 JSON 产物（ModuleSpec / DesignPlan / TestReport summary）

```
canonicalJson(obj) = 递归按键名 UTF-8 字典序排序；无多余空白（分隔符 "," 和 ":"）；字符串按 JSON 标准转义；数组保持原序
content_hash = sha256_hex(UTF-8(canonicalJson(obj)))
```

**测试向量 1**：`{"b":[true,null,"x"],"a":1,"c":{"z":"你好","k":2}}`
→ canonical `{"a":1,"b":[true,null,"x"],"c":{"k":2,"z":"你好"}}`
→ `sha256 = 0a7fad003d82f413bb7cbf9d1ef7b0f6479f4725084a2700dcab826f47afe9db`

### 4.2 代码产物（CodeVersion / templateVersion）

```
file_hash = sha256_hex(file bytes)
line_i    = "<path>" + "\0" + file_hash          // path 为相对路径，"/" 分隔，按 UTF-8 字节字典序排序（等价 JS 字符串排序）
code_hash = sha256_hex( join("\n", sorted lines) )
```

**测试向量 2**：
| path | content | sha256 |
|---|---|---|
| `README.md` | `hello\n` | `5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03` |
| `src/index.ts` | `export const x = 1;\n` | `b40dedde60828bf61d1fadbfc3bb7ea2e0421e9511d22f1b5fb44ae5ba07dbb3` |

→ `code_hash = 6ec052704b3ac850d50a9f4b32b989e3da9e189363880fe008dd4fd9ee2a756d`

**templateVersion**（C5）：对 `templates/app-base/**` + `packages/app-sdk/**` 文件清单按 4.2 规则取 `code_hash` 前 12 hex，拼 `<package semver>+sha256.<12hex>`。
固定 fixture（2 文件、semver `0.1.0`）：
| path | content |
|---|---|
| `packages/app-sdk/src/index.ts` | `export {};\n` |
| `templates/app-base/package.json` | `{"name":"app-base"}\n` |
→ `0.1.0+sha256.a4d54d27d0f1`

### 4.3 diff_hash

```
diff_text = unified diff（-U0 或 -U3 统一由服务端生成，去 \r）
diff_hash = sha256_hex(diff_text)
```

**测试向量 3**：
```
--- a/src/index.ts
+++ b/src/index.ts
@@ -1 +1 @@
-export const x = 1;
+export const x = 2;
```
（每行以 `\n` 结尾）→ `97c67266269f12edb9e9808adac49222a37e226a8cf016f1a5b89d3a6f394c94`

## 5. 哈希绑定与冻结语义（实现必读）

- `module_specs.content_hash` = 对 spec 的 `content`（不含 hash 字段本身）用 4.1 计算。
- `design_plans.content_hash` 同；`code_versions.content_hash` 用 4.2 对 `code_version_files` 计算。
- `dev_confirmations` 记录 `content_hash`；护栏校验时**重算**并与确认记录比对，不一致 → 409 `stale_report` / `hash_mismatch`。
- 冻结产物不可变（`artifact_immutable`）：`confirmed` 的 spec/plan 与 `generated/review_approved` 的 CodeVersion 文件不可改；修改走新版本。
