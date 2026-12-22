# shadcn 迁移 · 视觉/交互验收清单（v1，2026-12-22）

- 用途：供 PM 审查、盾山验收；**不改代码、不阻塞鲁班**
- 范围：packages/ui 与 apps/web-dev、apps/web-portal 的 shadcn/ui 迁移（Radix + cva + Tailwind 变量）
- 依据：W2 视觉/组件规格 `docs/design/w2-visual-spec-v1.md`、W1-25 交互稿、shadcn/ui 官方模式
- 走查方式：亮/暗主题各一遍 + 纯键盘一遍 + 空/加载/失败/无权限各态；问题按 **阻断 / 严重 / 一般 / 轻微** 记录（页面·组件、问题、期望、证据）

**严重度口径**：阻断 = 键盘不可用/焦点陷阱/误删误触/核心流程走不通；严重 = 状态缺失或视觉明显偏离 token；一般 = 细节不统一；轻微 = 打磨项。

## 1. 组件来源与一致性
- [ ] 交互组件来自 shadcn/ui（Radix + cva + Tailwind），项目中无自造平行实现（Modal/Select/Switch/Toast 等）；业务包装仅薄包装，不覆盖样式语义。
- [ ] 同类控件全站同一组件同一外观（无「同功能两套皮」）。
- [ ] 未引入第二套 UI 库或大段自写 CSS 覆盖，token 链路有效。
- [ ] 图标统一（lucide-react 或既有集合）、尺寸/描边一致；纯图标按钮有 `aria-label`。
- [ ] 无原生 `window.confirm / alert / prompt`；确认统一走 Dialog / AlertDialog。
- [ ] 页面不写死颜色/圆角/阴影常量，统一 Tailwind token 类。

## 2. 主题 tokens
- [ ] 亮/暗两套都用 shadcn CSS 变量（`--background/--foreground/--card/--primary/--secondary/--muted/--accent/--destructive/--border/--input/--ring`），无未记录的新 token。
- [ ] 正文/背景对比 ≥ 4.5:1（大字 ≥3:1）；`muted-foreground` 辅助文字仍可读。
- [ ] `destructive` 仅用于危险操作/错误，不用于普通强调。
- [ ] 切换亮/暗后无硬编码白底/黑字残留（Dialog、Select 浮层、Table、Tooltip 均跟随）。
- [ ] 焦点环用 `--ring`，键盘下清晰可见。

## 3. 组件视觉与状态
| 组件 | 必须满足 |
|---|---|
| Button | variants：default / secondary / outline / ghost / destructive / link；状态：默认 / hover / focus-visible / disabled / loading；loading 时禁用重复提交并显示 spinner；文案是动词 |
| Input / Textarea | 默认 / 焦点（ring）/ placeholder / disabled / readonly / 错误（`aria-invalid` + destructive 边框）；label 用 `htmlFor` 关联；必填 `*` 且有 `aria-required` |
| Select | Radix 风格触发器与浮层；键盘 ↑/↓/Enter/Esc 可用；选中项有勾选；placeholder / disabled / 空选项提示；长列表可滚动；不混用原生 select |
| Dialog | 遮罩 + 居中 + 最大宽度 + 标题/描述 + 关闭按钮；Esc/遮罩关闭按规范；焦点进入→被困→关闭后归还触发按钮；不弹窗套弹窗 |
| AlertDialog | 危险操作二次确认用 AlertDialog；取消在左、危险在右（destructive）；默认焦点不落危险按钮；标题说清动作与对象、正文说后果 |
| Switch | 开/关态可辨（位移 + `aria-checked`，不只靠颜色）；Space 切换；label 可点 |
| Table | 表头 `bg-muted`、行 `border-t`、hover；空态 `emptyText`；加载 = 表头 + 3 行骨架；money 金额列右对齐；行操作列在最后；长文本换行/省略不乱版 |
| Badge | tone 语义（neutral/info/warning/success/danger）；label 文本常驻，不靠颜色单一表意；圆角一致 |
| Alert | info/warning/danger/success 用对应 token；标题 + 说明；`role` 语义正确；不透传技术报错原文 |

## 4. 键盘与焦点
- [ ] 所有可交互元素 Tab 可达、顺序符合阅读顺序；无不可见焦点。
- [ ] Dialog / AlertDialog / Select 焦点陷阱、Esc 关闭；关闭后焦点回到触发元素。
- [ ] 关键操作不只靠 hover 暴露；纯键盘可完成主路径。
- [ ] 自定义快捷键（如 ⌘K）可发现、可关闭、不与系统/浏览器冲突。
- [ ] 状态变化可被感知（`role="status"`/Alert/toast），不只靠颜色或动画。

## 5. 弹窗确认与危险操作
- [ ] 危险操作（驳回、撤回、下线、回滚等）走确认弹窗；标题/正文写清对象与后果。
- [ ] 按钮文案为具体动词（「确认驳回」「撤回申请」），不用泛化「确定」。
- [ ] 可撤销优先；不可撤销须明示。确认弹窗不嵌套。
- [ ] 门户 `confirm_action`：标题「确认执行」、参数摘要/兜底 JSON、意见字段（reject 必填 / approve 可选）、「5 分钟内有效（剩余 mm:ss）」、确认/取消；失败不核销、同一 Idempotency-Key 重试。

## 6. 空 / 错 / 加载态
- [ ] 列表/详情/表单四态齐全：加载（Skeleton）、空（EmptyState + 下一步）、失败（Alert danger，原因 + 下一步）、无权限（NoAccess，不 404）。
- [ ] Skeleton 与真实布局同尺寸防跳动；容器 `aria-busy`。
- [ ] 错误文案无堆栈/接口原文；429、超时、403、404 各有明确文案与重试入口。
- [ ] 无权限不泄露能力 key / name / route / params。
- [ ] 空态复用 A1 星群线稿：muted 单色、无动画、`aria-hidden`，尺寸 48/32/64px。

## 7. 页面间一致性
- [ ] 两端（web-dev / web-portal）共用 `packages/ui`，同组件同行为同视觉；两端切换无样式差异。
- [ ] 页面骨架一致：页边距、卡片间距、标题层级、内容最大宽度。
- [ ] 同一状态的中文名与 Badge tone 全站一致。
- [ ] 表单校验反馈一致（必填标识、错误位置、提交时/即时策略）。
- [ ] 导航/顶栏/面包屑/返回路径一致，返回不丢筛选与分页。

## 8. 验收记录（盾山填写）
- 结论：通过 / 不通过；通过项数 / 总数
- 阻断项：____（页面·组件 + 复现 + 证据）
- 严重项：____
- 复验方式：亮/暗各一次 + 纯键盘一次 + 各状态一次
