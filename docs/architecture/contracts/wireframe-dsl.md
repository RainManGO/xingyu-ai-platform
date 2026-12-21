# W1-04 · 线框 DSL 定稿（4 类固定页面 + 块/组件白名单）

- owner：小乔 + 鲁班 + 曹操（W1-10 三方确认）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**（2026-12-20 会前评审意见已并入：鲁班 4 P0 + 2 P1；小乔 2 阻断 + 6 建议 / 大乔 2 阻断 + PM 口径）
- 落点：`docs/architecture/contracts/wireframe-dsl.md`；Zod：`packages/generator-core/src/schema.ts`；渲染器：`packages/ui` 的 `PageRenderer`（从 `apps/web` 移入，ADR-11；只读；供 web-portal 应用页壳与模板共用）
- 正样例：`examples/wireframe-trip.json`（出差申请单：3 页 + 待审批 list + action-dialog）；配套 Spec 样例：`examples/module-spec-trip.json`

## 1. 顶层结构

```jsonc
{
  "schemaVersion": 1,
  "pages": [ /* WireframePage[]；1–20 页 */ ]
}
```

```ts
type WireframePage = {
  key: string;                  // ^[a-z][a-z0-9-]{1,40}$，spec 内唯一
  type: "list" | "form" | "detail" | "action-dialog";
  title: string;                // 1–60 字符
  capabilityKey?: string;       // 可选，关联能力（必须在 capability-manifest）
  route?: string;               // 仅展示/跳转用，如 /app/trip-request/trips
  blocks: Block[];              // 1–12 块（上限 12 保持；P2 观察项）
};
```

## 2. 块白名单（Block，全部只读声明式，无脚本）

| 块 `type` | 允许页面类型 | 字段 | 规则 |
|---|---|---|---|
| `fields` | form / detail / action-dialog | `{ type, title?, fields: FieldRef[]（1–50，**非空 .min(1)**）, columns?: 1\|2 }` | 空 `fields` 直接 `validation_failed`（避免空表单/退化确认框）；`FieldRef` 严格投影自 spec `FieldDef`：`{ field, label?, required?, readonly?, placeholder? }` **仅此 5 键（禁止多余键）**；`field` 必须 ∈ spec `fields[].key`（系统字段白名单 `id/status/version/createdAt/updatedAt` 允许引用但不可作为可编辑输入）；`label`/`required` 省略时**继承 spec FieldDef**；**枚举 options 与控件类型由渲染器按 spec FieldDef 取，不在 DSL 重复** |
| `table` | list | `{ type, title?, columns: Column[]（1–20）, rowActions?: ActionRef[], emptyText?: string, pagination?: { pageSize: number } }` | `Column = { field, label?, format? }`；`format` 默认按 spec FieldDef.type 推导，显式值见 §2.1；`pagination.pageSize` 1–100 **默认 20**（与 C7 游标分页一致）；`rowActions` 的 `view` 走内置动作（见 §2.2） |
| `status-badge` | list / detail | `{ type, title?, field: string, states?: [{ value, label?, tone?: "neutral"\|"info"\|"success"\|"warning"\|"danger" }] }` | `field` 必须 `=== spec.stateMachine.field`；`states` 可省略（省略时取 spec `stateMachine.states` 与统一映射 `STATE_TONE`：`PENDING→warning`、`APPROVED→success`、`REJECTED→danger`、`WITHDRAWN→neutral`、其他→`neutral`）；**若填写 `states`，其 `value` 集合必须严格等于 spec `stateMachine.states`（不能新增/删除/重排），`label`/`tone` 允许 DSL 覆写**；渲染器 cross-check 不一致 → **`validation_failed`**（生成期与渲染期双查） |
| `action-bar` | list / detail / form / action-dialog | `{ type, title?, actions: ActionRef[]（1–12） }` | `ActionRef = { action: string, label: string, capabilityKey?: string, variant?: "primary"\|"default"\|"danger", confirm?: boolean }`；`action` ∈ spec `stateMachine.transitions[].action` 或内置动作白名单 `{ create, view, cancel }`（`view` 仅用于 `rowActions`/导航，不参与状态机校验；见 §2.2）；`capabilityKey` 若填写必须 ∈ `capabilities[].key`（不要求 `action === capabilityKey` 字符串相等）；**渲染三条件见 §4**；`tone` 类属性仅视觉、**label 必须保留**（如 status-badge 的 label 始终文本呈现，不靠颜色单独表意） |
| `comment-list` | detail | `{ type, title?, field: string }` | `field` 必须 ∈ spec `fields[].key`（如 `approvalComment`）；只读，来源事件表 |
| `attachment-list` | detail / form / action-dialog | `{ type, title?, field: string, maxCount?: number, accept?: string[] }` | `field` 必须是 `FieldDef.type = fileRef` 的字段；`maxCount` 默认 5，≤5（D6 ①）且 ≤ spec `fileOptions.maxCount`（若定义）；`accept` 默认白名单 jpg/png/webp/pdf |
| `notice` | 任意 | `{ type, tone: "info"\|"warning"\|"danger"\|"success", text: string }` | **只允许纯文本**（渲染为文本节点，**不解析 HTML/脚本**；`text` 含 HTML 标签 / 脚本 / 事件属性 → **生成期拒绝 `validation_failed`**）；`tone` 仅视觉强调、文本必须保留 |

**禁止**：`html`、`script`、`iframe`、自定义组件、表达式 / 模板字符串求值、内联样式字符串、外链资源、事件绑定函数（如 `onClick`）。任何未知块类型 / 未知字段 / 非法格式 → schema 校验拒绝（`validation_failed`）。

### 2.1 `Column.format` ↔ `FieldDef.type` 映射表（小乔建议 ④）

| `format` | 允许的 `FieldDef.type` | 渲染 |
|---|---|---|
| `text` | `string`、`text`、`enum` | 纯文本（enum 取 spec options 的 label） |
| `date` | `date` | YYYY-MM-DD |
| `datetime` | `datetime` | ISO 本地化显示 |
| `money` | `money`、`integer` | 千分位/两位小数（money）；整数（integer） |
| `integer` | `integer` | 整数 |
| `user` | `userRef` | 用户显示名（`user_directory`） |
| `file` | `fileRef` | 文件名 / 附件数 |
| `status` | 仅 `spec.stateMachine.field`（且该 FieldDef.type=`enum`，options 值集合 = `stateMachine.states`） | 统一状态映射（同 status-badge） |

未知字段 / 不匹配的 format → 渲染 placeholder（`—`）+ **生成期 `validation_failed`**。

### 2.2 内置动作白名单与动作校验

| `action` | 来源 | 含义 / 校验 |
|---|---|---|
| `create` | 内置 | 新建 → 打开 form 页面（页面 `capabilityKey` 指向新建能力） |
| `view` | 内置（仅 `rowActions`/导航） | 查看 → 打开 detail 页面并带记录 id（`capabilityKey` 指向 detail 能力）；**不参与状态机校验** |
| `cancel` | 内置（亦可出现在 transitions） | 撤回 → 打开 action-dialog/提交；**校验顺序：`cancel` 在 spec `stateMachine.transitions` 中则按 transition 校验 `permission` / `ownerOnly`（§4 三条件）；不在 transitions 时才按内置动作处理（不要求状态机条件）** |
| 状态机转移动作（如 `approve`、`reject`、`cancel`） | spec `stateMachine.transitions[].action` | 提交动作；`action-dialog` 提交的 `action` 必须存在于 transitions；对话框 `capabilityKey` 对应能力（manifest）的 `permissionCode` 必须 **=== 该 transition 的 `permission`**（一致）；`confirm: true` 的动作先弹 `action-dialog` |

> 命名说明（大乔口径）：状态机转移动作名 `cancel` 与能力 key `trip.request.cancel` **允许不同名**（`action` 是状态机动作名，`capabilityKey` 是能力标识，经 `capabilityKey` 关联）；撤回能力 key 已统一为 `trip.request.cancel`（原 `trip.request.withdraw` 作废）。

## 3. 页面类型约束与校验规则（固定 4 类；小乔 + 鲁班对齐版，已写入本契约）

### 3.0 校验规则（Zod + 生成期 / 渲染期 cross-check，全部 `validation_failed`）

1. **非空**：`pages` 1–20；`blocks` 数组 `.min(1)` 且 ≤12；`fields` 块 `fields` `.min(1)` 且 ≤50；`action-bar.actions` `.min(1)` 且 ≤12；`table.columns` `.min(1)` 且 ≤20。
2. **FieldRef 投影**：仅允许 `{ field, label?, required?, readonly?, placeholder? }` 5 键；`field` 必须是 `spec.fields[].key`（系统字段白名单 `id/status/version/createdAt/updatedAt` 可引用、不可作为可编辑输入）；`label`/`required` 省略时继承 spec；不允许 spec 外字段。
3. **`status-badge`**：`field === spec.stateMachine.field`；`states` 可省略（用 spec states + 统一 `STATE_TONE`）；若填写，`value` 集合必须严格等于 `spec.stateMachine.states`（不可新增/删除），`label`/`tone` 允许覆盖；渲染器 cross-check 不一致 → `validation_failed`。
4. **`table.format: "status"`**：仅允许 `field === spec.stateMachine.field`，状态映射同 `status-badge`；其它 format 按 §2.1 映射表校验。
5. **`action-bar`**：`action` 校验 `spec.stateMachine.transitions[].action`（内置动作白名单 `{ create, view, cancel }` 除外；`view` 仅用于 `rowActions`/导航，不参与状态机校验）；`cancel` 在 transitions 中则按 transition 校验 `permission` / `ownerOnly`，不在 transitions 时才按内置动作处理；`capabilityKey` 若填必须存在于 `capabilities[].key`；**不做 `action === capabilityKey` 字符串相等校验**。
6. **`action-dialog`**：提交按钮用必含的 `action-bar`（见 §3.1）；提交 `action` 必须存在于 `spec.stateMachine.transitions[].action`，**提交动作的 `capabilityKey` 必填**，且提交 `capabilityKey` 对应能力的 `permissionCode` 必须等于该 transition 的 `permission`；`commentRequired` 从 C3 `stateMachine` 取（reject=true、approve=false；DSL 与 manifest 不自行维护）：`commentRequired: true` 的 transition 须在对话框 `fields` 中带 `commentField` 且 `required: true`。
7. **能力 key**：撤回能力统一 `trip.request.cancel`（`trip.request.withdraw` 作废；manifest / W1-04 / C3 / C2 引用一致）；`capabilityKey`（能力标识）与状态机动作名 `cancel` 允许不同名，经 `capabilityKey` 关联。
8. **`notice` 纯文本**：`text` 必须纯文本；含 `<script>`、HTML 标签或事件属性 → 生成期拒绝 `validation_failed`；渲染器以文本节点输出，不解析 HTML/脚本。

### 3.1 页面类型约束（固定 4 类）

| type | 必含块 | 可选块 | 说明 |
|---|---|---|---|
| `list` | `table` | `status-badge`、`action-bar`、`notice` | 列表页（我的出差申请 / 待我审批）；分页、空态、加载态见 §3.1 |
| `form` | `fields` | `action-bar`、`attachment-list`、`notice` | 新建 / 编辑表单 |
| `detail` | `fields`、`status-badge` | `action-bar`、`comment-list`、`attachment-list`、`notice` | 详情页 |
| `action-dialog` | `fields`（≥1）、`action-bar`（**确认按钮声明，见下**） | `notice` | 动作确认弹窗（通过/驳回填意见） |

**`action-dialog` 按钮声明**（小乔阻断项 ②）：对话框 `blocks` 必须含 `action-bar`，其中 `actions` 非空、至少 1 个提交动作（如 `{ "action": "approve", "label": "通过", "variant": "primary", "capabilityKey": "trip.request.approve" }`）；取消按钮由渲染器内置（label「取消」，不占用 `actions`）；校验：提交 `action` ∈ spec `stateMachine.transitions[].action`，**提交动作的 `capabilityKey` 必填**（否则 §3.0-6 的 `permissionCode` 校验无对象），且 `capabilityKey` 对应能力的 `permissionCode` 与 transition `permission` 一致；`commentRequired: true` 的 transition 在对话框 `fields` 中必须有对应 `commentField`（如 `approvalComment`）且 `required: true`。

### 3.2 列表态与预览/运行态分界（小乔阻断项 ①；渲染器约定，非 DSL 块）

- **预览态 vs 运行态分界**：`ctx.data` 缺省（F18 方案页只读预览）→ 表单域渲染渲染器内建 `Skeleton` / 空值占位，`table` 渲染表头 + `emptyText`，`status-badge` 渲染 `—`，**不渲染空白或假数据**；`ctx.data` 存在（真实应用运行态）→ 渲染真实数据、分页与错误态。空值 `fields` 渲染 `—`（**不拿字段名当值**）。
- **加载态**：`ctx.loading === true` → 渲染器内建 Skeleton（`table`：表头 + 3 行骨架；`fields`：label + 骨架值；`status-badge`：中性骨架），**不是 DSL 块**。
- **空态**：`table.emptyText`（默认「暂无数据」）。
- **失败态**：`ctx.error = { code, message }` → 渲染器映射为 `notice(tone="danger")`，文案取 C7 错误码中文提示（如 `forbidden`→「无权限查看」、`not_found`→「不存在或无权访问」、`app_unavailable`→「应用暂不可用」）；不渲染假数据、不显示内部错误细节。
- **分页**：`table.pagination.pageSize` 默认 20，服务端游标分页（C7 `{ items, nextCursor }`）；「加载更多 / 上一页」由渲染器触发。

## 4. 渲染器约定（鲁班实现，只读）

- 渲染组件只用 shadcn/ui 白名单：`Table`、`Form/Input/Select/Textarea/DatePicker`、`Badge`、`Button`、`Card`、`Alert`、`Separator`、`Skeleton`、`Avatar`。
- **纯函数渲染** `render(page: WireframePage, ctx: { data?, actions?, state?, permissions?, loading?: boolean, error?: { code: string; message: string } })`；不接受任意组件 / HTML；无 `dangerouslySetInnerHTML`；`notice` 只以文本节点渲染。
- **`action-bar` 渲染三条件（全部满足才渲染，否则不渲染——不是禁用置灰）**：(a) 当前 `status` ∈ 该 `action` 对应 transition 的 `from`（内置 `create` / `view` 不要求状态机条件；`cancel` 若在 transitions 中按 transition 校验 `from` / `permission` / `ownerOnly`，不在 transitions 时才按内置动作处理）；(b) 当前用户权限 ⊇ 能力 `permissionCode`（`capabilityKey` 对应 manifest 能力；无 `capabilityKey` 的内置动作按页面能力权限）；(c) `ownerOnly: true` 的转移还要求 `createdBy === 当前用户`。
- 控件按 spec `FieldDef.type` 选择（string→Input、text→Textarea、date→DatePicker、datetime→DateTimePicker、money/integer→数字 Input、boolean→Switch、enum→Select（options 取自 spec）、userRef→用户选择、departmentRef→部门选择、fileRef→附件块）；`FieldRef` 不携带 options/控件类型。
- **无数据只读预览（F18 方案页，`ctx.data` 缺省）**：不渲染空白或假数据——表单域渲染 Skeleton / 空值占位；`table` 渲染表头 + `emptyText`；`status-badge` 渲染 `—` 占位；`comment-list`/`attachment-list` 显示空态文案；`loading: true` 时渲染 Skeleton；`error` 时渲染统一 `notice tone=danger`。有 `ctx.data` 时进入运行态渲染（模板页面注入 `actions`/`permissions`/当前 `state`）。
- 线框在 F18 方案页与 P1-M 中**只读展示**；`action-dialog` 在 F18 仅预览（可看字段与按钮），真实交互由模板页面承担（模板页面使用同一套 `PageRenderer` 渲染 + 注入 `actions`）。
- 未知字段 / 未知块 → 渲染占位 `notice`（不崩溃），但生成期 validator 已拦截（`validation_failed`）。

## 5. 出差申请单样例页（`examples/wireframe-trip.json`，与 `examples/module-spec-trip.json` 对齐）

1. `list`：`trip-list` — 我的出差申请（表：title/目的地/日期/预计费用/状态；分页 pageSize 20；行操作：view；action-bar：create）。
2. `list`：`trip-approve-list` — 待我审批（审批人主入口（PM 决定新增）；capability `trip.request.approve.list`，permissionCode `trip.request.approve`，dataScope 本部门/被指派待审批，列同申请列表（状态列 `format: "status"`）+ 行操作 view 进详情；空态「暂无待审批的出差申请」）。
3. `form`：`trip-create` — 新建出差申请（fields：title、destination、startDate、endDate、estimatedCost、reason；attachment-list：attachments maxCount 5；action-bar：create）。
4. `detail`：`trip-detail` — 出差申请详情（status-badge field=status；fields；comment-list approvalComment；attachment-list；action-bar：approve/reject/cancel（cancel 的 capabilityKey = `trip.request.cancel`））。
5. `action-dialog`：`trip-approve-dialog` — 通过出差申请（fields：approvalComment 可选；action-bar：approve「通过」；notice 警告）。

> 驳回对话框（`trip-reject-dialog`）由生成器按 `trip-approve-dialog` 同构生成，`approvalComment` 标 `required: true`（C3 `commentRequired: true`），不单独列入样例以免重复。

## 6. 正 / 反样例清单（W2 转单测）

正样例：`examples/wireframe-trip.json`（5 页）、`examples/module-spec-trip.json`。

| 反样例 | 期望错误码（生成期 validator） |
|---|---|
| 未知块 `type: "html"` / `script` 等 | `validation_failed` |
| `action-dialog` 的 `fields` 为空或缺失 | `validation_failed` |
| 任意 `fields` 块 `fields: []`（空数组） | `validation_failed` |
| `table.columns[].field` 不在 spec `fields[].key` | `validation_failed` |
| `fields[].field` / `comment-list.field` 不在 spec `fields[].key` | `validation_failed` |
| `status-badge.field` ≠ spec `stateMachine.field`，或 spec states 中含未定义值 | `validation_failed` |
| `table.columns[].format: "status"` 但 field ≠ `stateMachine.field` | `validation_failed` |
| `action-bar.actions[].action` 不在 transitions 也不在内置白名单 `{create, view}` | `validation_failed` |
| `action-dialog` 提交动作的 `capabilityKey` 的 `permissionCode` ≠ transition `permission` | `validation_failed` |
| `FieldRef` 出现 5 键之外的键（如 `options`、`type`） | `validation_failed` |
| `attachment-list.field` 对应 FieldDef.type ≠ `fileRef` | `validation_failed` |
| `pages.length` 为 0 或 >20；单页 blocks 为 0 或 >12 | `validation_failed` |
