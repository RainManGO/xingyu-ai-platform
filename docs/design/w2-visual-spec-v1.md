# W2 · 关键页面视觉稿与组件规格（第一版）

- owner：小乔；状态：**v1 落库版（PM 已确认 C3/C4）**；不 commit/push
- 依据：仓库 `docs/design/w1-25-interaction-v1.md`（已合并 main）、`docs/development.md §7`、`docs/architecture/contracts/wireframe-dsl.md`、`packages/ui/src/{components,PageRenderer}.tsx`、`apps/*/src/styles.css`（shadcn 黑白主题）、PRD v1.3、Logo A1 shadcn 黑白版
- 目标：与鲁班 `packages/ui` 对齐的视觉/组件规格（不新增依赖、不改实现代码），供 PM 确认后落库

---

## 0. 结论先行

1. **主题 token 已落地且一致**：两端 `styles.css` 用标准 shadcn zinc 变量（`:root` 亮 / `.dark` 暗），`packages/ui` 的 Button/Card/Badge/Alert/Skeleton/Table/EmptyState/NoAccess 已按 token 实现；本稿沿用，**不新增 token**。
2. **2 处契约↔实现偏差已定口径**（曹操/鲁班裁决，见 §8）：均为**实现偏离契约**，改实现、不改契约与样例。`primary` 是合法 DSL 主按钮值（渲染映射 Button `default`，不回退）；`confirm?: boolean` 为 true 时走 DSL `action-dialog`（含 commentRequired），不再弹原生 `window.confirm`。
3. **视觉方案以"克制的信息密度"为准**：shadcn 黑白、卡片分区、状态徽标保留文本（不靠颜色）、阶段条用「编号 + 文本 + 勾选」；空态/加载/失败/无权限复用 A1 星群做轻量图形（**不用彩色**、不做装饰动画）。
4. 本稿给到可直接落 CSS/Tailwind 的规格（间距/字号/圆角/宽度/焦点环），并用表格描述组件状态与 4 类页面 × 7 块。

---

## 1. 主题 tokens（沿用现有，附使用映射）

来源：`apps/web-dev/src/styles.css`、`apps/web-portal/src/styles.css`（两端一致）；`packages/ui/src/components.tsx` 已消费。

| token | 亮色（:root） | 暗色（.dark） | 用途 |
|---|---|---|---|
| `--background` / `--foreground` | 白 / `240 10% 3.9%` | `240 10% 3.9%` / 白 | 页面底 / 正文 |
| `--card` / `--card-foreground` | 白 / 墨 | 深 / 白 | 卡片、面板 |
| `--primary` / `--primary-foreground` | `240 5.9% 10%` / 白 | 白 / 墨 | 主按钮（默认选中态） |
| `--secondary` / `--secondary-foreground` | `240 4.8% 95.9%` / 墨 | `240 3.7% 15.9%` / 白 | 次按钮、徽标 neutral |
| `--muted` / `--muted-foreground` | `240 4.8% 95.9%` / `240 3.8% 46.1%` | `240 3.7% 15.9%` / `240 5% 64.9%` | 表头、辅助文字、Skeleton 底 |
| `--border` / `--input` | `240 5.9% 90%` | `240 3.7% 15.9%` | 边框、分隔线 |
| `--ring` | `240 5.9% 10%` | `240 4.9% 83.9%` | 焦点环（键盘可达） |
| `--destructive` / -foreground | `0 72% 51%` / 白 | `0 62.8% 30.6%` / 白 | 危险按钮、失败态 |

补充规格（不新增 token，用 Tailwind 尺度）：
- 圆角：卡片 `rounded-lg`（8–12px）、按钮/输入 `rounded-md`（6px）、徽标 `rounded-full`。
- 间距：卡片内 `p-6`（24px），卡片间 `gap-4`（16px），表单栅格 `gap-x-6 gap-y-3`。
- 字号：标题 `text-base font-semibold`、正文 `text-sm`、辅助 `text-xs text-muted-foreground`。
- 阴影：卡片 `shadow-sm`，弹窗用 shadcn Dialog 默认阴影；**不用彩色发光/渐变**。
- 焦点：所有可交互元素 `focus-visible:ring-2 ring-ring ring-offset-2`（组件已实现）。

---

## 2. `packages/ui` 组件风格规格（与现有实现对齐）

| 组件 | 现有实现 | 视觉规格（本稿） | 状态 |
|---|---|---|---|
| `Button` | cva variants: default/secondary/outline/ghost/danger/link；size default/sm/lg/icon | **DSL 语义值**：`primary` → Button `default`（黑底白字，实心主色），`default` → `outline`（次要），`danger` → `destructive`；PageRenderer 负责映射，不回退 | 默认 / hover / focus-visible / disabled（opacity-50, pointer-events-none）/ loading（按钮内 spinner + 文字，禁用重复提交） |
| `Card` | `rounded-lg border bg-card shadow-sm` + Header/Title/Content | 页面分区容器；标题 `text-base font-semibold`，内容 `p-6 pt-0` | 默认 / 加载（内部 Skeleton）/ 空 / 失败（内部 Alert） |
| `Badge` | tone: neutral/info/warning/success/danger；`rounded-full` | 状态徽标：**label 文本始终显示**，tone 仅背景/文字色，不靠颜色单独表意 | 默认 / 加载（Skeleton 圆形占位 `h-5 w-16`）/ 空值 `—` |
| `Alert` / `Notice` | tone + title + children，`role="status"` | 静态提示与失败反馈；`notice` 仅文本节点（DSL 约束），不解析 HTML | info / warning / danger / success |
| `Skeleton` | `animate-pulse bg-muted rounded-md` | 加载占位（见 §4 加载态表） | 仅加载态 |
| `Table` | thead `bg-muted/50 text-muted-foreground`；空态 `emptyText` 居中 | 表头灰底、行分隔 `border-t`；行操作列在最后；空态显示 `emptyText`（默认「暂无数据」） | 默认 / 加载（表头 + 3 行骨架）/ 空（emptyText）/ 失败（外层 Alert） |
| `EmptyState` | 虚线边框 + 标题 + 描述 | 无数据整页/区块空态；标题动词化（「还没有会话」），描述给下一步（「点新建开始」） | 首次空 / 筛选无结果（文案区分） |
| `NoAccess` | 全屏居中 + 标题 + 描述 + `backHref` 按钮 | 通用无权限空态；**不 404**；返回按钮按权限显示「返回门户」或「退出登录」 | 默认 |
| `PageRenderer` | 纯函数 `render(page, ctx)`；未知块/字段占位 | 见 §3 四页面 × 七块 | 预览 / 加载 / 空 / 失败 / 运行 |

---

## 3. 4 类页面 × 7 块视觉规格（PageRenderer）

### 3.1 块级规格

| 块 | 布局 | 视觉 | 空/加载/失败 |
|---|---|---|---|
| `fields` | `grid-cols-1`（默认）/ `grid-cols-2`（`columns:2`），`gap-x-6 gap-y-3` | label `text-xs text-muted-foreground` + 值 `text-sm`；必填 label 后 `*`；只读字段与普通值同态（不加输入框） | 加载：label + `Skeleton h-4 w-2/3`；空值：`—`；失败：外层 Alert |
| `table` | 表头 + 行 + 可选行操作列；分页 `pageSize` 默认 20 置于表格下方 | 表头 `bg-muted/50`；行 `border-t`；`emptyText` 居中；**money 金额列右对齐**（已拍板 C4） | 加载：表头 + 3 行骨架；空：`emptyText`；失败：外层 Alert |
| `status-badge` | 行内 `flex items-center gap-2`，title 可选 | Badge tone 按 `STATE_TONE`；label 文本常驻 | 加载：Skeleton 圆角；空值：`—` |
| `action-bar` | 行内 `flex flex-wrap gap-2`，主按钮在左 | DSL variant 映射：`primary`→实心主按钮、`default`→outline、`danger`→destructive；`confirm:true` 触发 DSL `action-dialog`（意见字段按 commentRequired），取消无副作用；取消按钮内置（ghost） | 三条件不满足 → **不渲染**（非置灰） |
| `comment-list` | 竖向列表，每条含作者 + 时间 + 文本 | 卡片内分隔线；空态「暂无审批意见」 | 加载：2 行骨架；空：文案 |
| `attachment-list` | 横向卡片/列表，文件名 + 大小 + 下载 | 文件图标用 A1 星群单色（16–20px）；`maxCount`/`accept` 仅约束上传，不展示为视觉噪音 | 加载：骨架；空：「暂无附件」 |
| `notice` | 卡片内顶部或底部整行 | `Alert tone`；纯文本 | — |

### 3.2 页面级规格

| 页面类型 | 必含块 | 布局顺序（建议） | 视觉要点 |
|---|---|---|---|
| `list` | `table` | notice（可选）→ action-bar（新建）→ table（含 status-badge 列/分页） | 主按钮右上；空态 `emptyText`；行操作「查看/查看并审批」 |
| `form` | `fields` | fields（columns 2）→ attachment-list → action-bar（提交） | 必填 `*`；提交按钮主按钮；取消 ghost |
| `detail` | `fields` + `status-badge` | status-badge（顶部）→ fields → attachment-list → comment-list → action-bar | 状态显著；危险操作（驳回/撤回）danger + 二次确认 |
| `action-dialog` | `fields` + `action-bar` | fields（意见）→ notice（warning）→ action-bar（确认 + 内置取消） | `commentRequired` 决定意见必填；确认单有效期提示（门户场景）；取消无副作用 |

---

## 4. 门户五态界面规格

命令框（⌘K）聚焦态：居中卡片 `max-w-2xl`，输入框 `h-11`，placeholder 示例话语；下方授权菜单（page → 链接；tool 仅展示）。

| 态 | 界面 | 视觉规格 | 反馈 |
|---|---|---|---|
| `navigate` | 命令框下方轻提示「已找到：XXX → 正在打开」 | `Alert tone=info`，自动跳转 | 目标不可达 → 维护页 `app_unavailable` |
| `confirm_action` | 居中 Dialog：标题「确认执行」+ 能力名 + 参数摘要（服务端生成）+ 意见字段（reject 必填/approve 可选）+ 有效期「5 分钟内有效」 | 主按钮「确认执行」+ ghost「取消」；摘要用 muted 小字；长摘要折叠 | 成功 toast + 关闭；失败 Alert danger（409/403/超时含义不同），失败不核销 |
| `clarify` | 命令框下方 2–3 个选项按钮（outline） | 选项 label 清晰；缺字段提示用 muted | 点选项回填/重路由，不自动执行 |
| `denied` | 命令框下方 `Alert tone=warning` + 授权菜单 | 通用文案「你没有权限使用该功能，可从下方菜单进入你有权的功能」；**不显示能力 key/name/route/params** | 菜单可用 |
| `fallback` | 命令框下方轻提示 + 授权菜单 | `degraded=true` 时补「智能匹配暂不可用，已切换到菜单」 | 菜单始终可用；不 500 |

状态补充：加载 = 命令框内 spinner +「正在理解…」（Esc 可取消）；空 = 命令框 + 菜单 + 3 条示例；429 = `Alert warning`「操作太快，请稍后再试」；execute 超时 = `Alert danger`「执行结果未确认，请到出差申请详情核对后再试」。

---

## 5. 会话详情 G1→G5 阶段条规格

- 位置：会话详情顶部，横向步骤条（5 步）；每步 = 编号圆点 + 阶段名 + 状态（已完成勾选 / 当前高亮 / 未开始灰）。
- 视觉：完成 = 实心圆 + 勾（primary 底）；当前 = 空心圆 + 加粗文字（border-primary）；未开始 = 灰圆 + muted 文字；连接线已完成段 primary、未完成段 border。
- 可点击：已完成阶段可点击查看历史版本（只读）；当前阶段不可点；未开始不可点。
- 状态→阶段映射（与架构 §8.1 状态机一致）：DRAFT→G1；SPEC_CONFIRMED→G2 生成前；PLAN_GENERATED→G2；PLAN_CONFIRMED→G3 前；CODE_GENERATED/CODE_REVIEWED→G3；TESTED→G4；TEST_CONFIRMED→G5；DEPLOYED 及之后全完成。
- 阶段内容区按 state 展示当前产物 + `allowedActions`（鲁班已确认单页分阶段，不做多 tab）。

---

## 6. `/dev/apps` 与 `/dev/admin/*` 只读页规格

- 统一布局：左侧导航（会话 / 应用 / 管理只读）+ 顶栏（页面标题 + 两端切换 + 铃铛）；内容区 `max-w-6xl`。
- 列表页：Card 包裹 Table + 顶部筛选（只读查询）+ 空态 EmptyState + 加载 Skeleton + 失败 Alert。
- `/dev/apps`：应用列表（名称/状态/当前部署版本/最近部署时间）；详情 = 部署历史 Table + 日志（只读 pre，等宽字体 + 滚动）+ 回滚/下线按钮（按权限显隐，danger + 二次确认）。
- `/dev/admin/*`：用户/角色/权限查看、能力列表、审计查询、会话列表、待确认待办（跳转 + 改派 API）、文件管理主入口（`/dev/admin/files`）；全部只读（无写操作入口，文件管理动作除外）。
- 管理页强调：**无编辑 UI**，筛选条件用 Select/Input，结果表格只读；无权限 → NoAccess。

---

## 7. 空态 / 加载 / 失败 / 无权限视觉方案（复用 A1 星群）

原则：A1 星群来自已定稿 Logo（shadcn 黑白），作为**轻量线稿**（16–24px）出现在空态/无权限插画位，不用彩色、不做动画；不改变 `packages/ui` 组件 API。**已拍板 C3：采用 A1 星群线稿作为正式状态图形。**

| 状态 | 图形 | 文案 | 布局 |
|---|---|---|---|
| 空（首次） | A1 星群线稿 48px（muted 色）+ EmptyState | 标题「还没有会话」+ 描述「点新建开始」+ 主按钮 | 居中，虚线框 |
| 空（筛选无结果） | 同上 32px | 标题「没有匹配的记录」+ 描述「换个筛选条件试试」 | 居中 |
| 加载 | 无图形（Skeleton 即可） | 无文案（aria-busy） | 按块骨架 |
| 失败 | A1 星群线稿 24px（左侧）+ Alert danger | 「发生了什么 + 怎么办」（如「无权限查看」/「应用暂不可用」） | Alert 内左图标右文本 |
| 无权限 | A1 星群线稿 64px（muted）+ NoAccess | 通用文案 + 返回按钮 | 全屏居中 |
| 预览态（F18） | 无图形 | 字段 `—`、表头 + emptyText | 不渲染假数据 |

可访问性：图形 `aria-hidden="true"`（纯装饰），状态含义由文本承担；对比度用现有 token；键盘可达、焦点可见；不依赖颜色单一表意。

---

## 8. 对 `wireframe-trip.json` 的审阅（偏差已裁定，实现侧修正）

审阅对象：`docs/architecture/contracts/examples/wireframe-trip.json`（5 页，与契约及实现比对）。

**2 处偏差，曹操/鲁班已裁定：均为实现偏离契约，改实现、不改契约与样例。**

1. **`variant: "primary"`**（样例 5 处，合法）：契约 `wireframe-dsl.md §2` 的 `ActionRef.variant` 是 DSL 语义 `primary | default | danger`。`PageRenderer` 把 DSL 值直接透传给 shadcn Button 才导致回退。
   - 口径：`primary` = 实心主按钮（视觉不变）；实现侧 `ActionRef.variant` 改 `primary | default | danger`，渲染映射 `primary→Button default`、`default→outline`、`danger→destructive`，**不回退**。
2. **`confirm: true`**（样例 3 处，合法）：契约 `confirm?: boolean`，语义 = 先弹 DSL `action-dialog`（含 commentRequired 意见字段），不是原生确认框。
   - 口径：实现侧 `ActionRef.confirm` 改 `boolean`，`confirm === true` 走 `action-dialog`（reject 意见必填 / approve 可选，取消无副作用）；删除 `window.confirm(...)` 原生路径（现状 `window.confirm(true)` 弹「true」且绕过意见字段，属实现 bug）。P1 不做字符串文案（P1.5 如需再加 `confirmText?: string`，走变更记录）。

**样例其他检查（通过）**：5 页齐全（含 `trip-approve-list`）；`trip.request.approve.list` 能力已在 manifest/spec；`commentRequired`（reject=true/approve=false）与 dialog `approvalComment` required 一致；action-dialog 含 `action-bar` 提交声明；撤回能力 key 统一 `trip.request.cancel`；`trip.request.list` 的 `permissionCode` 沿用 create（Q11 口径）。

**处理**：鲁班已发 W2 worker（dispatch `ctx_ca3b5e6c92ff`）修正实现并补测试；视觉稿按上述契约口径出稿即可。我不改契约、样例与实现文件（只出稿）。

---

## 9. 裁定记录

**已裁定（无需再确认）**：
- C1 `variant "primary"`：合法 DSL 值，实现侧映射 `primary→Button default`，视觉稿主按钮不变（鲁班 worker 修正中）。
- C2 `confirm: boolean`：true 走 DSL action-dialog、删原生 window.confirm（鲁班 worker 修正中）。
- C3 **通过**：空态/无权限采用 A1 星群线稿作为正式状态图形（仅线稿、无彩色无动画，不新增组件 API）。
- C4 **通过**：表格 money 金额列右对齐。

**事实 vs 假设**：事实 = 主题 token、组件实现、契约内容、样例内容、C1–C4 裁定（均来自仓库/PM 与 owner 消息）；假设 = 阶段条视觉细节（设计建议，待走查验证）。

---

## 10. 交付物

- 本稿落库：`docs/design/w2-visual-spec-v1.md`（v1，PM 已确认 C3/C4 后落库）。
- 配套：静态视觉预览 `preview.html`（草稿目录，shadcn 黑白风格示意）；§8 偏差已由曹操/鲁班裁定为「改实现不改契约/样例」。
- 不 commit/push。
