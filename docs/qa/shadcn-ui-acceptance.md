# shadcn/ui 迁移浏览器验收记录（PR #173 / PR #174 复验）

- 作者：测试工程师盾山（QA）；日期：2026-12-22
- 依据：`docs/design/shadcn-migration-acceptance-checklist.md`（40 项，§1–§8）、PM 交接的 PR #173 验收项与 PR #174 复验项（暗色修复 + 开发端 sidebar-07 inset 侧栏）
- 范围：本地演示栈 `http://localhost:8080`（`/dev`、`/portal`、`/login`，`/api` 反向代理 `127.0.0.1:3000`）；仅本地演示栈，未接触线上环境
- 约束：**未改产品代码、未 commit/push、未启动/重启本地栈进程**；测试脚本使用独立 headless Chrome 与临时 user-data-dir（用完已清理）；随机生成的 `apiKey` 与 demo 密码未写入本文件、报告或日志；临时模型配置已通过界面删除，临时会话留在本地演示库（非生产）
- 被测构建（最终复验时运行中的本地栈）：
  - web-dev：`index-y-CSMvlb.js` + `index-6A2fplST.css`
  - portal：`index-Cr9ZpW30.js` + `index-BJOseKk-.css`
  - 说明：验收过程中本地栈随 PR #174 与后续焦点修复被 PM/鲁班重建过；暗色与侧栏复验使用 PR #174 后构建（dev `index-D-y3CQk2.js` / `index-6A2fplST.css`，portal `index-DLaqEHRK.js` / `index-BJOseKk-.css`），两者已分别在对应构建与最终构建上复跑通过；最终结论与所有最终报告使用上列重建构建。本机未做远端 `git fetch`，构建哈希以静态服务实际返回为准。

## 1. §8 结论

- **结论：通过（带 4 项轻微遗留，无阻断/严重项；主路径与 PR #174 复验全部通过）**
- **清单 40 项判定：通过 36 / 40；不通过 4 项（均为轻微遗留：Button loading 无 spinner、Input/Textarea 缺 `aria-required`/label htmlFor、Select 空选项无提示、Alert 错误态 `role=status`）**
- **阻断项：0**
- **严重项：0（剩余）**；验收过程中发现并已修复复验 2 项严重项：① 暗色主题 tokens 未进入生产构建（PR #174 修复，已复验通过）；② 受控 Dialog/AlertDialog 关闭后焦点未归还触发元素（鲁班修复后重建本地栈，已复验 4 项通过）
- 自动化浏览器断言合计：**main 80/85（5 项失败均为上述已知轻微遗留） + sidebar/暗色 23/23 + 组件 harness 20/20 = 123/128 PASS**
  - main：`/tmp/xingyu-shadcn-acceptance.log`；报告 `.../acceptance/shadcn-acceptance-report.json`
  - sidebar/暗色：`/tmp/xingyu-sidebar-acceptance.log`；报告 `.../acceptance/shadcn-sidebar-report.json`
  - 组件 harness：`/tmp/shadcn-harness-test.log`；报告 `.../acceptance/shadcn-harness-report.json`

## 2. 复验方式（§8）

- **亮/暗各一遍**：亮色与 `html.dark` 下分别检查 `/dev`、`/dev/settings`、`/portal` 的 body/Sidebar/Card/Table/Button/AlertDialog/Dialog/Select 浮层/Tooltip；对比度与 token 一致性、白底/黑字残留扫描同时执行；亮色不回归。暗色测量时临时注入 `transition-duration:0s` 仅用于消除过渡中途的采样抖动（非产品代码变更）。
- **纯键盘一遍**：登录页 Tab 顺序与 Enter 提交、侧栏 Tab 5 步可达「模型配置」并有可见焦点环且 Enter 进入、对话框 Tab/Shift+Tab 焦点陷阱与 Esc、Select ↑/↓/Enter/Esc/Tab/Shift+Tab、Switch Space、门户 ⌘K/Esc、侧栏 Ctrl+B。未做全站逐元素遍历和所有主路径逐键端到端走查（见 §7 未覆盖项）。
- **各状态一遍**：加载（首页/管理表格/会话详情 Skeleton + `aria-busy`）、空（表格筛选空、会话无规约草稿、模型配置空列表）、错误（登录错误、测试连接失败、会话 404、503 模型未配置降级、门户 429、execute 失败不核销）、无权限（employee 访问 `/dev/settings` NoAccess）、危险确认（删除/G1/confirm_action 取消与确认）、暗色折叠 tooltip。
- **浏览器/工具**：`/Applications/Google Chrome.app` headless new + CDP，桌面 1440×1200 + 移动端 390×844；开启 `Emulation.setFocusEmulationEnabled` 与禁止后台定时器节流，避免 headless 暂停 rAF/动画导致假失败。组件 harness 是临时 Vite 页面（8091，仅测业务页面暂无交互入口的 Select/Switch/Table/Badge/Alert 原语，不修改仓库）。
- **数据侧只读核验**：仅查询本地临时 PG 的 `action_confirmations.status` 验证 execute 失败保持 `pending`、取消变 `expired`；未改库表结构/生产数据。

## 3. 验收过程中发现并已修复复验的严重项

### 3.1 [已修复/复验通过] 暗色 tokens 未进入生产构建（web-dev 与 web-portal）

- 页面·组件：`/dev`、`/dev/settings`、`/portal` 全局主题；`apps/web-dev/src/styles.css`、`apps/web-portal/src/styles.css` 的 `.dark` 块。
- 复现（修复前 PR #173 构建）：在页面给 `<html>` 加 `dark` class，`getComputedStyle(body).backgroundColor` 仍为 `rgb(255, 255, 255)`，`--background` 仍为 `0 0% 100%`；页面白底/黑字残留 9 处；构建 CSS 仅含 `:root`，无 `.dark{...}` 规则（`.dark` 位于 `@layer base` 内被 Tailwind content 扫描裁掉）。
- 期望：构建产物保留 `.dark` 变量，暗色下各组件跟随 token。
- 处理：已先回报 PM；鲁班把 `:root`/`.dark` 移出 `@layer base`（PR #174，commit `bd764ac`，merge commit `fc806ef6b74008b61e362c836ee0818fc1dbb929`）并重建本地栈；当前产物含 `.dark{...}` 与 `--sidebar-*`。
- 复验证据（通过）：
  - `/dev`、`/dev/settings`、`/portal` 暗色 body `rgb(9, 9, 11)` 与 `--background` 一致；Sidebar `rgb(63, 63, 70)`=`--sidebar-background`；Card `rgb(9, 9, 11)`；Table 头 `rgba(39, 39, 42, 0.5)`；primary Button `rgb(250, 250, 250)`=`--primary`（文字 `rgb(24, 24, 27)`=`--primary-foreground`）；AlertDialog bg `rgb(9, 9, 11)`；Portal Dialog bg `rgb(9, 9, 11)`；Select 浮层 bg `rgb(9, 9, 11)`=`--popover`、文字 `rgb(250, 250, 250)`；Tooltip bg `rgb(250, 250, 250)`=`--primary`、文字 `rgb(24, 24, 27)`。
  - 对比度：亮色 body 19.9 / muted 4.83；暗色 body 19.06 / muted 7.76；暗色 `/dev`、`/dev/settings`、`/portal` 白底/黑字残留均为 0；亮色首页 token 与根变量一致，无回归。
  - 证据：报告 `shadcn-acceptance-report.json`（THEME/*）、`shadcn-sidebar-report.json`（THEME/*）、`shadcn-harness-report.json`（HARNESS/dark、SELECT/dark）；截图 `shadcn-settings-light.png`、`shadcn-settings-dark.png`、`shadcn-sidebar-home-light.png`、`shadcn-sidebar-home-dark.png`、`shadcn-sidebar-settings-dark.png`、`shadcn-sidebar-settings-dialog-dark.png`、`shadcn-sidebar-portal-dark.png`、`shadcn-sidebar-tooltip-dark.png`、`shadcn-harness-dark-select.png`。

### 3.2 [已修复/复验通过] 受控 Dialog / AlertDialog 关闭后焦点未归还触发元素

- 页面·组件：
  1. `/dev/settings` 删除模型配置 AlertDialog（Esc 与「取消」关闭）→ 焦点落 `<body>`，未回到该行「删除」按钮；
  2. `/dev/sessions/:id` G1「确认规约」AlertDialog（Esc 关闭）→ 焦点落 `<body>`，未回到「G1 确认规约」按钮；
  3. `/portal/` confirm_action Dialog（Esc 关闭）→ 焦点落 `<body>`，未回到搜索输入框「描述你想做的事」。
- 复现（修复前）：打开对应弹窗（默认焦点均在「取消」或弹窗内）→ 按 Esc 或点击「取消」→ 在 Console/CDP 查看 `document.activeElement === document.body`；焦点陷阱与键盘可操作本身正常，属**严重（非阻断）**。原因线索：三处弹窗均为受控 `open` 且未使用 Trigger，Radix `onCloseAutoFocus` 聚焦到不存在的 triggerRef；门户另有全局 Esc 失焦。
- 期望：Esc/取消/关闭后焦点回到原触发按钮/输入框。
- 处理：验收中先回报 PM；鲁班记录触发元素并在 `onCloseAutoFocus` 回焦（门户传 `inputRef` 并避免全局 Esc 失焦干扰），合并并重建本地栈后复验：
  - `ALERTDIALOG/05` Esc 关闭 → active 为该行「删除」按钮（`inDialog=false`）；
  - `ALERTDIALOG/06` 取消关闭 → active 为该行「删除」按钮；
  - `G1/04` Esc 关闭 → active 为「G1 确认规约」按钮；
  - `PORTAL/dialog-05` Esc 关闭 → active 为搜索框「描述你想做的事」；
  - 4 项 PASS；`main` 由 76/85 提升为 80/85（剩余 5 项为 3 类已知轻微遗留，见 §4）。
- 证据：`shadcn-acceptance-report.json` / `/tmp/xingyu-shadcn-acceptance.log` 的 ALERTDIALOG/05、ALERTDIALOG/06、G1/04、PORTAL/dialog-05；`.../acceptance/shadcn-portal-dialog-dark.png`、`shadcn-delete-alertdialog-light.png`、`shadcn-delete-alertdialog-dark.png`。

## 4. 剩余问题（按 §8 分类；无阻断/严重）

> PM 已确认以下已知轻微项记录即可、不阻塞；本轮未修改任何产品代码。

| # | 严重度 | 页面·组件 | 复现 | 期望 | 证据 |
|---|---|---|---|---|---|
| 1 | 轻微 | `/login`、`/dev/settings` 错误提示；兼容 `Alert`（`packages/ui/src/components.tsx`） | 登录输错密码 → 提示节点 `role="status"`；模型配置测试连接失败（stub 500）→ 提示节点 `role="status"`（原语 `ui/alert.tsx` 默认 `role="alert"`，但兼容包装硬编码 `status`） | 错误/危险 Alert 用 `role="alert"`（或 assertive live region），成功/信息才用 status | `LOGIN/07`、`MC/04` FAIL；`.../acceptance/shadcn-session-503.png` 同为 role=status |
| 2 | 轻微 | Button loading：`/login` 提交、`/dev/settings` 测试连接 | 提交登录/测试连接时按钮 disabled=true、文案「登录中…」/「测试中…」，但 `button.querySelectorAll('.animate-spin').length === 0`、无 spinner 元素 | loading 时禁用重复提交并显示 spinner | `BTN/loading-login`、`BTN/loading-test` FAIL |
| 3 | 轻微 | Input/Textarea 与模型配置表单（`/dev/settings`）；`ui/input.tsx` | 新增配置表单 3 个必填输入有原生 `required` 和 `*` 文案，但 `aria-required` 计数=0（`FORM/02` FAIL）；label 采用包裹 input 而非 `htmlFor`/`id` 关联（可访问名称存在，但不符合清单）；原语支持 `aria-invalid=true` destructive 边框（harness 通过），业务页未设置 `aria-invalid` | 必填字段补 `aria-required="true"`；label 用 `htmlFor` 关联；错误字段设置 `aria-invalid` + 错误文案 | `FORM/02` FAIL、`FORM/01` PASS（原生 required/星号/包裹 label）；harness `INPUT/error` PASS |
| 4 | 轻微 | Select 空选项态（`packages/ui/src/components/ui/select.tsx`；当前业务仅 `PageRenderer` 渲染只读 disabled Select，无交互 Select 页面） | 组件 harness 渲染无 `SelectItem` 的空 Select，点击/Enter 打开后 `role=listbox` 高 10px、无选项、无空态提示文案（仅调用方 placeholder「暂无可用选项」） | 空选项时浮层有明确空态提示（如「暂无可选项」） | harness `DBG_EMPTY_SELECT` / `shadcn-harness-report.json` observation；`SELECT/01..10` 其余均 PASS（含 30 项长列表滚动到底并 Enter 选中、Tab/Shift+Tab 焦点陷阱、Esc 回焦、disabled、placeholder、勾选图标） |
| 5 | 轻微（记录/建议） | Badge/Alert 色调 token、侧栏快捷键提示 | Badge `info/warning/success` 与兼容 Alert `info/warning/success` 使用固定 Tailwind 色阶（sky/amber/emerald，含 dark: 变体）而非 CSS 变量；侧栏 `Ctrl/Cmd+B` 可用但界面未显示快捷键提示（trigger 只有 sr-only「切换侧边栏」）；`--sidebar-*` 为 shadcn sidebar 标准变量，两主题均定义，但验收清单 token 列表未记录 | 统一语义 token 或补充文档；在侧栏工具提示/帮助中展示快捷键 | 源码 `packages/ui/src/components.tsx`、`ui/badge.tsx`、`styles.css`；harness `BADGE/harness`、`SIDEBAR/09` PASS |

### 4.1 既有非迁移观察（未计入本轮迁移缺陷）

- 会话详情空规约文案「暂无规约草稿，可在下方手工填写规约。」但页面当前没有手工填写/编辑入口（`SESSION/01` 观测；属既有功能缺口，非 shadcn 迁移引入）。
- 只读管理页（`/dev/admin/*`）的「回滚」「下线」按钮为 disabled（title「写操作不在只读页范围」），不属于当前可触发危险操作。
- 源码观察（未在浏览器复现成功 reject，仅提示）：`PortalHome.tsx` `ConfirmDialog` 的 `onSuccess` 统一 `setSuccess('已通过')`，若驳回也走该确认回调，成功提示可能与实际动作不一致；建议另开单核实，不是本次 UI 迁移回归项。

## 5. 清单 40 项逐项判定（§1–§7）

状态说明：PASS=有浏览器/组件 harness/源码证据通过；FAIL(轻微)=该行存在轻微遗留。未在浏览器完整触发的子项列入 §7，不把未验证当 PASS。

| 节 | 项 | 结果 | 主要证据/备注 |
|---|---|---|---|
| §1 | 1 交互组件来自 shadcn/ui（Radix+cva+Tailwind），无自造平行实现 | PASS | `packages/ui` 依赖仅 `@radix-ui/*`、`cva`、`clsx`、`tailwind-merge`、`tailwindcss-animate`；Modal/Select/Switch/Dialog/AlertDialog/Sheet/Tooltip 均为薄包装；浏览器无原生 confirm/alert/prompt |
| §1 | 2 同类控件全站同一组件同一外观 | PASS | 两端共用 `packages/ui`；登录/配置/会话/门户/侧栏控件同一套 token（明暗 token 与对照检查通过） |
| §1 | 3 未引入第二套 UI 库或大段 CSS 覆盖，token 链路有效 | PASS | 两端 `package.json` 无第二 UI 库；`styles.css` 各 71 行仅变量/base；暗色 token 复验通过 |
| §1 | 4 图标统一、尺寸/描边一致；纯图标按钮有 aria-label | PASS（抽查） | 项目内统一 inline SVG（strokeWidth=2、16px）；密码显隐 `aria-label`、铃铛 `aria-label="待办通知"`、Sheet 关闭 sr-only「关闭」、SidebarTrigger sr-only「切换侧边栏」均有可访问名称 |
| §1 | 5 无原生 `window.confirm/alert/prompt`；确认统一 Dialog/AlertDialog | PASS | 源码 grep 仅注释；浏览器全程 `NATIVE/no-dialogs`=0 |
| §1 | 6 页面不写死颜色/圆角/阴影常量，统一 Tailwind token 类 | PASS（备注见 §4-5） | 页面/应用源码无 hex/`bg-white`/`text-black`/`bg-black` 硬编码（仅标准遮罩 `bg-black/80`）；Badge/Alert 非 danger 色调使用固定 Tailwind 色阶并配 dark 变体，建议改语义 token |
| §2 | 1 亮/暗两套用 shadcn CSS 变量，无未记录的新 token | PASS（备注） | `:root/.dark` 含 checklist 变量；新增 `--sidebar-*` 两主题成对定义（shadcn sidebar 标准），建议补入文档 |
| §2 | 2 正文对比 ≥4.5:1，muted 可读 | PASS | 亮色 body 19.9 / muted 4.83；暗色 body 19.06 / muted 7.76（首页/设置/门户） |
| §2 | 3 destructive 仅用于危险操作/错误 | PASS | 危险删除/Alert danger/confirm 危险按钮使用 `destructive` token；正常强调用 primary/secondary |
| §2 | 4 切换亮/暗后无硬编码白底/黑字残留（Dialog、Select 浮层、Table、Tooltip 等） | PASS | 暗色扫描 /dev、/dev/settings、/portal、AlertDialog、Portal Dialog、Select 浮层、Tooltip 残留=0；暗色组件 token 对照通过 |
| §2 | 5 焦点环用 `--ring`，键盘下清晰可见 | PASS | 登录键盘焦点 ring `rgb(24,24,27)`=`--ring`；侧栏/输入/按钮 focus-visible ring 可见（侧栏用 shadcn `--sidebar-ring`） |
| §3 | 1 Button | FAIL（轻微） | variants/disabled/focus/动词文案通过；loading 文案+disabled 有但**无 spinner**（login/test connection），见 §4-2 |
| §3 | 2 Input/Textarea | FAIL（轻微） | 原语 focus/placeholder/aria-invalid destructive 边框通过（harness）；业务必填表缺 `aria-required`、label 用包裹非 htmlFor、业务页未用 aria-invalid，见 §4-3 |
| §3 | 3 Select | FAIL（轻微） | Radix 触发器/浮层、↑↓/Enter/Esc/Tab 陷阱、勾选、placeholder、disabled、30 项长列表滚动、暗色浮层均 PASS；**空选项无提示文案**，见 §4-4 |
| §3 | 4 Dialog | PASS（修复后） | 遮罩/居中/max-w/标题/描述/关闭按钮、Esc/焦点陷阱/单层通过；焦点归还修复后 `PORTAL/dialog-05` PASS（修复前失败见 §3.2） |
| §3 | 5 AlertDialog | PASS | 危险删除/G1 均 AlertDialog；标题对象/后果、正文不可撤销、取消左/危险右、默认焦点「取消」、陷阱通过；焦点归还修复后见 ALERTDIALOG/05/06、G1/04 PASS |
| §3 | 6 Switch | PASS（组件 harness） | aria-checked/data-state、开=位移 16px、label 可点、Space 切换、focus ring 可见（业务页面当前无 Switch 入口） |
| §3 | 7 Table | PASS（应用 + harness） | 表头 `bg-muted/50`、行 border-bottom 1px、hover 类、emptyText、加载=表头+3 行骨架+aria-busy；金额列（th/td）右对齐、操作列最后、长文本换行且无横向溢出（harness） |
| §3 | 8 Badge | PASS（harness + 源码） | neutral/info/warning/success/danger 5 种 tone 文本常驻、颜色有区分、圆角 9999px；暗色含 dark 变体（色阶建议见 §4-5） |
| §3 | 9 Alert | FAIL（轻微） | danger token/标题+说明/不透传技术报错通过；协议包装 `role="status"` 非 `alert`（登录/测试连接失败），见 §4-1；info/warning/success 色阶建议见 §4-5 |
| §4 | 1 所有可交互元素 Tab 可达、顺序符合阅读顺序；无不可见焦点 | PASS（关键路径） | 登录 Tab 首个=账号、到密码 Enter 提交；侧栏 Tab 5 步到模型配置且 ring 可见；弹窗陷阱、Select/Switch 键盘通过；未逐元素遍历全站（§7） |
| §4 | 2 Dialog/AlertDialog/Select 焦点陷阱、Esc、关闭后回焦 | PASS（修复后） | Dialog/AlertDialog/Select 陷阱、Esc 通过；修复后 AlertDialog 删除 Esc/取消、G1 Esc、门户 Dialog Esc 回焦通过，Select Esc/Enter 回触发器，见 §3.2 |
| §4 | 3 关键操作不只靠 hover；纯键盘可完成主路径 | PASS（关键路径抽测） | 无 hover-only 关键操作；登录、侧栏、弹窗、Select/Switch、⌘K/Esc、Ctrl+B 键盘走查通过；未逐键走完所有主路径（§7） |
| §4 | 4 自定义快捷键可发现、可关闭、不与系统/浏览器冲突 | PASS（备注） | 门户 ⌘K 提示可见（输入框旁 kbd）、Esc 关闭提示且可聚焦输入；侧栏 Ctrl/Cmd+B 可用但未展示快捷键提示（§4-5） |
| §4 | 5 状态变化可被感知（role=status/Alert/toast），不只靠颜色/动画 | PASS | 登录 loading 文案、测试连接成功/失败文案、倒计时文本递减 05:00→04:59、Alert/role 语义有文本、Skeleton+aria-busy；Select 勾选图标+高亮、Switch 位移+aria-checked |
| §5 | 1 危险操作走确认弹窗；标题/正文写清对象与后果 | PASS | 删除模型配置 AlertDialog（对象/不可撤销/默认模型后果）、G1 冻结 AlertDialog（版本/不可撤销流程）、门户 reject/confirm_action Dialog（标题/能力名/参数摘要/意见）通过；只读回滚/下线 disabled |
| §5 | 2 按钮文案为具体动词，不用泛化「确定」 | PASS | 实测「确认删除」「确认规约」「确认执行」「取消」；源码 grep 无「确定」按钮文案 |
| §5 | 3 可撤销优先；不可撤销须明示；不嵌套弹窗 | PASS | 删除正文「此操作不可撤销」；G1 冻结说明；门户确认单 5 分钟有效/取消使确认单 expired；dialogCount=1 单层 |
| §5 | 4 门户 confirm_action 规格（标题/摘要/意见/倒计时/失败不核销/同 Idempotency-Key） | PASS（兜底 JSON 源码核对） | `PORTAL/dialog-01/02/03/04`、`PORTAL/reject-1/2`、`PORTAL/real-1..5`、`PORTAL/real-reject` 通过；DB 失败 pending→pending、同 key 重试、取消→expired；`summary ?? JSON.stringify(params)` 兜底为源码核对（§7） |
| §5 | 5 门户确认弹窗不嵌套、失败重试交互正确 | PASS | 单层 Dialog；失败 Alert 保留弹窗、按钮解锁、同 Idempotency-Key；429 提示明确；倒计时/过期 copy |
| §6 | 1 列表/详情/表单四态齐全（加载/空/失败/无权限） | PASS（覆盖主要页面） | 首页/管理表格/会话详情 loading Skeleton；表格筛选空态/会话无规约空态/模型配置空列表；登录/测试连接/会话 404/503/429 错误；employee NoAccess 不 404；个别空态见 §7 |
| §6 | 2 Skeleton 与布局同尺寸防跳动；容器 aria-busy | PASS | 首页 3 列 Skeleton 卡片（每卡 4 pulse）+ 大内容块（1063×192），`aria-busy=true`；管理表格表头+3 行骨架；会话详情 3 个 Skeleton+aria-busy；未量化 CLS（§7） |
| §6 | 3 错误文案无堆栈/接口原文；429/超时/403/404 有明确文案与重试 | PASS（超时见 §7） | 429「请求过于频繁…」、会话 404「会话不存在…」、503 模型不可用中文降级、测试失败中文通用文案（无上游原文）、403 无权限 NoAccess；浏览器未单独注入网络超时（§7） |
| §6 | 4 无权限不泄露能力 key/name/route/params | PASS | employee 直接 `/dev/settings` 被守卫拦截，仅显示「无访问权限 / 当前账号没有开发工作台权限 / 返回门户」，无配置/能力数据 |
| §6 | 5 空态 A1 星群：muted 单色、无动画、aria-hidden、48/32/64px | PASS（64px 浏览器；48/32 源码） | NoAccess 星群 64×64、color `rgb(113,113,122)`、animation none、aria-hidden；EmptyState 默认 48/compact 32 由源码/单测确认（§7） |
| §7 | 1 两端共用 packages/ui，同组件同行为同视觉 | PASS | 两端依赖同一 `@xingyu/ui`；登录/门户/开发端 token、Alert/Dialog/Button 行为清点一致；暗色样式两端均含 `.dark` |
| §7 | 2 页面骨架一致：页边距、卡片间距、标题层级、最大宽度 | PASS（目视/截图） | 截图 `shadcn-sidebar-home-light.png`、`shadcn-sidebar-settings-dark.png`、`shadcn-sidebar-portal-dark.png` 等；标题/卡片/间距采用统一 Tailwind 类；未做像素级基线对比 |
| §7 | 3 同一状态中文名与 Badge tone 全站一致 | PASS | 会话状态/模型配置状态 Badge 使用 shared Badge；文案如「默认」「启用/停用」在列表/确认/提示一致；已见 `SPEC_CONFIRMED` 等状态展示 |
| §7 | 4 表单校验反馈一致（必填标识、错误位置、提交策略） | PASS（备注见 §4-3） | 模型配置必填星号+原生 required、失败字段/测试失败就地 Alert；门户审批意见 `*` 与必填拦截位置一致；aria-required/htmlFor 遗留见 §4-3 |
| §7 | 5 导航/顶栏/面包屑/返回路径一致，返回不丢筛选与分页 | PASS（部分证据） | 侧栏分组/激活 `aria-current=page`、面包屑「开发工作台 > 工作台/管理/设置」、铃铛/进入门户；返回不丢筛选/分页未做独立长流程验证（§7） |

计数：PASS = 36；FAIL（轻微）= 4（§3 Button、Input/Textarea、Select、Alert）；无阻断/严重剩余项。若将“部分子项未在浏览器覆盖”的项目按严格“未覆盖”计，见 §7 列表单独说明，不虚报为已验证。

## 6. PR #174 侧栏/暗色复验专项（补充证据）

- 侧栏（1440×1200）：`[data-slot="sidebar"]` `data-state=expanded`、`data-variant=inset`、宽 256；品牌「星宇AI / 开发工作台」；分组「平台」「管理」按钮 `aria-expanded=true`，点击可折叠（子项 unmounted）再展开；子项左侧竖线 `1px solid rgb(229,231,235)`；当前「工作台」`aria-current=page`、`data-active=true`、bg `rgb(244,244,245)`；侧栏 footer 管理员/邮箱/退出登录；顶栏 SidebarTrigger（可访问名「切换侧边栏」）、面包屑「开发工作台 > 工作台」、铃铛 `aria-label="待办通知"`、进入门户按钮；右侧 inset 圆角 `12px`。
- 首页：loading 3 列卡片（每卡 4 个 pulse）+ 大内容块（1063×192），`aria-busy=true`、共 14 pulse；加载后「最近会话」「快捷入口」（应用管理/模型配置/审计）与首屏「新建会话」按钮（x=1321,y=98,w=72,h=32）；点击填写标题创建并进入 `/dev/sessions/:id`。
- 折叠与 tooltip：点击 trigger 后 collapsed，容器宽 66、子项 32、图标 16、inset x=72（展开 256）；悬停「模型配置」出现 tooltip 文本「模型配置」；折叠态点击图标仍进入设置且 `aria-current=page` 保留；Ctrl+B 展开/折叠通过；暗色 tooltip bg=`--primary`、文字=`--primary-foreground`。
- 移动端 390×844：`matchMedia('(max-width: 767px)')=true`；桌面侧栏不可见；SidebarTrigger 打开 `role=dialog[data-mobile=true]` Sheet（宽 288、标题 sr-only「导航菜单」、品牌/工作台/模型配置/审计/退出登录、关闭按钮「关闭」、焦点在弹窗内）；Esc 关闭与关闭按钮关闭均通过。
- 键盘：Tab 5 步到「模型配置」`focus-visible=true`、ring `rgb(59,130,246) 0 0 0 2px`，Enter 进入 `/dev/settings`。
- 证据：`shadcn-sidebar-report.json`（23/23 PASS）；截图 `shadcn-sidebar-home-light.png`、`shadcn-sidebar-home-dark.png`、`shadcn-sidebar-home-created.png`、`shadcn-sidebar-keyboard.png`、`shadcn-sidebar-mobile-sheet.png`、`shadcn-sidebar-tooltip-dark.png`。

## 7. 未覆盖 / 未完整验证项

- 未做移动端多浏览器/真机走查：仅 Chrome desktop 1440×1200 与移动模拟 390×844；未测 Safari/Firefox/真实触屏。
- 未做全站所有可交互元素逐一遍历与所有主路径“全程纯键盘”逐键端到端（模型配置表单逐字符键盘录入、F17 发送消息/编辑草稿、门户 approve/reject 成功提交）；已覆盖关键键盘路径与组件级键盘语义（Tab/Shift+Tab/Enter/Esc/方向键/Space/⌘K/Ctrl+B）。
- 门户 `confirm_action` 无 `summary` 时兜底 JSON 展示仅做源码核对（`summary ?? JSON.stringify(params)`），未在浏览器构造无 summary 响应对照截图。
- `platform.model.manage` 缺失但具 `dev.*` 权限用户的 `/dev/settings` 页面内 `NoAccess「无权限查看」` 分支：demo 无此类账号，未在浏览器实测（本轮实测的是 employee 被开发端守卫拒绝；`ModelConfigsPage.test` 覆盖页面分支，旧 e2e 覆盖 API 403）。
- 模型配置测试连接的真实超时/非 JSON 场景、通用 fetch 网络超时的页面文案未逐一在浏览器注入；实测覆盖 stub 500 失败、503 模型不可用、429、404、403/无权限。
- 空态 A1 星群 48/32px 尺寸未在浏览器触发（当前本地演示数据下文件页非空/首页有会话；NoAccess 64px 已实测）；`EmptyState` 48/32 由源码/单测核对。未量化 Skeleton 的 CLS/像素级布局偏移。
- 实际业务数据中的金额列/超长文本行未在浏览器业务页出现；已用组件 harness 以 money 列+长文本验证右对齐、换行、无横向溢出，`PageRenderer` 单测覆盖；Table 行 hover 仅源码类检查，未做鼠标悬停样式逐像素采集。
- 管理页只读「回滚/下线」按钮为 disabled，未触发取消/确认路径（不在可操作范围）。
- 返回列表时筛选/分页保持未做独立长流程验证（当前页面筛选为内存态、无分页控件实测）。
- 未验证浏览器原生 `<dialog>`/打印样式/高对比度模式（forced-colors）；未做 axe/色盲模拟全量扫描。
- 本记录不改变仓库中他人未提交改动；QA 仅新增 `docs/qa/shadcn-ui-acceptance.md`（未 commit/push）。

## 8. 证据文件

- 结构化报告（目录：`/Users/zhangyu/Library/Application Support/orca/chat-scratch/a5f04e45e06bb3e3151c05cabec93303/acceptance/`）：
  - `shadcn-acceptance-report.json`（main 80/85；5 项轻微失败）
  - `shadcn-sidebar-report.json`（sidebar/暗色 23/23）
  - `shadcn-harness-report.json`（组件 harness 20/20）
- 运行日志：`/tmp/xingyu-shadcn-acceptance.log`、`/tmp/xingyu-sidebar-acceptance.log`、`/tmp/shadcn-harness-test.log`；脚本 `/tmp/xingyu-shadcn-acceptance.mjs`、`/tmp/xingyu-sidebar-acceptance.mjs`、`/tmp/shadcn-harness-test.mjs`。
- 截图：`shadcn-settings-light.png`、`shadcn-settings-dark.png`、`shadcn-delete-alertdialog-light.png`、`shadcn-delete-alertdialog-dark.png`、`shadcn-session-confirmed.png`、`shadcn-session-503.png`、`shadcn-portal-dialog-dark.png`、`shadcn-employee-noaccess.png`、`shadcn-sidebar-*.png`、`shadcn-harness-*.png`。
- 说明：未记录任何明文密码、apiKey 或 token；临时测试配置已删除；本地演示库保留验收创建的少量临时会话（非生产数据）。
