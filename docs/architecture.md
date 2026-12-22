# 星宇 AI 开发平台 · 架构文档

| 项 | 内容 |
|---|---|
| 文档版本 | v1.0.2（W1-10 定稿冻结；契约变更 C7-2026-12-21-01、C3/C7/C8-2026-12-22-01（模型配置管理 + F17 对话开发最小入口），见 §16.5） |
| 日期 | 2026-12-22 |
| 状态 | **定稿冻结（W1-10 提前评审 2026-12-21 签字；签字记录见 `docs/architecture/W1-10-signoff.md`）**：以 `docs/prd.md` v1.4（v1.3 定稿 + 2026-12-22 E22–E23 增补）为唯一需求基线，整合架构修订 v1.1（P1-M）、ADR-11、ADR-12 与 W1 契约 C1–C8 / W1-04；C1–C8 + W1-04 冻结，ADR-10 采纳、ADR-11 / ADR-12 确认；后续契约变更走变更记录并知会 PM |
| 主笔 / 维护 | 曹操（架构） |
| 评审 / 相关人 | PM、大乔、小乔、后羿、鲁班、盾山、张良 |
| 需求基线 | `docs/prd.md` v1.4（997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`；v1.3 定稿 + 2026-12-22 E22 模型配置管理 / E23 自然对话开发最小闭环入口增补）；变更须走 PR / 评审 |
| 落库目标 | `docs/architecture.md`；契约目标目录 `docs/architecture/contracts/`；ADR 目标目录 `docs/architecture/adr/` |
| 读者 | 新加入的开发 / 测试 / 设计 / 社区贡献者；评审人；运维与交付人员 |

> 阅读约定：本稿中的「P1」均指 P1-M（按现有团队最小范围，6 周时间盒）；「P1.5」「P2」「P3」为后续迭代。带「起点值 / 需实测 / 估算」标注的数字为未验证假设，以 W4–W6 校准与压测为准。人日与排期口径见 §12.6。

## 目录

1. [文档定位、依据与状态](#1-文档定位依据与状态)
2. [系统总览与五段闭环](#2-系统总览与五段闭环)
3. [技术栈与选型](#3-技术栈与选型)
4. [逻辑架构与模块边界](#4-逻辑架构与模块边界)
5. [部署拓扑与运行环境](#5-部署拓扑与运行环境)
6. [数据架构](#6-数据架构)
7. [接口与契约](#7-接口与契约)
8. [核心流程](#8-核心流程)
9. [前端架构与桌面端](#9-前端架构与桌面端)
10. [安全架构](#10-安全架构)
11. [NFR1–NFR8 对照](#11-nfr1nfr8-对照)
12. [开源与交付工程](#12-开源与交付工程)
13. [ADR 与决策索引](#13-adr-与决策索引)
14. [风险、约束与演进](#14-风险约束与演进)
15. [追溯矩阵](#15-追溯矩阵)
16. [附录](#16-附录)

---

## 1. 文档定位、依据与状态

### 1.1 文档定位

本文档是星宇 AI 开发平台的**正式系统架构说明**，面向后续开发、测试、设计、社区贡献者与评审人，回答四个问题：

1. 系统由哪些部件组成，边界与依赖方向是什么；
2. 关键需求（五段闭环、AI 开发全流程、一键部署、门户、权限与数据隔离、协作能力）在架构上如何落地；
3. 每个关键决策的代价、风险、退出路径与复审条件是什么；
4. 需求如何追溯到组件、契约与验收门禁。

本文档**不是修订记录**；W1 契约的逐字段细节以 `docs/architecture/contracts/` 下的契约文档为准，本文档给出摘要、绑定关系与索引。

> **定位澄清（老板 2026-12-20，PRD §1）**：平台本体（基座、生成器、网关、能力注册表、门户、部署、沙箱、权限与审计）才是产品主体；**业务应用不是平台的重点**——出差申请单（F2，§2.5 / §8.6）只是 P1 用来验收整体平台的示例 / 测试用例（测试夹具），不是交付重点。平台通用能力不为出差申请单开特例；「第二个模块零改平台」是平台通用性的验收方向。

### 1.2 依据与优先级

| 层级 | 文档 | 作用 | 优先级 |
|---|---|---|---|
| 1 | `docs/prd.md` v1.4 | 唯一需求基线（五段闭环、F0–F40、NFR1–NFR8、P1-M 范围、验收与异常边界；v1.4 增补 E22–E23） | 最高；需求冲突以 PRD 为准 |
| 2 | 本文档 | 系统架构、模块边界、部署、数据、安全、NFR 对照、追溯 | 架构冲突以本稿 + W1-10 签字为准 |
| 3 | ADR-01…ADR-12（W1 起含 ADR-11 / ADR-12） | 关键决策的理由、代价、风险、退出路径 | 决策冲突以最新 ADR 为准 |
| 4 | W1 契约 C1–C8 + W1-04 线框 DSL | 字段级 / 协议级 / 错误码 / 表结构 / 事件契约 | 实现细节以契约为准；契约变更需 W1-10 记录 |

上游输入：老板 2026-12-20 决策（P1-M 范围、D3 主机、D5 仓库、D7 人力、D8 前端拆分、D9 Electron 桌面端 + 新增张良承接、本地 DeepSeek、先内部自测）；PM 2026-12-20 决策（D1 / D2 / D4 / D6、Q14 每应用 DB 隔离）；架构修订 v1.1（冻结版，P1-M）；ADR-11、ADR-12；W1 契约草稿 C1–C8、W1-04。

### 1.3 状态与生效

- **状态：草案**。W1-10 契约评审（暂定 2026-12-25 14:00，周五）逐章确认并签字后冻结为 v1.0。
- 契约草稿、架构草稿与 issue 草稿目前保留在草稿目录，**不直接落库、不建 GitHub issue、不 commit / push**；落库与提交由老板决定。
- 签字后变更规则：需求变更改 PRD 并升版本；架构变更走 ADR 或本文档 PR；契约字段变更在 W1 后须记录变更说明并同步契约文档与实现，不得静默修改。

### 1.4 口径基准（全文档统一）

| 口径 | 值 | 说明 |
|---|---|---|
| 权限码 | **25 个**（业务 5 + 开发 12 + 应用 3 + 平台 5） | 名单见 §2.4 / C3 §3；`platform.model.manage` 为 2026-12-22 增（C3-2026-12-22-01） |
| 角色种子 | **5 个**：`platform_admin`、`developer`、`requester`、`employee`、`approver` | C3 §3 |
| 出差申请示例能力 | **7 个**：4 page + 3 tool | 示例应用（F2，P1 平台验收用例）经平台注册后的样子；见 §2.5 / C1 |
| 平台表 | **30 张**新建 / 改造平台表（含 `idempotency_keys`） | C8 §1；`model_configs` 为 2026-12-22 增（C8-2026-12-22-01） |
| 视图 | **1 个**：`user_directory`（视图，非表） | C4 §5 |
| 应用自有表 | **2 张**：`trip_requests`、`trip_request_events`（`app_trip_request` schema） | C4 / C8 |
| 平台工期 | **6 周**（W1–W6），之后 P1.5 = W7–W8 | PRD §8.1 |
| 人力口径 | BE **29.25–29.75 / 30** 人日；FE **25.5–26.25 / 30**（另加联调 / 评审约 3 → ≈28.5–29.25，余量 **0.75–1.5**）；QA **12.0 / 30**（11.0 + 桌面端验收 1.0）；桌面端 **张良增量 3.0–4.0 人日**（另 W1 占位 + CI 骨架约 0.25）+ 盾山验收 1.0 + BE 0 | 见 §12.6 |
| 桌面端 | `apps/desktop`，Electron 单壳加载平台同源 Web；P1 内部测试包（macOS + Windows，未签名）；**P1 不做 `electronFuses`（列 P1.5）；图标未交付前先用 electron-builder 默认图标** | ADR-12；§9.6 |
| 根路由 | `/` → **302 `/login`**；已登录访问 `/login` 调 `/me` 按 D-A 落地 | C6；§5.5 / §9.2 |
| 范围 | **F33 通知、F39 待办留在 P1**；F8 门户反馈顺延 P1.5；P1-M 11 条降级见 §12.6 | PRD §8.1 |
| 延迟项 | F8、导出、完整管理后台、行级评论 / 并排 diff、F33 偏好 UI、F39 改派 UI、F40 版本 / 配额 UI、完整 e2e 矩阵与覆盖率门槛、任意版本回滚 UI、`electronFuses`、签名 / 公证等 → P1.5（W7–W8）或 P2 / P3 | PRD §8.2；架构 v1.1 §13.4 |

> 口径说明：F8 迭代归属为 P1.5（PRD §7.1）；桌面端 `electronFuses` 列 P1.5 加固项、图标未交付前先用 electron-builder 默认图标（PRD v1.3 §1 line 85 已同步；当前基线 v1.4：997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`）；跨草稿 6 项口径已由 PM 于 2026-12-20 裁定统一（§16.4）。

---

## 2. 系统总览与五段闭环

### 2.1 产品定位

**面向中小企业的开源 AI 开发底座 + 超级门户智能体：按标准快速开发业务应用，一键部署，发布后由智能体用自然语言精准定位功能。**

- 开源、可自托管、MIT、数据不出域；模型 BYO key（试点用老板本地部署的 DeepSeek）；
- 标准 AI 开发底座：身份 / 权限 / RLS / 审计 / 能力注册表 / 应用管理与部署开箱即用；
- AI 开发全流程（F17–F24）：对话 → 方案 → 确认 → 生成代码 → 人工 review → 自动化测试 → 报告 → 人工确认 → 一键部署；
- 超级门户智能体：权限先于召回、写操作必须确认、模型故障可降级到别名 / 词法 / 菜单；
- 生成物可读、可审查、可手改、可导出；AI 不自由写代码，生成受基座模板与规约约束。
- **定位澄清**：业务应用不是平台的重点——出差申请单（F2）只是 P1 验收整体平台的示例用例 / 测试用例，不是交付重点；平台本体（基座、生成器、网关、能力注册表、门户、部署、沙箱、权限与审计）才是产品主体；平台通用能力不为出差申请单开特例，第二模块零改平台为通用性验收方向。

### 2.2 五段闭环

```mermaid
flowchart LR
    A["① 标准 AI 开发底座<br/>身份·RBAC·RLS·审计·能力注册表·部署"] --> B["② AI 对话开发（F17–F24）<br/>对话→规约→方案→生成→review→测试→报告"]
    B --> C["③ 一键部署（F16）<br/>构建→迁移→启动→健康检查→切流"]
    C --> D["④ 发布后能力自动注册（F3）<br/>同事务 DEPLOYED→PUBLISHED→PORTAL_MATCHABLE"]
    D --> E["⑤ 超级门户智能体（F4/F5）<br/>自然语言定位→确认→执行"]
    E -.->|"能力与反馈驱动下一轮"| B
```

| 段 | 名称 | 操作者 | 对应功能 | P1 验收锚点 |
|---|---|---|---|---|
| ① | 标准 AI 开发底座 | 平台管理员 / 创建者 | F1、F3、F6、F7、F9、F0 | 一条命令起平台；登录 / 权限 / RLS / 审计可用；跨租户查询 0 行 |
| ② | AI 对话开发 | 需求方 / 业务客户 + 开发者 / 工程师 | F17–F24（+ F0） | 出差申请单从对话 → G1 → G2 → F20 → G3 → F22 → G4 全链路留痕、可退回、绑定版本 |
| ③ | 一键部署 | 有 `app.deploy` 权限的人（管理员与开发者均含） | F16 + F24 解锁 | 仅 G4 后解锁；部署成功可访问；升级 / 回滚可用；失败旧版继续服务 |
| ④ | 发布后能力自动注册 | 系统（切换事务内） | F16 + F3 | 健康检查通过并切活跃指针即自动发布并注册 page / tool 能力；无二次发布按钮；下线为管理动作 |
| ⑤ | 超级门户智能体 | 业务使用者 | F4、F5 | 五态正确；写操作确认后执行；无权限不泄露；模型故障可走菜单 |

**五段闭环护栏（服务端强制，不只 UI）：**

1. 未确认方案（G2）不得进入代码生成（F20）；
2. 代码未通过人工 review（G3）不得进入测试 / 测试通过状态（F23）；review 驳回不得进入测试通过；
3. 未通过人工确认测试报告（G4）不得部署（F16 / F24）；
4. 确认后冻结的方案 / 代码 / 报告版本不可原地修改，只能产生新版本并重新确认；
5. 所有确认、驳回、部署动作写审计，绑定 artifact 版本与 `content_hash`。

### 2.3 端规划

P1 前端 = **两个 Web 端 + 一个 Electron 桌面端**（ADR-11、ADR-12）：

| 端 | 目录 | 入口 / 首屏 | 面向角色 | 包含 |
|---|---|---|---|---|
| 开发端 | `apps/web-dev` | `/dev/*`；首屏 = 开发会话工作台（会话列表 + 新建对话；按 G1→G2→G3→G4→部署阶段导航） | 需求方、开发者、平台管理员 | 开发工作台（F17–F24、部署入口、待办 / 通知最小集）+ 管理后台只读最小页（F7：应用 / 部署日志、能力列表、审计查询、开发会话列表、待确认改派） |
| 运行端 | `apps/web-portal` | `/portal/*` 与 `/login*`；首屏 = 门户命令框（⌘K）+ 授权菜单兜底 | 业务使用者（申请人、审批人）、门户使用者 | 超级门户（F4/F5：五态含 denied、confirm_action）+ 已发布业务应用页壳（`/app/:appKey/*` 入口 / 导航）+ 共用 `/login` 页面 |
| 桌面端 | `apps/desktop` | Electron 壳加载平台根 `/` → 302 `/login`，按 D-A 落地 | 内部测试用户（macOS + Windows） | 单窗口 Electron 壳：加载平台同源 Web 两端，复用 Cookie / CSRF / 全部 Web 能力；不做独立账号 / 权限 / 接口；P1 内部测试未签名包 |

- **同源硬约束**：单一 origin；`/dev/*`、`/portal/*`、`/login*`、`/api/*`、`/app/:appKey/*`、`/healthz`、`/readyz` 同域不同路径；不做跨子域；Cookie `xingyu_session`（Path=/）同源共享，Cookie / CSRF 零改动。
- **登录落地（D-A）**：单一 `/login`（页面归运行端 `web-portal`，接口在 `api` `/api/v1/auth/*`）。`next` 合法（相对路径：`/` 开头且非 `//`）→ 回跳原目标；否则有任一 `dev.*` 权限 → `/dev/`；仅业务权限 → `/portal/`；兼岗默认 `/dev/`，可切换。
- **切换入口（D-C）**：开发端右上「进入门户」（具任一业务权限——非 `dev.*` / `app.*` / `platform.*` 前缀的权限码，示例 `trip.request.*`——可见）；运行端菜单底部「开发工作台」（具 `dev.*` 权限可见）；按 `/me` 的 `permissions` 显隐；单击切换，不换会话、不二次登录。
- **无权限访问另一端**：无服务端路径门禁；应用内 NoAccess 空态 + 返回可用端链接，不 404、不泄露；API 为 403 `forbidden`。

### 2.4 角色、权限与数据范围

**25 个权限码**（C3 §3，冻结口径；`platform.model.manage` 为 2026-12-22 增，C3-2026-12-22-01）：

| 分组 | 数量 | 权限码 |
|---|---|---|
| 业务（示例应用：出差申请） | 5 | `trip.request.create`、`trip.request.cancel`、`trip.request.approve`、`trip.request.reject`、`trip.request.read_all` |
| 开发链路 | 12 | `dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.edit`、`dev.plan.comment`、`dev.plan.confirm`、`dev.code.generate`、`dev.code.edit`、`dev.code.review`、`dev.test.run`、`dev.test.confirm`、`dev.report.view` |
| 应用 | 3 | `app.deploy`、`app.rollback`、`app.offline` |
| 平台 | 5 | `platform.capability.write`、`platform.audit.read`、`platform.identity.manage`、`platform.todo.reassign`、`platform.model.manage` |

**5 个角色种子**（`roles` / `role_permissions` 种子，可编辑）：

| 角色 key | 中文名 | 权限 |
|---|---|---|
| `platform_admin` | 平台管理员 | 全部 `platform.*` + `app.*` + `dev.*` + 全部业务权限（示例 `trip.request.*`，含 `read_all`） |
| `developer` | 开发者 / 工程师（使用方） | 开发 12 个权限（含 `dev.code.review`、`dev.test.confirm`）+ `app.deploy`、`app.rollback` |
| `requester` | 需求方 / 业务客户 | `dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.comment`、`dev.plan.confirm`、`dev.report.view` |
| `employee` | 申请人 | `trip.request.create`、`trip.request.cancel` |
| `approver` | 审批人 | `employee` 全部 + `trip.request.approve`、`trip.request.reject` |

- **兼岗（P1 允许）**：每次动作记录所任角色 `acting_role` 并写入审计 `params.actingRole`；改派待确认单留痕 `dev.confirmation.reassigned`；P2 收紧角色分离（方案确认人 ≠ 生成人、reviewer ≠ 生成人）。
- **权限即查即用**：每请求从 DB 实时加载权限，不做长缓存；撤权立即生效。
- **模型配置管理（2026-12-22 增，C3-2026-12-22-01）**：`platform.model.manage` 仅 `platform_admin` 持有（`platform.audit.read` 不满足）；管理租户级模型配置（§7.11 `/api/v1/admin/model-configs*`，C8 §2.9），供门户路由与 F17 对话共用的 resolver 读取；`model_configs` 不加入应用角色平台表白名单。
- **数据范围（出差申请）**：申请人只看自己的；审批人看本部门 / 被指派待审批 + 自己已处理；管理员 `trip.request.read_all` 看全部。数据范围由应用 RLS 策略 + 服务端校验共同实现。**部门口径（P1 单部门模型）**：用户只有 `users.department_id`（主部门）；同一人跨部门兼职 P1 不支持，按当前（主）部门数据范围判断；多部门 P1.5 / P2。

### 2.5 示例业务：出差申请单（F2）与能力清单

> 出差申请单（F2）是 P1 验收整体平台的**示例业务 / 测试用例（测试夹具）**，不是交付重点；下列能力清单只是该示例应用经平台生成 / 部署 / 注册后的样子，平台通用能力不为它开特例（见 §1.1 / §2.1 定位澄清）。

- 状态机：`PENDING → APPROVED / REJECTED`；`PENDING → WITHDRAWN`（申请人撤回）；条件更新 + 乐观锁 `version`；非法流转 409 / 422；并发审批 / 审批与撤回并发只有一个成功。
- 字段：事由 / 标题、目的地、开始日期、结束日期、预计费用（元）、申请人、审批人、审批意见、状态、version；附件（`fileRef`，最多 5 个）。
- 审批意见：`commentRequired`（reject = true 必填，approve = false 可选填）。
- **7 个能力**（4 page + 3 tool，与 capability-manifest 一致）：

| 能力 key | 类型 | permissionCode | 说明 |
|---|---|---|---|
| `trip.request.list` | page | `trip.request.create` | 我的出差申请（列表） |
| `trip.request.approve.list` | page | `trip.request.approve` | 待我审批（数据范围：本部门 / 被指派待审批） |
| `trip.request.create` | page | `trip.request.create` | 新建出差申请（表单页） |
| `trip.request.detail` | page | `trip.request.create` | 出差申请详情（数据范围同 §2.4） |
| `trip.request.approve` | tool | `trip.request.approve` | 通过出差申请（审批意见可选） |
| `trip.request.reject` | tool | `trip.request.reject` | 驳回出差申请（审批意见必填） |
| `trip.request.cancel` | tool | `trip.request.cancel` | 撤回出差申请（ownerOnly） |

### 2.6 质量属性与架构原则

| 属性 | P1 量化目标 | 架构手段 |
|---|---|---|
| 安全（不可妥协） | 越权 = 0；错误执行 = 0；生成代码越界 = 0；三条确认护栏 0 违反 | 非 owner 角色 + 事务内 RLS GUC + FORCE RLS；服务端 guard；artifact 白名单；沙箱隔离；网关剥离并签名；每应用派生密钥与 schema / 角色隔离 |
| 可靠性 | 部署失败旧版继续服务；测试 fail closed；审计完整率 100%；无僵尸容器 / 卷 | 单活跃指针蓝绿切换；状态机 + 迁移前备份 + 加法迁移；业务表为事实源 + outbox；`finally` 清理 + 启动对账 |
| 性能 | 门户 route p95 ≤ 2.5s；一键部署 p95 ≤ 5 分钟；发布 → 门户可匹配 ≤ 60s（实际切换事务后 ≤ 2s） | 别名快路径 ≤ 50ms + LLM ≤ 2s 超时；构建不跑 `npm install`；能力注册与切流同事务；路由缓存 TTL ≤ 2s |
| 可维护性 | 平台模块化单体，依赖方向受约束；生成物可读可手改；OpenAPI 生成前端类型 | Nest 模块边界；`generator-core` 单一来源；`@xingyu/app-sdk` 共享契约；前后端统一 TypeScript |
| 可复现 | 模板版本、镜像版本、代码 hash 全程可追溯 | `templateVersion` 绑定 CodeVersion / TestRun / Deployment；`content_hash` 规则 C3 §4 |
| 成本 | 单机可跑；开源零许可成本；主机最低 4C / 8GB / 40GB SSD（未验证，需实测） | 去掉 Redis / 向量服务；沙箱并发 = 1；依赖预烧 |

**架构原则**：目标驱动、约束优先；简单胜于复杂（能用平台模块化单体 + 独立应用容器解决，不引入额外中间件）；演进式架构（每项决策带复审条件与退出路径）；识别并隔离变化（业务应用、模型、存储、通知渠道均藏于接口后）；失败是常态（每个关键依赖都设计降级、重试、隔离与对账）；可度量、可治理。

### 2.7 非目标（P1 不做）

- P2：RAG 知识记忆（F10/F12）、语义元数据与动态页面（F11）、门户向量召回（F25）、方案版本对比（F26）、回归测试（F27）、驳回重生成优化（F28）、部署前预览环境（F37）、预览中对话调整（F38）、第二个业务模块接入。
- P3：RSI（F13–F15）、K8s / 多节点（F29）、监控告警（F30）、OIDC/SSO（F31）、导出报表（F34）、多语言 / 移动端（F35）、模板市场（F36）。
- 通用拖拽零代码；AI 自由写代码 / 自动改源码；未确认的门户写操作；邮件 / IM / 第三方通知通道；对象存储实现（只留接口）；多节点高可用；桌面端签名 / 公证 / 自动更新 / 托盘 / 深链 / Linux 包。

---

## 3. 技术栈与选型

### 3.1 技术栈总表

| 层 | 选型 | 说明 |
|---|---|---|
| 语言 | TypeScript（前后端统一） | 共享类型（`packages/api-types`、`@xingyu/app-sdk`、`generator-core`） |
| 前端 | React + Vite + Tailwind CSS + shadcn/ui | 两个独立 Vite 应用 `apps/web-dev`、`apps/web-portal`；共享 `packages/ui`、`packages/api-types` |
| 桌面端 | Electron（精确版本锁定）+ electron-vite（或 tsc）+ electron-builder | `apps/desktop` 仅 main + 最小 preload；不内置 renderer / Web 代码；P1 不签名 / 不公证 |
| 后端 | NestJS + Fastify | 模块化单体；内置 gateway；Swagger / OpenAPI；入口 `main.ts` / `worker.ts` / `migrate.ts` / `runner.ts` |
| 数据 | PostgreSQL 17 + pgvector（预留）+ pg_trgm | 平台表 + 应用 schema；Prisma 5/6 作为 ORM 与平台迁移基线；应用迁移为纯 SQL；不用 Supabase |
| 队列 | pg-boss（PG 内队列） | 不引入 Redis / Kafka；业务表是事实源 + outbox 补偿 |
| 生成器 | `packages/generator-core` + `templates/app-base` + `@xingyu/app-sdk` | F0 CLI 与 F20 共用；确定性渲染，F20 零 LLM；`artifact-validator` 越界校验 |
| 模型 | OpenAI 兼容接口；试点本地部署 DeepSeek；开源 BYO key | F17 对话抽取 60s、F18 文本 60s、F4 选候选 2s；超时 / 失败可降级；不接 embedding（P1） |
| 部署 | 单机 Linux + Docker Compose v2 + Caddy | 单 caddy 容器托管两份 Web 静态产物；`migrate` 一次性；`deploy-runner` / `sandbox-runner` 启停容器 |
| 测试 | Vitest / Jest + supertest + Playwright（Chromium）；契约测试 | 关键 API 用例 + 1–2 条 Playwright 冒烟；覆盖率分母 = 生成器产出文件行（P1 只记基线） |
| CI | GitHub Actions | lint / typecheck / test / build / 镜像 / 许可证扫描 / gitleaks / Trivy（报告）/ DCO / `desktop-package` |
| 开源许可 | MIT | 个人 GitHub 组织；一直公开；DCO（`git commit -s`） |

### 3.2 关键技术决策与理由

| 决策 | 选型 | 理由 | 代价 / 退出路径 |
|---|---|---|---|
| 全栈 TypeScript | React + NestJS | 类型贯穿 API / 生成代码 / 应用 SDK；团队熟悉；模板生成产物可读、可手改 | 深 JS 生态依赖治理 → 许可证白名单 + 依赖锁定 |
| 不用 Supabase | 自建 Nest + PG + Prisma | 单机可自托管、权限与 RLS 可控、无外部云依赖 | 身份 / 存储 / 实时推送自行实现（P1 不需要 Supabase 实时能力） |
| 业务应用承载（ADR-01 / D1） | 平台本体模块化单体；业务应用独立容器经网关 `/app/:appKey/*` | 按应用独立升级 / 回滚 / 下线；失败旧版继续；沙箱与生产共用 `app-runtime` 镜像；第二模块零改平台 | +网关 / 签名 / 跨进程 tool 调用开发量；网关为单机 P1 请求路径单点；退出：W3 末端到端不通则回退内嵌方案（不推荐） |
| 版本链存储（ADR-03） | DB 表 + `code_version_files` + 文本 diff | 不引入外部 Git；与事务 / 审计 / RLS 同库；沙箱与部署直接从 DB 物化 | 无分支 / 合并；大二进制不适合 → `ArtifactStore` 预留对象存储 / Git 退出路径 |
| 代码生成（ADR-04） | 模板 + 规约驱动；LLM 仅 F17 抽取与 F18 文本 | 可审查、可手改、越界 0 可控；与离线沙箱 / 预烧镜像一致 | 模板只能覆盖固定页面 / 状态机模式；扩展需升 `templateVersion` |
| 测试沙箱（ADR-05） | 同机 `sandbox-runner` 一次性隔离容器组，串行并发 1，fail closed | 单机可用、无外网、无密钥；与生产同镜像 | runner 挂 `docker.sock`（D4 已接受风险）；退出：gVisor / 独立 runner（P3） |
| 文件存储（ADR-06） | 本地磁盘适配器 + DB 元数据 + 鉴权流式下载 | 单机零外部依赖；元数据可审计；对象存储只留接口 | 本地盘单点 → 每日备份；多节点时落地 S3 适配器 |
| 通知 / 待办（ADR-07） | 事务内写表 + 幂等去重 + 权限过滤；无 WebSocket | 与业务写同事务，不丢不重；不引入推送服务 | 无实时推送（30s 轮询 + 聚焦刷新）；失权由查询侧过滤 |
| 门户召回（ADR-08） | 别名快路径 + pg_trgm 词法 + LLM 仅在授权候选内选；五态含 denied | 简单、可控、无向量服务；权限先于召回；模型故障可降级 | 词法对口语弱于向量；P2 按漏召回集决定是否上 pgvector |
| 流程编排（ADR-09） | 服务端状态机 + guard 服务 + 业务表事实源 + outbox | 护栏不依赖 UI；异步可靠可对账 | 每个门控多一次 DB 校验（可忽略） |
| 前端拆分（ADR-11 / D8） | 两个 Vite 应用 + 同域路径 + 单 caddy 托管 | 边界清晰、独立构建、共用登录态；不新增服务 | FE +2.0–2.75 人日（已计入）；共享包抽取略紧；P2 可拆容器 / 子域，路径不变 |
| 桌面端（ADR-12 / D9） | Electron 单壳加载 Web 两端 | 零重写 UI、零后端改动、零新服务；复用 Web 全部能力 | 包体约 100MB+、内存较高（未实测）；未签名安装摩擦；P1.5 补 `electronFuses`、签名与更新 |
| 门户 / 模型 | 本地 DeepSeek 试点；开源 BYO key；可关闭模型降级 | 数据不出域；不设月预算上限；降级路径保证可用 | 需 GPU 主机（另计）；P1 不接 embedding |

### 3.3 依赖与版本策略

- 所有生成代码依赖 **⊆ 模板锁定依赖集**，P1 不允许生成代码临时新增依赖；依赖预烧进 `app-builder` / `app-runtime` / `sandbox-test` 镜像。
- `templateVersion` 格式 `^\d+\.\d+\.\d+\+sha256\.[0-9a-f]{12}$`；对 `templates/app-base/**` + `packages/app-sdk/**` 按 C3 §4.2 规则取 `code_hash` 前 12 hex，与 semver 拼接。
- 镜像 tag 与 `templateVersion` 绑定，保留最近 3 个模板版本镜像；升级模板 = 升 `templateVersion` + 重建镜像。
- Electron 精确锁定版本；升级视同换包重测。桌面端 `devDependencies` 仅 `electron`（精确版本）+ `electron-builder`（+ 可选 `electron-vite`），运行时依赖 0。
- 许可证白名单：MIT / Apache-2.0 / BSD-2 / BSD-3 / ISC / 0BSD / Unlicense；拒绝 GPL / AGPL 进入运行依赖。

---

## 4. 逻辑架构与模块边界

### 4.1 仓库与代码结构（目标形态）

```text
xingyu-ai-platform/
├── LICENSE · README.md · CONTRIBUTING.md · CODE_OF_CONDUCT.md · SECURITY.md · CHANGELOG.md
├── .env.example
├── .github/workflows/ci.yml
├── docs/
│   ├── prd.md
│   ├── architecture.md                 # 本文档
│   ├── architecture/adr/               # ADR-01..12
│   ├── architecture/contracts/         # C1–C8 + wireframe-dsl
│   ├── deploy.md · dev-standard.md · capability-guide.md · faq.md
├── docker/
│   ├── Dockerfile.api                  # api / worker / migrate / runner 共用镜像、不同入口
│   ├── Dockerfile.app-builder          # xingyu/app-builder:<templateVersion>
│   ├── Dockerfile.app-runtime          # xingyu/app-runtime:<templateVersion>
│   ├── Dockerfile.sandbox-test         # xingyu/sandbox-test:<templateVersion>（含 Playwright Chromium）
│   ├── Dockerfile.caddy                # 多阶段构建，打进 web-dev/dist + web-portal/dist
│   ├── init-db.sql                     # 角色、扩展、基础授权
│   └── compose.yml
├── apps/
│   ├── api/                            # NestJS + Fastify；entry: main.ts / worker.ts / migrate.ts / runner.ts
│   ├── web-dev/                        # 开发端 Vite 应用（base /dev/）
│   ├── web-portal/                     # 运行端 Vite 应用（base /portal/，含 /login）
│   └── desktop/                        # Electron 壳（@xingyu/desktop：main + 最小 preload）
├── packages/
│   ├── app-sdk/                        # @xingyu/app-sdk
│   ├── generator-core/                 # 生成器 + CLI（xingyu-gen）
│   ├── ui/                             # 共享组件 + 主题 + PageRenderer
│   └── api-types/                      # openapi.d.ts（两端共用）
├── templates/app-base/                 # 标准基座模板（版本 = templateVersion）
├── eval/portal_golden.jsonl            # golden set ≥20 条
├── scripts/                            # quickstart.sh、demo-reset、offline-images.sh
└── tests/e2e/
```

### 4.2 平台 NestJS 模块边界

| 模块 | 职责 | 对应 PRD |
|---|---|---|
| `identity` | 用户 / 部门 / 角色 / 权限 / 会话 / 登录 / 退出 / `/me` / CSRF；`departments`、`users.department_id` | F1 |
| `capability` | 能力 + 版本 + 别名 + 发布 / 下线；`search_text`；管理 API；`publishFromDeployment`（供切换事务调用） | F3 |
| `portal` | `POST /portal/route` 五态路由；别名快路径；词法召回；LLM 选候选（Zod）；`/portal/menu`；`degraded` | F4 |
| `actions` | `prepare`（一次性确认）/ `execute`（原子校验、幂等、同事务审计）；调用应用内部 tool | F5 |
| `audit` | `audit_events` append-only；同事务写入 helper；管理端查询 | F6 |
| `dev` | F17–F24：会话、消息、规约、方案、确认门、代码版本 / 手改、review、测试、报告、流程状态机与护栏；调用 `generator-core` 与 `apps` | F17–F24 |
| `apps` | 应用与部署记录；部署 API（触发 / 重试 / 回滚 / 下线 / 日志）；gateway 目标解析；manifest 校验 | F16 |
| `files` | FileObject、存储适配器、上传 / 下载 / 重命名 / 归档 / 版本 / 配额；附件与导出物 | F40 / F32 |
| `notifications` | 站内通知、偏好、未读计数、幂等去重、权限过滤 | F33 |
| `todos` | TodoTask 打开 / 完成 / 改派 / 查询；权限过滤 | F39 |
| `ai` | LLM 客户端（OpenAI 兼容，超时 / 重试 / 降级）、版本化提示词模板；P1 不接 embedding | F17 / F18 / F4 |
| `gateway` | `/app/:appKey/*` 代理：会话 / CSRF 校验、剥离客户端 `X-Xingyu-*` 与 Cookie / Authorization、签发上下文签名头、按活跃部署路由 | F16 / ADR-01 |
| `jobs` | pg-boss 初始化、outbox-dispatcher、各 handler 注册、对账与清理 | F9 |

**依赖方向（评审门禁）：**

- `portal` 只依赖 `capability / actions / ai / audit`；
- `dev` 依赖 `generator-core`、`apps`（读）、`audit`、`notifications`、`todos`、`files`；
- `apps` 依赖 `capability`、`audit`、`notifications`、`todos`；
- `actions` 通过内部网络直连应用容器调用 tool，不直接 import 应用代码；
- **业务应用代码不是平台 Nest 模块**，而是由 `templates/app-base` 生成独立应用，通过网关签名头、共享 DB 与 `@xingyu/app-sdk` 与平台交互；
- 依赖方向由代码评审 + ESLint import 规则检查；共享包不反向依赖应用。

```mermaid
flowchart TB
    subgraph Platform["平台 api（NestJS 模块化单体）"]
        GW["gateway"]
        ID["identity"]
        CAP["capability"]
        PORTAL["portal"]
        ACT["actions"]
        AUD["audit"]
        DEV["dev"]
        APPS["apps"]
        FILES["files"]
        NOTI["notifications"]
        TODO["todos"]
        AI["ai"]
        JOBS["jobs"]
    end
    WEBDEV["apps/web-dev"] -->|"/api/v1 + /dev/*"| GW
    WEBPORTAL["apps/web-portal"] -->|"/api/v1 + /portal/* + /login"| GW
    DESKTOP["apps/desktop（Electron 壳）"] -->|"加载平台同源 URL"| WEBDEV
    DESKTOP --> WEBPORTAL
    GW -->|"按活跃部署反代 /app/:appKey/*"| APP["业务应用容器（模板生成，每应用 schema/角色）"]
    ACT -->|"内部签名请求 /internal/tools/:key"| APP
    PORTAL --> CAP
    PORTAL --> ACT
    PORTAL --> AI
    DEV --> AUD
    DEV --> NOTI
    DEV --> TODO
    DEV --> FILES
    APPS --> CAP
    CAP --> AUD
    ID --> AUD
    JOBS --> DEV
    APP -->|"app-sdk：withUserContext + 同事务 audit / notify / todo"| DB[("PostgreSQL 17")]
    Platform --> DB
```

### 4.3 基座与代码生成（F0 / F20）

| 组件 | 职责 | 关键约束 |
|---|---|---|
| `packages/generator-core` | 生成器库 + CLI `xingyu-gen`；Zod schema（ModuleSpec / DesignPlan / manifest / 线框）；确定性渲染；`artifact-validator`；`content_hash` | F0 CLI 与 F20 共用同一库；输出可读、可手改；不调用 LLM |
| `templates/app-base` | 标准基座模板：Nest 入口、通用模块、React 页面模板、Prisma 占位、迁移占位、关键用例模板、`xingyu.app.json.tpl` | 版本号即 `templateVersion` 的 semver 部分；锁定依赖预装进镜像 |
| `@xingyu/app-sdk` | `verifyGatewayHeaders`、`withUserContext`、`withSystemContext`（内部）、`auditRecord`、`notify`、`todoOpen`、`todoComplete`、`healthHandler`、`runMigrations`；类型 + 可选 camel/snake 辅助 | 与平台共用同事务审计 / 通知 / 待办写表 helper；业务 handler 禁止调用 `withSystemContext`（ESLint 拦截） |
| `artifact-validator` | 生成物越界校验：路径 / 扩展名 / 大小 / 依赖白名单 / 禁脚本禁 eval / 权限码 ⊆ 规约 / manifest schema | F20、手改、重生成统一调用；失败不纳入 CodeVersion，返回 422 `artifact_out_of_scope` |

**生成产物映射（C3 / C5）：**

| 产物 | 规则 | 用途 |
|---|---|---|
| `prisma/schema.prisma` | 字段表 → model；状态字段 → enum；时间戳 / `version`；`@map` 映射 snake_case；忽略 RLS 表达 | 应用 Prisma 客户端 |
| `migrations/NNNN_*.sql` | 字段 DDL + RLS 策略 + GRANT；每应用 schema `app_<key>`；只许加法 DDL | 沙箱临时库与部署迁移 |
| `src/modules/<module>/*.ts` | 状态迁移 → service 方法；DTO 校验；条件更新 + 乐观锁；同事务审计 / 通知 / 待办 | 应用 API |
| `web/src/pages/*.tsx` | 页面清单 + 字段 + 状态迁移 → 列表 / 表单 / 详情 / 对话框；使用 `packages/ui` 的 `PageRenderer` 与固定 shadcn 组件 | 应用 Web（`base=/app/<appKey>/`） |
| `tests/critical/*` | 基座固定维护、按规约参数化：401 / 403 / 跨部门 / 跨租户 / 非法流转 / 并发 / 幂等 / 校验 | 沙箱关键 API 用例，断言来自规约、不由 AI 生成 |
| `capability-manifest.json` | 能力（page / tool）+ 字段 schema + 示例 + 别名 + permissionCode | 能力自动注册、门户召回 |
| `xingyu.app.json` | 应用清单（key / entry / migrations / healthcheck / capabilities / permissions / templateVersion） | F16 部署消费 |

**P1 代码生成边界**：固定 1 个主实体 + 可选 1 个事件表（`<module>_events`），不支持多实体关联；字段类型固定集合 `string | text | date | datetime | money | integer | boolean | enum | userRef | departmentRef | fileRef`；状态机支持单层枚举 + `from→to` 迁移 + 权限 / `ownerOnly` 守卫；页面类型固定 4 类（list / form / detail / action-dialog）。生成物不提交进平台仓库：CodeVersion 存 DB；F0 本地开发可输出到任意目录。

### 4.4 业务应用容器与网关（ADR-01 / D1）

**业务应用 = 标准基座模板生成的独立容器（NestJS API + React 静态 + Prisma 客户端 + 纯 SQL 迁移）**，由平台网关代理，共享 PostgreSQL，但数据库层面按应用隔离（§6.2）：

- 应用容器不发布任何宿主机端口，仅加入内部网络 `xingyu-apps`；
- 唯一入口 `http://<caddy>/app/:appKey/*` → `api` 内置 gateway → 活跃部署容器；
- 网关转发路径原样、不剥前缀；`/app/:appKey/internal/*` 对外一律 404（仅平台 `api` 进程可直连容器调用内部 tool）；
- 网关先剥离客户端传入的所有 `X-Xingyu-*`、`Cookie`、`Authorization`，再附加签名上下文头（C2）；应用只信任经验签的上下文，不接触平台会话 Cookie；
- 网关校验 Cookie 会话与写方法 CSRF；应用不重复校验 CSRF；
- 应用容器按 `APP_BASE_PATH=/app/<appKey>` 提供静态资源（`dist/web`，history fallback）与 API `/app/<appKey>/api/*`。

**每应用派生密钥（Q1 定稿，C2）：**

```text
appSecret = lower_hex_hmac_sha256(key = GATEWAY_MASTER_SECRET, msg = "xingyu-gateway-v1:" + appKey)
canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"
signature = lower_hex_hmac_sha256(key = appSecret, msg = UTF-8(canonical))
```

- `GATEWAY_MASTER_SECRET` 仅平台 `api`（内置 gateway）持有，≥32 字节随机，不下发应用容器；
- `deploy-runner` 部署时只把**该应用**的派生 `appSecret` 注入该应用容器环境变量 `GATEWAY_HMAC_SECRET`；应用间不能互签；
- 应用验签必须校验 canonical 首行 == 自身 `appKey`，时间戳 ±60s 窗口，否则 401；
- `appSecret` 是 64 字符小写 hex 字符串，作为 HMAC key 直接使用其 ASCII 字节，不做 hex 解码；
- 轮换 `GATEWAY_MASTER_SECRET` 后全量重新部署所有应用（P1 不做双密钥平滑轮换）；沙箱永不注入真实值。

### 4.5 异步执行器：deploy-runner 与 sandbox-runner

| 组件 | 角色 | 输入队列 | 输出 / 关键动作 |
|---|---|---|---|
| `deploy-runner` | Compose 服务 `xingyu-deploy-runner`（`dist/runner.js`，`RUNNER_ROLE=deploy`） | `app.deploy` | 物化 CodeVersion → 离线构建 → 备份 + 迁移 → 启动应用容器 → 健康检查 → 切换活跃指针 + 自动发布 + 能力注册 → 停旧容器；回滚 / 下线 / 清理；挂 `docker.sock` 与 `xingyu-data`（D4 已接受风险） |
| `sandbox-runner` | Compose 服务 `xingyu-sandbox-runner`（`RUNNER_ROLE=sandbox`） | `dev.test.run` | 一次性临时网络 + 容器组（build / app / test / 临时 PG）→ 执行关键用例 + 业务用例 → 读 `report.json` → 判定 passed/failed → 写 `test_runs` → `finally` 清理；串行并发 = 1；挂 `docker.sock` 与 `xingyu-data`（D4） |
| `worker` | `dist/worker.js` | `dev.plan.generate`、outbox-dispatcher、`cleanup` / `reconcile`、每日备份 | 方案生成（模板 + 可选 LLM 文本）；扫描未入队 / 超时记录重投；清理孤儿容器 / 网络 / 卷 / 过期消息；对账 running 超时记录 |
| `migrate` | `dist/migrate.js`，`restart: "no"` | 一次性 | 平台迁移（`prisma migrate deploy`）+ 角色 / 扩展初始化（`docker/init-db.sql`） |

**异步可靠性约定**：业务表是事实源；`design_plans(status=pending)` / `test_runs(status=queued)` / `app_deployments(status=pending)` 与入队分开；outbox-dispatcher 每 5s 扫描未入队或超时未运行的记录重投；队列 `singletonKey` 用业务主键（`planId` / `testRunId` / `deploymentId`），`retryLimit=0`（业务状态机自管重试）；pg-boss 过期重投（方案 5min / 沙箱 15min / 部署 20min）；任务进入后先条件更新状态再执行，保证幂等。模型调用、沙箱与容器操作一律不在数据库事务内。

### 4.6 共享包与边界

| 包 | 内容 | 依赖规则 |
|---|---|---|
| `packages/ui` | shadcn/ui 组件、主题、布局原子、状态组件（Skeleton / EmptyState / Notice / NoAccess）+ `PageRenderer` | 只依赖 React / shadcn；不依赖 `web-dev` / `web-portal`；不得含业务 API 调用 |
| `packages/api-types` | `openapi-typescript` 生成的 `openapi.d.ts` | 由 `pnpm gen:types` 生成，CI 校验无 diff；两端共用 |
| 前端 API 封装 | 两端各自薄封装：`credentials: 'same-origin'`、`X-CSRF-Token`、RFC7807 解析、401 → `/login?next=<当前相对路径>` | 不抽公共 API client 包 |
| `packages/app-sdk` | 供模板与生成应用使用；平台不反向依赖 | 预装进 `app-builder` / `app-runtime` / `sandbox-test` 镜像 |
| `packages/generator-core` | 供 CLI、`dev` 模块、worker 使用 | 不依赖 Nest 运行时 |

---

## 5. 部署拓扑与运行环境

### 5.1 总体部署拓扑（单机 Docker Compose）

```mermaid
flowchart LR
    subgraph Clients["客户端"]
        B["浏览器（桌面 Web ≥1280px）"]
        D["Electron 桌面壳<br/>apps/desktop（macOS/Windows）"]
    end
    subgraph Host["单机 Linux 主机（4C/8GB/40GB SSD）"]
        CADDY["caddy 宿主 8080→80<br/>静态 /dev /portal + 反代 /api /app"]
        API["api（NestJS + Fastify）<br/>/api/v1/* + gateway"]
        WORKER["worker（pg-boss + 编排）"]
        MIGRATE["migrate（一次性）"]
        DEPLOY["deploy-runner<br/>构建/迁移/启动/切换"]
        SANDBOX["sandbox-runner<br/>一次性测试容器组"]
        PG[("PostgreSQL 17<br/>public + app_<key> schema<br/>RLS + pg_trgm + pg-boss")]
        APP["业务应用容器（按部署）<br/>xingyu-app-{appKey}-*（示例 trip-request）<br/>无外部端口"]
    end
    B -->|"8080:80"| CADDY
    D -->|"平台同源 URL"| CADDY
    CADDY -->|"/api/* /app/* /healthz /readyz"| API
    API --> WORKER
    API --> PG
    API -->|"xingyu-apps 内部网"| APP
    WORKER --> PG
    MIGRATE --> PG
    DEPLOY -->|"docker.sock（已接受风险 D4）"| APP
    DEPLOY --> PG
    SANDBOX -->|"docker.sock（已接受风险 D4）"| TMP["临时沙箱容器组<br/>build / app / test / 临时 PG<br/>--internal 网络"]
    TMP -->|"临时测试库"| PG
    APP --> PG
    DEPLOY --> VOL[("xingyu-data:/data<br/>files / apps / backups / logs")]
```

### 5.2 Compose 服务清单

| Compose 服务 | 镜像 / 入口 | 职责 | 网络 / 卷 / 特权 |
|---|---|---|---|
| `caddy` | 多阶段构建的 caddy 镜像，内含 `web-dev/dist`（`/srv/web-dev`）与 `web-portal/dist`（`/srv/web-portal`） | 宿主 `8080:80`（默认入口 `http://localhost:8080`）；HTTPS 可选（`443:443` + 证书 / 前置反代）；托管两个平台前端；反代 `/api/*`、`/app/*`、`/login*`、`/healthz`、`/readyz`；统一注入安全响应头（含 CSP 基线） | default；无特权 |
| `api` | `xingyu/api`：`dist/main.js` | 平台 REST `/api/v1/*`；gateway 代理 `/app/:appKey/*`；OpenAPI（非生产）；会话 / CSRF；调用内部 tool | default + `xingyu-apps`；env：`DATABASE_URL`（`xingyu_app`）、`GATEWAY_MASTER_SECRET`、`SESSION_SECRET`、`LLM_*`、`MODEL_CONFIG_SECRET`、`FILE_DATA_DIR` 等；非 root |
| `worker` | `xingyu/api`：`dist/worker.js` | `dev.plan.generate`、通知 / 待办 outbox 补偿、清理 / 对账、备份任务 | default；平台 DB（`xingyu_app`）；env 含 `LLM_*`、`MODEL_CONFIG_SECRET`；不挂 `docker.sock`；非 root |
| `migrate` | `xingyu/api`：`dist/migrate.js`，`restart: "no"` | 平台迁移（`prisma migrate deploy`）+ 角色 / 扩展初始化（`docker/init-db.sql`） | default；`MIGRATE_DATABASE_URL`；一次性运行；非 root |
| `deploy-runner` | `xingyu/api`：`dist/runner.js`，`RUNNER_ROLE=deploy` | 消费 `app.deploy`：物化、离线构建、迁移前备份、应用迁移、启动 / 健康检查 / 切换、回滚、下线、清理 | `xingyu-apps` + default；挂 `/var/run/docker.sock` + `xingyu-data:/data`；持有 `MIGRATE_DATABASE_URL`；`GATEWAY_MASTER_SECRET` 不下发（仅 `api` 持有）；部署时把该应用的派生 `appSecret` 注入该应用容器 `GATEWAY_HMAC_SECRET`（具体传递方式以 C2 / 部署契约为准） |
| `sandbox-runner` | `xingyu/api`：`dist/runner.js`，`RUNNER_ROLE=sandbox` | 消费 `dev.test.run`：一次性容器组、限额、超时、清理、报告解析与判定 | default；挂 `/var/run/docker.sock` + `xingyu-data:/data/sandbox`；平台 DB（`xingyu_app`）；不持有 LLM key；非 root |
| `postgres` | `postgres:17` + pgvector + pg_trgm | 平台表（`public`）+ 应用 schema（`app_<key>`）+ pg-boss schema；RLS | `pgdata` 卷；default + `xingyu-apps`；仅内部访问，不发布宿主机端口 |

> 说明：`xingyu-apps` 为 `internal: true` 内部网络，成员：`api`、`deploy-runner`、`postgres`、各业务应用容器；`caddy`、`worker`、`migrate`、`sandbox-runner` 在默认网络。沙箱每次测试另建 `--internal` 临时网络，不加入 `xingyu-apps`；builder 容器使用 `--network none`。

### 5.3 网络、卷与目录

**网络**

| 网络 | 类型 | 成员 | 说明 |
|---|---|---|---|
| default（compose 内部） | bridge | 全部平台服务（caddy / api / worker / migrate / deploy-runner / sandbox-runner / postgres） | 平台内部通信；不对外暴露除 caddy 宿主 `8080`（HTTPS 启用时 `443`）外的端口 |
| `xingyu-apps` | `internal: true` | api、deploy-runner、postgres、各业务应用容器 | 应用容器无宿主机端口；仅网关 / 平台内部可访问；应用间网络互访在 P1 由每应用派生密钥 + 每应用 DB 角色隔离，per-app 网络隔离（`xingyu-app-<appKey>`）为 W2 可选加固 |
| `xingyu-test-<runId>` | `--internal` 临时 | build（`--network none` 例外）、app、test、临时 Postgres | 无外网、无端口映射；跑完删除 |

**卷与目录**

| 卷 / 路径 | 内容 | 保留 |
|---|---|---|
| `pgdata` | PostgreSQL 数据（平台 + 应用 schema + pg-boss） | 长期；每日 `pg_dump -Fc` 备份 |
| `xingyu-data:/data/files` | 文件库 `FileObject` 二进制：`<tenantId>/<storageKey>`（`storageKey` 服务端生成 uuid，不含用户文件名） | 长期；随每日备份归档 |
| `xingyu-data:/data/apps/<appKey>/versions/<codeVersionId>/{src,dist}` | 部署制品（CodeVersion 物化 + 构建产物） | 当前 + 最近 2 个成功版本（可配） |
| `xingyu-data:/data/backups/pre-deploy-<deploymentId>.dump` | 部署前 `pg_dump -Fc` 全库备份（仅在有待应用迁移时执行） | 最近 3 份（env 可调；架构 v1.1 目标上限 5） |
| `xingyu-data:/data/logs/deploy-<deploymentId>.log` | 部署逐阶段完整日志（DB `app_deployments.log_text` 截断 ≤256KB） | 随部署记录 |
| `xingyu-data:/data/test-runs/<runId>/report.json`、`test.log` | 沙箱原始报告与日志 | 日志截断 ≤1MB；随 TestRun 记录引用 |
| `xingyu-data:/data/sandbox/<runId>` | 沙箱临时工作副本 | 跑完删除；启动对账清理 >30 分钟孤儿 |

### 5.4 主机规格与资源限额

- **主机最低规格（D3 已定）**：4C / 8GB / 40GB SSD，Linux + Docker Compose v2；NFR2 的「部署 p95 ≤5 分钟、门户路由 p95 ≤2.5s」参考机即该规格。
- 沙箱并发 = 1 时峰值估算 ≈ 4–4.5GB（builder 2GB；test 2GB + app 1GB + PG 1GB 分阶段峰值为上界，需实测）；若主机内存不足，`/readyz` 检查剩余内存 / 磁盘并提示。
- 本地 DeepSeek 所需的 GPU 主机 / 显存单独核算，不占平台主机（PRD §13）。

| 对象 | CPU | 内存 | 超时 | 其他限制 |
|---|---|---|---|---|
| 生产业务应用容器 | 1C | 1GB | 健康检查 ≤60s（启动阶段上限 3min） | `--read-only` + tmpfs `/tmp`；非 root（uid 1001）；`--cap-drop=ALL`；`no-new-privileges`；pids 256；无端口发布；`/healthz` |
| 部署构建容器 | 2C | 2GB | 4min 硬超时 | `--network none`；只读根 + tmpfs；非 root；cap-drop ALL；no-new-privileges；pids 256；只读 `src` + 可写 `out/dist` |
| 部署总超时 | — | — | 10min（building ≤4、migrating ≤3、starting ≤3） | 每应用并发 1；全局串行（P1 单 runner） |
| 沙箱 builder | 2C | 2GB | 4min | `--network none`；只读根 + tmpfs `/tmp` 128MB；`src:ro`、`out/dist:rw`；非 root；cap-drop ALL；pids 256 |
| 沙箱临时 Postgres | 0.5–1C | 512MB–1GB | — | 临时 `--internal` 网络；匿名卷（跑完删）；随机密码；pids 128 |
| 沙箱 app | 1C | 1GB | 与 test 共享总 10min | `--read-only` + tmpfs `/tmp`；`dist:ro`；非 root；cap-drop ALL；无 docker.sock；无平台密钥 |
| 沙箱 test | 2C | 2GB | 5min | 只读根 + tmpfs `/tmp` + `out/report:rw`；含 Playwright Chromium；非 root；cap-drop ALL；pids 256 |
| 沙箱总硬超时 | — | — | **10min** | 并发 = 1；到点先 `docker kill` 再 `rm -f`；日志截断 ≤1MB |

> 以上均为起点值，需按 PRD NFR6 校准：出差申请示例连续跑 5–10 次记录 `memory.peak` 与耗时；限额取 P95 峰值 ×1.5–2，硬超时取 P95 耗时 ×2；结果回写 PRD 与镜像限额。

### 5.5 Caddy 路由与入口

> 入口：`http://localhost:8080`（caddy 容器 `8080:80`；生产 HTTPS 可配 `443:443` + 证书或前置反代）。

| 路由 | 方法 | 处理 | 说明 |
|---|---|---|---|
| `/` | GET | **302 → `/login`** | 浏览器与 Electron 壳同一入口；Web 登录页按 D-A 落地 |
| `/login*` | GET | `web-portal` 的 `index.html`（前端路由 `/login`） | 两端共用单一登录页；登录 / 退出 / CSRF 接口在 `api` `/api/v1/auth/*` |
| `/dev/*` | GET | `web-dev` 静态产物（SPA fallback `/dev/index.html`） | 开发端；不经 api；无服务端路径门禁 |
| `/portal/*` | GET | `web-portal` 静态产物（SPA fallback `/portal/index.html`） | 运行端；无服务端路径门禁 |
| `/api/*` | 全部 | `api` | `/api/v1/*` 平台 REST；`/api/openapi.json` 仅非生产或内网开关 |
| `/app/:appKey/*` | 全部 | `api` 内置 gateway → 活跃应用容器 | 路径原样转发不剥前缀；`/app/:appKey/internal/*` 网关直接 404；`/app/:appKey` 无尾斜杠 GET 302 → `/app/:appKey/` |
| `/healthz`、`/readyz` | GET | `api` | 存活 / 就绪探针；`/readyz` 检查 DB、pg-boss、磁盘余量、沙箱镜像存在性 |
| 其他非上述前缀 | — | `api` 路由或平台 404（RFC7807 / 404 页） | — |

**Caddy 响应头与 CSP 基线**（平台 Web 响应头单一来源，壳不改写不放宽；W2 随 C6 落地）：

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none';
base-uri 'self'; form-action 'self'
```

其他安全头：`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`X-Frame-Options: DENY`（与 `frame-ancestors 'none'` 一致）、生产环境 HSTS（HTTPS 启用时）。

**未登录与登录后行为（C6 §2）：**

- 未登录访问 `/dev/*`、`/portal/*` 或任何 HTML 请求 → 302 `/login?next=<原路径>`；`next` 必须是相对路径（`/` 开头且非 `//`），否则丢弃回默认落地页；
- 未登录访问 `/app/:appKey/api/*` 或带 `Accept: application/json` → 401 `unauthorized`（RFC7807）；
- 已登录访问 `/login`（含 `/` → 302 `/login`）→ 调 `/me` 后按 D-A 直接落地，不再显示登录表单；
- 写方法校验 `X-CSRF-Token` 与 session 绑定；失败 → 403 `csrf_failed`。

### 5.6 Electron 桌面端的放置（ADR-12）

- 桌面端 `apps/desktop` **不进 Compose、不新增服务、不改后端 / 网关 / Caddy 静态托管**；`docker compose up -d` 一条命令不变。
- 构建由 CI `desktop-package` job 单独在 `macos-latest` / `windows-latest` 执行，产物为未签名内部测试包：
  - macOS：`xingyu-desktop-<version>-mac-arm64.dmg`、`-mac-x64.dmg`、`zip`；
  - Windows：`xingyu-desktop-<version>-win-x64.exe`（NSIS）。
- 桌面壳启动加载平台根 `/` → 302 `/login`，由 Web 按 D-A 落地；同一 Cookie 会话访问 `/dev/`、`/portal/`、`/app/:appKey/*`、`/api/v1/me`；后端零改动（仅 C6 根路由 `/` → 302 `/login`）。
- 适用范围：P1 内部测试（团队自测）；Linux 桌面不做；不做离线和本地数据；不签名 / 不公证；不做自动更新。

### 5.7 启动、健康检查、备份与恢复

**启动顺序（`docker compose up -d`）：**

1. `postgres` 就绪；
2. `migrate` 一次性执行平台迁移与角色 / 扩展初始化（失败则后续服务不启动或重启等待）；
3. `api` / `worker` / `deploy-runner` / `sandbox-runner` 启动，`api` 暴露 `/healthz`（进程存活）与 `/readyz`（DB、pg-boss、磁盘余量、沙箱基础镜像存在）；
4. `caddy` 就绪，宿主机 `8080` 对外（HTTPS 启用时 `443`）；
5. 首次种子数据：部门 / 用户 / 角色权限 + demo 数据（通过 `prisma/seed.ts` / `demo-reset` 脚本）。

**备份与恢复（NFR3）：**

- 每日 `pg_dump -Fc` 全库备份 + `/data` 文件目录归档（备份脚本，Compose 定时 / 宿主机 cron）；
- 部署迁移前 `pg_dump -Fc` 到 `/data/backups/pre-deploy-<deploymentId>.dump`（仅在有待应用迁移时执行；备份失败不迁移）；
- 恢复演练每季度一次（P1 内至少 1 次演练并记录）；PITR 能力依赖 PG WAL 归档（P1 文档化操作，不强制上线自动归档）；
- 单机为 P1 已接受单点；多节点高可用不在 P1（P3 K8s / 多节点）。

**快速开始与 demo 重置：**

- `scripts/quickstart.sh` 检查 Docker、Compose v2、内存、磁盘、端口；
- README 10 分钟路径：`git clone` → `cp .env.example .env`（填 `LLM_BASE_URL` / `LLM_MODEL`，或登录后在开发端 `/dev/settings` 配置模型；本地 DeepSeek 可留空走降级）→ `docker compose up -d` → 打开 `http://localhost:8080`（302 → `/login`）→ demo 账号登录；
- 重置：`docker compose run --rm api node dist/scripts/demo-reset.js`（或 `pnpm demo:reset`）。

---

## 6. 数据架构

### 6.1 数据库与角色模型

- 实例：PostgreSQL 17（`postgres:17` + pgvector + pg_trgm）；`pg_trgm` 用于能力 `search_text` 词法召回；`pgvector` 为 P2 预留（P1 不建 `embedding` 列 / HNSW）。
- 平台表在 `public` schema；**每个业务应用一个独立 schema `app_<key>`**（`appKey` 的 `-` 替换为 `_`，如 `trip-request` → `app_trip_request`）；应用自有表全部在该 schema 内，应用不在 `public` 建对象。
- `pg-boss` 使用独立 schema；队列元数据与业务表同库。

| 角色 | 用途 | 属性 / 权限 |
|---|---|---|
| `xingyu_migrator` | 平台迁移 + 应用迁移 + schema owner | 非超级用户；拥有 `public` 平台表 / `app_<key>` schema 与对象；仅供 `migrate` 与 `deploy-runner` 使用（`MIGRATE_DATABASE_URL`） |
| `xingyu_app` | 平台 `api` / `worker` 运行时角色 | LOGIN、NOBYPASSRLS、非表 owner；仅对 `public` 平台表所需 DML 与序列 `USAGE`；不访问应用 schema |
| `xingyu_app_<key>` | 每应用运行角色 | LOGIN、`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`、非表 owner；由 `deploy-runner` 部署时幂等创建 / 更新随机密码，**仅注入该应用容器**的 `DATABASE_URL` |

**每应用隔离要求（Q14，PM 2026-12-20 采纳，W2 最前端、不晚于 F16 实现）：**

| 项 | 约定 |
|---|---|
| schema | `app_<key>`，owner = `xingyu_migrator`，`REVOKE ALL ON SCHEMA ... FROM PUBLIC` |
| 表位置 | 应用表（如 `trip_requests`、`trip_request_events`）建在 `app_<key>`；平台表只在 `public` |
| 运行角色 | `xingyu_app_<key>`：仅 `USAGE ON SCHEMA app_<key>` + 自有表 `SELECT, INSERT, UPDATE, DELETE` + 自有序列 `USAGE` + 平台白名单最小权限；**对其他 schema（含其他应用 schema）无任何权限** |
| 应用连接串 | `postgresql://xingyu_app_<key>:<pwd>@postgres:5432/xingyu?schema=app_<key>`（`?schema=` 使连接 `search_path=app_<key>`；SDK 的 `withUserContext` 不改变 `search_path`） |
| 迁移连接 | `deploy-runner` 以 `xingyu_migrator` 连接，单文件事务内 `SET LOCAL search_path TO app_<key>, public`，记录写 `public.app_schema_migrations` |
| 平台角色 | 平台 `api` / `worker` 继续用 `xingyu_app`，仅访问 `public` 平台表；不访问应用 schema |
| 白名单平台对象 | `xingyu_app_<key>` 可：`public.audit_events` INSERT / SELECT + 序列 USAGE（不可 UPDATE / DELETE）；`public.notifications`、`public.notification_preferences`、`public.todo_tasks` SELECT / INSERT / UPDATE；`public.user_directory` SELECT；`public.app_schema_migrations` 无权限（仅 migrator 读写）；其余平台表 / 其它应用 schema 默认拒绝 |

**`user_directory` 视图（冻结定义，C4 §5）：**

```sql
CREATE VIEW public.user_directory WITH (security_barrier = true) AS
  SELECT id, tenant_id, display_name, department_id, department_name
  FROM public.v_users_with_department
  WHERE tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid;
ALTER VIEW public.user_directory OWNER TO xingyu_migrator;
GRANT SELECT ON public.user_directory TO xingyu_app;
GRANT SELECT ON public.user_directory TO xingyu_app_<key>;
```

- 视图只暴露本租户用户目录字段（`id`、`display_name`、`department_id`、`department_name`），不暴露邮箱 / 密码等；部门级过滤由应用查询条件 + 权限判断完成；
- **残余风险（如实记录）**：① RLS GUC 可被应用代码 `set_config` 伪造 → P1 依赖单租户自托管部署，P2 做每租户库 / 角色硬隔离；② 应用间网络互访 → 每应用派生 HMAC 密钥堵伪造头，per-app 网络隔离（`xingyu-app-<appKey>`）为 W2 可选加固；③ 沙箱不注入真实密钥，W2 加 env 断言（`docker inspect` 校验）。

### 6.2 RLS 上下文 GUC 契约

平台与业务应用使用同一契约（`@xingyu/app-sdk` 的 `withUserContext` / `withSystemContext` 封装）：

| GUC | 值 | 说明 |
|---|---|---|
| `app.tenant_id` | uuid 文本 | 当前租户 |
| `app.user_id` | uuid 文本 | 当前用户 |
| `app.permissions` | 逗号分隔权限码（升序、去重；空串 = 无权限） | `string_to_array('', ',')` 产生 `{""}`，策略中 `'x' = ANY(...)` 恒 false；SDK 解析空串为 `[]` |
| `app.is_system` | `'true'` 或未设 | 仅内部 job / 测试的 `withSystemContext` 设置；业务请求 `withUserContext` **恒不得设** 并在事务内断言为空 |

- 设置方式：`SELECT set_config('app.tenant_id', $1, true)`（事务本地 `true`）；禁止 session 级设置；事务结束自动复位。
- 无上下文（`NULLIF(current_setting(..., true), '')` 为空）→ 策略拒绝（SELECT 0 行 / WITH CHECK 失败 / INSERT 拒绝），而不是放行。
- 所有含 `tenant_id` 的业务表：`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`；`USING` 与 `WITH CHECK` 两处都写租户断言；可见性按命令（SELECT / INSERT / UPDATE / DELETE）拆分策略。
- 应用表 owner = `xingyu_migrator`；运行角色 `xingyu_app_<key>` 为 `NOBYPASSRLS` 且非 owner。
- `withSystemContext` 标注 `@internal`，仅 `jobs/**`、`test/**` 白名单可调用；ESLint 规则拦截业务 handler 使用。

**出差申请 RLS 策略模板（C4 §4 摘要）：**

- 租户策略：`USING` / `WITH CHECK` 均要求 `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid`；
- 读（SELECT）：`app.is_system = 'true'`，或申请人 / 审批人是当前用户，或本部门审批人（`department_id` 匹配 `user_directory` 且持 `trip.request.approve`），或持 `trip.request.read_all`；
- 插入（INSERT）：`tenant_id` 匹配、`applicant_user_id = 当前用户`、且持 `trip.request.create`；
- 更新（UPDATE）：`USING` 限定 `status = 'PENDING'` 且（申请人持 `trip.request.cancel` 或指定审批人持 `approve` / `reject`）；`WITH CHECK` 仅断言租户与合法状态；**归属字段（申请人 / 审批人 / 部门 / 创建人）不可变由应用层同事务 `SELECT ... FOR UPDATE` 校验**（变更 → 422），W2 可评估列级 `REVOKE UPDATE(...)` 作为并行加固（Q4，不引入触发器）；
- 删除：P1 不授予使用（撤回是状态迁移）；模板仍按 C4 `GRANT` 清单；`version` 乐观锁冲突 → 409 `conflict`。

### 6.3 迁移规则

| 规则 | 内容 |
|---|---|
| 位置与命名 | 产物内 `migrations/NNNN_<slug>.sql`；`NNNN` 4 位数字从 `0001` 递增；`slug` 为 `[a-z0-9_]+`；`xingyu.app.json.migrations[]` 顺序一致且不重复 |
| 执行 | `deploy-runner` 以 `xingyu_migrator` 连接；每个文件一个事务：`BEGIN; SET LOCAL search_path TO app_<key>, public; <file>; INSERT INTO public.app_schema_migrations(...); COMMIT;`；任一文件失败 → 整文件回滚、部署 `failed`（`migrate_failed`）、旧版继续服务 |
| 记录 | `public.app_schema_migrations(app_key, filename, checksum, applied_at, deployment_id)`，主键 `(app_key, filename)`；`checksum = sha256_hex(file bytes)`；已应用文件再次出现且 checksum 不一致 → 部署失败（`migrate_failed`，`checksum_mismatch`），审计 `app.migration.blocked` |
| 迁移前备份 | 首个待应用迁移前执行 `pg_dump -Fc` → `/data/backups/pre-deploy-<deploymentId>.dump`；保留最近 3 份（env 可调）；无待应用迁移时跳过；备份失败不迁移 |
| 白名单（穷举，未列即拒） | `CREATE TABLE [IF NOT EXISTS]`（限 `app_<key>` 内）；`CREATE INDEX [IF NOT EXISTS]`（禁 `CONCURRENTLY`）；`ALTER TABLE ... ADD COLUMN`（nullable 或 `DEFAULT` 为 NULL / 字面量常量；禁 `NOT NULL` 无默认、禁函数表达式默认）；`ENABLE / FORCE ROW LEVEL SECURITY`；`CREATE POLICY`；`GRANT`（仅授予本应用角色且仅本 schema 对象）；`COMMENT ON`（可选） |
| 黑名单（P1 零 DML，未列即拒） | 任何 DML（INSERT / UPDATE / DELETE / MERGE / TRUNCATE）；DROP / ALTER TYPE / SET NOT NULL / RENAME；外键 / `REFERENCES` / `DROP CONSTRAINT`；FUNCTION / TRIGGER / VIEW / MATERIALIZED VIEW / EXTENSION 创建；`CONCURRENTLY` / `VACUUM` / `CREATE DATABASE`；`ALTER ROLE` / `CREATE ROLE` / `GRANT ... TO PUBLIC` / 操作 `public` 平台对象；`SET search_path` / `SET ROLE` / `DO $$...$$` / 事务控制 |
| 校验时机 | `artifact-validator` 静态检查 + 部署运行时只读复验；违例 → 422 `artifact_out_of_scope` 或部署 `failed` / 审计 `app.migration.blocked` |
| 兼容性 | 只许加法迁移（expand-only）保证回滚到旧部署时旧代码仍兼容当前 schema；破坏性变更需 P2 expand/contract 两阶段，P1 不产出 |

### 6.4 数据模型总览

**口径：30 张新建 / 改造平台表（含 `idempotency_keys`）+ 1 视图（`user_directory`）+ 2 张应用自有表（`trip_requests`、`trip_request_events`，在 `app_trip_request`）。既有未改核心表 `tenants`、`sessions` 不计入 30。**（#30 `model_configs` 为 C8-2026-12-22-01 新增。）

| # | 表 | 类别 / 说明 |
|---|---|---|
| 1 | `users` | 基座 / 身份；`+department_id`、`display_name`、`status` |
| 2 | `departments` | 基座 / 身份；`id, tenant_id, name, parent_id` |
| 3 | `permissions` | 基座 / 身份；`code, name, description`（种子落 25 权限码） |
| 4 | `roles` | 基座 / 身份；`key, name, tenant_id nullable`（种子落 5 角色） |
| 5 | `role_permissions` | 基座 / 身份（种子） |
| 6 | `user_roles` | 基座 / 身份 |
| 7 | `capabilities` | 能力 / 动作 / 审计；`+application_id, source` |
| 8 | `capability_versions` | 能力 / 动作 / 审计；`+deployment_id, code_version_id` |
| 9 | `capability_aliases` | 能力 / 动作 / 审计；别名（租户内已发布能力别名唯一） |
| 10 | `action_confirmations` | 能力 / 动作 / 审计；动作确认单核销（§7.3 / §8.4） |
| 11 | `audit_events` | 能力 / 动作 / 审计；`+session_id, spec_version, plan_version, code_version, test_run_id, deployment_id`；append-only |
| 12 | `dev_sessions` | AI 开发链路；会话与 `current_*` 指针 |
| 13 | `dev_messages` | AI 开发链路；对话消息（脱敏、可配置保留期） |
| 14 | `module_specs` | AI 开发链路；规约版本（`UNIQUE(session_id, version)`） |
| 15 | `design_plans` | AI 开发链路；方案版本（`UNIQUE(session_id, version)`） |
| 16 | `code_versions` | AI 开发链路；代码版本（`UNIQUE(session_id, version)`） |
| 17 | `code_version_files` | AI 开发链路；文件内容与 hash（`UNIQUE(code_version_id, path)`） |
| 18 | `code_reviews` | AI 开发链路；`+acting_role`、`superseded_at`；每 CodeVersion 有效 approved 至多一条 |
| 19 | `test_runs` | AI 开发链路；`failure_reason`、`peak_resources`、`coverage` 等 |
| 20 | `test_reports` | AI 开发链路；`+created_at`、`report_ref`；`content_hash = sha256(report.json bytes)` |
| 21 | `dev_confirmations` | AI 开发链路；`+acting_role`；唯一 `(session_id, gate, artifact_id)` |
| 22 | `applications` | 应用 / 部署；`+active_deployment_id`、`status`；唯一 `(tenant_id, key)` |
| 23 | `app_deployments` | 应用 / 部署；`+mode, template_version, image_tag, error_code, error_message, logs_ref, started_at, finished_at` |
| 24 | `app_schema_migrations` | 应用 / 部署；`public` 内迁移记录；主键 `(app_key, filename)` |
| 25 | `notifications` | 协作；站内通知（`dedupe_key` 幂等） |
| 26 | `notification_preferences` | 协作；`(user_id, type)` 唯一，缺省开启 |
| 27 | `todo_tasks` | 协作；待办（部分唯一 open） |
| 28 | `file_objects` | 协作；统一文件库与附件（`storage_key` 服务端生成 uuid） |
| 29 | `idempotency_keys` | 协作 / 幂等内部表；唯一 `(tenant_id, key)`，24h 过期清理 |
| 30 | `model_configs` | AI 开发链路 / 模型配置；租户级 LLM 配置（默认 / 启用 / 密钥密文 / 掩码末四位 / 超时） |

**关键表字段与约束（摘要，完整字段以 C8 §2 为准）：**

| 表 | 关键字段 | 约束 / 说明 |
|---|---|---|
| `dev_sessions` | `id, tenant_id, title, state, created_by, spec_id, plan_id, code_version_id, test_run_id, deployment_id, created_at, updated_at` | 状态见 §8.1；`current_*` 指针只由状态机更新；索引 `(tenant_id, created_by, created_at desc)`、`(tenant_id, state)` |
| `module_specs` | `id, tenant_id, session_id, version, content jsonb, status, content_hash, missing_items jsonb default '[]', created_by, confirmed_by, confirmed_at, created_at` | `UNIQUE(session_id, version)`；`status ∈ draft / confirmed / superseded`；confirmed 后不可变；`missing_items` 非空禁止 G1（C8-2026-12-22-01；F17 每轮对话 / 手工编辑生成新 draft，旧 draft 置 superseded，`dev_sessions.spec_id` 指向最新） |
| `design_plans` | `id, tenant_id, session_id, spec_id, spec_version, version, content jsonb, status, content_hash, missing_items jsonb, created_by, confirmed_by, confirmed_at, created_at` | `UNIQUE(session_id, version)`；`missing_items` 非空禁止 G2 |
| `code_versions` | `id, tenant_id, session_id, plan_id, plan_version, version, template_version, source, parent_code_version_id, content_hash, diff_ref, artifacts jsonb, status, created_by, created_at` | `UNIQUE(session_id, version)`；`source ∈ generated / edited / regenerated`；`artifacts = {files:[{path,hash,size}], manifest, entry, migrations}` |
| `code_version_files` | `id, code_version_id, path, content text, content_hash, size` | `UNIQUE(code_version_id, path)`；不可变；P1 文本文件；二进制不入生成器 |
| `code_reviews` | `id, tenant_id, code_version_id, plan_version, reviewer_id, acting_role, decision, comments jsonb, diff_hash, superseded_at, created_at` | 每 CodeVersion 有效 approved 至多一条：部分唯一索引 `(code_version_id) WHERE decision='approved' AND superseded_at IS NULL`；新 approved 前同事务把旧 approved 置 `superseded_at`；`approved → rejected → approved` 合法 |
| `test_runs` | `id, tenant_id, code_version_id, session_id, status, trigger, template_version, image_version, exit_code, failure_reason, duration_ms, peak_resources, results, coverage, logs_ref, report_id, started_at, finished_at, created_at` | `status ∈ queued / running / passed / failed`；`trigger ∈ auto / rerun`；`failure_reason` 见 §8.3 九枚举；`report_id` 与报告插入同事务 |
| `test_reports` | `id, tenant_id, test_run_id, code_version_id, report_ref, summary jsonb, content_hash, created_at, exported_at` | `UNIQUE(test_run_id)`；`content_hash = sha256_hex(report.json 原始字节)`；完整原文在 `report_ref` |
| `dev_confirmations` | `id, tenant_id, session_id, gate, artifact_type, artifact_id, artifact_version, content_hash, confirmed_by, acting_role, confirmed_at, comment, reassigned_from` | 唯一 `(session_id, gate, artifact_id)`（不含 `content_hash`）；`content_hash` 仍记录并重算比对；G3 来源 = 有效 approved 的 `code_reviews`；G4 由 `dev.test.confirm` 写入报告 hash |
| `applications` | `id, tenant_id, key, name, status, active_deployment_id, manifest jsonb, created_at, updated_at` | 唯一 `(tenant_id, key)`；`status ∈ draft / active / offline`；应用 schema / 角色由 `key` 确定性派生 |
| `app_deployments` | `id, tenant_id, application_id, code_version_id, mode, status, template_version, image_tag, container_id / runtime jsonb, error_code, error_message, logs_ref, started_at, finished_at, created_by, created_at` | `mode ∈ deploy / rollback`；部分唯一索引 `UNIQUE(application_id) WHERE status IN ('pending','building','migrating','starting')`；并发互斥另加 `pg_advisory_xact_lock(hashtext('app_deploy:' || application_id))` |
| `app_schema_migrations` | `app_key, filename, checksum, applied_at, deployment_id` | 主键 `(app_key, filename)`；仅 `xingyu_migrator` 读写 |
| `notifications` | `id, tenant_id, user_id, type, title, body, link, ref_type, ref_id, dedupe_key, read_at, created_at` | 唯一 `(tenant_id, user_id, dedupe_key)`（`dedupe_key` 非空）；查询侧按 `required_permissions` 与偏好过滤 |
| `notification_preferences` | `id, user_id, type, enabled` | 唯一 `(user_id, type)`；无记录 = 开启 |
| `todo_tasks` | `id, tenant_id, user_id, type, ref_type, ref_id, title, source, status, due_hint, done_at, reassigned_from, created_at` | 部分唯一索引 `UNIQUE(tenant_id, type, ref_type, ref_id, user_id) WHERE status='open'`；`status ∈ open / done / reassigned` |
| `file_objects` | `id, tenant_id, storage_key, storage_backend, name, mime, size bigint, version, parent_file_id, ref_type, ref_id, uploaded_by, status, created_at, deleted_at` | `storage_backend = 'local'`；`storage_key` 服务端 uuid；`status ∈ active / archived`；索引 `(tenant_id, ref_type, ref_id)` |
| `action_confirmations` | `id (= confirmationId), tenant_id, user_id, capability_key, params_hash, params jsonb default '{}', summary text default '', status (pending / used / expired), expires_at, created_at, used_at` | 一次性；校验 `user_id` / `capability_key` / `params_hash` / 状态 / 未过期；execute 从 `params` 读取调 tool（不接受客户端改参，`comment` 不入 `params` / `params_hash`，见 §8.4）；成功（200）后同事务置 `used`；失败不核销，可重试至过期；`params` / `summary` 为 C8-2026-12-21-01 增列 |
| `idempotency_keys` | `id, tenant_id, key, request_hash, response_status, response_body, created_at, expires_at` | 唯一 `(tenant_id, key)`；`request_hash = sha256_hex(method + "\n" + path + "\n" + canonicalJson(body))`；同 key 不同体 → 409 `conflict`（C7 §2）；保存 24h |
| `model_configs`（C8-2026-12-22-01） | `id, tenant_id, name, base_url, model, api_key_ciphertext, api_key_last4, timeout_ms, is_default, enabled, created_by, updated_by, created_at, updated_at` | 唯一 `(tenant_id, name)`；部分唯一索引 `(tenant_id) WHERE is_default = true`；`timeout_ms` 1000–60000 默认 30000；`base_url` 为 `http(s)://` OpenAI 兼容前缀；`api_key_ciphertext` AES-256-GCM 密文（密钥 env `MODEL_CONFIG_SECRET`，格式 `v1:<iv>:<tag>:<ct>`），**永不回显 / 入日志 / 入审计**；`api_key_last4` 仅掩码展示；`enabled=false` 或无默认时解析回落 env 再回落 null（§8.1） |

**应用自有表（`app_trip_request` schema，由应用迁移创建）：**

- `trip_requests`：`id, tenant_id, title, destination, start_date, end_date, estimated_cost, reason, applicant_user_id, approver_user_id, department_id, approval_comment, status, version, created_by, created_at, updated_at`；`version` 乐观锁；**部门快照**（`department_id` 在提交时写入，避免后续部门变更影响数据范围）；
- `trip_request_events`：`id, tenant_id, trip_request_id, action (create / approve / reject / cancel), from_status, to_status, comment, actor_user_id, created_at`。

**关键枚举（C8 §3 冻结，生成 TS 常量导出）：**

| 枚举 | 值 |
|---|---|
| `DevSessionState` | `DRAFT \| SPEC_CONFIRMED \| PLAN_GENERATED \| PLAN_CONFIRMED \| CODE_GENERATED \| CODE_REVIEWED \| TESTED \| TEST_CONFIRMED \| DEPLOYED \| PUBLISHED \| PORTAL_MATCHABLE \| CANCELLED` |
| `ArtifactStatus` | `draft \| confirmed \| superseded` |
| `CodeVersionStatus` | `generated \| review_approved \| review_rejected \| superseded` |
| `CodeVersionSource` | `generated \| edited \| regenerated` |
| `CodeReviewDecision` | `approved \| rejected` |
| `TestRunStatus` | `queued \| running \| passed \| failed` |
| `TestRunTrigger` | `auto \| rerun` |
| `ApplicationStatus` | `draft \| active \| offline` |
| `AppDeploymentStatus` | `pending \| building \| migrating \| starting \| healthy \| failed \| superseded` |
| `AppDeploymentMode` | `deploy \| rollback` |
| `CapabilityType` / `CapabilityStatus` / `CapabilityVersionStatus` | `page \| tool`；`draft \| published \| deprecated`；`draft \| published \| archived` |
| `TodoTaskStatus` / `TodoTaskType` | `open \| done \| reassigned`；`trip.approval \| dev.spec_confirm \| dev.plan_confirm \| dev.code_review \| dev.test_confirm \| deploy_failure \| confirmation_reassigned` |
| `NotificationType` | `trip.submitted \| trip.approved \| trip.rejected \| trip.withdrawn \| dev.gate.pending \| deploy.succeeded \| deploy.failed \| todo.assigned \| todo.reassigned` |
| `FileObjectStatus` / `ActionConfirmationStatus` / `AuditResult` | `active \| archived`；`pending \| used \| expired`；`success \| failure` |

### 6.5 关键实体关系（ER）

```mermaid
erDiagram
    DEV_SESSIONS ||--o{ DEV_MESSAGES : has
    DEV_SESSIONS ||--o{ MODULE_SPECS : versions
    DEV_SESSIONS ||--o{ DESIGN_PLANS : versions
    MODULE_SPECS ||--o{ DESIGN_PLANS : confirms
    DESIGN_PLANS ||--o{ CODE_VERSIONS : generates
    CODE_VERSIONS ||--|{ CODE_VERSION_FILES : contains
    CODE_VERSIONS ||--o{ CODE_REVIEWS : reviewed
    CODE_VERSIONS ||--o{ TEST_RUNS : tested
    TEST_RUNS ||--o| TEST_REPORTS : reports
    CODE_VERSIONS ||--o{ TEST_REPORTS : binds
    DEV_SESSIONS ||--o{ DEV_CONFIRMATIONS : gates
    CODE_VERSIONS ||--o{ DEV_CONFIRMATIONS : confirms
    APPLICATIONS ||--o{ APP_DEPLOYMENTS : deploys
    CODE_VERSIONS ||--o{ APP_DEPLOYMENTS : packages
    APP_DEPLOYMENTS ||--o{ APP_SCHEMA_MIGRATIONS : applies
    APPLICATIONS ||--o{ CAPABILITIES : registers
    CAPABILITIES ||--o{ CAPABILITY_VERSIONS : versions
    CAPABILITIES ||--o{ CAPABILITY_ALIASES : aliases
    APP_DEPLOYMENTS ||--o{ CAPABILITY_VERSIONS : publishes
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : grants
    ROLES ||--o{ ROLE_PERMISSIONS : has
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : included
    DEPARTMENTS ||--o{ USERS : contains
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ TODO_TASKS : assigned
    USERS ||--o{ FILE_OBJECTS : uploads
```

### 6.6 `content_hash`、不可变与并发约束

**哈希规则（C3 §4）：**

- **JSON 产物**（ModuleSpec / DesignPlan / TestReport summary）：`content_hash = sha256_hex(UTF-8(canonicalJson(obj)))`；`canonicalJson` 递归按键名 UTF-8 字典序排序、无多余空白（分隔符 `","` 和 `":"`）、字符串标准 JSON 转义、数组保持原序；
- **代码产物**：`file_hash = sha256_hex(file bytes)`；`line_i = "<path>" + "\0" + file_hash`（path 相对、`/` 分隔、按 UTF-8 字节字典序排序）；`code_hash = sha256_hex(join("\n", sorted lines))`；
- **diff**：`diff_text` 为服务端生成的统一 diff（去 `\r`）；`diff_hash = sha256_hex(diff_text)`；首个版本与空文件比较；
- **模板版本**：`templateVersion` 对 `templates/app-base/**` + `packages/app-sdk/**` 按代码规则取 `code_hash` 前 12 hex，拼 `<semver>+sha256.<12hex>`；
- **测试报告**：`test_reports.content_hash = sha256_hex(report.json 原始文件字节)`（不是对 summary 再序列化）。

**绑定与不可变：**

- 任何确认 / review / 报告 / 部署动作存 `artifact_id + version + content_hash`；执行门控前服务端从 DB 重算 / 重读 hash 比对，不一致 → 409 `hash_mismatch` 或 `stale_report` 并审计；
- `status ∈ {confirmed, review_approved, review_rejected}` 的产物及其文件行禁止 UPDATE / DELETE（服务层唯一写入口 + 可选 DB trigger 双保险）；任何修改生成新版本行；会话 `current_*` 指针只前移或指向新版本；
- 冻结的 spec / plan 冲突改 → 新版本 + 重新确认；代码手改 / 重生成 → 新 CodeVersion 并重新 G3；代码改版后旧报告失效（部署时 `report.code_version_id` 必须等于部署 CodeVersion）。

**关键并发 / 唯一约束：**

| 约束 | 目的 |
|---|---|
| `code_reviews` 部分唯一索引 `(code_version_id) WHERE decision='approved' AND superseded_at IS NULL` | 同一代码版本至多一条有效 approved |
| `dev_confirmations` 唯一 `(session_id, gate, artifact_id)` | 同一产物同一 gate 仅一条有效确认；改派更新本行 `confirmed_by` / `reassigned_from` 并留痕 |
| `app_deployments` 部分唯一索引 `(application_id) WHERE status IN ('pending','building','migrating','starting')` + advisory lock | 同应用同时仅一个进行中部署 |
| `todo_tasks` 部分唯一索引 `(tenant_id, type, ref_type, ref_id, user_id) WHERE status='open'` | 同一对象同一类型同一处理人至多一条 open 待办 |
| `notifications` 唯一 `(tenant_id, user_id, dedupe_key)` | 通知幂等去重 |
| `capability_aliases` 唯一 `(tenant_id, alias_normalized)` | 已发布能力别名租户内不冲突；部署冲突 → `failed`（`alias_conflict`） |
| `idempotency_keys` 唯一 `(tenant_id, key)` | 写接口幂等重放；同 key 不同请求体拒绝 |
| `file_objects` 唯一 `storage_key`；`(root_id, version)`（若启用版本） | 重名不覆盖；重传生成新版本 |
| 应用表 `version` 乐观锁 | 并发审批 / 审批与撤回并发仅一个成功；非法流转 409 / 422 |

### 6.7 审计、埋点与数据保留

- **审计**：`audit_events` append-only；`xingyu_app` 与 `xingyu_app_<key>` 均只能 INSERT / SELECT + 序列 USAGE；同事务写入（`AuditService.record(tx, ...)` / SDK `auditRecord`）；字段约定 `actor_type='user'|'system'`、`resource_type`、脱敏 `params`、`before_data` / `after_data`、`reason`、`result`；扩展列串联开发链路（`session_id`、`spec_version`、`plan_version`、`code_version`、`test_run_id`、`deployment_id`）；管理端查询要求 `platform.audit.read`。
- **埋点事件**：冻结清单见 C8 §5（开发链路 / 部署与能力 / 门户与动作 / 业务 / 协作 / `creator.generate`）；`dev.sandbox.failed` 必须带 `params.reason`（§8.3 九枚举）与 `params.stage`；兼岗动作写 `params.actingRole`；`portal.route` 的 utterance 只存哈希 / 长度。
- **敏感数据**：不存门户输入原文与出差申请事由原文到分析表（哈希 / 长度）；对话原文脱敏保存，`DEV_MESSAGE_RETENTION_DAYS` 可配置保留期；审计参数脱敏；平台密钥不入库、不入仓库、不进日志（**唯一例外**：租户自配模型 API Key 以 AES-256-GCM 密文存 `model_configs.api_key_ciphertext`，C8-2026-12-22-01，见 §10.7）。
- **P1 看数方式**：管理端查询 + 导出 CSV（不建分析表；看板 P2/P3）。

---

## 7. 接口与契约

### 7.1 契约索引（W1 冻结对象）

| 契约 | 编号 | 内容 | 目标落库路径 | Owner / 评审 |
|---|---|---|---|---|
| 应用清单与能力清单 | C1（W1-01） | `xingyu.app.json`、`capability-manifest.json` schema 与校验 | `docs/architecture/contracts/app-manifest.md` | 曹操 + 后羿 |
| 网关上下文与 SDK / 内部 tool | C2（W1-02） | 签名头、每应用派生密钥、`@xingyu/app-sdk`、内部 tool 协议 | `docs/architecture/contracts/gateway-app-sdk.md` | 曹操 + 后羿 |
| 规约 / 方案 / 哈希 / 权限 | C3（W1-03） | ModuleSpec、DesignPlan、`content_hash`、25 权限码 + 5 角色种子 | `docs/architecture/contracts/module-spec.md`、`design-plan.md`、`permissions-roles.md` | 曹操（小乔 / 大乔 / 后羿 review） |
| 迁移与 RLS | C4（W1-05） | 每应用 schema / 角色、迁移约定、RLS GUC、GRANT | `docs/architecture/contracts/migrations-rls.md` | 曹操 + 后羿（盾山 review） |
| 队列 / 报告 / 镜像 | C5（W1-06） | 队列 payload、`report.json`、9 失败枚举、`templateVersion`、容器与目录 | `docs/architecture/contracts/jobs-and-images.md` | 曹操 + 后羿（盾山 review） |
| 网关路由 | C6（W1-07） | 路由表、认证 / CSRF / 头 / 缓存 / 错误 / 验收 | `docs/architecture/contracts/gateway.md` | 曹操 + 后羿 |
| 错误格式 / 分页 / 幂等 | C7（W1-08） | RFC 7807、22 错误码、游标分页、`Idempotency-Key`、OpenAPI | `docs/architecture/contracts/errors.md` | 后羿 + 曹操 |
| 数据模型 | C8（W1-09） | 30 表 + 1 视图 + 2 应用表、字段、枚举、索引、事件名 | `docs/architecture/contracts/data-model.md` | 曹操 + 后羿（盾山 review） |
| 线框 DSL | W1-04 | 4 类固定页面、7 块白名单、`PageRenderer` 约定 | `docs/architecture/contracts/wireframe-dsl.md` | 小乔 + 鲁班 + 曹操 |

> 契约状态均为 **W1 已冻结（2026-12-21 W1-10 提前评审签字；C1–C8 + W1-04 冻结，ADR-10 采纳、ADR-11 / ADR-12 确认）**；本文档下一节给出摘要，字段级实现以各契约为准。

### 7.2 C1：应用清单与能力清单

**`xingyu.app.json`（产物根目录，字段除注明外全部必填）：**

| 字段 | 类型 | 规则 |
|---|---|---|
| `schemaVersion` | number | 固定 `1` |
| `key` | string | `^[a-z][a-z0-9-]{1,40}$`；租户内唯一（= `applications.key`）；不得为保留字 `api \| admin \| portal \| login \| app \| internal` |
| `name` | string | 1–60 字符非空白 |
| `version` | string | semver `^\d+\.\d+\.\d+$`；部署版本以 `code_version_id` 为准 |
| `templateVersion` | string | `^\d+\.\d+\.\d+\+sha256\.[0-9a-f]{12}$`；必须是平台已安装镜像版本 |
| `entry` | object | `{ api: string, web: string, port: number }`；`api` / `web` 为产物内相对路径（无 `..`、无前导 `/`）；`port` 1024–65535 |
| `migrations` | string[] | 按序执行的相对路径；每项匹配 `^migrations/\d{4}_[a-z0-9_]+\.sql$`；可为 `[]` |
| `healthcheck` | object | `{ path: "/healthz", timeoutSeconds: 1–120, intervalMs: 200–5000 }`；`path` 固定 `/healthz` |
| `capabilities` | string | 指向 `capability-manifest.json` 的相对路径，必须在产物清单内 |
| `permissions` | string[] | 权限码列表，去重，⊆ ModuleSpec 权限码；部署时按此注册到 `permissions` 表 |

- **禁止字段**：任何 `scripts`、`preinstall/postinstall`、命令 / 入口覆盖（如 `startCommand`、`postDeploy`）→ `artifact_out_of_scope`；
- **部署校验顺序**：JSON schema（Zod）→ 路径 / 大小 / 依赖白名单复验与 `templateVersion` / `key` → `permissions` ⊆ 已注册权限码 → `capabilities` 校验 → 别名冲突检测；失败部署 `failed`，旧版不动。

**`capability-manifest.json`：**

- `schemaVersion = 1`；`capabilities[]` 字段：`key`（`^[a-z][a-z0-9.]{2,63}$`，manifest 内唯一，**租户内全局唯一，不与 appKey 字面绑定**）、`type`（`page | tool`）、`name`（1–60）、`description`（1–200，不含权限判断信息）、`examples`（1–8 条，每条 1–100 字符）、`aliases`（0–8 条；规范化 = trim + NFKC + 小写 + 压缩空白；租户内已发布能力不冲突）、`permissionCode`（必填，∈ `permissions`）、`inputSchema` / `outputSchema`（合法 JSON Schema；`page` 可为 `{}`；`tool.inputSchema` 必须 `type: "object"`）、`binding`（`page: { route }`，以 `/app/<key>/` 开头；`tool: { toolPath }`，以 `/app/<key>/internal/tools/<capabilityKey>` 结尾且与 `key` 一致）。
- **别名冲突**：本次 manifest 的 `aliases` 规范化后若已存在于其他应用的已发布能力 → 该部署失败（`failed`，reason=`alias_conflict`，审计 `app.deploy.failed`），旧版继续服务；同一应用升级时先删本应用旧别名再插新别名（同事务）。
- 能力状态：`draft → published → deprecated`；部署成功 → `published`；下线 → `deprecated`（门户不再匹配）。

### 7.3 C2：网关上下文、`@xingyu/app-sdk` 与内部 tool 协议

**签名头（仅内部网络 `xingyu-apps`，网关 → 应用）：**

| 头 | 值 | 说明 |
|---|---|---|
| `X-Xingyu-Tenant-Id` | uuid | 当前租户 |
| `X-Xingyu-User-Id` | uuid | 当前用户 |
| `X-Xingyu-Permissions` | 逗号分隔权限码（升序、去重、无空格；空则 `""`） | 客户端伪造无效（网关先剥离） |
| `X-Xingyu-Roles` | 逗号分隔角色 key（可为空串） | 同上 |
| `X-Xingyu-Request-Id` | 字符串（uuid v4 或 `req-<n>`） | 网关生成，日志关联 |
| `X-Xingyu-Timestamp` | unix 毫秒字符串 | ±60s 窗口；超窗 401 `unauthorized` |
| `X-Xingyu-Confirmation-Id` | uuid | 仅 tool 内部调用带；普通请求不设；不参与签名 |
| `X-Xingyu-Signature` | 64 字符小写 hex | 见下 |

```text
appSecret = lower_hex_hmac_sha256(key = GATEWAY_MASTER_SECRET, msg = "xingyu-gateway-v1:" + appKey)
canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"
signature = lower_hex_hmac_sha256(key = appSecret, msg = UTF-8(canonical))
```

- 应用验签必须校验 `canonical` 首行 == 自身 `appKey`；`appSecret` 作为 HMAC key 时直接用其 64 字符 ASCII 字节，禁止先 hex 解码；
- `GATEWAY_MASTER_SECRET` 仅平台 `api` 持有；`deploy-runner` 部署时把该应用派生 `appSecret` 注入该应用容器 `GATEWAY_HMAC_SECRET`，master 不下发；
- 应用拒绝除 `/healthz` 外无有效签名头的请求 → 401 `{ ok:false, code:"unauthorized" }`；
- 网关剥离客户端传入的所有 `X-Xingyu-*`、`Cookie`、`Authorization`；应用不接触平台会话；
- 测试向量（C2 §1）：fixture 的 canonical / signature 固定；反例（篡改、超窗、缺头、大小写 hex 混用、他应用密钥、首行非自身 appKey、hex 解码当 key）全部 401。

**`@xingyu/app-sdk` 导出（冻结签名）：**

```ts
export type UserContext = {
  tenantId: string;
  userId: string;
  permissions: string[];
  roles: string[];
  requestId: string;
  confirmationId?: string;
};

export function verifyGatewayHeaders(headers: IncomingHttpHeaders, secret: string, nowMs?: number): UserContext;
export function withUserContext<T>(prisma: PrismaClient, ctx: UserContext, fn: (tx: Tx) => Promise<T>): Promise<T>;
/** @internal 仅内部 job / 测试入口；ESLint 禁止业务 handler 调用 */
export function withSystemContext<T>(prisma: PrismaClient, tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T>;
export function auditRecord(tx: Tx, e: AuditEventInput): Promise<void>;
export function notify(tx: Tx, n: NotifyInput): Promise<void>;
export function todoOpen(tx: Tx, t: TodoInput): Promise<void>;
export function todoComplete(tx: Tx, c: { refType: string; refId: string; type?: TodoType; userIds?: string[] }): Promise<void>;
export function healthHandler(): { status: "ok" };
export function runMigrations(opts: { dir: string; migrateDatabaseUrl: string; appKey: string }): Promise<{ applied: string[] }>;
```

**内部 tool 协议（平台 → 应用，不经外部网关）：**

- 端点：`POST http://<container>:<port>/app/<appKey>/internal/tools/<capabilityKey>`（`xingyu-apps` 内网直连）；外部请求 `/app/<appKey>/internal/*` → 网关直接 404；
- 请求头：C2 全部签名头 + `X-Xingyu-Confirmation-Id`；请求体 `{ "params": {...}, "confirmationId": "<uuid>" }`；
- 应用 handler 在一个事务内完成：验签 → `withUserContext` → 二次权限校验（`ctx.permissions` 含 `capability.permissionCode`）→ 业务写（条件更新 / 乐观锁）→ `auditRecord({ eventType: "action.execute", capabilityKey, params, beforeData, afterData, confirmationId, result })` → 相关 `notify` / `todoComplete` → 提交 → 返回 `{ ok: true, result, auditId }`；
- 业务错误 4xx：`{ ok:false, code: "bad_request|forbidden|not_found|conflict|validation_failed", message: "<可读中文>", details? }`（映射 400 / 403 / 404 / 409 / 422）；服务端错误 5xx `{ ok:false, code:"internal_error" }`；
- 平台在调用前已校验确认单属于当前用户、动作、参数 hash 一致且未使用；应用只原样写入审计，不自行核销；平台在成功（200）后同事务置 `action_confirmations.status = 'used'`；失败不核销，可重试至过期；
- 超时 5s；平台对超时 / 网络失败标 `failed`（`error_code=timeout|upstream_error`），**不自动重试**（防重复执行）；幂等由业务状态机保证（重复 approve 返回 409 `conflict`）。

**跨层命名（DTO）：** ModuleSpec / 应用 API / DTO / 渲染器统一 **camelCase**（`startDate`、`estimatedCost`）；DB 列 **snake_case**（`start_date`、`estimated_cost`）；转换集中在应用 Prisma `@map` 层；网关透明代理不改写 request / response body；SDK 只提供类型与可选 `camelToSnake` / `snakeToCamel` 辅助，不强制运行时转换。

**`app.is_system` 清理语义：** 每事务必设 `tenant_id` / `user_id` / `permissions`；`withUserContext` 不设 `app.is_system` 并断言为空（残留则抛错回滚）；`withSystemContext` 仅白名单内部入口；`app.permissions` 空串解析为 `[]`；`set_config(..., true)` 事务结束自动复位。

### 7.4 C3：ModuleSpec、DesignPlan、`content_hash`、权限码与角色种子

**ModuleSpec（`schemaVersion: 1`）：**

- `module: { key, name, appKey }`；`fields: FieldDef[]`；`permissions: [{ code, name?, description? }]`；`stateMachine`；`pages: [{ key, type, title, capabilityKey }]`；`capabilities`（与 capability-manifest 对齐）。
- `FieldDef`：`key`（`^[a-z][a-zA-Z0-9_]{1,40}$`，允许 camelCase，spec 内唯一）、`label`（1–40）、`type`（`string | text | date | datetime | money | integer | boolean | enum | userRef | departmentRef | fileRef`）、`required`、`maxLength`（string 默认 200，text 默认 2000，上限 5000）、`min` / `max`（money / integer）、`options`（仅 enum 必填，1–50 项；状态机字段的 options 值集合必须等于 `states`）、`fileOptions`（仅 fileRef；`{ multiple?, maxCount? }`，`maxCount` 1–5 默认 5）、`default`、`readonly`、`system`（系统字段白名单固定 `id/status/version/createdAt/updatedAt`，不可生成表单输入）。
- 状态机：`{ field, initial, states, transitions: [{ action, from: string[], to, permission, commentField?, commentRequired?, ownerOnly? }] }`；`from` ⊆ `states`、`to` ∈ `states`、`initial` ∈ `states`、每个 `permission` ∈ `permissions[].code`；`field` 必须是 `type: "enum"` 且 `options[].value` 严格等于 `states`；`commentField` 必须 ∈ `fields[].key`；`commentRequired` 默认 false（出差：approve false、reject true）；`ownerOnly` 由 `createdBy` 判断。
- 约束：`pages[].capabilityKey` ∈ `capabilities[].key`；能力 key 不与 appKey 字面绑定；P1 固定 1 主实体 + 可选 1 事件表；不支持多实体关联。
- Spec 冻结（`confirmed`）后 `content_hash` 不再变化；修改 = 新版本行。

**DesignPlan（`schemaVersion: 1`）：**

- `{ er, stateDiagram, wireframes, apis, permissions: { matrix, dataScope }, pages, missingItems }`；
- `er` 为 Mermaid `erDiagram` 文本，`stateDiagram` 为 Mermaid `stateDiagram-v2` 文本；**冻结使用 mermaid 官方 parser（`mermaid` 包的 `parse()`）做语法校验**，失败 → `validation_failed`；
- `apis` 只允许模板约定路径：`GET /app/<appKey>/api/<resource>`、`POST /app/<appKey>/api/<resource>`、`GET /app/<appKey>/api/<resource>/:id`、`POST /app/<appKey>/api/<resource>/:id/<action>`；
- `wireframes` 见 §7.10；`missingItems` 非空禁止 G2（`dev.guard.violation`）；确认后冻结。

**`content_hash` 规则与固定测试向量见 §6.6；`templateVersion` 见 §3.3 / §7.6。**

**权限码与角色种子**：见 §2.4（25 权限码、5 角色种子）。变更流程：新增权限码需改 `permissions` 种子 + C3 表 + PRD 同步；应用 `manifest.permissions` ⊆ 平台已注册权限码，否则部署失败。

### 7.5 C4：迁移约定、每应用隔离与 RLS

完整内容见 §6.1–§6.3。要点：每应用 schema `app_<key>` + 每应用运行角色 `xingyu_app_<key>` + `xingyu_migrator` 迁移；迁移文件纯 SQL、单文件事务、只许加法 DDL、checksum 校验、迁移前 `pg_dump`；RLS GUC 事务本地；`withUserContext` / `withSystemContext`；`user_directory` 视图；跨应用访问被数据库权限拒绝（验收：`xingyu_app_trip_request` 查其他应用 schema → `permission denied`）。**Q14 已排 W2 最前端、不晚于 F16 实现**；BE 1.0–1.5 + QA 0.5 人日已计入预算。

### 7.6 C5：队列 payload、`report.json`、失败枚举、镜像与 `templateVersion`

**队列 payload（pg-boss）：**

| 队列 | payload | 生产方 | 消费方 | 说明 |
|---|---|---|---|---|
| `dev.plan.generate` | `{ tenantId, sessionId, specId, planId }` | api（F18 触发） | worker | 只填 `design_plans.content` + `missingItems`；状态由 api 写；失败可重试 |
| `dev.test.run` | `{ tenantId, testRunId }` | api（F22 触发） | sandbox-runner | 状态 `queued → running → passed / failed`；报告落 `test_reports` |
| `app.deploy` | `{ tenantId, deploymentId }` | api（F16 触发 / 回滚） | deploy-runner | deployment 行含 `mode = deploy / rollback`；状态见 C8 |

- `jobId` 幂等：以业务主键（`planId` / `testRunId` / `deploymentId`）作为 pg-boss `singletonKey`，重复入队不重复执行；
- 队列级 `retryLimit = 0`（业务状态机自管重试）；worker 崩溃由 pg-boss 过期重投（`expireInMinutes`：沙箱 15 / 部署 20 / 方案 5）；
- payload 消费前 Zod parse，不合法 → 标失败 + 审计 `dev.step.failed`（`internal_error`），不重试；
- `notify.dispatch`、`cleanup` / `reconcile` 由 worker 定时 / outbox 扫描执行。

**`report.json`（test 容器写 `out/report/report.json`）：**

```json
{
  "schemaVersion": 1,
  "exitCode": 0,
  "cases": [
    { "id": "critical:unauthorized-401", "suite": "critical", "name": "未登录访问返回 401", "status": "passed", "durationMs": 12 }
  ],
  "critical": { "total": 8, "passed": 8 },
  "coverage": { "generatedLinesTotal": 420, "generatedLinesCovered": 310, "pct": 73.8 },
  "meta": { "runner": "vitest", "templateVersion": "0.1.0+sha256.a4d54d27d0f1", "durationMs": 12345 }
}
```

- 字段约束：`schemaVersion = 1`；`exitCode` 数字；`cases[]` 非空且 `id` 唯一，`status ∈ passed | failed | skipped`，`suite ∈ critical | business`，`durationMs ≥ 0`；`critical = { total, passed }`，由 runner 从 `cases` **重算**，声明不一致 → 报告无效（按 `no_report`）；`coverage = { generatedLinesTotal, generatedLinesCovered, pct }`（分母 = 生成器产出文件行，P1-M 只记基线不设门槛）；`meta = { runner, templateVersion, durationMs }`，`templateVersion` 必须等于本次运行的镜像 / `test_runs.template_version`，不等 → `template_version_mismatch`。
- **判定（fail closed）**：

```text
passed = exitCode === 0
      && critical.total > 0
      && critical.passed === critical.total
      && 无 cases[].status ∈ { "failed", "skipped" }
      && cases 中 suite === "business" 至少 1 条且全为 passed
```

- 判定优先级：① 报告缺失 / 不可解析 / schema 不符 / 计数不自洽 → `no_report`；② `meta.templateVersion ≠ test_runs.template_version` → `template_version_mismatch`；③ `exitCode !== 0` → `test_failed`；④ 报告判定规则不满足 → `test_failed`；⑤ 均过 → `passed`。
- 阶段超时归阶段原因，仅总超时 = `timeout`。

**失败原因枚举（9 个，`test_runs.failure_reason` / 审计 `dev.sandbox.failed.params.reason`）：**

| 原因 | 触发条件（起点值，需校准） |
|---|---|
| `build_failed` | builder 容器构建退出码 ≠ 0 或构建阶段超 4min |
| `migrate_failed` | 临时库迁移失败 / non-zero 或迁移阶段超时 |
| `app_start_failed` | 沙箱 app 容器 30s 内 `/healthz` 未 200 或启动失败 / 启动阶段超时 |
| `test_failed` | 测试进程退出码 ≠ 0、测试阶段超时，或报告判定规则不满足且报告可读自洽 |
| `timeout` | 仅总时长超 10min（硬超时，runner 强杀容器组，阶段未单独归因时） |
| `no_report` | 报告缺失 / 不可解析 / `schemaVersion` 不符 / `cases` 为空 / `id` 重复 / critical 计数与 cases 重算不一致 |
| `template_version_mismatch` | 报告 `meta.templateVersion ≠ test_runs.template_version` |
| `infra` | 宿主 / 网络 / 临时库不可用、磁盘满、未捕获的 runner 级错误 |
| `runner_crash` | runner 进程中断后由启动对账发现的孤儿运行 |

- 审计载荷必须含 `{ reason: "<9 枚举之一>", stage: "build|migrate|app_start|test|total|none" }`；失败时 `test_runs.failure_reason` 与审计 `params.reason` 同值。
- **fail closed**：任意失败 → `test_runs.status = failed`，不产出「通过」的 TestReport；`finally` 清理临时网络 / 卷 / 容器；启动对账清理 `xingyu.sandbox.run=<runId>` label 的孤儿资源（>30 分钟）。

**镜像 tag 与 `templateVersion`：**

- `templateVersion` 起点 `0.1.0+sha256.<12hex>`；固定 fixture（2 文件 + `0.1.0`）→ `0.1.0+sha256.a4d54d27d0f1`；
- 镜像：`ghcr.io/<org>/xingyu-app-builder:<templateVersion>`、`xingyu-app-runtime:<templateVersion>`、`xingyu-sandbox-test:<templateVersion>`；`<org>` 默认 `RainManGO`（PM 2026-12-20 定，遗留项 L1 由后羿 + PM W2 D2 确认；也可本地构建 / 离线 `scripts/offline-images.sh save|load`）；
- `TestRun.image_version` / `app_deployments.image_tag` 记录实际 tag 或 digest；`templateVersion` 绑定 `code_versions` / `test_runs` / `app_deployments`；
- 模板镜像离线构建要求：`app-builder` 预烘全部依赖（无 `npm install`、无外网）；`app-runtime` 含 Node 运行时 + app-sdk 依赖；`sandbox-test` 含 vitest + Playwright/Chromium。

**容器命名 / labels / 目录**：见 §5.3 与 C5 §5；生产应用容器 `xingyu-app-<appKey>-<deploymentId 前 8 位>`，labels `xingyu.app` / `xingyu.deployment` / `xingyu.role=app`，网络 `xingyu-apps`；沙箱容器 `xingyu-test-<runId>-{build,pg,app,test}`，label `xingyu.sandbox.run=<runId>`，网络 `xingyu-test-<runId>`（`--internal`）。

### 7.7 C6：网关路由契约

完整路由表见 §5.5。补充实现约定：

- **上游解析**：查 `applications(key + tenant)` → 不存在 404 `not_found`；`active_deployment_id` 空 / 应用 `offline` → 503 `app_unavailable`（HTML 请求返回维护页，JSON 返回 RFC7807）；活跃部署容器解析缓存 TTL ≤ 2s，`pg_notify('app_active_changed', appKey)` 触发立即失效（best-effort 加速，不依赖它保证正确）；容器不可达 / 超时 → 503 `app_unavailable`（不泄露上游细节）；
- **头与请求体**：剥离 `X-Xingyu-*`（大小写不敏感）、`Cookie`、`Authorization`、hop-by-hop 头；重写 `X-Forwarded-For` / `X-Forwarded-Proto`；流式透传请求体（含 multipart），单请求体上限 `GATEWAY_MAX_BODY_MB = 20`，超限 413 `file_too_large`；代理连接超时 5s、响应超时 30s；变更请求不自动重试；回写 `X-Request-Id`；不缓存 API 响应；
- **审计**：网关只记录访问日志（`requestId`、`tenantId`、`userId`、`appKey`、`method`、`path`、`status`、`durationMs`，不记敏感体）；业务审计由应用 / SDK 同事务写；
- **验收 13 条**：见 C6 §6（未登录 401 / HTML 302；无 CSRF 403；伪造 `X-Xingyu-*` 被剥离；外部 `/internal/*` 404；无活跃部署 503；切换后 ≤2s 命中新容器；上游超时 503 不重试写请求；应用收到头无 Cookie / Authorization；根路由 `/` → 302 `/login` 与 SPA fallback；同源登录态；`next` 校验与 D-A 落地；NoAccess；桌面壳）。

### 7.8 C7：错误格式、22 错误码、分页与幂等

**RFC 7807 错误体（`application/problem+json`）：**

```json
{
  "type": "about:blank",
  "title": "方案尚未确认",
  "status": 409,
  "detail": "确认门 G2 未通过，不能生成代码。",
  "code": "guard_plan_not_confirmed",
  "requestId": "req-0001",
  "errors": [
    { "field": "endDate", "code": "gte", "message": "结束日期不能早于开始日期" }
  ]
}
```

- `type` 固定 `about:blank`；`title` 简短中文；`status` HTTP 状态码；`detail` 可读说明；`code` 机器码必填；`requestId` 必填且与响应头 `X-Request-Id` 一致；`errors?` 仅 422 / 400 使用，元素 `{ field, code, message }`，`errors[].code ∈ required | invalid_type | gte | lte | min_length | max_length | format | enum | invalid`；
- 所有错误响应不泄露堆栈、SQL、内部路径、外部模型原始返回。

**错误码表（P1 定稿 22 项）：**

| `code` | HTTP | 何时 |
|---|---|---|
| `unauthorized` | 401 | 未登录 / 会话过期 / 应用验签失败 / 签名超窗 |
| `forbidden` | 403 | 权限不足（RBAC 或数据范围） |
| `csrf_failed` | 403 | 写方法 CSRF 校验失败 |
| `not_found` | 404 | 资源不存在或不可见（跨租户 / 跨部门按 404 语义防探测，列表返回空） |
| `validation_failed` | 422 | 入参 Zod 校验失败（带 `errors[]`） |
| `conflict` | 409 | 并发冲突 / 唯一约束 / 重复审批 / 版本过期（乐观锁 `version` 不符） |
| `invalid_transition` | 409 | 状态机不允许的转移 |
| `guard_plan_not_confirmed` | 409 | 护栏：F20 前方案（G2）未确认 / 已过期 hash 不符 |
| `guard_code_not_reviewed` | 409 | 护栏：F22 前代码 review（G3）未通过 |
| `guard_test_not_confirmed` | 409（API 直调；UI 禁用态） | 护栏：F16 部署前测试报告（G4）未确认 |
| `stale_report` | 409 | 测试报告 / 确认对应 hash 与当前 CodeVersion 不一致 |
| `hash_mismatch` | 409 | 产物 `content_hash` 与确认记录 / 文件表不一致 |
| `artifact_immutable` | 409 | 试图修改已冻结产物（confirmed spec / plan、已生成 CodeVersion） |
| `artifact_out_of_scope` | 422 | 生成物 / 迁移 / 依赖 / 权限码超出白名单 |
| `deploy_in_progress` | 409 | 同一应用已有 `pending / building / migrating / starting` 部署（互斥） |
| `app_unavailable` | 503 | 应用无活跃部署 / 容器不可达 / 已下线 |
| `file_too_large` | 413 | 上传超单文件限额（默认 10MB）或网关总请求体限额（20MB） |
| `quota_exceeded` | 422 | 租户文件配额（默认 1GB）或附件数量超限（单申请 ≤5） |
| `rate_limited` | 429 | 登录 / LLM / 门户请求限流（起点值，env） |
| `model_unavailable` | 503（仅非降级路径） | 模型不可用 / LLM 调用失败（可重试）：F17 `POST /dev/sessions/:id/messages` 模型未配置（租户启用默认 DB 配置与 env 均无）/ 调用失败 / 超时 / 输出不合结构；`POST /admin/model-configs/:id/test` 连接测试失败；保存 `apiKey` 时 `MODEL_CONFIG_SECRET` 缺失 / 非法（fail closed）；F18 文本 / 门户选候选走降级不返回该错误 |
| `internal_error` | 500 | 未预期异常（日志留 `requestId`，响应不露细节） |
| `alias_conflict` | 422（部署阶段 `app_deployments.error_code`，非 API 直接返回） | 部署时能力别名与已发布能力冲突 → 部署 `failed` |

**分页 / 幂等 / OpenAPI：**

- **游标分页**：请求 `?limit=20&cursor=<opaque>`（`limit` 1–100，默认 20）；响应 `{ "items": [...], "nextCursor": "..." | null }`；禁止 offset 分页；默认排序 `created_at desc, id desc`；需要时 `?sort=field`（白名单字段）；`nextCursor` 为 `(created_at, id)` 的 base64url；
- **幂等**：写接口支持 `Idempotency-Key` 头（必填用于：部署触发、回滚、确认门 confirm（含 `POST /api/v1/dev/sessions/:id/spec/confirm`）、门户 execute；文件上传可选）；**不要求**：模型配置管理写接口（`/api/v1/admin/model-configs*`，以租户内 `name` 唯一 + 默认部分唯一索引防重）、`POST /api/v1/dev/sessions/:id/messages`、`PATCH /api/v1/dev/sessions/:id/spec`；服务端在 `idempotency_keys` 保存 `key → (status, response)` 24h；同 key 同 body 重放返回原响应；同 key 不同 body → 409 `conflict`；`request_hash = sha256_hex(method + "\n" + path + "\n" + canonicalJson(body))`；
- **模型配置管理 + F17 错误语义（C7-2026-12-22-01，不新增错误码，仍 22 项）**：详见 C7 §3 两条「模型配置管理错误语义」「F17 对话开发错误语义」；`/api/v1/admin/model-configs*` 无 `platform.model.manage` → 403，不存在 / 跨租户 → 404，入参 → 422，重复 `name` / 并发默认 → 409 `conflict`，`/:id/test` 失败或 `MODEL_CONFIG_SECRET` 缺失写 `apiKey` → 503 `model_unavailable`，响应永不含 `apiKey` / 密文（仅 `hasApiKey` + `apiKeyLast4`）；F17 消息模型不可用 503 不落库，G1 缺项 409 `conflict`、`validateModuleSpec` 失败 422 `validation_failed`（均写 `dev.guard.violation`）；
- **OpenAPI**：`GET /api/openapi.json`（仅 `NODE_ENV !== production` 或内网开关）；前端 `pnpm gen:types` 生成 `packages/api-types/openapi.d.ts`（两端共用）；CI 校验无 diff；`securitySchemes` 为 `cookieAuth`；
- **请求约定**：`Content-Type: application/json; charset=utf-8`；时间 ISO-8601（UTC）；id 为 uuid；错误一律 RFC 7807；P1 API 前缀 `/api/v1`（应用内 API 为 `/app/<appKey>/api/*`）；
- **前端错误处理**：两端各自薄封装解析 RFC7807；401 → 跳 `/login?next=<当前 URL>`，提示「登录状态已过期，请重新登录」；未完成表单不自动保存、不自动提交（回跳后重新填写 / 重新提交）；`GET /api/v1/me` 返回 `permissions` 供 D-C 显隐。

### 7.9 C8：数据模型、枚举与事件名

见 §6.4（30 平台表字段与约束）、§6.6（约束）、§6.7（审计 / 事件名冻结清单）。实现必须满足 C8 §6 验收：空库迁移到 head 且幂等；30 表 + 1 视图存在；枚举值匹配；部分唯一索引与 `approved → rejected → approved` 序列；RLS 开启断言；`xingyu_app` 无 `audit_events` UPDATE / DELETE；`user_directory` 跨租户 0 行；`xingyu_app_trip_request` 仅访问本 schema + 白名单；`test_reports.content_hash` 与 `report.json` 字节一致；`acting_role` 写入并同步审计；`action_confirmations` 与 `idempotency_keys` 核销 / 冲突语义；`model_configs` 唯一 / 默认部分唯一 / `timeout_ms` CHECK / 密文加解密 / resolver 顺序 / 审计与响应不含 key（C8-2026-12-22-01）；`module_specs.missing_items` 与 G1 前必须为空。

### 7.10 W1-04：线框 DSL 与 `PageRenderer`

**顶层**：`{ schemaVersion: 1, pages: WireframePage[] }`（1–20 页）；`WireframePage = { key, type: "list" | "form" | "detail" | "action-dialog", title, capabilityKey?, route?, blocks: Block[] }`（每页 1–12 块）。

**4 类固定页面：**

| type | 必含块 | 可选块 | 说明 |
|---|---|---|---|
| `list` | `table` | `status-badge`、`action-bar`、`notice` | 列表页（我的出差申请 / 待我审批）；分页、空态、加载态 |
| `form` | `fields` | `action-bar`、`attachment-list`、`notice` | 新建 / 编辑表单 |
| `detail` | `fields`、`status-badge` | `action-bar`、`comment-list`、`attachment-list`、`notice` | 详情页 |
| `action-dialog` | `fields`（≥1）、`action-bar` | `notice` | 动作确认弹窗（通过 / 驳回填意见）；取消按钮由渲染器内置；提交动作的 `capabilityKey` 对应 `permissionCode` 必须等于该 transition 的 `permission`；`commentRequired: true` 的 transition 必须在 `fields` 带 `commentField` 且 `required: true` |

**7 块白名单（全部只读声明式、无脚本）：**

| 块 `type` | 允许页面 | 字段与规则 |
|---|---|---|
| `fields` | form / detail / action-dialog | `{ type, title?, fields: FieldRef[]（1–50，非空）, columns?: 1\|2 }`；`FieldRef` 严格 5 键 `{ field, label?, required?, readonly?, placeholder? }`；`field` ∈ spec `fields[].key`；系统字段可引用不可编辑；`label` / `required` 省略继承 spec；options 与控件类型由渲染器按 spec FieldDef 取 |
| `table` | list | `{ type, title?, columns: Column[]（1–20）, rowActions?, emptyText?, pagination?: { pageSize } }`；`Column = { field, label?, format? }`；`pageSize` 1–100 默认 20；`format` 映射见 §7.10 表；`view` 走内置动作 |
| `status-badge` | list / detail | `{ type, title?, field, states? }`；`field === spec.stateMachine.field`；`states` 可省略（取 spec states + 统一 `STATE_TONE`：`PENDING→warning`、`APPROVED→success`、`REJECTED→danger`、`WITHDRAWN→neutral`、其他 `neutral`）；若填写，`value` 集合必须严格等于 spec states |
| `action-bar` | list / detail / form / action-dialog | `{ type, title?, actions: ActionRef[]（1–12） }`；`ActionRef = { action, label, capabilityKey?, variant?, confirm? }`；`action` ∈ `stateMachine.transitions[].action` 或内置 `{ create, view, cancel }`（`view` 仅 `rowActions` / 导航）；`capabilityKey` 若填必须 ∈ `capabilities[].key`；不做 `action === capabilityKey` 字符串相等校验 |
| `comment-list` | detail | `{ type, title?, field }`；只读，来源事件表 |
| `attachment-list` | detail / form / action-dialog | `{ type, title?, field, maxCount?, accept? }`；`field` 必须是 `fileRef` 字段；`maxCount` 默认 5 ≤5 且 ≤ spec `fileOptions.maxCount`；`accept` 默认 jpg / png / webp / pdf |
| `notice` | 任意 | `{ type, tone: info\|warning\|danger\|success, text }`；纯文本；含 HTML 标签 / 脚本 / 事件属性 → 生成期 `validation_failed`；仅文本节点输出 |

- **禁止**：`html`、`script`、`iframe`、自定义组件、表达式 / 模板字符串求值、内联样式字符串、外链资源、事件绑定函数；未知类型 / 字段 / 非法格式 → `validation_failed`。
- **`Column.format` 映射**：`text` ← string / text / enum（enum 取 label）；`date` ← date（YYYY-MM-DD）；`datetime` ← datetime；`money` ← money / integer；`integer` ← integer；`user` ← userRef；`file` ← fileRef；`status` ← 仅 `stateMachine.field`；不匹配 → 渲染 `—` + 生成期 `validation_failed`。
- **`PageRenderer` 纯函数**：`render(page, ctx: { data?, actions?, state?, permissions?, loading?, error? })`；仅使用 shadcn 白名单组件；无 `dangerouslySetInnerHTML`；`notice` 仅文本节点；`action-bar` **三条件全部满足才渲染**（否则不渲染，不是禁用置灰）：(a) 当前 `status` ∈ 该 action 对应 transition 的 `from`（内置 create / view / cancel 按语义处理）；(b) 当前用户权限 ⊇ 能力 `permissionCode`（无 `capabilityKey` 的内置动作按页面能力权限）；(c) `ownerOnly` 转移要求 `createdBy === 当前用户`。
- **状态与预览 / 运行态**：`ctx.data` 缺省（F18 方案页只读预览）→ 表单域 Skeleton / 空值占位，table 表头 + `emptyText`，status-badge `—`，不渲染空白或假数据；`ctx.loading === true` → 内建 Skeleton；`ctx.error` → 映射 `notice(tone=danger)`（如 `forbidden`→无权限、`not_found`→不存在或无权访问、`app_unavailable`→应用暂不可用）；分页走服务端游标 `{ items, nextCursor }`。
- **P1-M 范围**：F18 方案线框只读预览 3 类固定页面（list / form / detail）+ action-dialog 定义；真实交互由模板页面承担（复用同一 `PageRenderer` 注入 `actions`）；不做在线编辑。出差样例 5 页（`trip-list`、`trip-approve-list`、`trip-create`、`trip-detail`、`trip-approve-dialog`；驳回对话框同构生成且 `approvalComment` 必填）。

### 7.11 API 增量清单（`/api/v1`）

| 域 | 端点（P1） | 权限 / 说明 |
|---|---|---|
| 身份 | `POST /api/v1/auth/login`、`POST /api/v1/auth/logout`、`GET /api/v1/auth/csrf`（既有路径以 `identity` 模块为准）、`GET /api/v1/me`；`GET/POST /api/v1/admin/departments`；用户列表带部门 | `/me` 返回 `permissions` 供两端显隐；管理接口需 `platform.identity.manage` |
| 门户 | `POST /api/v1/portal/route`、`GET /api/v1/portal/menu`、`POST /api/v1/portal/feedback`（P1.5） | 五态含 denied / degraded；`route` 不写业务数据 |
| 动作 | `POST /api/v1/portal/actions/prepare`、`POST /api/v1/portal/actions/execute`、`POST /api/v1/portal/actions/confirmations/:id/cancel` | 一次性确认；写操作同事务审计；跨进程 tool 走 §7.3 |
| AI 开发 | `POST/GET /api/v1/dev/sessions`、`GET /api/v1/dev/sessions/:id`；`GET /api/v1/dev/sessions/:id/messages`；`GET /api/v1/dev/sessions/:id/spec`（当前最新规约版本，无草稿 404）；`POST /api/v1/dev/sessions/:id/messages`（同步 LLM → assistant 回复 + ModuleSpec 草稿）；`PATCH /api/v1/dev/sessions/:id/spec`（人工编辑 / 新 draft 版本）；`POST /api/v1/dev/sessions/:id/spec/confirm`（G1，`Idempotency-Key` 必填）；`POST /dev/sessions/:id/plan/generate`、`POST /dev/sessions/:id/plan/confirm`、`POST /dev/sessions/:id/plan/reject`；`POST /dev/sessions/:id/code/generate`；`GET /code-versions/:id`、`GET /code-versions/:id/files`、`PUT /code-versions/:id/files`、`GET /code-versions/:id/diff?from=:parentId`、`GET /code-versions/:id/export`（可选）；`POST /code-versions/:id/reviews`；`POST /dev/sessions/:id/tests`、`GET /test-runs/:id`；`GET /test-reports/:id`、`POST /test-reports/:id/confirm`、`POST /test-reports/:id/export`（P1.5） | 权限见 §2.4；`GET /dev/sessions/:id` 返回 state、当前版本指针、允许动作、`canDeploy`（服务端仍强校验）；F17 最小对话开发 DTO / 降级见本表下「F17 最小对话开发」块与 §8.1 |
| 应用 / 部署 | `GET /api/v1/apps`、`GET /api/v1/apps/:key`、`GET /api/v1/apps/:key/deployments`、`GET /api/v1/app-deployments/:id`（含日志）、`POST /api/v1/apps/:key/deployments { codeVersionId }`、`POST /api/v1/apps/:key/rollback { toDeploymentId? }`、`POST /api/v1/apps/:key/offline`、`GET /api/v1/apps/:key/manifest` | `app.deploy` / `app.rollback` / `app.offline`；部署 / 回滚写接口要求 `Idempotency-Key` |
| 文件 | `POST /api/v1/files`（multipart）、`GET /api/v1/files?refType=&refId=&includeArchived=&cursor=`、`GET /api/v1/files/:id/download`、`PATCH /api/v1/files/:id { name }`、`POST /api/v1/files/:id/archive`、`DELETE /api/v1/files/:id`（软删） | 鉴权流式下载；`file.upload` / 对象访问权限；写审计 |
| 通知 | `GET /api/v1/notifications?unreadOnly=&cursor=`、`POST /api/v1/notifications/:id/read`、`POST /api/v1/notifications/read-all`、`GET/PUT /api/v1/notifications/preferences` | 返回 `{ items, unreadCount, nextCursor }`；查询侧按权限与偏好过滤；无实时推送 |
| 待办 | `GET /api/v1/todos?status=open|done|created&cursor=`、`POST /api/v1/todos/:id/reassign { toUserId }`、`GET /api/v1/todos/unread-count`（可选） | 改派需 `platform.todo.reassign`（P1-M 仅 API + 审计） |
| 管理 | `GET /api/v1/admin/audit/events`、能力管理 API（`platform.capability.write`）、`GET /api/v1/admin/dev/sessions`、`GET/POST /api/v1/admin/model-configs`、`PATCH/DELETE /api/v1/admin/model-configs/:id`、`POST /api/v1/admin/model-configs/:id/test`（`platform.model.manage`，仅 `platform_admin`）、能力 / 应用 / 文件管理页所需只读接口 | `platform.audit.read` / `platform.identity.manage` / `platform.capability.write` / `platform.model.manage` 等；F7 只读最小页；model-configs DTO 见本表下「模型配置管理」块 |
| 统一 | 错误 RFC 7807；游标分页 `{ items, nextCursor }`；写接口支持 `Idempotency-Key`；OpenAPI `/api/openapi.json`（仅内网 / 开发） | 响应头 `X-Request-Id` |

> 文档中的路径前缀 `/api/v1` 省略时同义；应用内 API 为 `/app/<appKey>/api/*`，不属平台 `/api/v1`。

**模型配置管理（C3/C7/C8-2026-12-22-01；权限 `platform.model.manage`，仅 `platform_admin`；租户级；全部写方法走全局 CSRF，审计事件见 C8 §5）：**

- `GET /api/v1/admin/model-configs?limit=&cursor=` → 游标分页 `{ items, nextCursor }`，默认排序 `created_at desc, id desc`。`ModelConfigDto`：`{ id, name, baseUrl, model, hasApiKey: boolean, apiKeyLast4: string | null, timeoutMs, isDefault, enabled, createdBy, updatedBy, createdAt, updatedAt }`——**永不返回 `apiKey` / `api_key_ciphertext`**。
- `POST /api/v1/admin/model-configs` body（strict）：`{ name, baseUrl, model, apiKey?, timeoutMs?, isDefault?, enabled? }` → **201** `ModelConfigDto`。`apiKey` 省略 = 不存 key（无鉴权内网端点）；`apiKey` 非空（trim 后 1–500 字符，不 trim 原值）= 加密存密文 + 写 `apiKeyLast4`；`isDefault: true` 同事务清本租户其它默认再插入；同租户 `name` 重复 → 409 `conflict`；`MODEL_CONFIG_SECRET` 缺失 / 非法且带 `apiKey` → 503 `model_unavailable`（不落行）。
- `PATCH /api/v1/admin/model-configs/:id` body（strict，上述字段任意子集，至少一项）：`apiKey` 省略 = 不变，非空 = 重新加密覆盖（同时更新 `apiKeyLast4`）；`isDefault: true` 同事务清其它默认，`isDefault: false` = 取消默认（租户可暂无默认）；`enabled` 切换；`name` 改动查重 → 409 `conflict`；不存在 / 跨租户 → 404 `not_found` → **200** `ModelConfigDto`。
- `DELETE /api/v1/admin/model-configs/:id` → **200** `{ ok: true }`；物理删除；**允许删除默认配置**（删除后租户无默认，运行时回落 env → null；不级联其它行）；404 `not_found`。
- `POST /api/v1/admin/model-configs/:id/test` body `{}`（strict 空对象）→ 用**已保存**配置单次调用 `${baseUrl}/chat/completions`（`{ model, messages: [{ role: "user", content: "ping" }], max_tokens: 1, temperature: 0 }`，超时 `min(timeoutMs, 10000)`，不重试，不改配置）；成功 **200** `{ ok: true, latencyMs, model }`；失败（上游非 2xx / 超时 / 网络 / 解密失败 / 响应非 JSON）→ 503 `model_unavailable`（`detail` 中文，不含上游原文 / key）；写审计 `model_config.test`（`result` success / failure 均写，失败时也写）。
- 审计事件（C8 §5）：`model_config.create` / `model_config.update` / `model_config.delete` / `model_config.test`；`params` 仅可含 `modelConfigId`、`name`、`baseUrl`、`model`、`timeoutMs`、`isDefault`、`enabled`、`changedFields`、`apiKeyLast4`、`ok`、`latencyMs`，**不含 apiKey 明文 / 密文**。
- 掩码规则：响应只给 `hasApiKey`（是否有 key）与 `apiKeyLast4`（key 明文末 4 位；无 key 或 key 长度 < 4 时为 `null`）；前端展示 `••••••••` + `apiKeyLast4`（如 `••••••••abcd`）；`apiKey` 只写不读，任何接口 / 日志 / 审计不回显。
- 加密：AES-256-GCM；密钥来自独立 env `MODEL_CONFIG_SECRET`（32 字节，64 位 hex 或 base64）；密文列格式 `v1:<iv_b64url>:<tag_b64url>:<ct_b64url>`（每条 12 字节随机 IV）。

**F17 最小对话开发（C7/C8-2026-12-22-01；不新增会话状态，`DRAFT` 即对话 + 草稿阶段）：**

- `GET /api/v1/dev/sessions/:id/messages?limit=&cursor=`（会话创建者或 `platform.audit.read`；不可见 → 404 `not_found`）→ `{ items: DevMessageDto[], nextCursor }`，按 `created_at ASC, id ASC`（对话流正序特例）；`DevMessageDto = { id, sessionId, role: "user" | "assistant" | "system", content, createdAt }`。
- `GET /api/v1/dev/sessions/:id/spec`（会话创建者或 `platform.audit.read`；会话不可见或无任何规约版本 → 404 `not_found`）→ **200** `ModuleSpecVersionDto`（最新版本：`dev_sessions.spec_id` 指向的行；无指针时取 `version` 最大行；`DRAFT` 下通常为 draft，`SPEC_CONFIRMED` 后为 confirmed）。
- `POST /api/v1/dev/sessions/:id/messages`（`dev.request.create` + 会话创建者；会话须为 `DRAFT`，否则 409 `invalid_transition`；body `{ content }` trim 1–4000，strict）→ **201** `{ id, sessionId, role: "user", content, createdAt, assistant: { id, sessionId, role: "assistant", content, createdAt }, spec: ModuleSpecVersionDto | null, missingItems: string[] }`。顶层 5 字段即本轮用户消息（与 W3 现有响应兼容，原字段不变）；`assistant` 必返（本轮 AI 回复）；`spec` 为本轮新建的 draft 版本（LLM 返回新草稿时）否则 `null`；`ModuleSpecVersionDto = { id, sessionId, version, status: "draft" | "confirmed", content, contentHash, missingItems, createdBy, createdAt }`。模型未配置 / 调用失败 / 超时 / 输出不合结构 → 503 `model_unavailable`，**不落任何消息 / 规约**（客户端可重试，或改走 `PATCH .../spec` 手工填写）。
- `PATCH /api/v1/dev/sessions/:id/spec`（`dev.spec.edit` + 会话创建者；仅 `DRAFT`；body `{ content, missingItems? }`，strict；`content` 为 JSON 对象且序列化 ≤ 64KB；`missingItems` 省略 = `[]`）→ 新建 `module_specs` draft 版本（`version = 最新 + 1`；旧 draft 置 `superseded`；`dev_sessions.spec_id` 指向新版本；`content_hash = sha256_hex(canonicalJson(content))`，C3 §4.1）→ **200** `ModuleSpecVersionDto`；审计 `dev.spec.updated`（`params: { specVersion, specId, contentHash, missingCount, source: "manual" }`）；并发版本冲突 → 409 `conflict`（`UNIQUE(session_id, version)`）。
- `POST /api/v1/dev/sessions/:id/spec/confirm`（`dev.spec.confirm` + 会话创建者；仅 `DRAFT`；**`Idempotency-Key` 必填**；body `{}` strict 空对象）→ G1：守卫不满足见 C7 §3（`missing_items` 非空 409 `conflict`；`validateModuleSpec(content)` C3 §1.2 失败 422 `validation_failed`，`errors[]` 字段路径；均写 `dev.guard.violation`）。成功同一事务：spec 行 `status='confirmed'` + `confirmed_by/confirmed_at`（`content_hash` 冻结）→ 插 `dev_confirmations(gate="G1", artifact_type="ModuleSpec", artifact_id, artifact_version, content_hash, confirmed_by, acting_role)` → `dev_sessions.state = SPEC_CONFIRMED`（`spec_id` 指向该版本）→ 审计 `dev.spec.confirmed`（`params` 含 `specVersion`、`contentHash`、`actingRole`）→ **200** `{ state: "SPEC_CONFIRMED", spec: ModuleSpecVersionDto }`（`spec.status = "confirmed"`）。确认后 spec 冻结（原地改 → 409 `artifact_immutable`；修订规约走 `SPEC_CONFIRMED → PLAN_GENERATED` 后的现有退回流程）。

### 7.12 DTO、命名与跨层约定

| 层 | 约定 |
|---|---|
| ModuleSpec / DesignPlan / API / 线框渲染器 | camelCase（`startDate`、`estimatedCost`） |
| 数据库列 | snake_case（`start_date`、`estimated_cost`）；应用 Prisma 模型必须 `@map` |
| 网关 | 透明代理，不改写 body；只做头处理与路由 |
| 时间 | ISO-8601（UTC）传输；DB `timestamptz` |
| ID | uuid；`idempotency_keys.key` 正则 `[A-Za-z0-9_.:-]` 1–128 字符 |
| 文件 | 仅存展示名；`storage_key` 服务端生成 uuid；下载带 `Content-Disposition: attachment; filename*=UTF-8''<编码>`、`X-Content-Type-Options: nosniff`、`Cache-Control: private, no-store` |
| 错误 | RFC 7807，前端按 `code` 映射文案（如 `forbidden`→「无权限查看」、`app_unavailable`→「应用暂不可用」） |

### 7.13 版本化与兼容性

- 平台 API 前缀 `/api/v1`；应用内 API 随应用自身版本（`xingyu.app.json.version`），部署版本以 `code_version_id` 为准；OpenAPI 类型随 `pnpm gen:types` 更新，CI 校验无 diff；
- 契约变更：W1-10 签字后字段增删须改契约文档 + 记录变更说明 + 更新测试向量；不破坏既有版本；
- `templateVersion` 与镜像 tag 绑定，保留最近 3 个模板版本镜像；旧 CodeVersion 仍用旧镜像 tag；
- 登出 / 会话 / CSRF 接口不变；桌面端零后端专属接口（C6 / C7 / C2 零 diff，仅根路由 `/` → 302 `/login` 一小步）；
- 数据库迁移只许加法（§6.3）；平台迁移走 Prisma baseline + 手写 SQL，应用迁移走纯 SQL + `app_schema_migrations`，两者不混用。

---

## 8. 核心流程

### 8.1 AI 开发流程编排（F17–F24）

**会话状态机（`DevFlowStateMachine`，服务端强制）：** `dev_sessions.state` 采用 PRD §2.2 状态名；瞬时执行状态（方案生成中、测试运行中、部署进行中）落在 `design_plans` / `test_runs` / `app_deployments` 各自状态上，不新增会话状态。**不在转移表内的一律 409 `invalid_transition` 并写审计。** **不新增 `SPEC_DRAFT` 状态**（C7/C8-2026-12-22-01）：`DRAFT` 即对话与规约草稿阶段，草稿态由 `module_specs.status = draft` 表达；G1 通过后进入 `SPEC_CONFIRMED`。

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SPEC_CONFIRMED: G1 confirm spec
    SPEC_CONFIRMED --> PLAN_GENERATED: F18 generate plan
    PLAN_GENERATED --> SPEC_CONFIRMED: revise spec
    PLAN_GENERATED --> PLAN_CONFIRMED: G2 confirm plan
    PLAN_CONFIRMED --> CODE_GENERATED: F20 generate code
    CODE_GENERATED --> CODE_GENERATED: hand edit or regenerate
    CODE_GENERATED --> CODE_REVIEWED: G3 review approved
    CODE_REVIEWED --> CODE_GENERATED: edit or regenerate
    CODE_REVIEWED --> TESTED: F22 test passed
    TESTED --> CODE_GENERATED: edit or regenerate
    TESTED --> TEST_CONFIRMED: G4 confirm test report
    TEST_CONFIRMED --> DEPLOYED: F16 deploy succeeded
    DEPLOYED --> PUBLISHED: auto publish
    PUBLISHED --> PORTAL_MATCHABLE: capability registered
    DRAFT --> CANCELLED: cancel
    SPEC_CONFIRMED --> CANCELLED: cancel
    PLAN_GENERATED --> CANCELLED: cancel
```

**转移表（唯一允许的转移，完整守卫以 C3 / 架构 v1.1 §4.1 为准）：**

| 当前 state | 动作 / API | 服务端守卫（从 DB 重新加载） | 结果 state | 审计事件 |
|---|---|---|---|---|
| `DRAFT` | 发消息 `POST /dev/sessions/:id/messages`（同步 LLM：assistant 回复 + 新 draft spec）/ 手工编辑 `PATCH /dev/sessions/:id/spec`（新版本） | 会话创建者本人；发消息 `dev.request.create`、手工编辑 `dev.spec.edit`；模型不可用 → 503 `model_unavailable` 不落库（降级：手工编辑） | `DRAFT` | `dev.spec.updated` |
| `DRAFT` | **G1 确认规约** `POST /dev/sessions/:id/spec/confirm`（`Idempotency-Key` 必填） | 最新 draft ModuleSpec 存在、`missing_items = []`（否则 409 `conflict`）且 `validateModuleSpec`（C3 §1.2）通过（否则 422 `validation_failed`，均写 `dev.guard.violation`）；`dev.spec.confirm`；会话创建者本人 | `SPEC_CONFIRMED`（spec `confirmed` 冻结） | `dev.spec.confirmed` |
| `SPEC_CONFIRMED` | 生成方案（F18，异步 job） | 当前 spec 已确认且 hash 匹配；`dev.plan.edit` 或会话创建者 | `PLAN_GENERATED`（新 DesignPlan 版本） | `dev.plan.generated` |
| `PLAN_GENERATED` | 提修改意见 / 退回 | 评论非空；`dev.plan.comment` | `PLAN_GENERATED`（新 plan 版本待确认）或 `SPEC_CONFIRMED`（改规约） | `dev.plan.rejected` / `dev.plan.commented` |
| `PLAN_GENERATED` | **G2 确认方案** | plan 完整（无缺项）+ hash 匹配；`dev.plan.confirm` | `PLAN_CONFIRMED`（冻结） | `dev.plan.confirmed` |
| `PLAN_CONFIRMED` | 修改方案（新版本） | `dev.plan.edit` | `PLAN_GENERATED`（重新确认） | `dev.plan.updated` |
| `PLAN_CONFIRMED` | **F20 生成代码** | plan 冻结且 hash 校验；`dev.code.generate`；生成器 + validator 通过 | `CODE_GENERATED`（CodeVersion vN） | `dev.code.generated` |
| `CODE_GENERATED` | 手改 / 重生成 | `dev.code.edit` / `dev.code.generate`；validator 通过 | `CODE_GENERATED`（新 CodeVersion，`parent` 指向旧版） | `dev.code.edited` / `dev.code.generated` |
| `CODE_GENERATED` | **G3 review 通过** | 最新 CodeVersion 未终审；`dev.code.review`；绑定 `code_version_id + code_hash + diff_hash` | `CODE_REVIEWED` | `dev.code.review.approved` |
| `CODE_GENERATED` | G3 review 驳回 | 同上；驳回后该版本终态，不能再送审 | `CODE_GENERATED`（须新 CodeVersion） | `dev.code.review.rejected` |
| `CODE_REVIEWED` | 触发 **F22** | 该 CodeVersion 有 approved review；`dev.test.run` | `CODE_REVIEWED`（TestRun queued / running） | `dev.test.started` |
| `CODE_REVIEWED` | 测试通过 | TestRun passed 且关键用例 100% | `TESTED` | `dev.test.finished` |
| `CODE_REVIEWED` / `TESTED` | 测试失败 / 超时 / 人工重跑 | — | 保持原 state（可重跑同版本；改代码 → 新 CodeVersion → `CODE_GENERATED`） | `dev.test.finished` / `dev.sandbox.failed` |
| `TESTED` | **G4 确认测试报告** | 最新 TestReport 绑定当前 CodeVersion；其 TestRun passed；`dev.test.confirm` | `TEST_CONFIRMED` | `dev.test.confirmed` |
| `TESTED` / `CODE_REVIEWED` | 新 CodeVersion（手改 / 重生成） | validator 通过 | `CODE_GENERATED` | `dev.code.edited` |
| `TEST_CONFIRMED` | **G5 部署（F16）** | `app.deploy`；部署守卫（§8.2） | `TEST_CONFIRMED`（部署中）→ 成功后 `DEPLOYED` | `dev.deploy.unlocked` → `app.deploy.started` |
| `TEST_CONFIRMED` | 部署失败 | — | `TEST_CONFIRMED`（可重试；旧版继续服务） | `app.deploy.failed` |
| `DEPLOYED` | 切换成功自动发布（D2） | 切换事务 | `PUBLISHED` | `app.deploy.succeeded` |
| `PUBLISHED` | 能力注册完成 | 同事务 upsert 能力 | `PORTAL_MATCHABLE` | `capability.registered` |

旁路：`CANCELLED` 仅允许在 `DRAFT`–`PLAN_GENERATED` 由会话创建者取消（P1 可选，不阻塞验收）；任一状态查看审计 / 历史版本不受限。

**F17 对话开发最小链路（C7/C8-2026-12-22-01；端点 / DTO 见 §7.11）：**

- **同步链路（不新增队列 / 轮询）**：`POST /dev/sessions/:id/messages` 在请求内完成一次 LLM 调用（在 DB 事务外）→ 成功后**单事务**落库：用户消息 + assistant 消息 +（LLM 返回新草稿时）新 `module_specs` draft 版本（旧 draft 置 `superseded`、`dev_sessions.spec_id` 更新）+ 审计 `dev.spec.updated`（`params: { specVersion, specId, contentHash, missingCount, source: "llm", promptVersion }`）；调用失败 / 超时 / 输出不合结构 / 模型未配置 → 503 `model_unavailable`，**不落任何行**（已生成的草稿保留，前端可重试或切换手工编辑）。
- **上下文**：系统提示（C3 ModuleSpec 输出要求 + 当前最新 draft spec）+ 最近 20 条 `dev_messages`（`created_at ASC`）+ 本轮用户输入；用户话语作为不可信数据区（提示注入）；提示词模板放 `apps/api/src/modules/ai/prompts/`，版本号写审计 `params.promptVersion`。
- **LLM 输出严格 Zod 校验**（`apps/api/src/modules/ai/` 新增 F17 schema）：`{ reply: string（trim 1–4000）, spec: object | null, missingItems: string[]（≤20 条，每条 1–200 字） }`，strict；`spec = null` 时 `missingItems` 必须为 `[]`；`spec` 非空时为草稿对象（形状仅要求 JSON 对象且 ≤ 64KB，允许未填完），落库为新 draft 版本并写 `missing_items`。完整校验（C3 §1.2 `validateModuleSpec`）只在 **G1** 执行；失败 / 输出不合结构视为模型失败 → 503 `model_unavailable`（重试仅 1 次，仅网络 / 超时 / 5xx；结构化失败不重试）。（说明：G1 守卫的「通过 Zod 校验」= `validateModuleSpec` 的 Zod + 跨字段校验。）
- **手工编辑（失败降级入口，PRD §5.4 #15）**：`PATCH /dev/sessions/:id/spec` 任何时候（`DRAFT`）可提交 / 修正规约草稿 → 新 draft 版本（`source: "manual"`，`missingItems` 省略 = `[]`）；无模型时用户全程可手工填写并同样走 G1；已有 LLM 草稿保留可继续编辑。
- **G1 确认**：`POST /dev/sessions/:id/spec/confirm`（`dev.spec.confirm`；`Idempotency-Key` 必填）；守卫与成功效果见转移表与 §7.11；`dev_confirmations.acting_role` 按用户角色优先级 `developer` → `requester` → `platform_admin` 取首个匹配写入并同步审计 `params.actingRole`（兼岗留痕，C8）。确认后 spec 冻结（`content_hash` 锁定）。

**五道确认门（G1–G5）：**

| 门 | 对象 / 产物 | 权限码 | 通过后效果 | 确认记录与绑定 |
|---|---|---|---|---|
| G1 | ModuleSpec（规约） | `dev.spec.confirm` | spec `confirmed` 冻结（`content_hash` 锁定） | `dev_confirmations(gate=G1, artifact_id, version, content_hash)` |
| G2 | DesignPlan（方案） | `dev.plan.confirm` | plan `confirmed` 冻结；`missingItems` 非空禁止通过 | `dev_confirmations(gate=G2, …)` |
| G3 | CodeVersion（代码 review） | `dev.code.review` | 有效 approved `code_reviews` 一条；绑定 `code_version_id + code_hash + diff_hash` | `code_reviews`（唯一有效 approved 部分索引）+ 审计 |
| G4 | TestReport（测试报告） | `dev.test.confirm` | 报告确认；绑定 `code_version_id + report content_hash` | `dev_confirmations(gate=G4, …)`；`report.content_hash = sha256(report.json bytes)` |
| G5 | 一键部署（F16） | `app.deploy`（管理员与开发者） | 部署解锁（仍须满足 §8.2 全部守卫） | `app_deployments` + `dev.deploy.unlocked` 审计 |

**版本链与退回规则：**

- 版本链：`ModuleSpec → DesignPlan → CodeVersion → TestRun → TestReport → Deployment`，每个产物独立版本号（`UNIQUE(session_id, version)`），绑定上游版本号与 `content_hash`（§6.6）；会话 `current_*` 指针只前移或指向新版本；
- 任何修改 = 新版本行（旧版 `superseded` 保留）；已冻结产物不可原地改 → 409 `artifact_immutable`；
- 手改代码（F21）或重生成 → 新 CodeVersion（`parent_code_version_id` 指向旧版，`source=edited|regenerated`），会话回到 `CODE_GENERATED`，**必须重新 G3**；旧报告 / 旧确认对新 CodeVersion 失效；
- 测试失败可重跑同 CodeVersion（新 TestRun，`trigger=rerun`）；要改代码则新 CodeVersion；
- 驳回后版本终态：同一 CodeVersion 不可再审；驳回不可变更为通过。

**服务端护栏强制矩阵（不只 UI）：**

| 门控 / 护栏 | 校验点 | 失败响应 | 审计 |
|---|---|---|---|
| 未确认方案生成代码（护栏①） | F20 入口：`plan.status == confirmed` 且 `plan.content_hash` == 确认记录 hash 且为当前 plan | 409 `guard_plan_not_confirmed` | `dev.guard.violation` |
| review 驳回不得进入测试 / 通过（护栏②） | F22 入口：当前 CodeVersion 有 approved review 且 `code_hash` / `diff_hash` 匹配；被驳回版本 review 不可再审 | 409 `guard_code_not_reviewed` | 同上 |
| 未通过人工确认不得部署（护栏③） | 部署入口：`session.state ∈ {TEST_CONFIRMED, DEPLOYED, PUBLISHED, PORTAL_MATCHABLE}` + 当前 report 确认记录 `code_version_id` 匹配 + TestRun `passed` | 409 `guard_test_not_confirmed`（API 直调；UI 禁用态） | 同上 |
| 旧报告不得用于新代码 | 部署时 `report.code_version_id ==` 部署 CodeVersion；CodeVersion hash 匹配 | 409 `stale_report` | 同上 |
| 冻结产物不可原地改 | 所有写入入口校验状态 | 409 `artifact_immutable` | `dev.guard.violation` |
| 生成物越界 | `artifact-validator`（§4.3） | 422 `artifact_out_of_scope` | `dev.code.rejected` |
| 确认人权限 | 每个 gate 校验对应权限点；记录 `actor_role`（兼岗留痕） | 403 `forbidden` | 失败尝试审计 |
| 确认人改派 | 管理员改派待确认任务 `POST /todos/:id/reassign`；`platform.todo.reassign`；`toUser` 须有对应权限 | 403 / 409 | `todo.reassigned` + `dev.confirmation.reassigned` |

**异步任务与 outbox（C5）：**

| 队列 | payload | 生产 → 消费 | 重试 / 过期 |
|---|---|---|---|
| `dev.plan.generate` | `{tenantId, sessionId, specId, planId}` | api → worker | LLM 失败重试 2 次（退避），仍失败 → plan `failed`；会话可重试或手填；`expireInMinutes = 5` |
| `dev.test.run` | `{tenantId, testRunId}` | api → sandbox-runner | 测试失败不自动重试（人工重跑新 TestRun）；`expireInMinutes = 15` |
| `app.deploy` | `{tenantId, deploymentId}` | api → deploy-runner | 失败不自动重试（人工新建部署 / 回滚）；`expireInMinutes = 20` |
| `notify.dispatch` / `cleanup` / `reconcile` | — | worker 定时 / outbox 扫描 | 清理过期消息、孤儿沙箱资源、超时未完成部署、临时文件 |

- 队列级 `retryLimit = 0`；payload 消费前 Zod parse，不合法 → 标失败 + 审计 `dev.step.failed`（`internal_error`），不重试；
- **业务表是事实源**：创建 `design_plans(pending)` / `test_runs(queued)` / `app_deployments(pending)` 与入队分开；`outbox-dispatcher` 每 5s 扫描未入队 / 超时未运行的记录重新投递（条件更新防重）；handler 进入后先条件更新 `pending/queued → running` 再执行；
- 模型调用 / 沙箱 / 容器操作一律**不在数据库事务内**；事务只包 DB 状态变更。

**LLM 使用边界（F17 / F18 / F4；C7/C8-2026-12-22-01 更新）：**

- 仅三处调用 LLM：F17 规约抽取 / 对话（同步，超时取 resolver `timeoutMs`，默认 30s、上限 60s）、F18 方案说明文本（超时 `min(timeoutMs, 60000)`，可选；结构化部分模板确定性生成）、F4 门户在授权候选内选（超时 `min(timeoutMs, 2000)` 硬上限 2s）；**F20 代码生成零 LLM**；
- **模型配置与 resolver（C8 §2.9，共享模块 `ModelConfigResolver`，门户 route 与 F17 / F18 共用）**：解析顺序 ① **租户 DB 默认配置** `model_configs WHERE tenant_id = $1 AND enabled = true AND is_default = true`（`api_key_ciphertext` 仅内存解密；`apiKey` 可空）→ ② **env 回退** `LLM_*`（`LLM_ENABLED=0/false` 跳过；`LLM_BASE_URL` 与 `LLM_MODEL` 非空即启用；`LLM_API_KEY` 可空，空则**不发 `Authorization` 头**；`LLM_TIMEOUT_MS` 默认 30000）→ ③ **null 降级**。每次调用实时解析，不缓存明文 key；模型调用 / 沙箱 / 容器操作一律不在 DB 事务内；
- OpenAI 兼容 `/chat/completions`；重试仅 1 次；结构化输出经 Zod 严格校验，失败返回 503 `model_unavailable` 可重试；提示词模板放 `apps/api/src/modules/ai/prompts/`，版本号写审计；
- 无模型降级：F17 返回 503 `model_unavailable`（detail 可读中文），前端提示「模型未配置 / 暂不可用」→ 可重试，或切换到「手工填写规约」表单（PRD §5.4 #15；`PATCH /dev/sessions/:id/spec` 提交，草稿保留、同样走 G1）；F18 模板吐出最小方案（ER / 状态机 / 接口 / 权限矩阵来自规约，文本留空，标注 `generatedWithoutModel`）；F4 走词法候选 + 菜单 `fallback`（`degraded=true`）；
- 提示注入：用户话语作为不可信数据区传入；LLM 输出只允许从授权候选集合中选择，`capabilityKey ∈ candidates` 强校验；F17 对话同样把用户话语作为不可信数据区，LLM 输出的 `spec` 仅作草稿，须经 G1 `validateModuleSpec` + 人工确认后才成为确认产物。

### 8.2 一键部署与回滚（F16 / G5）

**触发与守卫：**

1. `POST /api/v1/apps/:key/deployments { codeVersionId }`（`app.deploy`；必须带 `Idempotency-Key`）；
2. `DevGuardService` 从 DB 重载校验：会话 `state ∈ {TEST_CONFIRMED, DEPLOYED, PUBLISHED, PORTAL_MATCHABLE}`、当前 report 已 G4 确认且 `report.code_version_id == codeVersionId`、TestRun `passed`、CodeVersion 有 approved review、`content_hash` 匹配；
3. 互斥：事务内检查是否有 `pending / building / migrating / starting` 部署（部分唯一索引兜底）→ 有则 409 `deploy_in_progress`；
4. 事务：`insert app_deployments(pending)` + 审计 `app.deploy.started`（+ `dev.deploy.unlocked`）；
5. 入队 `app.deploy { tenantId, deploymentId }`；部署中 UI 按钮禁用。

**部署时序：**

```mermaid
sequenceDiagram
    actor U as 用户 app.deploy
    participant API as api/apps
    participant DB as PostgreSQL
    participant R as deploy-runner
    participant D as Docker

    U->>API: POST /api/v1/apps/:key/deployments codeVersionId
    API->>DB: DevGuard 校验 session state report hash
    API->>DB: tx insert app_deployments pending + audit app.deploy.started
    API->>DB: boss.send app.deploy deploymentId
    R->>DB: claim pending to building + advisory lock
    R->>D: 物化 CodeVersion 文件到 /data/apps/key/versions/cv
    R->>D: builder 离线构建 2C 2GB 4min
    R->>DB: building to migrating
    R->>D: pg_dump 备份 pre-deploy-deploymentId.dump
    R->>DB: 执行 migrations 逐文件事务 + 写 app_schema_migrations
    R->>DB: migrating to starting
    R->>D: 起 app 容器 xingyu-apps 1C 1GB 只读根 非root 无端口
    R->>D: 轮询 /healthz 60s
    R->>DB: tx starting to healthy 旧活跃置 superseded active_deployment_id 指向新 注册能力与别名 审计 事件 自动 PUBLISHED 到 PORTAL_MATCHABLE
    R->>D: 停旧容器 保留旧版本目录供回滚
    Note over R,DB: 任一步失败 部署 failed 写日志 通知与待办 旧部署保持 active
```

**阶段与超时（总 10 分钟）：**

| 阶段 | 动作 | 限额 / 超时 | 失败后 `error_code`（起点） |
|---|---|---|---|
| 物化 | 校验 `xingyu.app.json` / 能力清单 / artifact-validator 复验；文件落 `/data/apps/<key>/versions/<cv>/` | — | `artifact_invalid` / `artifact_out_of_scope` |
| building | builder 容器（2C / 2GB / 4min，`--network none`，只读根，非 root，`--cap-drop=ALL`，pids 256）离线 `pnpm build` | ≤4min | `build_failed` / `timeout` |
| migrating | 有待应用迁移时先 `pg_dump -Fc` → `/data/backups/pre-deploy-<deploymentId>.dump`（保留最近 3 份，env 可调；失败不迁移）；逐文件单事务执行 `migrations/NNNN_<slug>.sql`（`SET LOCAL search_path TO app_<key>, public`；`app_schema_migrations` 记录 checksum）；**仅加法 DDL** | ≤3min | `backup_failed` / `migrate_failed`（含 `checksum_mismatch`，审计 `app.migration.blocked`） / `timeout` |
| starting | 启动生产应用容器：`xingyu-app-<appKey>-<deploymentId 前 8 位>`，1C / 1GB，只读根 + tmpfs，非 root，`--cap-drop=ALL`，pids 256，`no-new-privileges`，无端口发布，仅 `xingyu-apps` 网络；注入该应用 `DATABASE_URL`（`xingyu_app_<key>`）与 `GATEWAY_HMAC_SECRET`（该应用派生 `appSecret`）；`APP_BASE_PATH=/app/<appKey>`；轮询 `/healthz`（生产健康检查 ≤60s） | ≤3min | `start_failed` / `health_timeout` / `timeout` |
| 切换（单事务） | `starting → healthy`；旧活跃部署 → `superseded`；`applications.active_deployment_id = 新`；按新 manifest 注册能力 / 版本 / 别名（旧 published → `deprecated`，删除旧别名；缺失能力 → `deprecated`）；审计 + 事件（`app.deploy.succeeded`、`capability.registered`）；自动 `DEPLOYED → PUBLISHED → PORTAL_MATCHABLE`（同事务）；提交后 `pg_notify('app_active_changed', appKey)` | — | 事务回滚 → `failed`（`switch_failed`） |
| 收尾 | 停 / 删旧容器（保留旧版本目录与最近 2 个成功版本供回滚） | — | — |
| 失败补偿 | `failed` + 日志 + 通知有 `app.deploy` 权限者 + `deploy_failure` 待办；清理半成品（新容器 / 临时目录）；**旧部署保持活跃，业务不中断** | — | — |
| 对账 | runner 崩溃：`running` 超 15 分钟 → `failed`（`runner_crash`），按 label 清理孤儿容器，不自动重试 | — | — |

**失败路径对照：**

| 失败点 | 处理 | 旧版本 |
|---|---|---|
| 物化 / 构建失败或超时 | `failed`（`build_failed` / `timeout`），保留日志，清理半成品 dist | 继续服务 |
| 备份失败 | `failed`（`backup_failed`），不执行迁移 | 继续服务 |
| 迁移失败 / checksum 不匹配 | `failed`（`migrate_failed`，`checksum_mismatch`）；失败文件事务回滚；不改旧代码；人工处理（备份可用） | 继续服务（加法迁移保证兼容） |
| 启动失败 / 健康检查超时 | 停并删新容器；`failed`（`start_failed` / `health_timeout`） | 继续服务 |
| 切换事务失败 | 回滚事务；新部署 `failed`（`switch_failed`）；清理新容器 | 继续服务 |
| runner 崩溃 | 启动对账：`running` 超 15 分钟 → `failed`（`runner_crash`）；按 label 清理孤儿；不自动重试 | 继续服务 |

**回滚（F16）：** `POST /api/v1/apps/:key/rollback { toDeploymentId? }`（`app.rollback`；`Idempotency-Key` 必填）；缺省 = 切回上一成功版本；新建 `app_deployments(mode=rollback)` 记录，**复用旧制品 / 旧版本目录与旧镜像 tag**（不重新构建、不跑迁移），仍走 起旧版容器 → `/healthz` → 单事务切 `active_deployment_id` → 按目标 manifest 重注册能力 → 旧活跃 `superseded` → 停当前容器；写审计 `app.rollback`。**P1-M 降级**：回滚 = 切回上一成功版本，不做任意历史版本选择 UI；下线按钮保留。**回滚要求旧代码兼容当前 schema**（由加法迁移规则保证）。部署 / 回滚成功后自动完成 `deploy_failure` 待办（D6）。

**下线：** `POST /api/v1/apps/:key/offline`（`app.offline`，管理动作）：`applications.status = offline`、`active_deployment_id = null`，该应用 capabilities 全部 `deprecated`，别名移除；`/app/:appKey/*` → 503 `app_unavailable`（维护页 / JSON）；停容器（版本目录保留）。重新上线需再次部署。

### 8.3 测试沙箱（F22 / F23）

**位置与组件：** 服务端、与平台同机；`sandbox-runner` 为 Compose 服务（除 `deploy-runner` 外唯一挂 `/var/run/docker.sock` 的服务）；不另开沙箱服务器（P3 退出路径）。镜像（随 `templateVersion` 构建）：`xingyu-app-builder:<tpl>`、`xingyu-app-runtime:<tpl>`、`xingyu-sandbox-test:<tpl>`（含 vitest + Playwright + Chromium + 关键用例模板）、`postgres:17`（临时实例）。每次 TestRun 独立 `--internal` 临时网络 `xingyu-test-<runId>`（无外网、无端口映射）。

**一次 TestRun 的步骤：**

1. `sandbox-runner` 消费 `dev.test.run`（队列并发 = 1；`pg_try_advisory_lock` 双保险）；重新校验 CodeVersion 有 approved review；`test_runs: queued → running`；
2. 物化 CodeVersion 文件到 `/data/sandbox/<runId>/src`（路径校验，只读挂载），预创建 `out/`、`pg` 卷；
3. 起临时 Postgres（网络内，随机密码，库 `test`），等就绪（`pg_isready`，≤30s）；
4. **构建**：builder 容器 `--rm --network none`，挂 `src:ro` 与 `out/dist:rw`，`pnpm build`（2C / 2GB / 4min）；
5. **迁移**：runtime 镜像 `migrate` 入口对临时库执行 `migrations/*.sql`（owner 角色），≤1min；
6. **启动应用**：app 容器（runtime 镜像，1C / 1GB，`--read-only` + tmpfs，`--cap-drop=ALL`，`no-new-privileges`，非 root，挂 `out/dist:ro`）；环境仅：临时库 `DATABASE_URL`、随机 `GATEWAY_HMAC_SECRET`、`APP_BASE_PATH=/app/<appKey>`、`NODE_ENV=test`；等 `/healthz` ≤30s（**C5；PM 2026-12-20 裁定；生产部署健康检查 60s 不变**）；**不注入平台 DB 凭据、模型 key、docker.sock**；
7. **测试**：test 容器（2C / 2GB / 5min，只读根 + `out/report:rw`）；关键用例（基座模板维护、按规约参数化：未登录 401、无权限 403、跨部门 / 跨租户 0 行（用真实运行角色验证 RLS）、非法状态流转 409/422 无副作用、并发审批只成功一次、审批与撤回并发只成功一次、重复提交幂等、非法输入 422、附件鉴权）+ 业务用例（生成器 / 模板基线 + Playwright e2e）；输出 `out/report/report.json` 与原始日志；
8. **收集**：`report.json`、容器日志尾部（各 ≤1MB，单 run 总计截断）、退出码、耗时、峰值资源（`docker stats --no-stream` 或 cgroup `memory.peak`）；
9. **判定（fail closed）**：按 §7.6 判定与优先级；`passed` → 会话 `TESTED` + 生成 `test_reports` 草稿 + 通知 / 待办；`failed` → `failure_reason` + 审计 `dev.sandbox.failed`（`params { reason, stage }`）；
10. **清理**（`finally`，无论成败）：`docker rm -f` 所有 run 容器、`docker volume rm`、`docker network rm`、删除 `/data/sandbox/<runId>`；启动与定时对账清理带 label `xingyu.sandbox.run=<runId>` 的孤儿（超 30 分钟）。

**隔离与限额表（验收项，起点值需实测校准）：**

| 容器 | CPU | 内存 | pids | 超时 | 网络 | 根文件系统 / 挂载 | 用户 / 权限 |
|---|---|---|---|---|---|---|---|
| build | 2 | 2GB | 256 | 4min | `--network none` | 只读根 + tmpfs `/tmp` 128MB；`src:ro`、`out/dist:rw` | 非 root；cap-drop ALL；no-new-privileges |
| app（沙箱） | 1 | 1GB | 256 | 随 test | 临时 `--internal` 网络 | `--read-only` + tmpfs `/tmp` 64MB；`dist:ro` | 非 root；cap-drop ALL；no-new-privileges；无 docker.sock；无平台密钥 |
| test | 2 | 2GB | 256 | 5min | 临时 `--internal` 网络 | 只读根 + tmpfs `/tmp` + `out/report:rw` | 非 root；cap-drop ALL；no-new-privileges |
| postgres（临时） | 0.5–1 | 512MB–1GB | 128 | — | 临时 `--internal` 网络 | 匿名卷（跑完删） | 官方镜像非 root 用户 |
| 总硬超时 | — | — | — | **10min**（build ≤4 + migrate ≤1 + test ≤5 + 余量） | — | — | 并发 = 1 |

**准入检查清单（进 e2e / CI 验收，`docker inspect` 断言）：** `NetworkMode=internal`、无 `PortBindings`、`ReadonlyRootfs=true`、`CapDrop=ALL`、`SecurityOpt=no-new-privileges`、`User` 非 root、无 `/var/run/docker.sock` 挂载、环境变量不含 `LLM_API_KEY` / `SESSION_SECRET` / `MIGRATE_DATABASE_URL` / 平台库 URL。

**失败原因与判定（9 枚举、`report.json`、`templateVersion` 完整规则见 §7.6）：**

| 原因 | 触发（起点值） |
|---|---|
| `build_failed` | builder 构建退出码 ≠ 0 或构建超 4min |
| `migrate_failed` | 临时库迁移失败 / 非零退出 / 迁移超时 |
| `app_start_failed` | 沙箱 app 容器 30s 内 `/healthz` 未 200 或启动失败 / 启动阶段超时 |
| `test_failed` | 测试进程退出码 ≠ 0、测试阶段超时，或报告可读自洽但判定规则不满足 |
| `timeout` | 仅总时长超 10min 硬超时 |
| `no_report` | 报告缺失 / 不可解析 / schema 不符 / `cases` 为空 / `id` 重复 / critical 计数与重算不一致 |
| `template_version_mismatch` | 报告 `meta.templateVersion ≠ test_runs.template_version` |
| `infra` | 宿主 / 网络 / 临时库不可用、磁盘满、未捕获的 runner 级错误 |
| `runner_crash` | runner 进程中断后由启动对账发现的孤儿运行（`running` 超 15 分钟） |

- **fail closed**：任意失败 → `test_runs.status = failed`，**不产出「通过」的 TestReport**，不进入 `TESTED` 之外的任何前进状态；`finally` 必清理；启动对账清理孤儿资源；
- 重试：测试失败不自动重试（人工重跑新建 TestRun 绑定同 CodeVersion）；`infra` 类由对账 / 重新投递处理；`running` 超 15 分钟的 `runner_crash` 由对账收口；
- 覆盖率分母 = 生成器产出文件行（`artifact_manifest` 文件白名单）；`<70%` 记录但不阻断 P1 验收（先采基线，P1-M 只记基线）；
- 模板镜像、`templateVersion` 与离线构建：`app-builder` 预烘全部依赖（无 `npm install`、无外网）；`app-runtime` 含 Node 运行时 + `@xingyu/app-sdk`；`sandbox-test` 含 vitest + Playwright / Chromium；`ghcr.io/<org>/...`，`<org>` 默认 `RainManGO`（遗留项 L1，后羿 + PM W2 D2 确认）；`scripts/offline-images.sh save|load` 支持离线导入。

### 8.4 超级门户与动作确认（F4 / F5）

**路由管线（`POST /api/v1/portal/route`）：**

1. 规范化输入（trim、全半角、小写、去标点）；加载当前用户权限（DB 实时）；
2. **确定性快路径**：`capability_aliases.normalized` 精确匹配且能力 `published`、所属应用 `active`：用户有权 → `page` 直接 `navigate`；`tool` → 校验 / 补参数后 `prepare` → `confirm_action`（不调 LLM）；
3. **`denied` 判定**：别名 / 名称规范化匹配到 `published` 能力但用户无 `permission_code`，且无授权候选 → `denied`（通用文案，不返回能力 key / name / route / params，响应不含该能力任何细节；审计内部记录 matched key）；
4. **词法召回**：SQL 过滤 `tenant_id + published + 应用 active + permission_code = ANY(:permissions)`，按 `similarity(search_text, :q)`（pg_trgm，阈值初值 0.15，golden set 校准）或 `search_text ILIKE` 取 top 10；无候选 → `fallback`（带授权菜单）；
5. **LLM 选候选**：只给候选的 `key / type / name / description / examples` + 用户话语（不可信数据区）；要求 JSON `{decision: "capability"|"clarify"|"none", capabilityKey?, confidence, missingParams?}`；Zod 严格校验 + `capabilityKey ∈ candidates`；2s 超时；temperature 0；失败 / 超时 → 若词法 top1 similarity ≥ 高阈值（初值 0.45）则按该候选给出 `navigate` / `confirm_action`（仍需确认），否则 `fallback`，响应 `degraded=true`；**绝不 500**；
6. **决策**：低置信度 / 近似分差 → `clarify`（2–3 个授权选项）；`page` → `navigate`；`tool` → Ajv 校验 `inputSchema`，缺必填 → `clarify`（列缺字段），齐全 → `ActionsService.prepare`（一次性确认单，绑定用户 / 会话 / 能力版本 / `params_hash`，摘要服务端生成）→ `confirm_action`。**路由阶段绝不写业务数据**；
7. 审计 `portal.route`（`candidate_keys`、`chosen_key`、`route_kind`、`confidence`、`model`、`latency_ms`、`degraded`；utterance 存哈希 / 长度）；`GET /portal/menu` 始终可用；`POST /portal/feedback`（F8）P1.5。

**五态返回契约：**

| 状态 | 触发 | 响应关键字段 |
|---|---|---|
| `navigate` | 命中有权的 page 能力 | `{ type: "navigate", capability: { key, name }, route }` |
| `confirm_action` | 命中 tool 且参数齐全（或别名快路径） | `{ type: "confirm_action", confirmation: { confirmationId, capabilityKey, capabilityName?, commentRequired?, params, summary, expiresAt } }`；`params` / `summary` / `expiresAt` 必填；`capabilityName` / `commentRequired` 为说明性可选字段（弹窗展示与审批意见必填校验用；缺省时前端回退 `capabilityKey` / `JSON.stringify(params)`，见下注） |
| `clarify` | 歧义 / 缺参 / 低置信度 | `{ type: "clarify", options: [{ label, capabilityKey?, params? }], missingParams? }` |
| `denied` | 命中无权的已发布能力且无授权候选 | `{ type: "denied", message }`（无能力细节） |
| `fallback` | 无候选 / 模型不可用且词法不够 / 超时 | `{ type: "fallback", menu: [...], degraded?: true }` |

- **降级与熔断（P1-M）**：不设独立熔断器——LLM 超时 / 失败即降级到确定性路径（别名快路径 → 词法召回 → 授权菜单 `fallback` + `degraded=true`，**降级即熔断语义**），并配合限流 429（`rate_limited`）；独立熔断器（连续失败阈值 / 半开）P1.5 / P2 评估。
- **`confirmation` 字段（2026-12-21 说明性补充 + C7-2026-12-21-01）**：`params` / `summary` / `expiresAt` 必填（`packages/api-types` 的 `PortalConfirmation` 可先标可选以兼容，后端实现须返回）；`capabilityName`（弹窗标题用能力名）与 `commentRequired`（该 tool 对应转移是否必填审批意见，reject=true / approve=false，缺省按 false）为可选说明性字段，不返回时前端按 `capabilityKey` / `JSON.stringify(params)` / 非必填降级。

**确认与执行时序（含跨进程 tool）：**

```mermaid
sequenceDiagram
    actor U as 业务用户
    participant P as web-portal
    participant API as api/portal
    participant DB as PostgreSQL
    participant APP as 应用容器

    U->>P: 输入 通过一下这张出差申请
    P->>API: POST /api/v1/portal/route utterance
    API->>DB: 权限加载 + 别名/词法召回 + LLM 授权候选内选
    API->>DB: tx 写 action_confirmations pending + audit portal.route
    API-->>P: type confirm_action confirmation 与 summary
    P->>U: 确认弹窗 能力名 参数摘要 取消无副作用
    U->>P: 确认
    P->>API: POST /api/v1/portal/actions/execute confirmationId + comment? + Idempotency-Key
    API->>DB: 校验确认单 本人 能力 params_hash pending 未过期 + 二次权限
    API->>APP: POST /app/appKey/internal/tools/capabilityKey 签名头 + X-Xingyu-Confirmation-Id
    APP->>DB: 验签 withUserContext 二次权限 业务写 auditRecord notify todoComplete 提交
    APP-->>API: ok true result auditId
    API->>DB: tx 确认单置 used + audit action.execute
    API-->>P: ok true result
```

- **确认单（`action_confirmations`）规则**：`id = confirmationId`；绑定 `tenant_id`、`user_id`、`capability_key`、`params_hash = sha256_hex(canonicalJson(params))`、`status ∈ pending | used | expired`、`expires_at`（**有效期 5 分钟，默认 `created_at + 5 minutes`：PRD v1.3 F5；C8 §2.8 已按 PM 2026-12-20 裁定修订**）；调用前校验存在、`user_id` = 当前用户、`capability_key` 匹配、`params_hash` 一致、`status='pending'`、未过期；**成功（200）后同事务置 `used` + `used_at`**；失败不核销，可重试至过期；过期由清理任务标 `expired`；取消（`POST /api/v1/portal/actions/confirmations/:id/cancel`）无副作用，确认单不再可用；
- **execute body 与 `comment`（C7-2026-12-21-01，2026-12-21，PM 裁决方案 a）**：`POST /api/v1/portal/actions/execute` body = `{ confirmationId: string, comment?: string }`（详见 C7 §3）。`comment` trim 后 ≤500 字（超长 → 422 `validation_failed`，field `comment` code `max_length`）；服务端按该能力 ModuleSpec `stateMachine.transitions[].commentField`（如 `approvalComment`）映射写入内部 tool 的 `params[commentField]`；**`comment` 不参与 `params_hash`**（`params_hash` 仍只对 `prepare` 的 `params` 计算）；转移 `commentRequired: true`（如 reject）缺 `comment` 或空白 → 422 `validation_failed`（field `comment` code `required`），不消耗确认单；能力 / 转移未声明 `commentField` 时忽略 `comment`；`comment` 计入 `Idempotency-Key` 的 body 比较（同 key 不同 `comment` → 409 `conflict`）；除 `comment` 外不接受任何客户端改参；
- **跨进程执行语义**：`api` 的 `ActionExecuteService` 以签名头 + `X-Xingyu-Confirmation-Id` 调应用内部 tool 端点（`xingyu-apps` 内网，超时 5s），平台不自动重试；应用 SDK 在单事务内：验签 → `withUserContext` → 二次权限校验（`ctx.permissions` 含 `capability.permissionCode`）→ 业务写（条件更新 / 乐观锁）→ `auditRecord({ eventType: "action.execute", capabilityKey, params, beforeData, afterData, confirmationId, result })` → `notify` / `todoComplete` → 提交 → 返回 `{ ok: true, result, auditId }`；
- **错误**：业务错误（409「已被审批」、422 校验等）原样透出可读中文（RFC 7807 `code` 映射）；超时 / 网络错误标失败（`error_code = timeout | upstream_error`），提示用户核对结果后再试——业务侧状态机 / 乐观锁保证重复执行不产生二次副作用；
- **请求级幂等**：`execute` 支持 `Idempotency-Key`（必填）；同 key 同 body 重放原响应；同 key 不同 body → 409 `conflict`；
- **门户 menu**：`GET /api/v1/portal/menu` 返回按用户权限过滤的授权能力列表（page → 链接；tool 仅展示不直接执行）；始终可用。

### 8.5 通知、待办与文件（F33 / F39 / F40 / F32）

**通知（F33）：**

- 写入：`NotificationService.notify(tx, { tenantId, userIds, type, title, body, link, refType, refId, requiredPermissions, dedupeKey, templateKey, meta })`——与业务写**同事务**；过滤用户偏好（关闭则跳过）、重查接收人权限（不满足则跳过）、`ON CONFLICT DO NOTHING` 去重（唯一 `(tenant_id, user_id, dedupe_key)`）；
- 触发矩阵（P1）：

| 触发 | type | 接收人（权限） | link |
|---|---|---|---|
| 出差申请提交 / 批准 / 驳回 / 撤回 | `trip.submitted` / `trip.approved` / `trip.rejected` / `trip.withdrawn` | 审批人（提交）；申请人（其余） | `/app/trip-request/trips/:id` |
| Gate 待确认（G1–G4） | `dev.gate.pending` | 持有对应权限的用户（`dev.spec.confirm` / `dev.plan.confirm` / `dev.code.review` / `dev.test.confirm`） | `/dev/sessions/:id` |
| 部署成功 / 失败 | `deploy.succeeded` / `deploy.failed` | 有 `app.deploy` 权限；失败另给创建人 | `/admin/apps/:key` |
| 待办指派 / 改派 | `todo.assigned` / `todo.reassigned` | 新处理人 / 原处理人（改派） | 待办链接 |

- API：`GET /api/v1/notifications?unreadOnly=&cursor=` → `{ items, unreadCount, nextCursor }`（查询时按当前用户权限过滤 `required_permissions` 不满足的项）；`POST /notifications/:id/read`；`POST /notifications/read-all`；`GET/PUT /notifications/preferences`（缺省全开）；
- 前端：顶栏铃铛 + 未读角标（30s 轮询 / 窗口聚焦刷新）、列表页点击跳转并标记已读；**无实时推送、无邮件 / IM**；渠道接口 `NotificationChannel` 仅注册 `in_app`（扩展点）；
- **P1-M 降级**：站内通知 + 铃铛 / 未读 / 列表 / 已读；不做偏好开关 UI、模板管理 UI（偏好表与 API 保留，默认全开）。

**待办任务中心（F39）：**

- 表 `todo_tasks`；类型：`trip.approval | dev.spec_confirm | dev.plan_confirm | dev.code_review | dev.test_confirm | deploy_failure | confirmation_reassigned`；部分唯一 `(tenant_id, type, ref_type, ref_id, user_id) WHERE status='open'`；
- 生命周期：
  - `open(tx, …)`：去重打开（`ON CONFLICT` / 查 open）；同事务通知 `todo.assigned` + 埋点 `todo.created`；改派产生的待办带 `reassigned_from`；
  - `complete(tx, { refType, refId, type?, userIds? })`：业务完成时同事务把所有匹配 open 待办置 `done` + `done_at`；埋点 `todo.completed`；
  - `reassign(tx, todoId, toUserId, actorId)`：校验 actor 有 `platform.todo.reassign`（P1 给平台管理员）且 `toUser` 有对应权限；原待办 → `reassigned`，新建给新处理人的 open 待办（`reassigned_from = 原处理人`）；写审计 `todo.reassigned` +（若为确认门）`dev.confirmation.reassigned`；通知新处理人；
- 生成 / 完成规则：出差提交 → 审批人待办 `trip.approval`，批准 / 驳回 / 撤回 → complete；Gate 就绪 → 有权限者各一条 `dev.*_confirm`（任一完成 → complete 该 gate 全部）；部署失败 → 有 `app.deploy` 权限者 `deploy_failure`（**下次部署 / 回滚成功后自动 complete**，D6）；**review 超时未处理（PRD §5.4 #18；P1-M 口径 A，PM 2026-12-20）**：待办常驻 + 待办创建时通知一次（Gate 就绪发 `dev.gate.pending`）；超时不重发通知、**不自动通过**；超时重发提醒 / 定时扫描列 P1.5；
- API：`GET /api/v1/todos?status=open|done|created&cursor=`（`created` = 我发起的）；`POST /api/v1/todos/:id/reassign { toUserId }`；可选 `GET /todos/unread-count`；列表按 `required_permission ∈ 当前用户权限` 过滤（失权不显示）；打开对象仍服务端鉴权；
- **P1-M 降级**：待办列表 open / done + 自动完成 + 按权限过滤 + 改派仅 API + 审计（无改派 UI）。

**文件管理（F40）与附件（F32）：**

- 存储适配器 `FileStorage { put, get, delete }`；P1 仅 `LocalDiskStorage`：根 `$FILE_DATA_DIR`（`/data/files`），`<tenantId>/<rootId>/<version>`；写临时文件 + `rename`；目录权限 0700；**`storage_key` 服务端生成 uuid，永不由文件名 / 用户输入拼接**；对象存储只留接口与 env 占位（`FILE_STORAGE_DRIVER=local|s3`，P1 只接受 `local`）；
- 限额（默认值，env 可调；D6）：单文件 ≤10MB；`ref_type` 白名单：`trip_request` → `image/jpeg, image/png, image/webp, application/pdf`；`dev_session` / `design_plan` / `test_report` → 上述 + `text/markdown, text/plain`；单出差申请附件 ≤5 个；租户配额 1GB（按 active 文件大小合计，上传前校验 → 422 `quota_exceeded` / 413 `file_too_large`）；文件名 ≤255 字符、去控制字符、拒绝 `/ \ .. \0`；仅存 DB 展示名；
- 重传新版本：`rootId` 相同 + `version + 1`（`file_objects` 唯一 `storage_key`；`(root_id, version)` 唯一）；
- API：`POST /api/v1/files`（multipart；字段 `refType, refId, rootId?, file`）→ 校验对象访问权（`file.upload`）→ 大小 / 类型 / 配额 → 存储 → 写 `file_objects` → 审计 `file.uploaded` / `file.version.created`；`GET /api/v1/files?refType=&refId=&includeArchived=&cursor=`（仅有权对象）；`GET /api/v1/files/:id/download` → `FileAccessService.assertRead`（`trip_request` → 申请人 / 审批人 / `trip.request.read_all`；dev 对象 → 对应 `dev.*` 权限 + 会话可见；archived / deleted → 410/404）→ 流式返回，响应头 `Content-Type`（白名单 mime）、`X-Content-Type-Options: nosniff`、`Content-Disposition: attachment; filename*=UTF-8''<编码>`、`Cache-Control: private, no-store`；审计 `file.downloaded`；`PATCH /api/v1/files/:id { name }`（重命名，仅元数据，同 root 最新版本）；`POST /api/v1/files/:id/archive`（归档：不可下载、不可再挂接）；`DELETE /api/v1/files/:id`（软删 + 异步清理）；
- 审计事件：`file.uploaded / downloaded / renamed / archived / deleted / version.created`；
- 附件与对象的关联：出差申请附件通过 `ref_type='trip_request'` 关联；`test_reports.exported_file_id`（P1.5 导出）→ FileObject；
- **P1-M 降级**：上传 / 下载 / 重命名 / 归档 + 关联 + 鉴权流式下载 + 白名单 / 默认 10MB / 配额 env 校验；导出 Markdown / HTML 存 FileObject 顺延 P1.5（不做 PDF / 图片导出）。

### 8.6 端到端主链路（出差申请示例纵切——P1 平台整体验收用例）

> 本链路以出差申请单（F2）作为 P1 验收整体平台的示例用例 / 测试夹具：走的是平台通用能力（F17–F24 → G1–G4 → F16 → F3 → F4 / F5），平台不为该应用开特例；第二模块零改平台为通用性验收方向。

1. 开发者登录（`/` → 302 `/login`，D-A 落地 `/dev/`）→ F17 对话生成规约 → **G1** 确认（`SPEC_CONFIRMED`）；
2. F18 生成方案（ER / 状态机 / 接口 / 权限矩阵 / 3 类页面线框只读预览）→ **G2** 确认（`PLAN_CONFIRMED`）；
3. F20 零 LLM 模板生成 CodeVersion（`apps/trip-request`：NestJS API + React Web + migrations + `@xingyu/app-sdk` + `xingyu.app.json` + `capability-manifest.json`：4 page + 3 tool）→ **G3** 文件级 review（通过 / 驳回）→（可选手改 / 重生成 → 新版本重走 G3）；
4. F22 沙箱：build → migrate → start → test（关键用例 + 业务用例）→ report → fail closed 判定 → `TESTED`；F23 TestReport 草稿；
5. **G4** 确认测试报告（`TEST_CONFIRMED`）→ **G5** 一键部署（F16）：build → migrate → start → health → 单事务切流 + 自动发布 + 能力注册（`DEPLOYED → PUBLISHED → PORTAL_MATCHABLE`）；
6. 业务用户在运行端门户（⌘K 命令框）：「我想看我的出差申请」→ `navigate` → `/app/trip-request/trips`；「通过一下这张出差申请」→ `confirm_action` → 确认弹窗 → `execute` → 应用内部 tool 事务（验签 → withUserContext → 二次权限 → 状态机条件更新 → 审计 → 通知 / 待办完成）→ 成功；
7. 无权限用户问「待我审批的出差申请」→ `denied`（通用文案，不泄露能力细节）；模型故障 → `fallback` + 菜单 + `degraded=true`；
8. 部署失败 → 旧版继续服务 + `deploy_failure` 待办；回滚（切回上一成功版本）→ 成功；下线 → 503 `app_unavailable`。

---

## 9. 前端架构与桌面端

### 9.1 两端划分与同源约束（ADR-11）

| 项 | 开发端 `apps/web-dev` | 运行端 `apps/web-portal` |
|---|---|---|
| Vite `base` | `/dev/` | `/portal/` |
| 路由范围 | `/dev/*`：开发智能体工作台（F17–F24）+ 管理后台只读最小页（F7） | `/login*`（唯一登录页）+ `/portal/*`（超级门户 ⌘K + 菜单兜底 + 通知 / 待办 / 文件）+ 已发布应用入口 `/app/:appKey/*` 的应用页壳 |
| 面向用户 | 开发者 / 需求方 / 平台管理员（只读页） | 业务使用者（申请人 / 审批人） |
| 构建产物 | 静态 `dist` → caddy `/srv/web-dev` | 静态 `dist` → caddy `/srv/web-portal` |
| 依赖 | `packages/ui`、`packages/api-types` | 同左 |

- **同源硬约束**：单一 origin；`/dev/*`、`/portal/*`、`/login*`、`/api/*`、`/app/:appKey/*`、`/healthz`、`/readyz` 同域不同路径；**不做跨子域**；Cookie `xingyu_session`（`Path=/`、`HttpOnly`、`Secure`、`SameSite=Lax`）同源共享；Cookie / CSRF 零改动；
- **共享与边界**：共享 `packages/ui`（组件 + 主题 + `PageRenderer`）与 `packages/api-types`（由 OpenAPI 生成 `openapi.d.ts`，`pnpm gen:types`）；**不抽公共 API client 包**——两端各自薄封装（`credentials: 'same-origin'`、`X-CSRF-Token`、RFC 7807 解析、401 → `/login?next=<当前相对路径>`、402/403/409/422/503 错误映射）；共享组件 / hook 放 `packages/ui`；
- **托管**：单 `caddy` 容器（多阶段构建）同时托管两份构建产物并反代 `/api/*`、`/app/*`、`/login*`、`/healthz`、`/readyz`；不新增 Compose 服务，`docker compose up -d` 一条命令不变（§5.5）；
- **应用页壳**：已发布业务应用经 `/app/:appKey/*` 由应用容器提供静态资源（`dist/web`，构建时注入 `APP_BASE_PATH=/app/<appKey>`）与 history fallback；页面壳归运行端形态，复用 `packages/ui` 的 `PageRenderer`（W1-04 4 类页面不变），与应用内 API 同源（`/app/<appKey>/api/*`）；网关校验会话 / CSRF 后透传，应用验签；
- **根路由**：`/` → 302 `/login`（唯一入口，浏览器与桌面壳一致）；无服务端路径门禁。

### 9.2 路由与页面结构

| 端 | 路由 | 页面 / 说明 |
|---|---|---|
| 运行端 | `/login` | 登录页（两端共用单一登录页）：账号密码 + 登录后按 D-A 落地；`next` 合法相对路径优先 |
| 运行端 | `/portal/` | 超级门户：⌘K 命令框（点击 / 快捷键）+ 授权菜单兜底；五态结果展示（navigate 跳转 / confirm_action 确认弹窗 / clarify 选项 / denied 通用文案 / fallback 菜单）；模型不可用时 `degraded` 提示 |
| 运行端 | `/portal/notifications`、`/portal/todos`、`/portal/files`（按最小集） | 顶栏铃铛 + 未读列表；待办 open / done 列表（改派仅 API）；文件管理（F40 最小页，归管理端或运行端按 F7/F40 页面：当前规划在开发端管理只读页 + 文件页） |
| 运行端 | `/app/:appKey/*` | 已发布应用页壳（PageRenderer 渲染 4 类固定页面；列表 / 表单 / 详情 / 动作对话框；真实交互由模板页面注入 actions）；未部署 / 下线 → 维护页（`app_unavailable`） |
| 开发端 | `/dev/` | 开发工作台：会话列表 / 新建会话、会话详情（消息流 + 规约 / 方案 / 代码 / 测试 / 报告标签页、状态与允许动作） |
| 开发端 | `/dev/sessions/:id` | F17 对话与规约编辑（G1；消息流 + 发送消息同步返回 assistant 回复 / 规约草稿 + 规约草稿手工编辑 + 缺失项 / 确认按钮）、模型不可用时降级为手工填写规约；F18 方案只读预览（G2）、F20 代码版本 / F21 diff 与 review（G3）、F22 测试触发与结果、F23 报告（G4）、F16 部署入口（G5） |
| 开发端 | `/dev/settings` | 模型配置管理（2026-12-22 增，C7/C8-2026-12-22-01；仅具 `platform.model.manage` 可见，其余角色 NoAccess）：租户级多配置列表 / 新建 / 编辑 / 删除 / 设为默认 / 启用开关 / 测试连接；`apiKey` 只写不回显（仅显示 `hasApiKey` + `apiKeyLast4` 掩码），错误码与文案按 C7（403 / 404 / 409 / 422 / 503 `model_unavailable`） |
| 开发端 | `/dev/apps`、`/dev/apps/:key`（管理只读最小页） | 应用列表 / 部署历史 / 日志 / 回滚 / 下线 / 确认能力 manifest（`app.deploy` / `app.rollback` / `app.offline`） |
| 开发端 | `/dev/admin/*`（F7 只读最小页） | 用户 / 角色 / 权限查看、能力管理、审计查询、AI 开发会话列表、待确认待办（可跳转 / 改派）、文件管理 |
| 两端 | 无权限另一端 → NoAccess | 通用无权限空态 + 返回可用端链接（不 404，无服务端路径门禁） |

> 管理页路由前缀以最终实现为准；F7 只读最小页不追求完整管理后台体验。

### 9.3 登录落地（D-A）与两端切换（D-C）

**D-A 登录落地（单一 `/login`）：**

1. 登录成功后：若 `next` 为合法相对路径（`/` 开头且非 `//`、非外域）→ 回跳原目标 URL；
2. 否则调 `GET /api/v1/me`：有任一 `dev.*` 权限（developer / requester / platform_admin）→ `/dev/`；
3. 仅业务权限（无任何 `dev.*` 权限，但具任一业务权限——非 `dev.*` / `app.*` / `platform.*` 前缀的权限码，示例：employee / approver 的 `trip.request.*`）→ `/portal/`；
4. 兼岗（同时有 `dev.*` 与业务权限）默认 `/dev/`，可通过 D-C 切换；
5. 已登录访问 `/login`（含 `/` → 302 `/login`）→ 直接按上述规则落地，不再显示登录表单。

**D-C 切换入口（不换会话、不二次登录）：**

- 开发端右上「进入门户」：仅当前用户具任一业务权限（非 `dev.*` / `app.*` / `platform.*` 前缀的权限码，示例 `trip.request.*`）可见；
- 运行端菜单底部「开发工作台」：仅当前用户具 `dev.*` 权限可见；
- 显隐依据 `GET /api/v1/me` 的 `permissions`（不作为安全边界；服务端 API 各自鉴权）；
- 无权限访问另一端 → 应用内通用无权限空态 + 返回可用端链接（不 404）。

### 9.4 前端技术约定

| 项 | 约定 |
|---|---|
| 框架 | React + TypeScript + Vite | 
| 样式 / 组件 | Tailwind CSS + shadcn/ui（`packages/ui` 统一主题与组件；应用页壳同套） |
| 数据获取 | 两端各自薄封装（`credentials: 'same-origin'`；写方法带 `X-CSRF-Token`；解析 RFC 7807；`X-Request-Id` 用于排障）；游标分页 `{ items, nextCursor }` |
| 状态 | 服务端状态为主；本地状态轻量（不引入重型状态库除非实现需要）；乐观更新仅限非关键 UI，业务以服务端响应为准 |
| 错误 / 空 / 加载 | 统一错误组件（按 `code` 映射中文文案）；列表空态（`table.emptyText` 默认「暂无数据」）；加载 Skeleton；失败态 `notice(tone=danger)`（PageRenderer 约定） |
| 401 处理 | `401 unauthorized` → 跳 `/login?next=<当前 URL>`，提示「登录状态已过期，请重新登录」；未完成表单不自动保存、不自动提交（回跳后重新填写 / 重新提交） |
| 权限显隐 | 仅 UI 体验：按钮 / 菜单按 `/me` permissions 显隐；所有门控以服务端为准（UI 禁用态 + 服务端 409 / 403） |
| 可访问性 | 表单 label 关联、键盘可达、焦点可见、⌘K 命令框可 Esc 关闭（基本项） |
| 国际化 | P1 仅中文；英文 / 多语言 P3 |
| 端 | P1 不做移动原生端；响应式仅基本可用，移动端适配 P3 |
| 测试 | 前端 vitest 单测 + Playwright 关键 e2e：登录 → 门户 → 确认 → 执行 → 回滚，含 `/dev` 深链与两端切换冒烟（PRD / CI） |

### 9.5 线框渲染器与预览态（W1-04 / PRD F18 降级）

- 线框 DSL（§7.10）由 F18 方案生成：4 类固定页面（list / form / detail / action-dialog）+ 7 块白名单（fields / table / status-badge / action-bar / comment-list / attachment-list / notice）；`PageRenderer` 纯函数 `render(page, ctx)` 放 `packages/ui`；
- **P1-M（F18 降级）**：方案线框只读预览 3 类固定页面（list / form / detail）+ action-dialog 定义；预览态 `ctx.data` 缺省渲染 Skeleton / 占位（不渲染假数据）；不做在线编辑；方案编辑 / 多轮 → P2；
- **运行态**：真实交互由模板页面承担（复用同一 `PageRenderer` 注入 `actions`、`data`、`permissions`、`error`）；`action-bar` 三条件全部满足才渲染（状态 ∈ transition.from；权限 ⊇ 能力 permissionCode；ownerOnly 时 createdBy === 当前用户）；
- **安全**：渲染器仅使用 shadcn 白名单组件；无 `dangerouslySetInnerHTML`；`notice` 仅文本节点；未知块 / 字段 / 非法格式 → 生成期 `validation_failed`（不进入渲染）。

### 9.6 Electron 桌面端（ADR-12，张良承接）

**定位：** 单壳 Electron 应用加载平台同源 Web 两端（零重写 / 零新增服务，后端 / 网关零改动）；P1 仅内部测试用未签名包；独立仓库目录 `apps/desktop`（`@xingyu/desktop`），不进 Compose。

| 项 | 决定 |
|---|---|
| 进程结构 | main + 最小 preload（`electron-vite` 或 `tsc`；`electron-builder` 打包）；不内嵌 Web 产物；不判权限、不深链、不记上次端 |
| 启动 | 加载平台根 `/` → 302 `/login`；Web 登录页调 `/me` 按 D-A 落地（`dev.*` → `/dev/`，仅业务 → `/portal/`）；已登录直接落地；两端切换沿用 Web D-C |
| 安全基线（D-4） | `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、`allowRunningInsecureContent: false`、`nodeIntegrationInSubFrames: false`、`webviewTag: false`、禁 remote；preload 仅暴露 `window.xingyu.openExternal(url)`；IPC 白名单仅 `xingyu:openExternal`（不暴露 require / fs / process / ipcRenderer）；导航仅平台 origin（`will-navigate` / `will-redirect` 事件级拦截非同源导航）；`setWindowOpenHandler` 一律 `deny`；外链（含 `mailto:` / `tel:`）走 `shell.openExternal`，scheme 白名单 `{http, https, mailto, tel}`，file / javascript / data 拒绝；权限请求全拒；证书错误默认拒绝（无一键绕过；自签走系统信任库显式配置）；CSP 以平台响应头为单一来源（壳不改写 / 不放宽；壳内置本地页自身 CSP `default-src 'self'`）；不 `executeJavaScript`；生产禁 devtools；单实例锁；不写 Cookie / token 到文件；无遥测；错误页不回显堆栈 / URL |
| 登录态 | 同源 session / Cookie（Chromium 会话持久化）；Cookie / CSRF 零改动；退出登录走 Web `/logout` → `/login` |
| 平台地址 | `XINGYU_PLATFORM_URL`（env / 构建注入）默认 `http://localhost:8080`；运行时存 `userData/config.json`；首次或失败显示地址页 |
| 窗口 | 1200×800，最小 1024×720，可最大化；记住尺寸位置 `userData/window.json`（恢复时夹取可见区域）；关闭窗口 = 退出应用 |
| 错误页 | 离线 / 5xx / 超时 → 壳内置原生错误页（通用文案 + 重试，不暴露堆栈 / URL；本地页自身 CSP `default-src 'self'`） |
| 打包 | macOS dmg + zip（arm64 + x64）；Windows nsis exe（x64）；`appId = com.xingyu.platform.desktop`；产物名 `xingyu-desktop-<version>-<os>-<arch>.<ext>`；`asar: true`；独立 semver `0.1.0` |
| P1 不做 | 不签名 / 不公证；不自动更新；不做 Linux / 托盘 / 开机自启 / 原生通知 / 原生菜单 / 深链 / 离线；**不做 electronFuses（列 P1.5 加固）**；图标未交付前先用 electron-builder 默认图标 |
| CI | `desktop-package` job 骨架（`workflow_dispatch` + tag `desktop-v*`；`macos-latest` / `windows-latest` matrix；`CSC_IDENTITY_AUTO_DISCOVERY=false`；`upload-artifact` 保留 30 天） |
| 验收 | W3 门禁不加桌面项；**W4 门禁加 1 条桌面验收**：macOS + Windows 未签名包可安装启动、按权限落地（`/` → 302 `/login` → `/dev/` 或 `/portal/`）、两端切换不二次登录、打开出差申请应用、安全基线清单全过（10 条清单 × 两平台；W4 末交付可安装包） |
| 排期 | 张良：W1 约 0.25（占位目录 + CI 骨架）；W2 0.5–1.0（壳 + 安全基线 + 地址 / 错误页）；W3 1.5（交互 / 安全自检 + electron-builder + CI artifact）；W4 1.0–1.5（双平台打包调试）；增量合计 **3.0–4.0 人日** + 盾山验收 1.0 |
| 风险 / 复审 | 安装包约 100MB+、内存较高（未实测）；未签名安装摩擦；Electron 安全面需逐条验收并锁定精确版本；平台不可达仅错误页重试（无离线模式）。**复审条件**：对外分发（签名 / 公证 / 自动更新）、需要托盘 / 开机自启 / 系统通知 / 深链 / 本地文件、Linux 桌面或移动原生端 → 另出 ADR |

---

## 10. 安全架构

### 10.1 安全目标（不可妥协项）

| 目标 | 度量 | 主要手段 |
|---|---|---|
| 越权 = 0 | 跨租户 / 跨部门 / 无权限访问 0 成功 | RBAC + 数据范围 + PostgreSQL RLS + 每应用数据库角色 + 网关剥离伪造头 + 每应用派生 HMAC |
| 错误执行 = 0 | 未确认 / 未授权动作 0 执行 | 一次性确认单（`params_hash` 绑定）+ 服务端二次鉴权 + 应用事务内二次权限校验 + 状态机幂等 |
| 生成代码越界 = 0 | 白名单外文件 / 依赖 / 迁移 / 权限 0 进入部署 | `artifact-validator` + 迁移 DDL 白名单 / 黑名单 + G3 人工 review 先于沙箱运行 |
| 三条护栏 0 违反 | 未确认方案不生成代码 / review 驳回不进测试通过 / 未确认报告不部署；绕过 UI 直调 API 被 409 / 403 且留审计 | `DevGuardService` 从 DB 重载校验 + `dev.guard.violation` 审计 + W4 门禁直调验证 |
| 审计完整率 100% | 所有门控、确认、动作、部署、文件操作留审计 | 同事务写 `audit_events`（平台侧 + SDK 侧）；append-only 权限 |

### 10.2 身份认证与会话

- 本地账号密码（Node 内置 scrypt；P1 偏差记录：PRD 原写 argon2id，因 lockfile 冻结以 Node 内置 scrypt 实现，前缀 `scrypt$` 可平滑迁移，W3 评估 argon2id，见 PRD F1）+ 服务端 Cookie 会话（`xingyu_session`：`HttpOnly`、`Secure`、`SameSite=Lax`、`Path=/`）；OIDC / SSO 后置 P3；
- 登录 / 退出 / CSRF 接口在平台 `api`（`/api/v1/auth/*`）；会话绑定 CSRF token，写方法（POST / PUT / PATCH / DELETE）要求 `X-CSRF-Token` 校验，失败 → 403 `csrf_failed`；
- 只有网关 / 平台 API 校验会话与 CSRF；应用容器**不接触 Cookie / Authorization**（网关注入上下文头前剥离），应用不重复校验 CSRF；
- 权限**即查即用**：每请求从 DB 加载权限（不做长缓存）；撤销后立即生效；登录接口与门户路由限流（`rate_limited` 429，起点值 env）；未登录：HTML 请求 302 `/login?next=...`，API 请求 401 `unauthorized`；**熔断口径（P1-M）**：不设独立熔断器——LLM 超时 / 失败即降级到别名 / 词法 / 菜单（`fallback` + `degraded=true`，降级即熔断语义）+ 限流 429；独立熔断器 P1.5 / P2 评估；
- 状态变更类动作记录 `acting_role`（兼岗留痕）：`code_reviews`、`dev_confirmations`、`audit_events.params.actingRole`。

### 10.3 授权模型（RBAC + 数据范围 + RLS）

- 权限码 25 个（§2.4，含 2026-12-22 增 `platform.model.manage`）；角色种子 5 个（§2.4）；权限按请求加载、按端点声明；数据范围由「业务规则（本部门 / 本人 / 审批人 / read_all）+ RLS」双重实现；
- **数据库层（纵深防御）**：平台 `xingyu_app` 为非 owner、`NOBYPASSRLS`、无 DDL 权限；所有含 `tenant_id` 的业务表 `ENABLE + FORCE ROW LEVEL SECURITY`，`USING` 与 `WITH CHECK` 两处写租户断言，命令拆分策略；事务内 `set_config('app.tenant_id', …, true)` 事务本地生效；无上下文 → 策略拒绝；`app.is_system` 仅 `withSystemContext` 白名单设置，`withUserContext` 恒不设并断言为空（§6.2）；
- **每应用数据库角色（Q14）**：`xingyu_app_<key>` 只能访问 `app_<key>` schema 自有表与白名单平台对象（`audit_events` INSERT / SELECT、`notifications` / `notification_preferences` / `todo_tasks` SELECT / INSERT / UPDATE、`user_directory` SELECT），对其他 schema / 平台表零权限；`app_schema_migrations` 仅 `xingyu_migrator` 读写；
- **`user_directory` 视图**：owner `xingyu_migrator` + `security_barrier = true` + 显式租户过滤（`current_setting('app.tenant_id', true)`）；仅暴露 `id / display_name / department_id / department_name`；跨租户 0 行；
- 跨租户 / 跨部门资源按 **404 语义**返回（防资源探测），列表返回空；应用层归属校验（申请人 / 审批人 / 部门快照）与 RLS 互为兜底；归属字段不可变由应用层同事务 `SELECT ... FOR UPDATE` 校验（变更 → 422），W2 可评估列级 `GRANT` 加固（Q4，不引入触发器）；
- 管理接口只读 / 写权限分离（`platform.audit.read`、`platform.capability.write`、`platform.identity.manage`、`platform.todo.reassign`）；`platform_admin` 角色拥有全部 `platform.*` + `app.*` + `dev.*` + 全部业务权限（示例 `trip.request.*`，含 `read_all`）。

### 10.4 网关边界与每应用派生密钥（C2 / C6）

- **入站剥离**：网关先删除客户端传入的所有 `X-Xingyu-*`（大小写不敏感）、`Cookie`、`Authorization`、hop-by-hop 头，再附加平台签发的上下文头；
- **签名**：`appSecret = HMAC_SHA256(GATEWAY_MASTER_SECRET, "xingyu-gateway-v1:" + appKey)`；`canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"`；`X-Xingyu-Signature = lower_hex(HMAC_SHA256(appSecret, UTF-8(canonical)))`；`X-Xingyu-Timestamp` ±60s 窗口；应用验签必须校验 canonical 首行 == 自身 appKey；失败 → 401 `unauthorized`；
- **密钥边界**：`GATEWAY_MASTER_SECRET`（≥32 字节随机）仅平台 `api` 持有；`deploy-runner` 部署时只把该应用派生 `appSecret` 注入该应用容器 `GATEWAY_HMAC_SECRET`（master 不下发、不写入应用产物、不入库、不进日志）；轮换 master 后必须全量重新部署（P1 不做双密钥平滑轮换）；`appSecret` 作 HMAC key 时用 64 字符 ASCII 字节（禁止 hex 解码）；
- **内部端点**：`/app/<appKey>/internal/*` 外部一律 404（网关拦截）；平台 `api` 在 `xingyu-apps` 网络内直连应用内部 tool，带 `X-Xingyu-Confirmation-Id`；外部请求无法到达；
- **路由与超时**：应用不存在 404 `not_found`；无活跃部署 / 下线 / 容器不可达 → 503 `app_unavailable`（不泄露上游细节）；连接 5s / 响应 30s / tool 5s；变更请求不自动重试；请求体上限 20MB → 413 `file_too_large`；`X-Request-Id` 生成与回写；访问日志不记敏感体；
- **网络**：`xingyu-apps` 为内部网络（无外网、无端口映射）；P1 应用间共享该网络（互访可达为已知残余风险，隔离靠每应用派生密钥 + 每应用 DB 角色）；per-app 网络隔离（`xingyu-app-<appKey>`）为 W2 可选加固。

### 10.5 生成代码与产物的安全边界

- **artifact-validator**：路径白名单（无 `..`、无绝对路径）、扩展名白名单、大小限制、依赖白名单（模板预烘，无新增依赖）、禁 `scripts` / 生命周期脚本 / `startCommand` / `postDeploy`、禁 `eval` / `new Function`、权限码 ⊆ ModuleSpec、只读 manifest 复验；违例 → 422 `artifact_out_of_scope` 或部署失败；
- **迁移白名单**：只允许 `CREATE TABLE`、`CREATE INDEX`（非 CONCURRENTLY）、`ALTER TABLE ... ADD COLUMN`（nullable / 字面量默认）、RLS `ENABLE / FORCE`、`CREATE POLICY`、`GRANT`（仅本应用角色 + 本 schema 对象）、`COMMENT ON`；任何 DML / DROP / ALTER TYPE / 外键 / FUNCTION / TRIGGER / VIEW / EXTENSION / 角色操作 / `DO $$` / 动态 SQL / 事务控制一律拒绝（§6.3）；
- **前端产物**：校验后文本文件经 `PageRenderer` 渲染；DSL 禁 html / script / iframe / 事件属性 / 内联样式 / 外链资源；`notice` 仅文本节点；CSP 基线（§5.5）拦截内联脚本与外部资源；
- **G3 人工 review 先于沙箱运行**：review 绑定 `code_hash + diff_hash`；未 approved 的代码不进入沙箱测试与部署；
- **测试侧**：关键用例（permission / security / concurrency / idempotency）由基座模板固定维护、按规约参数化，不由 AI 生成；fail closed；覆盖率只记基线不阻断。

### 10.6 沙箱与运行隔离

- 仅 `sandbox-runner` 与 `deploy-runner` 挂 `/var/run/docker.sock`（≈ 主机 root）——**P1 已接受风险（D4）**；沙箱容器与生产应用容器**一律不挂 docker.sock**、不注入任何平台密钥（`LLM_API_KEY` / `SESSION_SECRET` / `MIGRATE_DATABASE_URL` / 平台库 URL）；
- 沙箱：独立 `--internal` 网络（无外网、无端口映射）；build `--network none`；全部容器只读根 + tmpfs、非 root、`--cap-drop=ALL`、`no-new-privileges`、pids 256；资源限额 §8.3；启动后 `docker inspect` 断言（准入清单）；`finally` 清理 + 启动对账清孤儿（label `xingyu.sandbox.run`，>30 分钟）；
- 生产应用容器：1C / 1GB、只读根、非 root、cap-drop ALL、pids 256、无端口发布、仅 `xingyu-apps` 网络；以 `xingyu_app_<key>` 连接数据库；`/healthz` 探活；部署健康检查通过并切换活跃指针即生效；
- Docker 共享内核非硬安全边界：P1 依赖单租户自托管 + G3 人工 review 先于沙箱 + 无秘密挂载 + 无外网 + 非 root / 只读 / cap-drop；更强隔离（gVisor / 微虚机）不在 P1。

### 10.7 密钥与配置管理

| 密钥 / 配置 | 持有者 | 说明 |
|---|---|---|
| `GATEWAY_MASTER_SECRET` | 仅 `api`（env） | ≥32 字节随机；派生每应用 `appSecret`；不进应用容器、不入库、不进日志 |
| `appSecret`（派生） | 对应应用容器 `GATEWAY_HMAC_SECRET` | 由 `deploy-runner` 部署时注入；轮换 master 后全量重新部署 |
| `SESSION_SECRET` | 仅 `api` | 会话 / CSRF 签名；不进沙箱 |
| `MIGRATE_DATABASE_URL` | 仅 `migrate` / `deploy-runner` | `xingyu_migrator`；平台 `api` / `worker` 用 `xingyu_app` |
| `DATABASE_URL`（每应用） | 对应应用容器 | `xingyu_app_<key>` + 部署时随机密码（幂等创建 / 更新）；仅该应用 |
| `LLM_API_KEY` | 仅 `api` / `worker` | 可空（无鉴权端点不发 `Authorization` 头；无 DB 默认配置时作为 resolver env 回退）；不进沙箱、不进应用容器 |
| `MODEL_CONFIG_SECRET`（C8-2026-12-22-01） | 仅 `api` / `worker`（env） | 32 字节随机（64 位 hex 或 base64）；AES-256-GCM 加密 `model_configs.api_key_ciphertext` 的主密钥；缺失 / 非法时服务仍可启动，但带 `apiKey` 的配置写入返回 503 `model_unavailable`（fail closed，不落明文）；不进沙箱 / 应用容器 / 日志；轮换需重录各租户模型 key（P1 不做自动重加密） |
| `.env` | 宿主机 | 不提交仓库；`.env.example` 只列变量名；gitleaks 扫描；demo 账号仅测试数据 |

- 平台密钥只经环境变量注入；不写文件、不入库、不进日志 / 审计 / 错误响应 / 前端包；**唯一例外（C8-2026-12-22-01；PRD v1.4 NFR8 / OS6 已同步例外口径）**：租户在管理页自配的模型 API Key 以 AES-256-GCM 密文存 `model_configs.api_key_ciphertext`（主密钥 `MODEL_CONFIG_SECRET` 仅 `api` / `worker` 持有），API 只回 `hasApiKey` / `apiKeyLast4`，明文只在内存中用于调用模型，永不出库、不入日志 / 审计 / 错误响应 / 前端包；随机生成、按环境独立；备份文件权限 `0600`；
- 应用容器环境白名单：`DATABASE_URL`、`GATEWAY_HMAC_SECRET`、`APP_BASE_PATH`、`NODE_ENV`（+ 启动所需最小项）；沙箱 app 环境仅：临时库 `DATABASE_URL`、随机 `GATEWAY_HMAC_SECRET`、`APP_BASE_PATH`、`NODE_ENV=test`。

### 10.8 数据与隐私

- **审计 append-only**：`xingyu_app` 与 `xingyu_app_<key>` 对 `audit_events` 只能 INSERT / SELECT + 序列 USAGE（不可 UPDATE / DELETE）；参数脱敏后写入；`audit_events.params` 不记录密码 / token / 完整原文；
- **最小化采集**：门户 `portal.route` 的 utterance 只存哈希 / 长度；分析事件不存申请事由原文；`dev_messages` 脱敏后保存，保留期 `DEV_MESSAGE_RETENTION_DAYS` 可配；对话原文不外发（仅送配置的 LLM 端点：租户启用的默认 `model_configs` 或 env `LLM_*` 指向的 OpenAI 兼容端点）；
- **文件**：`storage_key` 服务端 uuid；展示名仅存 DB（≤255 字符、去控制字符、拒绝路径分隔 / `..` / NUL）；下载强制 `Content-Disposition: attachment` + `nosniff` + `Cache-Control: private, no-store` + 白名单 MIME；归档 / 软删不可下载；清理由 cleanup 任务异步执行；
- **错误响应**：RFC 7807 不泄露堆栈 / SQL / 内部路径 / 模型原始返回；`internal_error` 只在日志留 `requestId` 细节；
- **日志**：pino + `request_id`；访问日志不记敏感体；日志不写密钥 / Cookie / Authorization。

### 10.9 前端与桌面端安全

- **CSP 基线**（平台 Web 响应头单一来源，壳不改写不放宽，W2 随 C6 落地）：见 §5.5；`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` + `X-Content-Type-Options: nosniff`、`Referrer-Policy`、`X-Frame-Options: DENY`、HTTPS 时 HSTS；
- **同源**：单 origin + Cookie `Path=/`；不要跨子域（避免 Cookie Domain / CORS 复杂化）；同源 session 使 `/dev`、`/portal`、`/app`、`/api` 共享登录态；无服务端路径门禁（权限由 API 决定）；
- **React 转义**：默认文本节点转义；不用 `dangerouslySetInnerHTML`（`PageRenderer` 禁）；`notice` 纯文本；表单校验前端仅体验，服务端 Zod 为准；
- **桌面壳**：安全基线 D-4 全量（§9.6）：`contextIsolation` / `sandbox` / 禁 nodeIntegration / 禁 webview / `setWindowOpenHandler` deny / 导航 origin 白名单（`will-navigate` / `will-redirect` 事件级拦截非同源导航）/ 外链 scheme 白名单 `{http, https, mailto, tel}` / 权限请求全拒 / 证书错误默认拒绝 / 壳内置本地页自身 CSP `default-src 'self'` / 不 `executeJavaScript` / 生产禁 devtools / 单实例锁 / 关闭窗口 = 退出应用 / 退出登录走 Web `/logout` 回 `/login` / 不写 Cookie-token 文件 / 无遥测 / 错误页不回显堆栈。

### 10.10 审计、监控与告警

- **审计覆盖**：登录 / 退出 / 失败登录；门控与护栏违例（`dev.guard.violation`）；确认（`dev.spec.confirmed` / `dev.plan.confirmed` / `dev.code.review.*` / `dev.test.confirmed`）；部署（`app.deploy.started` / `app.deploy.succeeded` / `app.deploy.failed` / `app.rollback`）；迁移阻断（`app.migration.blocked`）；能力注册（`capability.registered`）；动作执行（`action.execute`，含 `confirmationId`）；门户路由（`portal.route`）；文件（`file.*`）；待办改派（`todo.reassigned`、`dev.confirmation.reassigned`）；模型配置管理（`model_config.create` / `model_config.update` / `model_config.delete` / `model_config.test`，参数脱敏不含 key，仅可含 `apiKeyLast4` / `changedFields`）；管理操作；
- **审计查询**：`GET /api/v1/admin/audit/events`（`platform.audit.read`），可按 `session_id` / `code_version` / `deployment_id` / `resource_type` / `actor` 过滤；
- **日志与指标**：结构化日志（pino，`requestId`、`tenantId`、`userId`、`appKey`、`method`、`path`、`status`、`durationMs`）；埋点事件（C8 §5 事件名冻结清单）；门户指标（top1、recall@5、误跳率、错误执行率、fallback 率、p95）通过 `portal.route` 埋点聚合；部署指标（`publish_to_matchable_ms`）；
- **P1 告警方式**：`/readyz` 失败、部署失败事件、沙箱 `infra` / `runner_crash` 计数看日志 / 管理端；无独立告警平台（P2/P3 接监控）。

### 10.11 威胁与缓解（摘要）

| 威胁 | 场景 | 缓解 | 残余风险 / 计划 |
|---|---|---|---|
| 越权 / 跨租户访问 | 改 URL 或直接调 API 访问他人 / 他部门 / 他租户数据 | RBAC + 数据范围 + FORCE RLS + 事务内 GUC + 404 语义 | RLS GUC 可被应用代码伪造 → P1 单租户自托管；P2 每租户库 / 角色 |
| 伪造网关上下文 | 客户端自带 `X-Xingyu-*` 调应用 / 伪造用户 | 网关先剥离全部 `X-Xingyu-*`；应用只信 HMAC 签名头；±60s；每应用派生密钥 | 应用间网络互访 → P1 每应用派生密钥 + DB 角色；per-app 网络 W2 可选 |
| CSRF / XSS | 跨站请求 / 注入脚本 | SameSite=Lax + CSRF token（仅网关 / api 校验）；CSP；React 转义；DSL 禁 html/script；`nosniff` | — |
| 提示注入 | 用户在 F17 / 门户输入中诱导越权 | 话语作不可信数据区；LLM 仅在授权候选内选择并 JSON Schema 校验；路由阶段不写业务数据；执行仍走确认单 + 服务端鉴权 | LLM 输出仍可能有误选 → 错误执行率目标 0 + golden set 评估 |
| 生成恶意 / 越界代码 | 生成器输出异常文件、脚本、越界迁移或权限 | artifact-validator 白名单；迁移 DDL 白名单；G3 人工 review 先于沙箱；沙箱无秘密、无外网、非 root、只读、cap-drop、`--internal` 网络；fail closed | Docker 共享内核；runner 挂 docker.sock（D4，P1 接受） |
| 供应链 | 依赖被投毒 / 许可证不合规 | 模板预烘、依赖白名单、无 `npm install`；许可证白名单（禁 GPL/AGPL 进运行依赖）；Trivy 报告；gitleaks | Trivy 报告不阻断 P1 |
| 恶意上传 / 路径穿越 | 上传可执行文件、超限、路径注入 | 类型 / 大小 / 配额白名单；文件名清洗；`storage_key` 服务端 uuid；下载 `attachment` + `nosniff` | — |
| 重复执行 | 重复点击 / 重试 / 超时模糊 | `Idempotency-Key` 24h；一次性确认单 `params_hash` + `used`；业务状态机条件更新 / 乐观锁；写请求不自动重试 | 超时后由用户核对结果再试（不产生二次副作用） |
| 密钥泄露 | 日志 / 仓库 / 错误页 / 容器泄露 | env 注入；master 只在 api；每应用派生密钥；`.env` 不入库；gitleaks；错误响应不露细节；沙箱零平台密钥；租户模型 Key 仅 AES-256-GCM 密文入库且只写不回显（`MODEL_CONFIG_SECRET` 仅 `api` / `worker`） | master 轮换需全量重新部署（P1 简化）；`MODEL_CONFIG_SECRET` 泄露可解出租户模型 Key → 轮换需重录各配置 key（P1 不做自动重加密） |
| 审计缺失 / 篡改 | 事后无法追责 | 同事务审计 + append-only 权限；`dev.guard.violation`；W4 门禁直调 API 留审计验证 | — |

---

## 11. NFR1–NFR8 对照

| NFR | PRD v1.4 要求（摘要） | 架构落点与设计 | 验证方式 / 状态 |
|---|---|---|---|
| **NFR1 安全** | 模型 key 只在服务端；输入与检索内容是数据不是指令；LLM 输出严格校验；上传白名单；限流与熔断；`$queryRaw` 全参数化；门户查询原文不落日志；桌面端安全基线（`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、CSP 平台响应头单一来源、禁 remote、preload 仅 `window.xingyu.openExternal`、IPC 仅 `xingyu:openExternal`、权限请求默认拒绝、外链 `http/https/mailto/tel` 走系统、导航白名单、证书错误默认拒绝无一键绕过） | §10 全章；每应用派生 HMAC（C2）；网关剥离 + 签名；artifact-validator；迁移白名单；沙箱隔离；CSP 基线（§5.5）；规则：所有 SQL 参数化（禁拼接）；登录 / LLM / 门户限流；LLM 输出 Zod / Ajv 校验；ADR-12 安全基线 D-4（§9.6） | 安全用例 + 提示注入用例（golden set）；沙箱越界用例被拒；W4 门禁桌面安全基线清单 10 条 × 两平台；**目标：越权 0 / 错误执行 0 / 生成越界 0 / 三条护栏 0 违反** |
| **NFR2 性能** | 门户路由总预算 p95 ≤2.5s（确定性快路径 ≤50ms + LLM ≤2s；P1 无 embedding）；超时降级；模型 / embedding / rerank 不在 DB 事务内；部署 p95 ≤5 分钟（出差申请示例）；参考机 = 4C / 8GB / 40GB SSD，Linux + Docker Compose v2；沙箱 app 容器 1C / 1GB | 门户：别名快路径不调 LLM → 词法 → LLM 2s 超时；model 调用不入事务（§8.1 / §8.4）；部署阶段预算 ≤4+3+3 + 余量（§8.2）；索引与游标分页（C8）；网关缓存 TTL ≤2s（`pg_notify` 失效）；`publish_to_matchable_ms ≤2s`；参考机口径写入 §5.4 | **需压测 / 实测**：W5–W6 在参考机实测门户路由 p95、部署时长 p95；未测前为设计目标 |
| **NFR3 可靠性** | 业务表是事实源，pg-boss 只是调度器；outbox 补偿；任务幂等；每日 `pg_dump` + PITR；季度恢复演练；部署失败可回滚、旧版本继续服务 | 业务表事实源 + outbox-dispatcher（§8.1）；`singletonKey` 幂等 + 条件更新；单活跃指针蓝绿切换 + 旧版继续（§8.2）；迁移前 `pg_dump` + 每日备份（§5.7）；恢复演练每季度（P1 至少 1 次）；`cleanup` / `reconcile` 清孤儿（§8.2 / §8.3） | 备份恢复演练通过；部署失败 + 回滚场景实测（W4 门禁）；PITR 文档化操作（WAL 归档不强制自动上线） |
| **NFR4 兼容性** | 桌面 Web ≥1280px，Chrome / Edge 最新两个版本；中文；部署环境 Linux + Docker（单机 Compose）；桌面端 Electron：macOS（arm64 + x64）与 Windows（x64）内部测试包（dmg + zip / nsis，未签名）；Linux 桌面不做；窗口初始 1200×800、最小 1024×720；Electron 版本精确锁定 | 前端两应用 React + Vite（§9）；Caddy 同域；桌面壳 ADR-12（§9.6）；Electron 精确锁定版本；E2E Playwright 在 Chromium | 兼容性冒烟（浏览器 + 两平台桌面包）；W4 门禁桌面验收 |
| **NFR5 可维护性** | 平台本体模块化单体；业务应用由标准基座模板生成独立容器经网关 `/app/:appKey/*` 访问（不发布端口、共享 PG 每应用 schema + 每应用角色 + RLS + 同事务审计经 app-sdk）；前端两应用 `apps/web-dev` + `apps/web-portal` 共享 `packages/ui` / `packages/api-types`；前后端统一 TypeScript；OpenAPI 生成类型；模块边界约束依赖；第二模块零改平台；桌面端 = Electron 壳（main + 最小 preload，不新增 UI 技术栈） | §4 模块边界（依赖方向单向）；pnpm monorepo + `packages/*`；`packages/api-types` 由 OpenAPI 生成；ESLint 边界规则（`dev` 不得 import 其他业务模块内部等）；D1 应用容器 + 网关；ADR-11 / ADR-12 | CI 类型检查 / 构建通过；模块边界评审；W3 门禁「F20 产物经 deploy-runner 走通」；第二模块零改平台（P2 验证） |
| **NFR6 AI 生成与测试隔离** | 生成只在基座模板 / 规约内，不执行任意 JS / 脚本；依赖白名单（不临时加新依赖）；沙箱：`sandbox-runner` 同机串行（并发 1）；一次性容器组（builder 2C / 2GB / 4min + 临时 PG 0.5–1C / 512MB–1GB + app 1C / 1GB + test 2C / 2GB / 5min 含 Playwright，总硬超时 10min）；`--internal` 无外网不映射端口；非 root、只读、cap-drop ALL、no-new-privileges；无平台凭据 / 模型 key；沙箱容器不挂 docker.sock；runner 挂 docker.sock（D4 已接受风险）；校准：连跑 5–10 次取 P95×1.5–2；fail closed；仅基础设施错误最多重试 1 次；留痕 run_id / templateVersion / hash / 退出码 / 耗时 / 峰值资源 | §8.3 全节；C5；模板镜像预烘（§3.3 / §8.3）；9 失败枚举 + `report.json`（§7.6）；`finally` 清理 + 启动对账；覆盖率分母 = 生成器产出文件行，只记基线 | 沙箱准入清单（`docker inspect` 断言）；越界用例被拒；超时 / 失败 fail closed；僵尸容器 / 卷 0；**资源限额待 W4–W6 实测校准**（起点值） |
| **NFR7 可观测性与审计** | 结构化日志 + `request_id`；审计 append-only；审计完整率 100%；P3 由 F30 补监控告警 | pino + `requestId`（网关生成 / 回写）；`audit_events` 同事务写 + 权限约束（§6.7 / §10.10）；埋点事件名冻结（C8 §5）；`/healthz`、`/readyz` | 日志可关联（`requestId` 贯穿 Caddy / api / 应用；应用审计带 `requestId`）；审计完整率抽查 100%；W4 门禁护栏直调留审计 |
| **NFR8 合规与隐私** | 不存门户输入原文与出差申请事由原文到分析表（哈希 / 长度）；审计参数脱敏；密钥不入库；演示数据无真实信息；对话原文脱敏、保留期可配置 | §10.8；`portal.route` utterance 哈希 / 长度；`audit_events.params` 脱敏；`dev_messages` 脱敏 + `DEV_MESSAGE_RETENTION_DAYS`；demo 种子仅测试数据（§12.5）；平台密钥仅 env（§10.7）；**例外（C8-2026-12-22-01；PRD v1.4 NFR8 / OS6 已同步）**：租户自配模型 Key 仅 AES-256-GCM 密文存 `model_configs.api_key_ciphertext`（`MODEL_CONFIG_SECRET` env 加密，只写不回显，仅 `apiKeyLast4` 掩码展示） | 审计 / 埋点脱敏抽查通过；代码评审检查项 |

> NFR 数字口径：门户路由 p95 ≤2.5s、top1 ≥90%、recall@5 ≥95%、误跳率 ≤2%、fallback ≤10%、部署 p95 ≤5 分钟、自动发布 ≤60s（实测 ≤2s）、覆盖率只记基线、三条护栏 0 违反。未验证的性能 / 容量数字明确标注「需压测 / 需实测」。

---

## 12. 开源与交付工程

### 12.1 仓库、许可证与协作规范

- **许可证 MIT**（OS1）：宽松、简单、对中小企业商用 / 二次开发最友好；仓库根 `LICENSE`；依赖许可证白名单扫描（§12.3）；
- **仓库（D5）**：旧仓库清空重来、旧代码不保留；个人 GitHub 组织 `RainManGO`（仓库 `RainManGO/xingyu-ai-platform`），一直公开；当前仓库仅 `docs/prd.md`（未 commit / 未推送）；目标结构见 §4.1（pnpm monorepo：`apps/{api,web-dev,web-portal,desktop}`、`packages/{app-sdk,generator-core,ui,api-types,shared}`、`templates/app-base`、`docker/`、`docs/`、`scripts/`、`eval/`）；**W1 文件与 issue 草稿只留草稿目录（scratch），不落库、不建 GitHub issue；commit / push 由老板决定**；
- **DCO**：PR 每个 commit 带 `Signed-off-by`（`git commit -s`），CI 检查；
- **文档**（OS7）：`docs/prd.md`、`docs/architecture.md`（本文档）、`docs/architecture/contracts/*`（C1–C8 + W1-04）、`docs/architecture/adr/*`（ADR-01–12）、`docs/deploy.md`、`docs/dev-standard.md`、`docs/capability-guide.md`、`docs/faq.md`、`CHANGELOG.md`、`README.md`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`；模板与结构见 `docs/`。

### 12.2 OS1–OS8 对照（P1）

| 编号 | 要求 | 落点 |
|---|---|---|
| OS1 | License MIT | `LICENSE`；CI 依赖许可证扫描 |
| OS2 | README / 快速开始（3 步内跑起来，10 分钟） | `README.md`：定位一句话 + 快速开始 + 截图 + 演示数据 + 「开发中」状态与路线图；`scripts/quickstart.sh` |
| OS3 | 演示数据与重置 | `prisma/seed.ts` + `demo-reset` 脚本（管理员 / 申请人 / 审批人 + 种子能力 + 出差示例）；`docker compose run --rm api node dist/scripts/demo-reset.js`（或 `pnpm demo:reset`） |
| OS4 | CONTRIBUTING / 行为准则 / Issue & PR 模板 | `CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`.github/ISSUE_TEMPLATE/`、`.github/PULL_REQUEST_TEMPLATE.md` |
| OS5 | SECURITY | `SECURITY.md`（漏洞报告渠道、支持版本、响应时限）；启用 GitHub 私密漏洞报告 |
| OS6 | 平台密钥不入库（租户模型 Key 密文例外，C8-2026-12-22-01）+ `.env.example` + 密钥扫描 | `.env.example` 只列变量名；LLM key BYO（使用者自配，可在 `/dev/settings` 管理）；CI `gitleaks` |
| OS7 | 文档 | §12.1 文档清单，与首个可运行版本同时发布 |
| OS8 | CI | §12.3；全绿 |

### 12.3 CI 与发布流水线

**GitHub Actions（公开仓库）——`ci.yml` jobs：**

| Job / 步骤 | 内容 |
|---|---|
| 安装与静态检查 | `pnpm install --frozen-lockfile`、ESLint / Prettier、`tsc --noEmit`、`prisma validate`、`pnpm gen:types` 后校验 `packages/api-types/openapi.d.ts` 无 diff |
| 构建（OS8） | `pnpm -r build` 覆盖 apps/desktop（含占位 `package.json`）；OS8 全绿 = lint / typecheck / test / build + 许可证扫描 + 密钥扫描 |
| 单测 / 集成 | Jest 单测 + 集成（PG17 + pgvector 服务容器；以 `xingyu_app` 角色跑 RLS 断言：跨租户 0 行、FORCE RLS 生效） |
| 前端 / e2e | vitest 单测 + Playwright 关键 e2e（登录 → 门户 → 确认 → 执行 → 回滚；含 `/dev` 深链与两端切换冒烟） |
| 镜像构建 | api 镜像 + caddy 双静态产物镜像（`web-dev` + `web-portal`）+ 3 个模板镜像（`app-builder` / `app-runtime` / `sandbox-test`，tag 含 `templateVersion`）；main 分支 / tag 推 GHCR（公开） |
| 桌面端 `desktop-package` | `workflow_dispatch` + tag `desktop-v*`；`macos-latest` / `windows-latest` matrix；`CSC_IDENTITY_AUTO_DISCOVERY=false`；产出 macOS dmg + zip（arm64 / x64）与 Windows nsis exe（x64）未签名包；`upload-artifact` 保留 30 天（骨架草稿见 `<SCRATCH>/w1-drafts/.github/workflows/ci.yml`；W1 由张良落占位目录 + job 骨架） |
| 许可证扫描 | `pnpm licenses list --json` + 白名单 MIT / Apache-2.0 / BSD-2 / BSD-3 / ISC / 0BSD / Unlicense；拒绝 GPL / AGPL 进入运行依赖 |
| 密钥扫描 | `gitleaks` |
| 镜像漏洞扫描 | Trivy（报告即可，不阻断 P1） |
| DCO 检查 | PR 每个 commit 带 `Signed-off-by` |

**构建产物与版本：**

- 平台 API 镜像 `xingyu/api:<version>`（同一镜像不同 command：`api` / `worker` / `migrate` / `runner`）；
- 平台 Web：单 `caddy` 镜像内 `/srv/web-dev` + `/srv/web-portal`（多阶段构建），不单独发布前端产物；
- 模板镜像：`ghcr.io/<org>/xingyu-app-builder:<templateVersion>`、`xingyu-app-runtime:<templateVersion>`、`xingyu-sandbox-test:<templateVersion>`；`<org>` 默认 `RainManGO`（遗留项 L1，后羿 + PM W2 D2 确认）；
- 桌面端：独立 semver `0.1.0`；产物名 `xingyu-desktop-<version>-<os>-<arch>.<ext>`；P1 不签名 / 不公证 / 不自动更新；
- P1 无公开发布版本（内部自测 + 开源发布准备，W6）；版本号语义化；`CHANGELOG.md` 维护。

### 12.4 环境与配置（`.env.example` 变量名）

| 变量 | 用途 | 备注 |
|---|---|---|
| `NODE_ENV` | 运行环境 | production 关闭 OpenAPI（除非内网开关） |
| `DATABASE_URL` | 平台 `api` / `worker` 连接串 | 角色 `xingyu_app` |
| `MIGRATE_DATABASE_URL` | `migrate` / `deploy-runner` 迁移连接串 | 角色 `xingyu_migrator` |
| `GATEWAY_MASTER_SECRET` | 网关 HMAC 主密钥 | ≥32 字节随机，仅 `api`；不入库不入日志 |
| `SESSION_SECRET` | 会话 / CSRF 签名 | 仅 `api` |
| `LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY` | LLM 配置（OpenAI 兼容），env 回退 | key 可空（无鉴权端点不发 `Authorization` 头）；仅当租户无启用默认 DB 配置时生效（resolver 顺序：DB 默认 → env → 降级，§8.1）；仅 `api` / `worker` |
| `MODEL_CONFIG_SECRET` | 模型 API Key 加密密钥（AES-256-GCM） | 32 字节（64 位 hex / base64）；仅 `api` / `worker`；缺失 / 非法时带 `apiKey` 保存配置 → 503 `model_unavailable`（fail closed）；不入库、不入日志 |
| `FILE_DATA_DIR` / `FILE_STORAGE_DRIVER` | 文件存储根目录 / 驱动 | 默认 `/data/files`；P1 仅 `local` |
| `GATEWAY_MAX_BODY_MB` | 网关单请求体上限 | 默认 20 → 413 `file_too_large` |
| `DEV_MESSAGE_RETENTION_DAYS` | 对话消息保留天数 | 可配置 |
| 备份保留份数（env 可调） | 部署前 `pg_dump` 保留份数 | 默认 3（C4；PM 2026-12-20 裁定） |
| 限流 / 阈值类（env，起点值） | 登录 / LLM / 门户限流、词法 / 置信阈值等 | 待 golden set 校准 |
| `XINGYU_PLATFORM_URL` | 桌面端平台地址 | 默认 `http://localhost:8080`；运行时存 `userData/config.json` |
| `APP_BASE_PATH` | 应用运行时 base path | 部署 / 沙箱由 runner 注入 `/app/<appKey>` |
| `GATEWAY_HMAC_SECRET` | 应用容器验签密钥 | 该应用派生 `appSecret`；仅注入本应用容器 |
| `RUNNER_ROLE` | runner 镜像角色 | `deploy`（`deploy-runner`）/ `sandbox`（`sandbox-runner`） |

> 上表只列主要变量；`.env.example` 只列变量名不填密钥；新增变量须同步本节与部署文档。

### 12.5 快速开始与演示数据（OS2 / OS3）

1. 前提：Docker + Docker Compose v2；主机最低 4C / 8GB / 40GB SSD（§5.4）；
2. `git clone` → `cp .env.example .env`（填 `LLM_BASE_URL` / `LLM_MODEL`，或登录后在开发端 `/dev/settings` 配置模型；本地 DeepSeek 可留空走降级）；
3. `docker compose up -d`（自动拉 / 构镜像；`migrate` 一次性执行平台迁移 + 角色 / 扩展初始化 + 种子数据）；
4. 浏览器打开 `http://localhost:8080`（302 → `/login`；开发人员登录后落 `/dev/`）；
5. 用 README 的 demo 账号登录（管理员 / 申请人 / 审批人，测试数据）→ 依次演示：开发端对话开发 → 方案确认 → 生成代码 → review → 测试报告 → 确认 → 一键部署 → 运行端门户「我想看我的出差申请」→ `confirm_action` 审批；
6. 重置：`docker compose run --rm api node dist/scripts/demo-reset.js`（或 `pnpm demo:reset`）；`scripts/quickstart.sh` 做环境检查（Docker、内存、磁盘、端口）。

### 12.6 团队、工作量与 6 周排期口径（D7）

- **范围**：P1-M 最小闭环（6 周时间盒）+ 11 条降级 + P1.5（W7–W8）+ 再砍清单 A–E + W3 / W4 门禁；**F33 / F39 留 P1（最小集）**；**F8 顺延 P1.5**；**F33 / F39 不砍**（老板 2026-12-20 新增张良负责桌面端）。
- **团队**：后羿（BE）、鲁班（FE）、盾山（QA）、小乔（设计 / 交互）、曹操（架构 / 契约）、大乔 / PM（需求 / 验收 / 协调）、张良（桌面端，新增）。

| 角色 | 6 周预算（人日） | 说明 |
|---|---|---|
| BE（后羿） | **29.25–29.75 / 30** | 含 Q14 DB 跨应用隔离 BE 1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A |
| FE（鲁班） | **25.5–26.25 / 30**（+ 联调 / 评审约 3 → ≈28.5–29.25） | 含端拆分 ADR-11 +2.0–2.75；**余量 0.75–1.5**；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单 |
| QA（盾山） | **12.0 / 30**（11.0 + 桌面端验收 1.0） | RLS / 越权 / 并发 / 护栏 e2e、golden set、验收、限额校准、桌面端两平台验收 |
| 桌面端（张良） | **3.0–4.0**（另 W1 约 0.25） | W2 0.5–1.0 / W3 1.5 / W4 1.0–1.5 + 盾山验收 1.0 + BE 0；独立于 BE / FE 预算 |
| 架构 / 契约（曹操） | ≈5.5 | W1 契约冻结、W3 / W4 门禁支撑 |
| 设计（小乔） | ≈3–4 | 交互稿 + 线框 DSL |
| PM / 大乔 | ≈3 | 需求、验收、协调 |

- **时间盒**：6 周（W1–W6）；**W3 门禁**（6 条）：① 契约 C1–C8 与实现一致；② F1 身份 / RLS 跨租户、越权用例通过；③ F20 对出差规约产出 CodeVersion；④ 该 CodeVersion 经 deploy-runner 完成 build → migrate → start → health → 切流 → 能力注册，门户别名 `navigate` 可到 `trip.request.list`；⑤ 回滚演练 1 次；⑥ 沙箱空跑 / 镜像离线构建通过。
- **W4 门禁**（6 条）：① 全链路走通 F17 → G1 → F18 → G2 → F20 → G3 → F22 → F23 → G4 → F16 → 自动注册 → 门户 `confirm_action`（`trip.request.approve`）执行成功；② 三条护栏绕过 UI 直调 API 被 409 / 403 且留审计；③ 沙箱隔离清单全过、关键用例 100%、fail closed 无僵尸容器；④ 部署失败旧版继续 + 回滚成功；⑤ 通知 / 待办 / 附件 / 改派 API 冒烟通过；⑥ 桌面端 macOS + Windows 未签名包可安装启动、按权限落地、两端切换不二次登录、打开出差申请应用、安全基线清单全过（W4 末交付可安装包）。
- **再砍清单 A–E**（门禁不过 PM 24h 内拍板）：A F33 + F39 整体顺延 P1.5（省 BE 1.5–2 / FE 3）；B F40 降为仅附件上传 / 下载 / 归档（省 BE 0.5–1 / FE 1.5）；C F21 手改只支持整文件替换 + 评论仅通过 / 驳回（省 BE 0.5 / FE 1）；D F18 只出 ER + 接口 / 权限矩阵 + 状态机图，线框渲染顺延（省 BE 0.25 / FE 1.5）；E F16 下线 / 回滚 UI 顺延仅留 API（省 FE 1）；**最后手段工期 +1–2 周需老板 / PM 明确批准**。
- **11 条降级**（P1-M）：F8 顺延 P1.5；F7 只读最小页；方案 / 报告导出顺延 P1.5；F18 模板确定性输出只读 3 类线框（list / form / detail + action-dialog 定义）不做在线编辑；F21 文件级评论 / 文件级 diff / 单文件文本手改；F33 站内通知 + 铃铛 / 未读 / 列表 / 已读（不做偏好开关 UI / 模板管理 UI，偏好表与 API 保留默认全开）；F39 待办列表 open / done + 自动完成 + 按权限过滤 + 改派仅 API + 审计（无 UI）；F40 / F32 上传 / 下载 / 重命名 / 归档 + 关联 + 鉴权流式下载 + 白名单 / 默认 10MB / 配额 env 校验；F22 关键 API 用例 + 1–2 Playwright 冒烟（覆盖率只记基线）；F16 回滚 = 切回上一成功版本（不做任意历史版本选择 UI；下线按钮保留）；F18 方案编辑 / 多轮 → P2。
- **W1 最小集**：W1-01..10（契约）+ 11 / 12 / 13 / 15 / 21 / 23 / 24 / 25 / 26；W1-14 → W2 D2；W1-16~20 / 22 → W2 前半；W1-27 暂停。

---

## 13. ADR 与决策索引

### 13.1 已定决策（架构修订 v1.1 / 老板 / PM）

| 编号 | 决策 | 状态 | 影响章节 |
|---|---|---|---|
| D1（ADR-01） | 平台本体模块化单体；业务应用由标准基座模板生成独立容器，经平台网关 `/app/:appKey/*` 访问；每应用 schema `app_<key>` + 每应用运行角色 `xingyu_app_<key>`；第二模块零改平台 | 已定（PM 2026-12-20） | §4.4 / §6.1 / §10.4 |
| D2（ADR-02） | 一键部署健康检查通过并切换活跃指针即自动发布 + 注册能力（同事务 `DEPLOYED → PUBLISHED → PORTAL_MATCHABLE`）；不设二次发布按钮；下线为管理动作 | 已定（PM 2026-12-20） | §8.2 |
| D3 | 主机最低 4C / 8GB / 40GB SSD；沙箱 app 容器 1C / 1GB；NFR2 参考机同规格 Linux + Docker Compose v2 | 已定（老板 2026-12-20） | §5.4 / §11 |
| D4 | `sandbox-runner` / `deploy-runner` 挂 `docker.sock`（≈ 主机 root）为 P1 已接受风险；沙箱容器不挂；退出路径 gVisor / 独立 runner（P3） | 已定（PM 2026-12-20） | §8.3 / §10.6 |
| D5 | 仓库清空重来、旧代码不保留；个人 GitHub 组织 `RainManGO`；MIT；一直公开；当前仅 `docs/prd.md`；W1 文件与 issue 草稿留草稿目录，commit / push 由老板决定 | 已定（老板 2026-12-20） | §12.1 |
| D6 | 默认值：附件 ≤10MB、jpg / png / webp / pdf、单申请 ≤5 个、租户配额 1GB；F40 对象存储只留接口、本地磁盘默认；导出 Markdown + HTML 存 FileObject 不做 PDF / 图片；线框 DSL 声明式 JSON + 4 类固定页面；覆盖率分母 = 生成器产出文件行；`deploy_failure` 待办下次部署 / 回滚成功后自动完成；`app.deploy` 含管理员与开发者 | 已定（PM 2026-12-20） | §8.5 / §7.10 / §8.2 |
| D7 | 现有团队（+ 张良）P1-M 6 周 + 11 条降级 + P1.5（W7–W8）+ 再砍清单 A–E + W3 / W4 门禁；F33 / F39 留 P1 | 已定（老板 2026-12-20） | §12.6 |
| D8（ADR-11） | 前端拆为 `apps/web-dev`（`/dev/`）+ `apps/web-portal`（`/portal/`，含 `/login` 与应用页壳）；同域单 Caddy；共享 `packages/ui`（含 PageRenderer）+ `packages/api-types`；不抽公共 API client；D-A / D-C；`/` → 302 `/login` | 已定（老板 / PM 2026-12-20；W1-10 确认） | §9.1–§9.4 |
| D9（ADR-12） | P1 Electron 桌面端：`apps/desktop` 单壳加载平台 Web 两端；启动 `/` → 302 `/login`，Web 按 D-A 落地；零后端改动；安全基线 D-4；electron-builder 出 macOS dmg + zip、Windows nsis 未签名包；CI `desktop-package` job；W4 门禁 1 条桌面验收；electronFuses 移 P1.5，图标未交付前用默认 | 已定（老板 2026-12-20 定新增张良承接；W1-10 Q16） | §9.6 / §12.3 |
| Q14 | DB 跨应用隔离：每应用 schema `app_<key>` + 每应用运行角色 `xingyu_app_<key>` + `xingyu_migrator` + `user_directory` 视图；W2 最前端、不晚于 F16 实现 | 已定（PM 2026-12-20） | §6.1–§6.3 |
| Q1（ADR-10） | 网关签名改每应用派生密钥：`appSecret = HMAC_SHA256(master, "xingyu-gateway-v1:" + appKey)`，master 仅 `api`；每应用容器只注入自己的 `appSecret` | 已定（W1-10 PM 意见） | §7.3 / §10.4 |

### 13.2 ADR 索引（`docs/architecture/adr/`）

| ADR | 标题 | 状态 |
|---|---|---|
| ADR-01 | 平台本体模块化单体 + 业务应用独立容器（网关 `/app/:appKey/*`） | 已定（D1） |
| ADR-02 | 一键部署：健康检查通过切活跃指针即自动发布 + 注册能力（同事务） | 已定（D2） |
| ADR-03 | AI 开发全流程编排 / 状态机 / 版本链落库 + 文本 diff | 已定（架构 v1.1） |
| ADR-04 | 模板 + 规约驱动代码生成（F20 零 LLM） | 已定（架构 v1.1） |
| ADR-05 | 同机 `sandbox-runner` 一次性隔离容器组，fail closed | 已定（架构 v1.1） |
| ADR-06 | 文件存储：本地磁盘为 P1 默认，对象存储只留接口 | 已定（D6） |
| ADR-07 | 站内通知 + 通用待办，事务内写入与幂等去重 | 已定（架构 v1.1） |
| ADR-08 | 门户 P1：别名快路径 + pg_trgm 词法 + LLM 仅在授权候选内选（含 denied） | 已定（架构 v1.1） |
| ADR-09 | 服务端护栏（G1–G4）与不可变产物 / hash 绑定 | 已定（架构 v1.1） |
| ADR-10 | 每应用派生 HMAC 网关密钥 | 已采纳（W1-10 签字 2026-12-21；正文 `docs/architecture/adr/ADR-10-per-app-hmac-key.md`） |
| ADR-11 | P1 前端拆分为两个应用（`apps/web-dev` + `apps/web-portal`）；同域单 Caddy；共享 `packages/ui` + `packages/api-types` | 已定（W1-10 确认；正文 `docs/architecture/adr/ADR-11-frontend-split.md`） |
| ADR-12 | P1 Electron 桌面端：`apps/desktop` 单壳加载平台 Web 两端；安全基线 D-4；未签名内部测试包；fuses P1.5 | 已定（W1-10 Q16；正文 `docs/architecture/adr/ADR-12-desktop-electron.md`） |

### 13.3 契约冻结清单（W1-10，周五签字）

| 契约 | 编号 | Owner | 目标文件 |
|---|---|---|---|
| 应用清单与能力清单 | C1 / W1-01 | 曹操 + 后羿 | `docs/architecture/contracts/app-manifest.md` |
| 网关上下文与 SDK / 内部 tool | C2 / W1-02 | 曹操 + 后羿 | `docs/architecture/contracts/gateway-app-sdk.md` |
| 规约 / 方案 / 哈希 / 权限 | C3 / W1-03 | 曹操 | `docs/architecture/contracts/module-spec.md`、`design-plan.md`、`permissions-roles.md` |
| 线框 DSL | W1-04 | 小乔 + 鲁班 + 曹操 | `docs/architecture/contracts/wireframe-dsl.md` |
| 迁移与 RLS | C4 / W1-05 | 曹操 + 后羿（盾山 review） | `docs/architecture/contracts/migrations-rls.md` |
| 队列 / 报告 / 镜像 | C5 / W1-06 | 曹操 + 后羿（盾山 review） | `docs/architecture/contracts/jobs-and-images.md` |
| 网关路由 | C6 / W1-07 | 曹操 + 后羿 | `docs/architecture/contracts/gateway.md` |
| 错误格式 / 分页 / 幂等 | C7 / W1-08 | 后羿 + 曹操 | `docs/architecture/contracts/errors.md` |
| 数据模型 | C8 / W1-09 | 曹操 + 后羿（盾山 review） | `docs/architecture/contracts/data-model.md` |
| 评审材料 | W1-10 | 曹操 | `w1-contracts/W1-10-review-agenda.md` |

---

## 14. 风险、约束与演进

### 14.1 硬约束

- **交付环境**：单机 Linux + Docker Compose v2；主机最低 4C / 8GB / 40GB SSD（D3）；单机为 P1 已接受单点；多节点高可用 / K8s 不在 P1（P3）；
- **时间与团队**：6 周时间盒；现有团队（BE 1 / FE 1 / QA 1 / 架构 1 / 设计 1 / PM 1）+ 张良（桌面端）；BE 29.25–29.75 / 30、FE 25.5–26.25 / 30（+≈3 联调 / 评审，余量 0.75–1.5）、QA 12.0 / 30；**6 周按现有 1 后端 1 前端 1 测试产能不足（如实写明）**，靠 P1-M 最小闭环 + 11 条降级 + 再砍清单 A–E 收敛；
- **技术约束**：TypeScript 全栈；不使用 Supabase；MIT；个人 GitHub 组织 `RainManGO`；仓库从零开始（D5）；
- **范围约束**：P1 只做出差申请一条纵切最小实现（出差申请单是 P1 验收整体平台的示例用例 / 测试夹具，不是交付重点；平台通用能力不为它开特例）；模板只覆盖固定页面类型 / 固定状态机模式；向量召回、RAG、动态页面、预览环境、第二模块、K8s / SSO / RSI 不在 P1；F8 顺延 P1.5；F33 / F39 留 P1；
- **非目标**（§2.7）：通用拖拽零代码搭建器、自由 AI 改代码、任意业务应用、多租户运营计费、移动原生端、离线桌面、自动更新 / 签名公证、高可用多节点、OIDC / SSO（P3）。

### 14.2 风险登记与缓解

| # | 风险 | 影响 | 缓解 / 应对 | Owner |
|---|---|---|---|---|
| R1 | BE / FE 产能不足，接近零余量 | 延期 | P1-M 收敛 + 11 条降级；每周五评审；W3 / W4 门禁；门禁不过 PM 24h 内拍板；触发再砍清单 A–E；最后手段工期 +1–2 周需老板 / PM 明确批准 | PM / 曹操 |
| R2 | W4 集中（F21 + F22 沙箱 + F23 报告 + F24 护栏 同在后端同一周） | 门禁不过 | W1 搭好镜像与 runner 骨架，W2 跑通沙箱空跑与部署 stub，W3 关键用例模板对真实产物验证；F21 前端 diff 查看器 W3 下半开始 | 后羿 / 鲁班 |
| R3 | 沙箱资源限额未实测（峰值估算 ≈4.5GB；Chromium e2e 可能超 2GB） | 参考机性能不达标 / OOM | W4–W6 连跑 5–10 次按 P95×1.5–2 校准；必要时拆「API 关键用例」与「e2e 浏览器」两步并更新 PRD 数值；`/readyz` 检查剩余内存 / 磁盘 | 后羿 / 盾山 |
| R4 | Docker 共享内核 + runner 挂 `docker.sock`（≈ 主机 root） | 沙箱逃逸 → 主机 | D4 已接受风险：单租户自托管 + G3 人工 review 先于沙箱 + 无秘密挂载 + 无外网 + 非 root / 只读 / cap-drop；退出路径 gVisor / 独立 runner（P3） | 曹操 / 后羿 |
| R5 | RLS GUC 可被应用代码 `set_config` 伪造 | 跨租户越权（理论） | P1 依赖单租户自托管；P2 每租户库 / 角色硬隔离；每应用 DB 角色 + 白名单权限 + 应用间隔离（每应用派生密钥）；W2 env 断言 | 后羿 / 盾山 |
| R6 | 应用间网络互访（P1 共享 `xingyu-apps`） | 应用互调 | 每应用派生 HMAC 密钥堵伪造头；per-app 网络隔离（`xingyu-app-<appKey>`）W2 可选加固 | 后羿 |
| R7 | 单机单点（PG / api / Caddy / runner 同机） | 故障中断 | P1 已接受；每日备份 + 迁移前备份；恢复演练；多节点高可用 P3 | 曹操 / 运维 |
| R8 | 模板覆盖有限（固定页面类型 / 固定状态机模式） | 第二模块超模板需补模板 | P1 只做出差申请单；P2 第二模块验证零改平台 + 补模板 | 后羿 / 小乔 |
| R9 | LLM 不可用 / 输出不规范 / 提示注入 | 流程卡住或误路由 | F17 手工规约、F18 模板方案（`generatedWithoutModel`）、F4 词法 + 菜单 `fallback`（`degraded=true`）；Zod / Ajv 严格校验；LLM 仅在授权候选内选；路由阶段不写业务数据 | 后羿 |
| R10 | Q14 DB 隔离工程量压到 W2 最前端 | 影响 F16 | 已排 W2 最前端、不晚于 F16；BE 1.0–1.5 + QA 0.5 已计入预算；C4 契约先冻结 | 后羿 / 曹操 |
| R11 | 性能数字未压测（门户 p95 / 部署 p95 / `publish_to_matchable`） | NFR2 不达标 | 设计预算已给（快路径 ≤50ms、LLM ≤2s、部署 ≤4+3+3、切流缓存 ≤2s）；W5–W6 在参考机实测；不达标走再砍清单 / 降级 | 后羿 / 盾山 |
| R12 | W1-10 前契约存在跨文档差异 | 实现返工 | 6 项差异已由 PM 2026-12-20 裁定统一（§16.4）；周五 W1-10 记签字并冻结；冻结后变更走契约变更流程 | 曹操 / 全体 |
| R13 | 桌面端未签名安装摩擦 / Electron 安全面 | 内部测试受阻 / 安全缺陷 | P1 仅内部测试；安全基线逐条验收（10 条清单 × 两平台）；Electron 版本精确锁定；fuses 列 P1.5 加固；W3 门禁不加桌面项，W4 门禁 1 条桌面验收 | 张良 / 盾山 |
| R14 | 确认 token 有效期 / 校验口径不一致（5min vs 10min 等） | 实现不一致 | 已定：确认单有效期 5 分钟（PM 2026-12-20）；C8 §2.8 默认已改为 `created_at + 5 minutes`，C8 / PRD 一致 | 曹操 / 大乔 |

### 14.3 演进路线

| 阶段 | 时间 | 主题 | 范围（摘要） |
|---|---|---|---|
| **P1-M** | W1–W6（6 周） | 闭环跑通 | 基座 + 出差申请示例 + AI 对话开发（F17–F24，11 条降级）+ 一键部署（F16）+ 门户（F4 / F5；F8 顺延 P1.5）+ 附件 / 通知 / 待办 / 文件最小集（F32 / F33 / F39 / F40）+ 开源脚手架 + 桌面端未签名包；W3 / W4 门禁 + 护栏全过 |
| **P1.5** | W7–W8（2 周，需老板 / PM 知情） | 降级项补回 | F8 门户反馈；方案 / 报告导出；管理后台完整页；行级评论 / 并排 diff；F33 偏好 / 模板管理 UI；F39 改派 UI；F40 版本 / 配额 / 独立文件页；F18 线框完整交互；完整 e2e 矩阵 + 覆盖率门槛 ≥70%；任意版本回滚 UI；模板版本化；压测调优；**electronFuses（禁 RunAsNode / EnableNodeOptionsEnvironmentVariable / OnlyLoadAppFromAsar）**；桌面端平台图标（交付后替换默认图标）；per-app 网络隔离（可选加固） |
| **P2** | 4–6 周 | 可靠与智能增强 | RAG（F10 / F12）+ 语义元数据 / 动态页面（F11）+ 向量召回（F25，pgvector + HNSW + embedding）+ AI 开发增强（F26–F28）+ 部署前预览环境（F37）+ 预览中 AI 对话调整（F38）+ 第二模块零改平台接入验证 + 社区（OS9）；每租户库 / 角色硬隔离（RLS 残余风险收口） |
| **P3** | 4–6 周 | 运营与规模 | RSI（F13–F15）+ K8s / 多节点 + 监控告警（F29 / F30）+ OIDC / SSO（F31）+ 导出 / 多语言 / 移动端（F34 / F35）+ 模板市场（F36）+ gVisor / 独立 runner；对象存储适配器（`s3`） |

**触发复审的条件**：规模过阈值（多租户 / 多节点 / 数据量）、团队变化、故障复盘、新业务域引入、第二模块超出模板模式、对外分发桌面端（签名 / 公证 / 自动更新 → 另出 ADR）、引入向量 / RAG / 动态页面（P2 重新评估存储与召回）。

---

## 15. 追溯矩阵（PRD → 架构组件 / 契约 / 章节）

| PRD 功能 | 名称 | 架构组件 / 模块 | 契约 | 本文档章节 |
|---|---|---|---|---|
| F0 | 创建者交付路径（最小版） | `packages/generator-core`（`xingyu-gen` CLI）、`templates/app-base`、`@xingyu/app-sdk` | C1 / C3 | §4.3 |
| F1 | 租户与身份权限 | `identity` 模块；`xingyu_app`；FORCE RLS；`departments` + `users.department_id` | C4 / C8 | §2.4 / §6.1 / §10.2 / §10.3 |
| F2 | 出差申请单（示例业务；P1 平台验收用例 / 测试夹具，非交付重点） | `apps/trip-request`（生成产物）；`app_trip_request` schema；4 page + 3 tool | C3 / C4 / W1-04 | §2.5 / §6.4 / §8.6 |
| F3 | 能力注册表 | `capabilities` / `capability_versions` / `capability_aliases`；切换事务自动注册（D2）；门户候选仅 `published` + 应用 `active` | C1 / C8 | §7.2 / §8.2 |
| F4 | 智能门户 | `portal` 模块；别名快路径 + pg_trgm 词法 + LLM 授权候选内选；五态含 `denied` | C8 / ADR-08 | §8.4 |
| F5 | 动作确认与执行 | `actions` / `ActionExecuteService`；`action_confirmations`；内部 tool 协议 | C2 / C8 | §7.3 / §8.4 |
| F6 | 审计 | `audit_events` append-only；`AuditService.record(tx, …)`；SDK `auditRecord` | C2 / C8 | §6.7 / §10.10 |
| F7 | 管理后台（只读最小页） | 开发端 `/dev/admin/*` 只读最小页；管理 API | C7 | §9.2 |
| F8 | 门户反馈（P1.5） | `POST /api/v1/portal/feedback`（P1.5） | C7 | §7.11 / §8.4 |
| F9 | 平台部署与运维 | Compose：caddy / api / worker / migrate / postgres / sandbox-runner / deploy-runner；`/healthz` `/readyz`；CI | C5 | §5.1–§5.7 / §12.3 |
| F16 | 应用管理与一键部署 | `apps` 模块 + `deploy-runner`；`applications` / `app_deployments`；自动发布 + 注册；回滚 / 下线；互斥 | C1 / C4 / C5 / C6 | §8.2 |
| F17 | AI 对话开发 | `dev` 模块 + `ai` 提示词/LLM 适配；`dev_sessions` / `dev_messages` / `module_specs` | C3 / C8 | §8.1 |
| F18 | 设计图与方案生成 | `dev` 模块 + `generator-core`（模板确定性输出）+ 可选 LLM 文本；`design_plans`；线框 DSL 只读 3 类页面 | C3 / W1-04 | §7.4 / §7.10 / §8.1 / §9.5 |
| F19 | 方案确认门 | G2；`dev_confirmations`；`missingItems` 非空禁止确认 | C3 / C8 | §8.1 |
| F20 | 基于基座生成代码 | `generator-core` + `templates/app-base` + `app-sdk`（零 LLM）；`artifact-validator`；`code_versions` / `code_version_files` | C1 / C3 / C5 | §4.3 / §8.1 |
| F21 | 代码人工 Review | G3；`code_reviews`（唯一有效 approved）；文件级 diff；单文件手改 → 新 CodeVersion | C3 / C8 | §8.1 |
| F22 | 自动化测试 | `sandbox-runner` 一次性容器组；`test_runs`；关键用例 + 报告 `report.json`；fail closed | C5 | §8.3 |
| F23 | 测试报告与人工确认门 | G4；`test_reports` / `test_reports` 确认；`dev_confirmations`；报告查看 | C3 / C5 / C8 | §8.1 / §8.3 |
| F24 | 开发流程编排、部署解锁与发布回写 | `DevFlowStateMachine` + `DevGuardService`；G1–G5；状态机与护栏 | C3 / C7 | §8.1 / §8.2 |
| F32 | 附件 / 照片 | `file_objects`；上传 / 下载 / 关联；`ref_type='trip_request'`；白名单 / 限额 / 配额 | C7 / C8 | §8.5 |
| F33 | 消息通知 | `notifications` / `notification_preferences`；`NotificationService.notify(tx, …)`；铃铛 / 未读 / 列表 / 已读 | C8 | §8.5 |
| F39 | 待办任务中心 | `todo_tasks`；`todoOpen` / `todoComplete` / 改派；部分唯一 open | C8 | §8.5 |
| F40 | 文件管理 | `FileStorage` + `LocalDiskStorage`；`/api/v1/files/*`；审计 `file.*` | C7 / C8 | §8.5 |
| OS1–OS8 | 开源与交付 | MIT、README / 快速开始、demo 重置、CONTRIBUTING / 行为准则 / 模板、SECURITY、`.env.example` + gitleaks、文档、CI | — | §12 |
| NFR1–NFR8 | 非功能 | 安全 / 性能 / 可靠性 / 兼容性 / 可维护性 / AI 生成与测试隔离 / 可观测性与审计 / 合规与隐私 | 全部 | §11 |

> 注：F2 出差申请单是 P1 验收整体平台的示例用例（测试夹具），不是交付重点；平台通用能力不为它开特例；第二模块零改平台为通用性验收方向（§1.1 / §2.1 / §8.6）。

**PRD 里程碑 / 门禁 → 架构章节：** W3 门禁（①契约一致 → §7；② F1 RLS → §6.1–§6.2；③ F20 产物 → §4.3 / §8.1；④ 部署走通 → §8.2；⑤ 回滚演练 → §8.2；⑥ 沙箱空跑 / 离线镜像 → §8.3）；W4 门禁（① 全链路 → §8.6；② 护栏直调 → §8.1；③ 沙箱隔离 / fail closed → §8.3；④ 部署失败旧版继续 + 回滚 → §8.2；⑤ 通知 / 待办 / 附件 / 改派冒烟 → §8.5；⑥ 桌面端 → §9.6）。

---

## 16. 附录

### 16.1 术语表

| 术语 | 含义 |
|---|---|
| 五段闭环 | 标准 AI 开发底座 → AI 对话开发（F17–F24 + F0）→ 一键部署（F16 / F24）→ 发布后能力自动注册（F3）→ 超级门户智能体（F4 / F5） |
| 基座（`templates/app-base`） | 标准应用模板：NestJS + React + Prisma + migrations + `@xingyu/app-sdk` + 关键用例模板；生成器只在其内产出 |
| 能力（capability） | 平台可注册、可被门户匹配的 `page` / `tool`；有 `key`、`name`、`description`、`examples`、`aliases`、`permissionCode`、`inputSchema` / `outputSchema`、`binding` |
| ModuleSpec | 规约：字段 / 权限点 / 状态机 / 页面 / 能力；G1 确认后冻结并锁定 `content_hash` |
| DesignPlan | 方案：ER / 状态机图（Mermaid）、线框（线框 DSL）、接口清单、权限矩阵 / 数据范围、页面清单、待确认项；G2 确认后冻结 |
| CodeVersion | 代码版本：文件集合 + `code_hash` + `diff_hash` + `templateVersion` + `parent_code_version_id`；G3 review 对象 |
| TestRun / TestReport | 沙箱测试执行记录 / 测试报告（`report.json` + 摘要）；G4 确认对象 |
| 确认门 G1–G5 | G1 规约、G2 方案、G3 code review、G4 测试报告、G5 一键部署；服务端护栏强制 |
| 版本链 | `ModuleSpec → DesignPlan → CodeVersion → TestRun → TestReport → Deployment`；每环版本化 + hash 绑定 + 冻结不可变 |
| 护栏 | 服务端强制校验：未确认方案不生成代码 / review 驳回不进测试通过 / 未确认报告不部署 / 旧报告不用于新代码 / 冻结产物不可改 / 生成物不越界 / 确认人权限 / 改派留痕 |
| `templateVersion` | 模板 + SDK 版本指纹 `<semver>+sha256.<12hex>`；绑定 CodeVersion / TestRun / Deployment 与镜像 tag |
| 每应用派生密钥（`appSecret`） | `HMAC_SHA256(GATEWAY_MASTER_SECRET, "xingyu-gateway-v1:" + appKey)`；网关签名、应用验签；应用间不能互签 |
| 确认单（`action_confirmations`） | 一次性动作确认：绑定用户 / 能力 / `params_hash` / TTL；成功 200 后置 `used`；失败不核销可重试 |
| 线框 DSL / `PageRenderer` | 声明式 JSON 线框（4 类固定页面 + 7 块白名单）；纯函数渲染器 `render(page, ctx)`；P1-M 只读预览 |
| 开发端 / 运行端 | `apps/web-dev`（`/dev/*`，开发工作台 + 管理只读最小页） / `apps/web-portal`（`/portal/*` + `/login*` + 应用页壳） |
| 桌面端（Electron） | `apps/desktop` 单壳加载平台同源 Web 两端；P1 内部测试未签名包；安全基线 D-4 |
| P1-M | P1 按现有团队最小范围（6 周时间盒 + 11 条降级 + P1.5 + 再砍清单 A–E） |
| 事务内 GUC | `set_config('app.tenant_id', …, true)` 等事务本地上下文；RLS 策略依据；无上下文拒绝 |
| `user_directory` | `security_barrier` 视图：按 `app.tenant_id` 过滤的用户目录（id / display_name / department_id / department_name） |
| `publish_to_matchable_ms` | 切流事务提交到门户可匹配的时延（≤2s，远小于 60s 要求） |

### 16.2 文件与契约索引

| 类型 | 路径（目标 / 草稿） |
|---|---|
| 需求基线（只读） | `docs/prd.md`（v1.4；997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`） |
| 本文档 | `docs/architecture.md`（草稿：`chat-scratch/e08d693da710036d21cf3b4f23395d5f/docs/architecture.md`） |
| 契约（W1 草稿） | `chat-scratch/.../w1-contracts/C1-app-manifest.md` … `C8-data-model.md`、`W1-04-wireframe-dsl.md`；目标 `docs/architecture/contracts/` |
| ADR（草稿） | `chat-scratch/.../w1-contracts/ADR-11-frontend-split.md`、`ADR-12-desktop-electron.md`；目标 `docs/architecture/adr/` |
| 架构修订（历史依据） | `chat-scratch/.../xingyu-architecture-revision-v1.1.md`（v1.1 冻结版） |
| 评审议程 / 材料 | `chat-scratch/.../w1-contracts/W1-10-review-agenda.md` |
| 开发详细文档（后羿） | 待产出（引用本架构文档章节与契约；本架构不重复实现级细节） |
| W1 文件 / issue 草稿 | 草稿目录内；**不落库、不建 GitHub issue、不 commit / push（老板决定）** |

### 16.3 关键常量与测试向量（速查）

| 项 | 值 |
|---|---|
| 权限码 | 25（业务 5 + 开发 12 + 应用 3 + 平台 5） |
| 角色种子 | 5（`platform_admin` / `developer` / `requester` / `employee` / `approver`） |
| 出差能力 | 7（4 page：`trip.request.list`、`trip.request.approve.list`、`trip.request.create`、`trip.request.detail`；3 tool：`trip.request.approve` / `reject` / `cancel`） |
| `GATEWAY_MASTER_SECRET` 测试 fixture | `testing-gateway-master-0001` |
| 派生 `appSecret`（fixture） | `0daadd0298dc1836034a9e81aaedaf23dffcb7fbaad6390b46fe9feefea2444e` |
| 签名向量（fixture） | timestamp `1766222400000`、requestId `req-0001`、userId `11111111-1111-4111-8111-111111111111`、tenantId `22222222-2222-4222-8222-222222222222`、permissions `trip.request.approve,trip.request.create` → signature `3e4049b5abd06092068a9ff35a8239988eac4c610577ba2d9db53b34058352a4` |
| JSON canonical hash 向量 | `0a7fad003d82f413bb7cbf9d1ef7b0f6479f4725084a2700dcab826f47afe9db` |
| `code_hash` 向量 | `6ec052704b3ac850d50a9f4b32b989e3da9e189363880fe008dd4fd9ee2a756d` |
| `templateVersion` 向量 | `0.1.0+sha256.a4d54d27d0f1` |
| `diff_hash` 向量 | `97c67266269f12edb9e9808adac49222a37e226a8cf016f1a5b89d3a6f394c94` |
| 错误码 | 22 个（§7.8） |
| 失败原因 | 9 个（§7.6 / §8.3） |
| 平台表 / 视图 / 应用表 | 30 / 1（`user_directory`） / 2（`trip_requests`、`trip_request_events`） |
| 线框块白名单 | 7（fields / table / status-badge / action-bar / comment-list / attachment-list / notice） |
| 线框页面类型 | 4（list / form / detail / action-dialog） |
| 资源限额 | 主机 4C / 8GB / 40GB SSD；沙箱 build 2C / 2GB / 4min、PG 0.5–1C / 512MB–1GB、app 1C / 1GB、test 2C / 2GB / 5min、总 10min；生产应用 1C / 1GB；部署总 10min（build ≤4 / migrate ≤3 / start ≤3） |
| 关键超时 | 网关连接 5s / 响应 30s / tool 5s；LLM 超时取 resolver `timeoutMs`（DB 配置默认 30s，1000–60000；env 回退 `LLM_TIMEOUT_MS` 默认 30000）：F17 / F18 `min(timeoutMs, 60000)`、F4 `min(timeoutMs, 2000)`；沙箱 app `/healthz` 30s（C5）；生产部署 `/healthz` 60s；确认单有效期 5 分钟（C8）；签名时间窗 ±60s |
| 附件限额 | ≤10MB；jpg / png / webp / pdf；单申请 ≤5 个；租户配额 1GB |
| 范围 / 排期 | 6 周；F33 / F39 留 P1；F8 P1.5；QA 12.0 / 30；张良桌面端 3.0–4.0；FE 余量 0.75–1.5 |

### 16.4 跨草稿口径统一项（已定，PM 2026-12-20）

> 原 W1-10 列出的 6 项跨草稿差异已由 PM 于 2026-12-20 按本文档建议口径裁定为**已定**，不再待议；W1-10（周五）仅记签字。C8 已按 ①③ 修订、W1-10 议程 §4 已同步、PRD 已同步 `electronFuses`（移 P1.5 + 未交付图标前用默认图标）。

| # | 差异 | 裁定（已定） | 落点 / 同步状态 |
|---|---|---|---|
| 1 | 动作确认单有效期 | **5 分钟**（PRD v1.3 F5） | C8 §2.8 默认 `created_at + 5 minutes` 已改；§8.4 / §16.3 已回填 |
| 2 | 沙箱 app 启动健康检查超时 | **沙箱 30s**（C5）；**生产部署 60s 不变** | §8.3 / §16.3 已回填；架构 v1.1 ≤60s 作废 |
| 3 | 幂等冲突错误码 | **409 `conflict`**（C7 22 码） | C8 §2.8 备注已改 `conflict`（C7 §2）；§6.4 已回填 |
| 4 | 部署 / 门户动作 API 路径 | **C7 §3 为准**：部署触发 `POST /api/v1/apps/:key/deployments`（body `{ codeVersionId }`），门户执行 `POST /api/v1/portal/actions/execute`；门户准备 `POST /api/v1/portal/actions/prepare`，确认单取消 `POST /api/v1/portal/actions/confirmations/:id/cancel`；回滚 `POST /api/v1/apps/:key/rollback`、下线 `POST /api/v1/apps/:key/offline` 不变 | §7.11 / §8.2 / §8.4 已回填；C7 §3 已补齐 prepare / cancel 路径（后羿补，2026-12-20 曹操复核一致）；架构 v1.1 旧路径写法作废（以 C7 §3 为准） |
| 5 | 迁移前备份保留份数 | **3 份**（C4；env 可调） | §12 环境变量表已一致；架构 v1.1 5 份作废 |
| 6 | 动作执行确认单状态集 | **`pending \| used \| expired`**（成功 200 后同事务 `used`；失败不核销） | C8 §2.8 / §8.4 已一致；旧稿作废 |

**需求基线已同步**：`docs/prd.md` v1.4 现 997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`（2026-12-22 大乔增补 E22 模型配置管理 / E23 自然对话开发最小闭环入口，并与 C3/C7/C8-2026-12-22-01、架构 v1.0.2 对齐：`platform.model.manage`（25 权限码）、`model_configs` 表 #30、`module_specs.missing_items`、F17 端点与错误语义、不新增 `SPEC_DRAFT`；NFR8 增「密钥不明文入库」例外口径、OS6 / NFR1 / §2.5 权限清单同步；v1.3 同步项：§1 line 85 `electronFuses` 移 P1.5 + 未交付图标前用默认图标、§1 line 70 老板定位澄清「业务应用不是重点，出差申请单只是平台验收示例 / 用例」、E21 附件状态码对齐 C7 §2、F1 密码哈希记 P1 偏差为 Node 内置 scrypt）；本文档文首 / §1.2 / §1.4 口径说明 / §11 表头 / §16.2 / §16.5 引用已按此更新，无遗留 PRD 同步项。

### 16.5 变更记录

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0.2（需求基线同步） | 2026-12-22 | 按 PM 2026-12-22 指示：需求基线同步为 `docs/prd.md` v1.4（997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`；大乔增补 E22 模型配置管理 / E23 自然对话开发最小闭环入口，与 C3/C7/C8-2026-12-22-01、本稿 v1.0.2 契约补丁对齐；NFR8 增「密钥不明文入库」例外口径、OS6 / NFR1 / §2.5 权限清单同步）；文首状态 / 需求基线行 / §1.2 / §1.4 口径说明 / §10.7 / §11 表头与 NFR8 行 / §16.2 / §16.4 引用同步（无契约语义变更） |
| v1.0.2 | 2026-12-22 | 契约补丁「模型配置管理 + F17 对话开发最小入口」（PM 2026-12-22）：C3-2026-12-22-01 增 `platform.model.manage`（权限码 24 → 25，仅 `platform_admin`；§1.4 / §2.4 / §7.1 / §10.3 / §16.3）；C8-2026-12-22-01 增表 `model_configs`（表 #30，§6.4 / §7.9 / §16.3）与 `module_specs.missing_items`，事件名 `model_config.create/update/delete/test`（§10.10）；C7-2026-12-22-01 扩展 `model_unavailable` 适用范围、幂等与错误语义（错误码仍 22 项，不新增）；§7.11 新增「模型配置管理」「F17 最小对话开发」端点 / DTO 块（`GET/POST/PATCH/DELETE /api/v1/admin/model-configs`、`POST /api/v1/admin/model-configs/:id/test`；`GET/POST /api/v1/dev/sessions/:id/messages`、`GET /api/v1/dev/sessions/:id/spec`、`PATCH /api/v1/dev/sessions/:id/spec`、`POST /api/v1/dev/sessions/:id/spec/confirm`）；§8.1 明确**不新增 `SPEC_DRAFT` 会话状态**（`DRAFT` + `module_specs.status=draft`）、F17 同步 LLM 链路 / 失败 503 不落库 + 手工编辑降级、LLM 边界改为共享 `ModelConfigResolver`（启用默认 DB 配置 → env `LLM_*` → null；`LLM_API_KEY` 可空不发 Authorization 头；F17 默认 30s / 上限 60s，F4 2s 硬上限）；§9.2 增 `/dev/settings` 模型配置页与 `/dev/sessions/:id` F17 入口；§10.7 / §11 NFR8 / §12.4 / §12.5 增 `MODEL_CONFIG_SECRET` 与密钥口径（租户模型 key 密文入库，PRD NFR8「密钥不入库」偏差待大乔 / PM 同步 PRD）；§5.2 compose 透传 `MODEL_CONFIG_SECRET` |
| v1.0.1 | 2026-12-21 | 契约变更 C7-2026-12-21-01（PM 2026-12-21 裁决方案 a，PR #165 R-7 / R-9）：§8.4 门户动作执行 `POST /api/v1/portal/actions/execute` body 定为 `{ confirmationId, comment? }`（`comment` 由服务端按 `stateMachine.transitions[].commentField` 映射写入 tool `params`，不入 `params_hash`，`commentRequired` 必填校验、≤500 字）；§8.4 五态 `confirm_action` 写清 `params`/`summary`/`expiresAt` 必填、`capabilityName?`/`commentRequired?` 说明性字段；C7 §3 / §5 同步记变更记录；C8 §2.8 增 `action_confirmations.params` / `summary`（C8-2026-12-21-01，本章 §10.5 同步） |
| v1.0-draft | 2026-12-20 | 整合 PRD v1.3 + 架构修订 v1.1 + ADR-11 / ADR-12 + W1 契约 C1–C8 / W1-04 草稿为正式架构文档草案；待 W1-10 冻结为 v1.0 |
| v1.0-draft.2 | 2026-12-20 | 落 PM 2026-12-20 裁定：§16.4 六项改为已定；按 C7 §3 回填 API 路径（§7.11 / §8.2 / §8.4）；确认单 5 分钟、沙箱 30s / 生产 60s、幂等 409 `conflict`；Caddy 入口统一宿主 `8080:80`（HTTPS 可选 443）；需求基线更新为 docs/prd.md 973 行 / 187,642 字节 / md5 `0bef852e0000cc4cfde73dee59f3df42`（electronFuses 已同步） |
| v1.0-draft.3 | 2026-12-20 | 按大乔缺口清单 G-01–G-06 与 PM 裁定补：§8.5 review 超时未处理（P1-M 口径 A：待办常驻 + 建时通知，超时不重发、不自动通过，超时提醒 P1.5）；§2.4 单部门模型（`users.department_id`）/ 跨部门兼职 P1 不支持；§9.4 / §7.8 401 → `/login?next=<当前 URL>` 提示登录状态已过期、未完成表单不自动保存 / 不自动提交；§9.6 / §10.9 壳内置本地页自身 CSP `default-src 'self'`、`will-navigate` / `will-redirect` 拦截非同源、关闭窗口 = 退出应用、退出登录走 Web `/logout` 回 `/login`；§12.3 `pnpm -r build` 覆盖 apps/desktop；§8.4 / §10.2 P1-M 不设独立熔断器（LLM 超时 / 失败即降级，降级即熔断语义）+ 限流 429 |
| v1.0-draft.4 | 2026-12-20 | 老板定位澄清（业务应用不是重点，出差申请单只是平台验收示例 / 用例）：§1.1 / §2.1 / §2.5 加定位澄清；§8.6 标题与说明、§15 F2 行与注、§14.1 范围约束改为「示例 / 测试用例；平台通用能力不为它开特例；第二模块零改平台为通用性验收方向」；§1.4 / §2.4 标注示例应用；§5.1 部署图容器名改通用 `xingyu-app-{appKey}-*`；需求基线更新为 docs/prd.md 973 行 / 188,113 字节 / md5 `f36d3ac13994d385528e8b0e3554fcca` |
| v1.0 | 2026-12-21 | W1-10 提前评审全部签字回齐（签字记录 `docs/architecture/W1-10-signoff.md`）：C1–C8 + W1-04 冻结，ADR-10 采纳、ADR-11 / ADR-12 确认；文首状态同步为定稿冻结，§7 / §13.2 契约与 ADR 状态同步（正文无其他语义变更；契约修订 R-01..R-10 / L-02 与 §13.2 ADR 状态已于 2026-12-21 前期提交落库） |
| v1.0-draft.5 | 2026-12-20 | DG-03 零特例：§2.3 切换入口、§9.3 D-A / D-C 的落地与「进入门户」可见条件改为「具任一业务权限（非 `dev.*` / `app.*` / `platform.*` 前缀的权限码）」，`trip.request.*` 仅作示例括注；§10.3 `platform_admin` 改「全部业务权限（示例 `trip.request.*`）」。DG-04：PRD E21 附件状态码对齐 C7 §2（非法类型 422 `validation_failed` / 单文件超限 413 `file_too_large` / 数量或配额超限 422 `quota_exceeded`），架构 §7.8 / §8.5 与 C7 已一致未改；需求基线更新为 docs/prd.md 974 行 / 189,239 字节 / md5 `6f4bb47e255a55ca3206049f005aa6a6` |
| v1.0（需求基线同步） | 2026-12-21 | 按 PM 2026-12-21 指示：PRD F1 密码哈希记 P1 偏差为 Node 内置 scrypt（原 argon2id，前缀 `scrypt$`，W3 评估），§1.4 本地账号密码口径同步；需求基线 md5 更新为 `40ea8cb27c39b91ea7d26cbeb53b175c`（974 行 / 189,418 字节），文首 / §1.4 口径说明 / §16.2 / §16.4 引用同步（大乔执行） |
