# C3 · 权限码与角色种子（W1-03）

- owner：曹操（小乔、大乔、后羿 review；W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**
- 落点：`docs/architecture/contracts/permissions-roles.md`；种子：`prisma/seed.ts`
- 本文为 C3 拆分文件之一（原 C3 一体稿）：§1 ModuleSpec、§4 content_hash 规则与测试向量、§5 哈希绑定与冻结语义在 [module-spec.md](module-spec.md)；§2 DesignPlan 在 [design-plan.md](design-plan.md)；§3 权限码与角色种子在 [permissions-roles.md](permissions-roles.md)。章节号沿用原 C3，跨文档引用（C3 §x）不变。
- 线框 DSL 单独见 [wireframe-dsl.md](wireframe-dsl.md)

## 3. 权限码与角色种子（PRD §2.5 落地命名）

**合计 24 个权限码**：业务 5 + 开发 12 + 应用 3 + 平台 4（2026-12-20 核对修正：此前误写 21）。

**业务权限（出差申请）**
`trip.request.create`、`trip.request.cancel`、`trip.request.approve`、`trip.request.reject`、`trip.request.read_all`

**开发链路权限**
`dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.edit`、`dev.plan.comment`、`dev.plan.confirm`、`dev.code.generate`、`dev.code.edit`、`dev.code.review`、`dev.test.run`、`dev.test.confirm`、`dev.report.view`

**应用权限**
`app.deploy`、`app.rollback`、`app.offline`

**平台权限**
`platform.capability.write`、`platform.audit.read`、`platform.identity.manage`、`platform.todo.reassign`

**角色种子矩阵（`prisma/seed.ts`，与文档一致；P1 允许兼岗，PRD §2.5 注）**

| 角色 key | 中文名 | 权限 |
|---|---|---|
| `platform_admin` | 平台管理员 | 全部 `platform.*` + `app.*` + `dev.*` + 业务权限（`trip.request.*`） |
| `developer` | 开发者 / 工程师（使用方） | `dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.edit`、`dev.plan.comment`、`dev.plan.confirm`、`dev.code.generate`、`dev.code.edit`、`dev.code.review`、`dev.test.run`、`dev.test.confirm`、`dev.report.view`、`app.deploy`、`app.rollback` |
| `requester` | 需求方 / 业务客户 | `dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.comment`、`dev.plan.confirm`、`dev.report.view` |
| `employee` | 申请人 | `trip.request.create`、`trip.request.cancel` |
| `approver` | 审批人 | `employee` 全部 + `trip.request.approve`、`trip.request.reject` |

- 说明：`developer` 含 `dev.code.review`、`dev.test.confirm` 是 P1 允许兼岗（PRD §2.5 已定；PM 2026-12-20 同意，以大乔要求为**前提：每次动作记录所任角色 `acting_role` 并写审计**，见 C8 `code_reviews.acting_role` / `dev_confirmations.acting_role`）；P2 收紧角色分离（方案确认人 ≠ 生成人、reviewer ≠ 生成人）。
- 另：`trip.request.read_all` 仅种子给 `platform_admin`；`platform.todo.reassign` 仅 `platform_admin`。
- 权限码变更：新增需改 `permissions` 种子 + 本表 + PRD 同步；应用 manifest `permissions` ⊆ 平台已注册权限码，否则部署失败。
