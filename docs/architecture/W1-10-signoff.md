# W1-10 · 契约评审签字记录

- 状态：**定稿（2026-12-21 W1-10 提前评审全部签字回齐；主持人 PM、记录大乔签收；对应 #136）**
- 评审方式：书面提前评审（2026-12-21 启动，按老板「提早完成、持续工作」要求，不再等 2026-12-25 14:00 评审会）
- 主持：PM｜记录：大乔｜技术答疑：曹操
- 评审基准（落库版）：`docs/architecture/contracts/`（C1–C8 + W1-04 线框 DSL + examples）与 `docs/architecture/adr/`（ADR-01..12）；大乔签字意见原件见 `docs/w1-10-review-record.md`
- 规则：逐项结论三选一 —— **通过** / **修改后通过**（须写明变更条款，改完即视为通过）/ **遗留**（须写 owner + 截止日期）；签字后 C1–C8 + 线框 DSL + ADR-10 冻结，后续变更走契约变更记录

## 1. 逐项结论

| # | 对象（issue） | 落库文件（`docs/architecture/`） | 签字人 | 结论 / 签字状态 |
|---|---|---|---|---|
| 1 | C1 应用清单与能力清单（#127） | `contracts/app-manifest.md`、`contracts/examples/xingyu.app.json`、`capability-manifest.json` | 后羿、曹操（大乔评） | 曹操：**通过**（2026-12-21）；大乔：**修改后通过**（R-01 已改，2026-12-21）；后羿：**通过**（2026-12-21） |
| 2 | C2 网关上下文与 SDK / 内部 tool（#128） | `contracts/gateway-app-sdk.md` | 后羿、曹操（大乔评） | 曹操：**通过**（2026-12-21）；大乔：**修改后通过**（R-02 已改，2026-12-21）；后羿：**通过**（2026-12-21） |
| 3 | C3 规约 / 方案 / 权限（#129） | `contracts/module-spec.md`、`design-plan.md`、`permissions-roles.md`、`examples/module-spec-trip.json` | 小乔、大乔、后羿、曹操 | 曹操：**通过**（2026-12-21）；大乔：module-spec **通过**、permissions-roles **通过**、design-plan **修改后通过**（R-03 已改，2026-12-21）；小乔：**通过**（2026-12-21，备注：`platform_admin` 带 `trip.request.*` 属出差单样例口径，多应用后按应用授权，P2 再看）；后羿：**通过**（2026-12-21） |
| 4 | W1-04 线框 DSL（#130） | `contracts/wireframe-dsl.md`、`contracts/examples/wireframe-trip.json` | 小乔、鲁班、曹操（大乔评） | 曹操：**通过**（2026-12-21，见 §3 实现偏差口径）；大乔：**修改后通过**（R-08 已改，2026-12-21）；小乔：**修改后通过**（R-10 已改 + 2 条同批备注已处理，2026-12-21）；鲁班：**通过**（2026-12-21，含 R-10；复核 PageRenderer 4 点改动通过） |
| 5 | C4 迁移与 RLS（#131） | `contracts/migrations-rls.md` | 后羿、盾山、曹操（大乔评） | 曹操：**通过**（2026-12-21）；大乔：**修改后通过**（R-04 + L-02 方案 B 已改，2026-12-21）；盾山：**通过**（2026-12-21，备注：`trip_requests_update` WITH CHECK 只约束 tenant / 合法 status，业务状态流转与字段校验以应用层为准；Q4 列级 GRANT 按 W2 评估）；后羿：**通过**（2026-12-21） |
| 6 | C5 队列 / 报告 / 镜像（#132） | `contracts/jobs-and-images.md`、`contracts/examples/report.json` | 后羿、盾山、曹操（大乔评） | 曹操：**通过**（2026-12-21）；大乔：**修改后通过**（R-05 已改，2026-12-21；L-03 遗留）；盾山：**通过**（2026-12-21）；后羿：**通过**（2026-12-21） |
| 7 | C6 网关路由（#133） | `contracts/gateway.md` | 后羿、曹操（大乔评） | 曹操：**通过**（2026-12-21）；大乔：**修改后通过**（R-06 已改，2026-12-21）；后羿：**通过**（2026-12-21） |
| 8 | C7 错误格式 / 分页 / 幂等（#134） | `contracts/errors.md` | 后羿、曹操（大乔评） | 曹操：**通过**（2026-12-21，见 §2 备注 1）；大乔：**通过**（2026-12-21）；后羿：**通过**（2026-12-21） |
| 9 | C8 数据模型（#135） | `contracts/data-model.md` | 后羿、盾山、曹操（大乔评） | 曹操：**通过**（2026-12-21，见 §2 备注 2）；大乔：**修改后通过**（R-07 已改，2026-12-21）；盾山：**通过**（2026-12-21，备注：`db_password` 明文存为 P1 自托管接受项，仅平台角色可读、不得入日志 / manifest / API，W2 测试加断言）；后羿：**通过**（2026-12-21） |
| 10 | ADR-10 每应用派生 HMAC 网关密钥（W1 草稿 → 采纳） | `adr/ADR-10-per-app-hmac-key.md` | 后羿、盾山、曹操（大乔评） | 曹操：**采纳**（2026-12-21）；大乔：**通过（建议采纳）**（2026-12-21）；盾山：**通过（批准采纳）**（2026-12-21，安全评审：派生 / canonical 首行 appKey / ASCII key / 剥离伪造头与 Cookie/Authorization / ±60s / 轮换=全量重部署；验收含正向量 + 反例「他应用派生密钥签头 → 401、沙箱 env 无 MASTER_SECRET」）；后羿：**通过（采纳）**（2026-12-21：每应用派生、master 仅 api、ASCII key、轮换=全量重部署、残余风险如实记录） |
| 11 | ADR-11 前端拆分端 | `adr/ADR-11-frontend-split.md` | 鲁班、小乔、大乔、曹操 | 曹操：**确认**（2026-12-21）；大乔：**修改后通过**（R-09 已改，2026-12-21）；小乔：**通过（确认）**（2026-12-21；W2 验收提醒：NoAccess 带「返回可用端链接 / 退出登录」，UI 显隐不作鉴权，e2e 覆 4 账号 admin / developer / requester / employee）；鲁班：**通过**（2026-12-21） |
| 12 | ADR-12 Electron 桌面端 | `adr/ADR-12-desktop-electron.md` | 张良、鲁班、盾山、曹操 | 曹操：**确认**（2026-12-21）；大乔：**通过**（2026-12-21）；盾山：**通过**（2026-12-21，备注：`XINGYU_PLATFORM_URL` env 覆盖与地址页同规则校验（仅 http/https + 单一 origin）纳入 W2 验收；D-9 CI 触发口径 W3 按 ADR-12 更新）；后羿：**无异议**（2026-12-21）；鲁班：**通过**（2026-12-21）；张良：**通过**（2026-12-21，备注：env 校验与地址页同规则纳入 W2 验收、D-9 CI 触发 W3 按 ADR-12 更新、D-3 两平台验收留 W4） |
| 13 | ADR-01..09 正文（2026-12-21 补） | `adr/ADR-01…ADR-09`、`adr/README.md` | 会签 | 无异议即通过；曹操：**确认**（2026-12-21） |
| 14 | W1-27 契约落库与 issues（#153） | 已落库 / #127–#156 | PM、曹操 | **通过（补签）｜PM、曹操｜2026-12-21** |
| 15 | W1-10 sign-off（本记录，对应 #136） | `docs/architecture/W1-10-signoff.md` | PM、大乔（记录） | ✅ **定稿签收｜PM、大乔｜2026-12-21**（全部评审回齐） |

> 签字状态（2026-12-21 定稿）：**全部回齐** —— 曹操、大乔（R-01..R-09 / L-01..L-03）、小乔（R-10）、盾山（C4 / C5 / C8 / ADR-10 / ADR-12 五行通过）、后羿（C1–C8 通过 + ADR-10 通过采纳 + ADR-12 无异议）、鲁班（W1-04 含 R-10 通过、ADR-11 通过、ADR-12 通过、C6 / C7 / C3 前端相关通过；复核 PageRenderer 4 点改动通过）、张良（ADR-12 通过，备注同盾山）。结论：**无「遗留」阻断项**；C1–C8、W1-04、ADR-10 冻结，ADR-11 / ADR-12 确认。

## 2. 备注（随签字记录归档）

1. **C7 错误码口径变更说明**：`guard_test_not_confirmed` 在 API 直调返回 **409**（与 `guard_code_not_reviewed` 对齐）；PRD / 架构原写 403 / 409，此处按 C7 冻结为 409 并在 `errors.md` 说明行记录（已定不待议第 6 项同批口径）。
2. **C8 → W2 落地提醒（不改契约正文）**：Prisma schema 只能表达普通索引；C8 中的**部分唯一索引**（有效 approved review `(code_version_id) WHERE decision='approved' AND superseded_at IS NULL`、在途部署、未完成待办）与 **RLS 策略 / 角色授权**（`xingyu_app`、`xingyu_migrator`、每应用 `xingyu_app_<key>`）须落 **手写 SQL 迁移**（W2），由后羿承接、盾山验收。

## 2.1 大乔「修改后通过」修改落地（R-01..R-09，2026-12-21 曹操改，改完即视为通过）

| 编号 | 对象 | 修改条款 | 落地文件 / 改动摘要 |
|---|---|---|---|
| R-01 | C1 | `permissions` 口径统一（P1 种子预置 24 码，部署只校验 ⊆ 已注册码、不新增；P2 再放开）；示例标节选 | `contracts/app-manifest.md`：`permissions` 字段规则、校验顺序③、§2 示例前注「节选（1 page + 1 tool，完整 7 能力见 examples/capability-manifest.json）」 |
| R-02 | C2 | 内部 tool `bad_request(400)` 为内部协议码 → 422 `validation_failed`；同名码透传；executor 返回前端必须是 C7 22 码之一 | `contracts/gateway-app-sdk.md` §3 业务错误映射与 executor 约束 |
| R-03 | C3 | `missingItems` 非空 → API 直调 409 `conflict`（detail 写明缺失项数量）、UI 禁用确认并列出缺项、审计 `dev.guard.violation` | `contracts/design-plan.md` §2 jsonc 注释与末尾条目 |
| R-04 | C4 | 角色口令存放与 C8 `applications` 对齐：新增 `db_password text?`（仅平台角色可读写、不入日志 / manifest / API；明文存储为 P1 自托管接受项）；L-02 方案 B 见下 | `contracts/migrations-rls.md` §0 运行角色行 + 残余风险④；`contracts/data-model.md` §2.5 `applications` 增 `db_password` |
| R-05 | C5 | 文件目录统一为 `<tenantId>/<rootId>/<version>`（`storageKey` = `<rootId>/<version>`）；「沙箱容器不挂 docker.sock（sandbox-runner 自身挂载）」 | `contracts/jobs-and-images.md` §5 文件对象路径与沙箱条目 |
| R-06 | C6 | 业务权限改通用口径（非 `dev.*` / `app.*` / `platform.*` 前缀，示例 `trip.request.*`）；验收 #11/#12 同步 | `contracts/gateway.md` §2 D-A / D-C 行、§4 验收 11 / 12 |
| R-07 | C8 | `file_objects` 补 `root_id` + 唯一 `(root_id, version)`；`applications` 凭据列与 C4 联动；下线 / 替换释放别名（删除本应用别名行）与 C1 同句；基线引用改 PRD v1.3 / `architecture.md` v1.0-draft.5 并改章节号（§8.1 / §8.2 / §6.2） | `contracts/data-model.md` 文首对齐行、§2.5、§2.6 `file_objects`、§2.7 下线行、§3 前注；`contracts/app-manifest.md` §2 别名冲突规则补下线释放句 |
| R-08 | W1-04 | `action-dialog` 的 `action-bar` 移入必含块；写明 `cancel` 在 transitions 与内置白名单并存时的校验顺序 | `contracts/wireframe-dsl.md` §2.2 `cancel` 行、§3.0 第 5 / 6 条、§3.1 表格 `action-dialog` 行 |
| R-09 | ADR-11 | §4.3 改 Q-01 口径（`/portal/*` 需任一业务权限，仅 `dev.*` / 无业务权限 → NoAccess）；D-5 去 `trip.request.*` 硬编码 | `adr/ADR-11-frontend-split.md` D-5 行、§4.3 `/portal/*` 行 |
| R-10 | W1-04（小乔） | §4 渲染三条件 (a) 括注：内置 `create` / `view` 不要求状态机条件；`cancel` 在 transitions 中按 transition 校验 `from` / `permission` / `ownerOnly`，不在时才按内置动作；同批备注 ① action-dialog 提交动作 `capabilityKey` 必填 ② `trip-approve-list` 页级 `status-badge` 数据来源不清 → 样例去该块（表格已有 `format: "status"` 状态列） | `contracts/wireframe-dsl.md` §4、§3.0-6、§3.1、§5 条 2；`contracts/examples/wireframe-trip.json` 删 `trip-approve-list` 的 `status-badge` 块 |

**L-02 裁定（PM 2026-12-21，采纳方案 B，已落 C4 §4）**：本部门任一持 `trip.request.approve` / `trip.request.reject` 权限的审批人可审批本部门 `PENDING` 单，OR `approver_user_id = 当前用户`（被指派，可跨部门）；`approver_user_id` 作默认指派 / 展示；`trip.request.read_all` 只读、不含审批；并发两人审批：条件更新 `status='PENDING'` + `version`，仅一人成功、另一人 0 行 → 409 `conflict`（PRD §5.4）。`trip_requests_select` 的本部门审批人分支同步为 `approve OR reject`；`trip_requests_update` 策略已按方案 B 修改（`contracts/migrations-rls.md` §4）。

**修改后文件 md5（2026-12-21，供 PM 提交核对）**

| 文件 | 行数 | md5 |
|---|---|---|
| `contracts/app-manifest.md` | 106 | `97930e3d0d0a7397c1703b4f9e082940` |
| `contracts/gateway-app-sdk.md` | 206 | `da4b81a4aa750d5be38228fbe6a022db` |
| `contracts/design-plan.md` | 31 | `b586596276bafdeb685ea401f80d2445` |
| `contracts/migrations-rls.md` | 223 | `230055d5fe9953ff70de725befa8e0b2` |
| `contracts/jobs-and-images.md` | 139 | `7df83757ab08845c9ab37d57b2a3563f` |
| `contracts/gateway.md` | 80 | `3bfb9cd596d309d952b6af7bc130105f` |
| `contracts/data-model.md` | 192 | `34567470d2503dc25d716449ef6091ba` |
| `contracts/wireframe-dsl.md` | 137 | `286b63e27f01d1dbdee12eac9c469b40` |
| `contracts/examples/wireframe-trip.json` | 164 | `3c7ad6a881b40de0264dfe15a56cf0c9` |
| `adr/ADR-11-frontend-split.md` | 96 | `085aaf45689f352299379bf678b9fff9` |

## 3. 实现偏差口径（W1-04 线框 DSL ↔ `packages/ui/src/PageRenderer.tsx`）

样例 `examples/wireframe-trip.json` 与 `contracts/wireframe-dsl.md` 一致，不修改契约与样例；实现按下列映射修正（owner：鲁班，W2）：

| # | 契约（`wireframe-dsl.md §2`） | 现状（W1 基线） | 口径 |
|---|---|---|---|
| 1 | `ActionRef.variant?: "primary" \| "default" \| "danger"` | `ActionRef.variant` 用 shadcn 联合（`default \| secondary \| outline \| ghost \| danger`），`primary` 被回退为 `default` | 类型改 `primary \| default \| danger`；渲染映射：`primary` → Button `default`（实心主色）、`default` → `outline`、`danger` → `destructive`（`components.tsx` 补 `destructive` 变体） |
| 2 | `ActionRef.confirm?: boolean`；`confirm: true` 先弹 DSL `action-dialog`（含 `commentRequired` 意见字段） | `confirm?: string` + `window.confirm(action.confirm)`：`true` 会弹「true」且绕过 `action-dialog` / `commentRequired` | `confirm` 改 `boolean`；`true` 走 DSL `action-dialog`（`commentRequired`：reject 必填 / approve 可选）；移除 `window.confirm` 路径；P1 不做字符串文案 |

- 验收：5 页渲染；详情页 3 个动作（approve / reject / cancel）弹 dialog；主按钮样式断言。
- 溯源：小乔 2026-12-21 提出并确认口径；鲁班已转 W2 worker（dispatch `ctx_ca3b5e6c92ff`）执行。

## 4. 相关已定口径（不改契约，供实现对齐）

- **Q-01（PM 2026-12-21，以 PRD 为准）**：`/portal/*` 需任一业务权限（`isBusinessPermission()`：非 `dev.*` / `app.*` / `platform.*` 前缀）；仅含 `dev.*` 或无业务权限的已登录用户访问 → 渲染 `NoAccess` 通用空态 + 返回可用端链接（不 404、不泄露）；`/dev/*` 需任一 `dev.*`；**无服务端路径门禁**，API 侧仍 403 `forbidden`。
- **E20**：`/` → 302 `/login`（Web 登录页调 `/me` 按 D-A 落地）。
- **Q14**：每应用 schema `app_<key>` + 每应用运行角色 `xingyu_app_<key>` + `xingyu_migrator`。
- **已定不待议 6 项**（PM 2026-12-20）：确认单 5 分钟；沙箱 app `/healthz` 30s / 生产 60s；幂等冲突 409 `conflict`；关键写接口路径以 C7 §3 为准；迁移前备份保留 3 份；确认单状态集 `pending | used | expired`。

## 5. 遗留项（非阻断，须跟踪）

- **L-01**：**已确认（2026-12-21，后羿 + PM）**：镜像 tag 的 `<org>` 默认 `RainManGO`，`build arg` 可覆盖。
- **L-03**：D5 仓库组织 / 镜像命名空间最终确认（owner：PM；截止 W2 D2，待定）。
- **L-02**：已由 PM 2026-12-21 裁定方案 B 并落 C4 §4（见 §2.1）。
- L-04+：其余评审人回签后如有遗留，补登。

## 6. 定稿后动作（2026-12-21 已执行）

- [x] 本记录逐项补全全部评审结论与日期 → 定稿（PM、大乔签收 2026-12-21）
- [x] ADR-10 状态改「已采纳」（2026-12-21 W1-10 提前评审通过）；`adr/README.md` 与 `docs/architecture.md §13.2` 状态更新（ADR-10 转采纳、ADR-11/12 正文路径去「待落库」）
- [x] `contracts/README.md` 状态改「W1 已冻结（2026-12-21 提前评审）」
- [ ] 关闭 #136（待 PM 提交 PR 合并后）
