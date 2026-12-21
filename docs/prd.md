# 星宇 AI 开发平台 · 详细需求说明书 v1.3

- 日期：2026-12-20
- 版本：v1.3（草案；在 v1.2 基础上并入 E18–E21：P1 Electron 桌面端（新增张良）、FE 余量口径修正 0.75–1.5、根路由 `/` → 302 `/login`、附件超限状态码对齐 C7 §2（E21：单文件超限 413 `file_too_large` / 数量与配额超限 422 `quota_exceeded`）；E1–E17 见 v1.2；v1.1 留档见 xingyu-prd-v1.1.md）
- 状态：**v1.3 定稿（2026-12-21 W1-10 提前评审签字；C1–C8 / W1-04 冻结，ADR-10 采纳）**
- 读者：老板、星宇开发平台团队（PM、大乔、小乔、曹操、后羿、鲁班、盾山、张良）、后续参与排期的开发 / 测试 / 设计 / 社区贡献者
- 输入：老板 2026-12-20 答复（试点：先内部自测、数据库按本地数据库来；D3 主机按架构师方案、D5 旧仓库清除重 0 开始、D7 人力按正常来）；曹操《架构修订 v1.1（冻结版 · 按现有团队最小范围 P1-M）》（D1–D7；§13.4 P1-M 最小闭环 / 11 条降级 / P1.5 / 再砍清单 A–E / W3–W4 门禁；部署 / 沙箱 / 生成器 / 数据模型细化）；曹操《W1 契约冻结清单与 Issue 拆解（冻结版 · P1-M）》§3.1 W1 最小集 issue 表 + 6 周人力 / 工作量；PM 2026-12-20 确认（D1 / D2 / D4 / D6 等）；老板 2026-12-20 v1.0 答复与追加；老板 2026-12-20 v0.4 / v0.3 定调；大乔《用户需求与市场方向评审》（2026-12-17）；曹操《MVP 技术落地方案（TypeScript 开工版）》（2026-12-20）；已确认技术栈（React+TS+Vite+Tailwind+shadcn；NestJS+Fastify+PostgreSQL+Prisma+pg-boss；不用 Supabase）

**老板原话（v1.1 新增，2026-12-20）**

> 1. 没有名单，先自己做产品测试  2. 数据库按照本地数据库来

> 主题配置按照架构师的来，旧仓库清除掉所有内容重0开始，人力按照正常来。

> v1.0 定稿的老板原话（11 条答复、追加「消息、待办任务、附件、文件都放到P1」）见 `xingyu-prd-v1.0.md` 存档。

**v1.0 → v1.1 修订点（大乔）**

1. **试点计划改为内部自测**：P1 不开客户试点，先内部自测——团队自己扮演申请人 / 审批人 / 需求方，用测试数据把出差申请单全流程走通；开源后招募试点（3 家左右）放 P1 之后。更新 §9.3 商业验证、§12 第 5 / 6 / 7 条、§13 依赖 / 里程碑 / 风险、§8.1 W6（「试点准备」→「内部自测 + 开源发布准备」）。第 7 条：数据库按平台本地数据库来，不接现有身份 / 数据库，P1 本地账号 + 测试数据，生成代码可手改可导出。
2. **D1（ADR-01）**：NFR5 改为「平台本体模块化单体；业务应用由标准基座模板生成独立容器，经平台网关 `/app/:appKey/*` 访问」；同步 F16 / F0 描述（业务应用独立容器、不发布端口、共享 PG（每应用独立 schema app_<key> + 每应用运行角色 xingyu_app_<key>，仅本 schema + 平台白名单最小权限）+ 相同 RLS 契约、同事务审计经 app-sdk；第二模块零改平台）。
3. **D2**：F16 / F24 状态机改为「一键部署健康检查通过并切换活跃指针即自动发布并注册能力（同事务 DEPLOYED→PUBLISHED→PORTAL_MATCHABLE），不设二次发布按钮；『下线』作为管理动作」；同步 §2.2、§5.3、§7.1 F16 / F24 验收。
4. **D4**：NFR6 与 §13 风险表写清「沙箱容器不挂 docker.sock；`sandbox-runner` / `deploy-runner` 自身必须挂载 docker.sock（≈主机 root）」，这是 P1 已接受的风险（单租户自托管 + 管理端受信 + 沙箱无密钥 / 无外网；gVisor 或独立 runner 为退出路径）。
5. **D6 默认值（可 env 覆盖）**：① 附件单文件 ≤10MB、白名单 jpg/png/webp/pdf、单出差申请 ≤5 个、租户配额 1GB；② F40 对象存储 P1 只留接口不实现（本地磁盘为默认实现）；③ 方案 / 测试报告导出 = Markdown + HTML（存 FileObject），不做 PDF / 图片；④ 线框 DSL = 声明式 JSON + 4 类固定页面（list / form / detail / action），W1 由小乔 + 鲁班 + 曹操定稿；⑤ 覆盖率分母 = 生成器产出文件行；⑥ deploy_failure 待办在下次部署 / 回滚成功后自动完成；⑦ `app.deploy` 权限含管理员与开发者。已同步 F32 / F40 / F23 / F39 / §9 指标 / §10 / §12。
6. **架构修订 v1.1 其余对齐**：一键部署流程（CodeVersion 物化 → builder 离线构建（依赖预烧，不 npm install）→ 迁移前 pg_dump 备份 + 只许加法迁移（记 `app_schema_migrations`）→ 起新容器 1C / 1GB → `/healthz` → 单事务切 `active_deployment_id` + 自动发布 + 能力 / 别名注册 → 停旧容器；失败旧版继续服务；回滚新建 `mode=rollback` 记录复用旧制品；互斥用部分唯一索引 + advisory lock）；沙箱细化（builder 2C / 2GB / 4min + 临时 Postgres 0.5–1C / 512MB–1GB + app 1C / 1GB + test 2C / 2GB / 5min（含 Playwright），总硬超时 10min）；生成器（`packages/generator-core`（F0 CLI 与 F20 共用）+ `templates/app-base` + `@xingyu/app-sdk`；LLM 只在 F17 规约抽取与 F18 方案文本，F20 零 LLM；artifact-validator：路径 / 扩展名 / 大小 / 依赖白名单 / 禁脚本禁 eval / 权限码 ⊆ 规约；`templateVersion` 绑定 CodeVersion / TestRun / Deployment 与镜像 tag）；表结构 / 数据模型补（dev_sessions、dev_messages、module_specs、design_plans、code_versions、code_version_files、code_reviews、test_runs、test_reports、dev_confirmations、applications、app_deployments、app_schema_migrations、departments、file_objects、todo_tasks、notifications）；门户 denied 命中无权已发布能力用通用文案不泄露细节。
7. **D3 / D5 / D7 老板已定**（原话「主题配置按照架构师的来，旧仓库清除掉所有内容重0开始，人力按照正常来」）：**D3** 主机配置按架构师方案——主机最低 4C / 8GB / 40GB SSD，沙箱 app 容器 1C / 1GB，NFR2「部署 p95 ≤5 分钟、门户路由 p95 ≤2.5s」参考机 = 4C / 8GB / 40GB SSD，Linux + Docker Compose v2（写进 NFR2 / NFR6 / §13）；**D5** 仓库「旧仓库清除掉所有内容重 0 开始」——从零开始、旧代码不保留、个人 GitHub 组织、MIT、一直公开；**D7** 人力「人力按照正常来」= 按现有团队（后羿 / 鲁班 / 盾山 / 小乔 / 曹操各 1；2026-12-20 老板补充新增张良（AI 应用开发，Electron 工程师）负责 P1 Electron 桌面端）执行，P1 保持 6 周时间盒，范围按曹操冻结版架构 v1.1 §13.4 P1-M 收敛：P1-M 最小闭环 + 11 条降级清单 + P1.5（W7–W8，需老板 / PM 知情）+ 再砍清单 A–E + 细化的 W3 / W4 门禁（§8.1）——见 §8.1、§9、§12 第 1 / 2 / 20–22 条、§13 风险表。
8. **对齐曹操冻结版 P1-M（架构 v1.1 §13.4，2026-12-20）**：按现有团队最小范围重排，以冻结版为准（**2026-12-20 老板补充：新增张良负责 P1 Electron 桌面端，见 E18 / E19 / E20；QA 合计 12.0 / 30**）：① 引用统一「架构 v1.1 §13.4 P1-M」；② P1-M 最小闭环（6 周必交）见 §8.1；③ 降级清单用完整 11 条（§8.1）；④ 新增 P1.5 定义（W7–W8，需老板 / PM 知情，§8.1）；⑤ W3 / W4 门禁写细（§8.1）；⑥ 再砍清单 A–E（门禁不过 PM 24h 内拍板）+ 最后手段工期 +1–2 周（需老板 / PM 明确批准，§8.1）；⑦ W1 最小集 issue 表 + 6 周人力 / 工作量（BE ≈29.25–29.75 / 30 人日（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）、FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）、QA 12.0 / 30、W1 每人 5 天分配）与 W1 顺延项（W1-14 → W2 第 2 天；W1-16~20 / 22 → W2 前半；W1-27 暂停，§8.1）。同步 §12 第 1 / 2 / 20–22 条、§13 风险表、§14 术语。
9. **不变**：五段核心能力链、F0–F40 编号与含义、P1 / P2 / P3 迭代框架、功能范围（F32 / F33 / F39 / F40 在 P1）、确认门 G1–G5、护栏、版本链规则。

**v1.1 → v1.2 → v1.3 修订点（大乔，草案；E1–E21）**

1. **契约对齐（W1-03 / W1-04 / W1-05 / W1-06 / W1-09）**：§2.5 角色权限码同步（24 个权限码 / 5 个角色种子）；§5.2 / §5.3 能力 key 对齐最终样例（4 page + 3 tool）；审批意见按 `commentRequired`（驳回必填、通过可选填）；§10 数据模型表数口径（29 张平台表 + 1 视图 + 2 张应用自有表）；§10 / §13 / NFR6 补数据隔离（每应用 schema `app_<key>` + 每应用运行角色 `xingyu_app_<key>`、网关剥离 Cookie / Authorization）；失败原因 9 个与 `skipped` 判定核对（PRD 未列，以 W1-06 C5 为准，不动正文）。
2. **Q14 DB 跨应用隔离（W1-05 C4 §0；PM 2026-12-20 采纳，排 W2 最前端、不晚于 F16 实现）**：§8.1 加 WP-Q14（BE 1.0–1.5 / QA 0.5）；BE 28.25 → ≈29.25–29.75 / 30（余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）；QA 10.5 → 11.0 / 30。
3. **P1 拆分端（老板 2026-12-20「P1 拆分吧」；ADR-11）**：P1 前端拆为 2 个独立前端应用——开发端 `apps/web-dev`（`/dev/*`）+ 运行端 `apps/web-portal`（`/portal/*` 与 `/login*`），单 Caddy 同域不同路径，共用 `/login` 与 Cookie 会话（`xingyu_session` Path=/ 同源共享），共享 `packages/ui`（PageRenderer 移入）与 `packages/api-types`；新增 §1 端规划、§5.3 端拆分验收、§14 术语（开发端 / 运行端）；同步 F4 / F7 / F9 / NFR5 / §5.5 / §8.1（FE 25.5–26.25 / 30，含端拆分 +2.0–2.75，另加联调 / 评审约 3 → ≈28.5–29.25；W1-21 2.5、鲁班 4.0–4.75；W1 / W2 排期）。
4. **桌面端（Electron，E18）**：老板 2026-12-20「P1 要有桌面端，Electron 技术栈的」→ §1 端规划改为「两个 Web 端 + 一个 Electron 桌面端（P1 内部测试包，加载平台同域 Web 两端，不做 Flutter / 原生重写；桌面端不做独立账号 / 权限 / 接口）」；桌面端开发 owner = 张良（AI 应用开发，Electron 工程师；2026-12-20 老板定新增张良负责桌面端，新增人力）；同步 §5.3 桌面端验收、F4 / F7 / F9 / NFR1 / NFR4 / NFR5 / §5.5 / §8.1 工时与 W1–W4 排期、W4 门禁、团队 / 参会人 / 确认人、§14 术语（桌面端（Electron））；见 ADR-12。
5. **根路由修订（E20，C6 最小修订）**：`/` → 302 `/portal/` 改为 `/` → 302 `/login`（Web 登录页调 `/me` 按 D-A 落地；未登录访问任一端仍 302 `/login`，登录后按 `next` / 权限落地；权限判断只在 Web）；涉及 §1 端规划（端表 / 登录落地 D-A / 托管）、§5.3 端拆分验收、F9、§14 运行端（ADR-12 D-1）。
6. **附件超限状态码对齐 C7 §2（E21，PM 2026-12-20 裁定；开发详细文档核对 DG-04）**：§5.3 附件验收（「非法类型 / 超限 → 422」）与 §5.4 第 24 条（「非法类型 / 超出大小上限 → 422」）改为与 C7 §2 / 架构 §7.8 一致——**非法类型 → 422 `validation_failed`；单文件超限（>10MB，网关请求体 >20MB）→ 413 `file_too_large`；附件数量（单申请 ≤5）或租户配额（1GB）超限 → 422 `quota_exceeded`**；涉及 §5.3 附件（F32）验收、§5.4 第 24 条。开发详细文档 §9.4 F01 期望同步改（「非法 / 超限 → 422」按本条拆为 422 / 413 / 422）。

**历史修订**：v1.0 定稿（场景改出差申请单、MIT、使用方 review、F32 / F33 / F39 / F40 进 P1）见 `xingyu-prd-v1.0.md` 存档；v0.4 及以前见 `xingyu-prd-v0.4.md`。本稿不重复，相关已定结论均已并入正文与 §12。

---

## 0. 文档地图

| 章 | 内容 | 谁看 |
|---|---|---|
| 1 | 产品定位 | 所有人 |
| 2 | 核心能力链（五段闭环）、确认门、版本链、角色权限 | 所有人 |
| 3 | 目标用户与角色 | 所有人 |
| 4 | 问题与价值主张 | 所有人 |
| 5 | 首期示例：出差申请单（端到端验收） | 开发 / 测试 / 设计 |
| 6 | AI 开发全流程详细规格 F17–F24（逐步 7 要素） | 开发 / 测试 / 设计 |
| 7 | 功能清单总表（所有功能 + 迭代归属，排期用这张表） | 所有人 / 排期 |
| 8 | P1 / P1.5 / P2 / P3 迭代计划（周计划、负责人、交付物、退出标准；P1 = P1-M 最小范围） | 所有人 / 排期 |
| 9 | 指标体系（北极星、AI 开发流程指标、商业验证、护栏） | 产品 / 测试 |
| 10 | 核心数据模型（含开发链路版本链） | 架构 / 后端 |
| 11 | 埋点与数据 | 后端 / 产品 |
| 12 | 待确认问题（全部落定） | 老板 / 所有人 |
| 13 | 依赖、风险与里程碑 | 所有人 |
| 14 | 附录：术语表 | 所有人 |

---

## 1. 产品定位

**一句话定位（沿用 v0.3 老板确认口径）：面向中小企业的开源 AI 开发底座 + 超级门户智能体：按标准快速开发业务应用，一键部署，发布后由智能体用自然语言精准定位功能。**

补充（v0.4 起）：**业务客户的 AI 开发步骤由平台全面接管**——需求方用自然语言对话 → AI 生成设计图和方案 → 用户确认 → 基于基座生成代码 → 代码人工 review → 自动化测试 → 测试报告 → 人工确认 → 点击按钮一键部署。

- 三个关键词：**开源**（GitHub；License **MIT**，老板 2026-12-20 已定，见 §7 OS1）、**中小企业**（没有专职平台团队、预算有限、要可靠省心）、**AI 开发底座 + 超级门户智能体**。
- 核心能力链（五段闭环，详见 §2）：**标准 AI 开发底座 → AI 对话开发 → 一键部署业务应用 → 发布后能力自动进能力注册表 → 超级门户智能体自然语言精准定位**。
- 首期仍只走通**一个示例业务：出差申请单**；不并列卖 Pro-code / Low-code / 智能门户三套。**定位澄清（老板 2026-12-20）：业务应用不是平台的重点，出差申请单只是用来测试整体平台的一个示例 / 用例；平台本体（基座、生成器、网关、能力注册表、门户、部署、沙箱、权限与审计）才是产品主体，不为出差申请单开特例，第二个模块零改平台是平台通用性的验收方向。**
- 交付形态（D1）：**平台本体模块化单体；业务应用由标准基座模板生成独立容器，经平台网关 `/app/:appKey/*` 访问**（不发布端口、共享 PG（每应用独立 schema app_<key> + 每应用运行角色 xingyu_app_<key>，仅本 schema + 平台白名单最小权限）+ 相同 RLS 契约、同事务审计经 app-sdk）；一键部署；生成物可读、可审查、可手改、可导出；不以「合入客户仓库 PR」为唯一出口。
- **端规划（P1 前端拆分 + Electron 桌面端，老板 2026-12-20「P1 拆分吧」「P1 要有桌面端，Electron 技术栈的」；ADR-11 / ADR-12）**：P1 前端 = 两个 Web 端 + 一个 Electron 桌面端——开发端 `apps/web-dev`（base `/dev/*`）与运行端 `apps/web-portal`（base `/portal/*`，含 `/login*` 页面），2 个独立前端应用；桌面端 `apps/desktop`（Electron 壳，P1 内部测试包，加载平台同域 Web 两端，不做 Flutter / 原生重写；桌面端不做独立账号 / 权限 / 接口）；生产同域不同路径（不做跨子域），单 Caddy 同域不同路径托管两份 Web 构建产物；...Cookie 会话 `xingyu_session`（Path=/ 同源共享，无跨域 / 无 CORS；Cookie / CSRF 零改动）；共享 `packages/ui`（组件 + 主题 + 状态组件；PageRenderer 移入）与 `packages/api-types`（OpenAPI 类型）；不抽公共 API client 包，两端各自薄封装（Cookie / CSRF / RFC7807 / 401 跳转）；后端 API、权限模型、数据模型、部署（D1）不变：

  | 端 | 面向角色 | 入口与首屏 | 包含 | P1 范围 |
  |---|---|---|---|---|
  | **开发端** `apps/web-dev` | 需求方 / 业务客户；开发者 / 工程师；平台管理员 | `/dev/*`；首屏 = 会话工作台（dev_session 列表 + 新建对话；按 G1→G2→G3→G4→部署阶段导航） | 开发智能体工作台：F17 对话开发、F18 方案（只读）、F20 生成、F21 文件级 review / 单文件手改、F22 / F23 测试报告与 G1–G4 确认、部署（一键 / 回滚 / 日志）入口、待办 / 通知最小集；管理后台只读最小页（F7：应用 / 部署日志、能力列表、审计查询、开发会话列表、待确认改派） | P1-M 全量（含 11 条降级） |
  | **运行端** `apps/web-portal` | 业务使用者（申请人 / 审批人）；门户使用者 | `/portal/*` 与 `/login*`；首屏 = 门户命令框（⌘K / 点击）+ 下方授权菜单兜底；`/` → 302 `/login` | 超级门户（F4 / F5：⌘K 命令框、菜单兜底、五态含 denied、confirm_action 确认弹窗）+ 已发布业务应用入口（经网关 `/app/:appKey/*`，应用页壳归运行端，复用 W1-04 同一线框渲染器，线框 DSL 4 类页面不变） | P1-M 全量（含 11 条降级） |
  | **桌面端** `apps/desktop`（Electron） | 内部测试用户（团队；P1 内部测试包；macOS + Windows） | 桌面应用启动 → 加载平台根 `/`（`/` → 302 `/login`，Web 登录页调 `/me` 按 D-A 落地：`dev.*` → 开发端 `/dev/`；仅业务权限 → 运行端 `/portal/`；兼岗默认开发端可切换）；壳不做权限判断；不做深链 / 上次端记忆 | Electron 壳（P1 最小范围，按 ADR-12）：`apps/desktop` 独立入口（electron-vite 或 tsc 编 main + 最小 preload，不内置 renderer / Web 代码、不把 Web 静态产物打进桌面包、不 fork / 不复制 Web 代码）；electron-builder 打包（macOS dmg + zip（arm64 + x64）、Windows nsis（x64），未签名 / 不公证）；平台地址 `XINGYU_PLATFORM_URL` env 注入（默认 `http://localhost:8080`，仅单一平台 origin，存 `userData/config.json`）+ 首次 / 连接失败地址页；同一 Cookie 会话（登录 / 登出走 Web `/logout`、两端切换完全同 Web）；窗口 1200×800 / 最小 1024×720（可最大化、记住尺寸位置）；外链与非本域链接系统浏览器打开（`xingyu:openExternal`，含 mailto / tel）；导航白名单；断网 / 5xx / 超时原生错误页 + 重试；证书错误默认拒绝并提示（无一键绕过）；安全基线（contextIsolation / nodeIntegration=false / sandbox / CSP / IPC 白名单仅 `xingyu:openExternal`）；P1 不做自动更新 / 签名 / 托盘 / 原生通知 / 菜单 / 深链；Linux 桌面不做；后端 / 网关 / Caddy 静态托管 / compose 零改动 | P1 内部测试包（最小范围；W4 末交付可安装包；验收见 §5.3「桌面端（Electron，P1 内部测试包）」） |

  - **登录落地（D-A）**：单一登录入口 `/login`（F1，Cookie 会话；页面归运行端、两端共用，登录 / 退出 / CSRF 接口仍在 api `/api/v1/auth/*`）；未登录访问任一端 → 302 `/login`；**根 `/` → 302 `/login`（Web 登录页调 `/me` 按 D-A 落地：已有会话按权限直接跳 `/dev/` 或 `/portal/`，无会话显示登录页；权限判断只在 Web）**；登录后 `next` 合法（相对路径，`/` 开头且非 `//`）→ 回跳原目标 URL；否则：有任一 `dev.*` 权限（developer / requester / platform_admin）→ 开发端 `/dev/`；仅有业务权限（employee / approver）→ 运行端 `/portal/`；兼岗（既有 `dev.*` 又有业务权限）→ 默认开发端，可切换到运行端。
  - **切换入口（D-C）**：开发端右上角「进入门户」（具业务权限 `trip.request.*` 可见）；运行端菜单底部「开发工作台」（具 `dev.*` 权限可见）；按 `/me` permissions 显隐，单击切换不换会话、不二次登录。
  - **无权限访问另一端**：无服务端路径门禁；不做 404、不泄露；应用内 NoAccess 空态（「你没有该端访问权限」）+ 返回可用端入口链接。
  - **应用页壳**：已发布业务应用经网关 `/app/:appKey/*` 访问；应用页壳归运行端，复用同一线框渲染器（W1-04 `render(page, ctx)`，PageRenderer 移入 `packages/ui`；P1-M 只读预览，真实交互由模板页面承担；不动线框 DSL 4 类页面 / 7 块白名单）。
  - **托管**：单 Caddy 同域不同路径托管两份构建产物（单 caddy 容器多阶段构建把 `web-dev/dist` 与 `web-portal/dist` 打进同一镜像，不新增 compose 服务，`docker compose up -d` 一条命令不变）：`/dev/*` → web-dev（SPA fallback `/dev/index.html`）、`/portal/*` 与 `/login*` → web-portal（SPA fallback `/portal/index.html`）、`/` → 302 `/login`；`/api/*`、`/app/*`、`/healthz`、`/readyz` → api；不做跨子域。
  - **桌面端（Electron，ADR-12，P1 内部测试包）**：老板 2026-12-20「P1 要有桌面端，Electron 技术栈的」；**桌面端 = 一个加载 Web 两端（`/dev/*`、`/portal/*`）的 Electron 壳，不做独立信息架构、不做原生业务功能**（小乔 2026-12-20，PM 已同意；ADR-12）。① 形态：单 Electron 应用、单窗口、单入口，`apps/desktop`（`@xingyu/desktop`，仅 main + 最小 preload，TypeScript；electron-vite 或 tsc；不内置 renderer / Web 代码）；启动加载平台根 `/`（`/` → 302 `/login`，见 E20），由 Web 登录页调 `/me` 按 D-A 权限落地（`dev.*` → 开发端；仅业务权限 → 运行端；兼岗默认开发端可切换），壳不做权限判断；不做 `myapp://` 深链 / 不做上次端记忆 / 不做两个桌面 App；② 登录态：壳内加载同域 Web、同一 Cookie 会话（Electron 默认 `session` 持久化），登录 / 登出（走 Web `POST /api/v1/auth/logout`）/ 两端切换完全同 Web，不单独做登录页、不传自定义 token、不读 / 写 Cookie；③ 平台地址：`XINGYU_PLATFORM_URL` env 注入（默认 `http://localhost:8080`）；首次启动（无 env 且无已存配置）或连接失败显示壳内置本地「平台地址」页（默认值预填、仅允许 http/https、保存到 `userData/config.json`、重试）；只允许单一平台 origin；④ 外链：非本应用域名（http/https 与 `mailto:` / `tel:`）交系统浏览器 / 邮件 / 电话（`shell.openExternal`，scheme 白名单 `{http, https, mailto, tel}`，其余 `file:` / `javascript:` / `data:` 等拒绝）；`setWindowOpenHandler` 一律 `deny`，绝不在壳内开新窗口；同域应用内路由（`/dev/*`、`/portal/*`、`/login`、`/app/:appKey/*`）在壳内导航；`will-navigate` / `will-redirect` 拦截非同源；⑤ 窗口：初始 1200×800、最小 1024×720，可最大化，记住尺寸位置（`userData/window.json`，恢复时按当前显示器可用区域夹取）；不做固定窗口 / 透明 / 置顶；⑥ 错误态：断网 / 5xx / 超时 / 加载失败 → 壳内置原生错误页（通用文案 + 重试 = `reload`，不暴露堆栈 / 内部 URL，「当前无法连接星宇服务，请检查网络后重试」）；P1 不做离线缓存 / 离线模式 / 本地数据库；证书错误（`certificate-error`）默认拒绝并提示「证书验证失败，请确认服务地址与证书」，无一键绕过（自签 / 内网 CA 加入系统信任库，不在壳内关闭校验）；⑦ 退出：退出登录走 Web `/logout` 回 `/login`；关闭窗口 = 退出应用；P1 不做系统托盘 / 开机自启 / 原生通知 / 原生菜单 / 自动更新 / 代码签名与公证 / 企业分发 / Linux 包（P1.5 / P3）；⑧ 安全基线（强制验收，ADR-12 D-4）：`webPreferences` = `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、`allowRunningInsecureContent: false`、`nodeIntegrationInSubFrames: false`、`webviewTag: false`、不启用 remote 模块；preload 仅 `contextBridge.exposeInMainWorld('xingyu', { openExternal(url) })`；IPC 白名单仅 1 条 `xingyu:openExternal`（主进程校验 scheme），不暴露 `require` / `fs` / `process` / `ipcRenderer`；权限请求（定位 / 摄像头 / 麦克风 / 系统通知 / 剪贴板读取等）默认全部拒绝；CSP 由平台 Web 响应头单一来源（壳不改写 / 不放宽；壳内置本地页自身 CSP `default-src 'self'`）；不注入 JS（不用 `executeJavaScript`）、生产包禁用 devtools、单实例锁、不写 Cookie / Token 到文件、不写遥测、本地错误页不回显堆栈；Electron 版本精确锁定 + `electron-builder`（`asar: true`；`electronFuses` 禁 `RunAsNode` / `EnableNodeOptionsEnvironmentVariable` / `OnlyLoadAppFromAsar` 移 P1.5 加固项；未交付占位图标前用 electron-builder 默认图标）。
  - **不做**：P1 不做移动原生端；桌面端 = Electron 壳（见上表及上条），不做 Flutter / 原生重写、不做独立账号 / 权限 / 接口、不做托盘 / 开机自启 / 原生通知 / 原生菜单 / 自动更新 / 深链（P1.5 / P3）；移动端适配 P3（F35；沿用 NFR4 桌面 Web ≥1280px 与 §5.5 首期边界）；不做两套账号 / 两套权限 / 两套部署 / 两套组件库。
- 英文副标题（建议）：「Open-source AI development base for SMBs — build by conversation, deploy in one click, find any feature by asking.」

## 2. 核心能力链（五段闭环）

### 2.1 五段总览

| 段 | 名称 | 谁在操作 | 对应功能 | 段验收（P1） |
|---|---|---|---|---|
| ① | 标准 AI 开发底座 | 平台管理员 / 创建者 | F1 身份权限、F3 能力注册表、F6 审计、F7 管理后台、F9 平台部署、F0 创建者交付路径 | 一条命令起平台；登录 / 权限 / RLS / 审计可用；跨租户查询 0 行 |
| ② | AI 对话开发 | 需求方 / 业务客户 + 开发者 / 工程师 | F17–F24（+ F0 基座生成） | 出差申请单：从对话开始 → 方案确认 → 基于基座生成代码 → 人工 review 通过 → 自动化测试 → 测试报告人工确认，全链路留痕、可退回、绑定版本 |
| ③ | 一键部署 | 平台管理员 / 开发者（有 `app.deploy` 权限） | F16 应用管理与一键部署、F24 部署解锁 | 仅人工确认后解锁；部署成功可访问；升级 / 回滚可用；失败时旧版本继续服务；健康检查通过并切换活跃指针即自动发布并注册能力（D2） |
| ④ | 发布后能力自动注册 | 系统 | F16、F3 能力注册表 | 部署健康检查通过并切换活跃指针即自动发布并注册 page / tool 能力（同事务，D2），无需人工录入、无二次发布按钮；下线为管理动作 |
| ⑤ | 超级门户智能体 | 业务使用者 | F4 智能门户、F5 动作确认与执行 | top1 正确率 / recall / 误跳率 / 办成耗时达标；五态正确；模型故障可走菜单 |

**五段闭环护栏（服务端强制，见 §6.3）**

1. **未确认方案（G2）不得进入代码生成（F20）**。
2. **代码未通过人工 review（G3）不得进入测试通过状态（F23）**；review 驳回不得进入测试通过。
3. **未通过人工确认测试报告（G4）不得部署（F16 / F24）**；未确认 / 测试失败时部署按钮不可用。
4. 确认后冻结的方案 / 代码 / 报告版本不可原地修改；改动只能产生新版本并重新确认。
5. 所有确认、驳回、部署动作写审计（F6），绑定 artifact 版本与 content_hash。

### 2.2 开发流程状态机

```mermaid
stateDiagram-v2
    [*] --> DRAFT: 发起对话 F17
    DRAFT --> SPEC_CONFIRMED: G1 规约确认
    SPEC_CONFIRMED --> PLAN_GENERATED: F18 设计图与方案
    PLAN_GENERATED --> PLAN_CONFIRMED: G2 方案确认
    PLAN_GENERATED --> SPEC_CONFIRMED: 修改意见退回
    PLAN_CONFIRMED --> CODE_GENERATED: F20 基于基座生成代码
    CODE_GENERATED --> CODE_REVIEWED: G3 review 通过
    CODE_GENERATED --> CODE_GENERATED: 驳回→重生成/手改（新版本）
    CODE_REVIEWED --> TESTED: F22 自动化测试
    CODE_REVIEWED --> CODE_GENERATED: 测试失败→新版本
    TESTED --> TEST_CONFIRMED: G4 测试报告人工确认
    TESTED --> CODE_GENERATED: 失败/退回→新版本
    TEST_CONFIRMED --> DEPLOYED: F24 解锁 + F16 一键部署
    DEPLOYED --> PUBLISHED: 同事务自动发布（D2，无二次发布按钮）
    PUBLISHED --> PORTAL_MATCHABLE: 同事务能力自动注册 F3/F4
    PUBLISHED --> OFFLINE: 下线（管理动作）
```

### 2.3 确认门（Gate）总表

| 门 | 名称 | 谁确认（权限点） | 确认对象 | 未通过时的后果 | 审计事件 |
|---|---|---|---|---|---|
| G1 | 规约确认 | 需求方 / 业务客户（`dev.spec.confirm`） | ModuleSpec vN | 不能进入 F18 方案生成 | `dev.spec.confirmed` |
| G2 | 方案确认 | 需求方 / 业务客户（`dev.plan.confirm`） | DesignPlan vN（冻结） | 不能进入 F20 生成代码（服务端拒绝） | `dev.plan.confirmed` / `dev.plan.rejected` |
| G3 | 代码 review 通过 | 使用方（客户 / 用户方）用户——开发者 / 工程师或指定 reviewer（`dev.code.review`）；我方提供引导与工具 | CodeVersion vN | 不能触发 F22；不能得到「测试通过」 | `dev.code.review.approved` / `.rejected` |
| G4 | 测试报告人工确认 | 有 `dev.test.confirm` 权限的使用方用户（使用方开发者 / 工程师、使用方平台管理员）；我方提供引导与工具 | TestReport vN（绑定 CodeVersion） | 部署按钮不可用，服务端拒绝部署 | `dev.test.confirmed` |
| G5 | 一键部署（上线动作） | 有 `app.deploy` 权限的人（平台管理员与开发者均含，D6 ⑦） | 已通过 G4 的部署包 | 403 / 409 | `app.deploy.started` |

### 2.4 版本链与追溯

- 版本链：**ModuleSpec v1..n → DesignPlan v1..n → CodeVersion v1..n → TestRun → TestReport v1..n → Deployment v1..n**。
- 每个产物存：id、version、parent_id、spec_version_id、plan_version_id、code_version_id、test_run_id、content_hash、created_by、created_at、状态。
- 所有确认 / 驳回 / 部署动作绑定 artifact 版本 + content_hash，审计事件带这些 ID；回退 = 选择任一旧版本重新进入流程并生成新版本。
- 应用部署版本 = 某个 CodeVersion；回滚 = 新建 `mode=rollback` 记录复用旧制品（回到上一个成功的 Deployment）。
- **templateVersion（基座模板版本）** 绑定 CodeVersion / TestRun / Deployment 与镜像 tag。
- **P1 存储默认**：版本链全部落 DB 表 + 文本 diff 存进 CodeVersion（不依赖外部 Git 服务）；曹操可在架构修订中改。

### 2.5 角色与权限点（AI 开发链路，建议编码）

| 角色 | 权限点（建议） | 能做什么 |
|---|---|---|
| 需求方 / 业务客户 | `dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.comment`、`dev.plan.confirm`、`dev.report.view` | 发起对话、修改 / 确认规约、确认方案、查看测试报告 |
| 开发者 / 工程师（使用方） | `dev.request.create`、`dev.spec.edit`、`dev.spec.confirm`、`dev.plan.edit`、`dev.plan.comment`、`dev.plan.confirm`、`dev.code.generate`、`dev.code.edit`、`dev.code.review`、`dev.test.run`、`dev.test.confirm`、`dev.report.view`、`app.deploy`、`app.rollback` | 补充规约、编辑方案、生成代码、手改、**对使用方生成的代码做 review、确认测试报告**、触发测试、部署 / 回滚 |
| 平台管理员（使用方） | 全部 `platform.*`（`platform.capability.write`、`platform.audit.read`、`platform.identity.manage`、`platform.todo.reassign`）+ `app.*`（`app.deploy`、`app.rollback`、`app.offline`）+ `dev.*` + `trip.request.*`（含 `trip.request.read_all`） | 上线确认、部署 / 回滚、管能力 / 角色 / 审计、待办改派 |

> 权限码与角色种子以架构契约 W1-03（C3 §3）为准：P1 共 24 个权限码（业务 5 + 开发 12 + 应用 3 + 平台 4），5 个角色种子（platform_admin / developer / requester / employee / approver）。

> **P1 角色兼任（已定 PM 2026-12-20）**：允许同一人身兼多角色（如开发者兼 reviewer / 确认人），但每次动作记录所任角色并写审计；管理员可改派待确认单（如确认人失权 / 离职）并留痕（`dev.confirmation.reassigned`）；P2 收紧角色分离（方案确认人 ≠ 生成人、reviewer ≠ 生成人）。

> **代码 review 与测试确认由使用方用户做（老板 2026-12-20 已定）**：G3 `dev.code.review`、G4 `dev.test.confirm` 由使用方（客户 / 用户方）用户操作（使用方开发者 / 工程师或指定 reviewer、使用方平台管理员）；我方只提供引导与工具（review checklist、测试报告解读、培训）。

## 3. 目标用户与角色

| 角色 | 是谁 | 在本平台做什么 | 核心诉求 |
|---|---|---|---|
| 买方 / 决策人 | 中小企业负责人、研发或 IT 负责人 | 决定用不用、装不装 | 开源免费、可自托管、数据不出域、开箱可用 |
| **需求方 / 业务客户** | 业务负责人、懂业务的客户方人员 | 在 AI 对话里提需求、看设计图和方案、确认方案与测试报告 | 不用懂代码也能把需求说清、看到能确认的方案 |
| **开发者 / 工程师（创建者）** | 中小企业开发 / 实施工程师 | 补充规约、review 生成代码、手改、触发测试、部署 | 少写样板代码、可审查可手改、生成物可接手 |
| 配置者 | 业务管理员（P2 起） | 受控维护字段语义、能力描述和别名 | 不用学写提示词也能表达业务语义 |
| 业务使用者 | 申请人（普通员工）、审批人（部门负责人 / 指定审批人） | 用自然语言找功能、提交 / 查看 / 撤回出差申请、审批（通过 / 驳回） | 知道去哪办、能办成、不会越权 |
| 平台管理员 | 企业 IT / 部署者 | 装平台、管账号 / 角色 / 权限、部署 / 升级 / 回滚应用、查审计 | 一键部署、可回滚、权限可追溯 |
| 开源使用者 / 贡献者 | 社区开发者 | 下载试用、提 issue / PR、贡献模块模板与文档 | 快速开始清楚、有 CONTRIBUTING、标准好扩展 |

> 各角色的活跃分开计算：需求方看确认耗时；创建者看复用与第二个模块；业务使用者看门户找功能准确率 / 办成耗时；配置者看配置被采纳的条数，不合并成一个活跃指标。

## 4. 问题与价值主张

- 中小企业做业务后台的痛点：
  - 预算与人力有限：没有专职平台 / 架构团队，1~3 个开发要维护一堆内部系统。
  - 重复造轮子：每个业务都要重写账号、权限、列表、表单、校验、审计。
  - 大厂低代码 / 平台贵、绑定深、私有化难；自研底座周期长。
  - **开发步骤没被接管**：需求 → 方案 → 设计 → 代码 → 联调 → 测试 → 部署靠人串；AI 只帮写代码片段，沟通、确认、返工仍在人身上，且没有统一的留痕与版本。
  - AI 编程工具只快在首屏：几乎正确但要人审、联调，可靠性没保证（2025 Stack Overflow 调查约 2/3 开发者抱怨「几乎正确但不完全正确」；METR 实验中熟悉既有仓库的开发者用 AI 后平均慢 19%）。
  - 系统越堆越多后「功能在哪」靠问人：新员工、跨岗位找入口慢；关键词搜索找不到业务叫法。
- 我们的差异化（对应五段核心能力链）：
  1. **开源 + 可自托管**：免费、可审计、数据不出域、社区共建；模型 API 由使用者自配（BYO key）。
  2. **标准 AI 开发底座**：账号 / 权限 / RLS / 审计 / 能力注册表 / 应用管理开箱即用，业务按同一套标准开发。
  3. **AI 开发全流程接管（F17–F24）**：对话 → 设计图和方案 → 确认 → 基于基座生成代码 → 人工 review → 自动化测试 → 测试报告 → 人工确认 → 一键部署；每一步有确认门、留痕、版本、可退回。
  4. **规约 + 模板生成（F0）→ 一键部署（F16）**：从模块规约到部署上线、再到门户可匹配，一条闭环。
  5. **超级门户智能体**：自然语言精准定位页面 / 功能；权限先于召回（候选只含当前用户有权访问的），服务端权威。
  6. **写操作必须确认**：路由阶段绝不写数据；写动作走 `prepare → 一次性确认 token → execute`，绑定用户 / 会话 / 参数、5 分钟过期、并发只成功一次、幂等、同事务审计。
  7. **模型故障不影响把事办成**：别名确定性快路径 + 菜单 / 搜索始终可用；模型超时 / 异常降级为词法候选或菜单。
  8. **可接手**：生成物是可读、可审查、可手改的标准代码；RSI 只允许改提示词 / 路由 / 检索配置 / 能力描述，不允许自动改代码。

## 5. 首期示例：出差申请单（端到端）

选它是因为列表、表单、详情、角色范围、状态校验、AI 开发全流程、部署、门户匹配全能验收。

### 5.1 端到端流程

1. **需求方**在平台 AI 对话里说：「我们要做一个出差申请单，员工能提交出差申请、看审批进度；部门负责人审批通过或驳回并填写审批意见。」
2. **F17 AI 对话开发** 追问澄清（字段、角色、状态、权限点）→ 产出 **ModuleSpec 草稿** → 需求方修改并确认（**G1**）。
3. **F18 设计图与方案生成**：ER 图、页面线框、状态机图、接口与权限方案 → 需求方查看、提意见、确认（**G2**，版本冻结）。
4. **F20 基于基座生成代码**：Prisma 模型 + RLS 策略、Nest 模块 / 接口、React 页面（列表 / 新建 / 详情 / 审批）、权限用例、能力清单草稿、应用清单 manifest。
5. **F21 代码人工 review**：使用方开发者看 diff 并评论（**P1-M：文件级评论**）、通过或驳回（**G3**）——驳回则重新生成或手改（P1-M：单文件文本手改）→ 新 CodeVersion。
6. **F22 自动化测试**（隔离沙箱）：单元、接口、权限隔离、并发、端到端用例。
7. **F23 测试报告与人工确认**：通过 / 失败统计、覆盖率、失败详情与日志、权限 / 安全用例结果 → 使用方用户确认（**G4**）。
8. **F24 + F16 一键部署**：确认后解锁「一键部署」→ 构建 + 迁移 + 启动 + 健康检查 → 部署成功 → 发布 → 能力自动进能力注册表（F3）。
9. **F4 / F5 超级门户智能体**：业务使用者在门户命令框说「我想看我的出差申请」→ 跳列表；说「通过一下这张出差申请」→ 先弹确认 → 确认后执行。

### 5.2 业务角色与权限

- **申请人**（普通员工）：提交出差申请 → 只看自己的出差申请与进度；可撤回待审批（PENDING → WITHDRAWN）；可上传附件（行程单 / 证明文件，F32 / F40）；对门户说「我想看我的出差申请」。种子角色：employee（`trip.request.create`、`trip.request.cancel`）。
- **审批人**（部门负责人 / 指定审批人）：查看本部门 / 被指派的待审批队列 → 通过（→APPROVED，审批意见可选填）或驳回（→REJECTED，审批意见**必填**）；待审批项进入「我的待办」（F39）；对门户说「通过一下这张出差申请」→ 确认后执行。种子角色：approver（employee 全部 + `trip.request.approve`、`trip.request.reject`）。
- **平台管理员**：看全部（`trip.request.read_all`）、查审计、管能力与角色、部署 / 升级 / 回滚应用；可改派待办（留痕）；可改派待确认单。种子角色：platform_admin。
- 出差申请单字段：**事由 / 标题、目的地、开始日期、结束日期、预计费用（元）、申请人、审批人、审批意见、状态、version**。
- 状态机：`PENDING` → `APPROVED` / `REJECTED`；`PENDING` → `WITHDRAWN`（申请人撤回）；审批 / 撤回用条件更新 + 乐观锁（`version`）；非法流转 409 / 422；并发审批 / 审批与撤回并发只有一个成功。
- 权限点：`trip.request.create` / `cancel` / `approve` / `reject` / `read_all`。数据范围：申请人只看自己的；审批人看本部门 / 被指派待审批 + 自己已处理；管理员 `read_all`。
- 能力 key（与 capability-manifest 一致）：page：`trip.request.list`（我的出差申请，permissionCode `trip.request.create`）、`trip.request.approve.list`（待我审批，permissionCode `trip.request.approve`，数据范围：本部门 / 被指派待审批）、`trip.request.create`（新建出差申请，permissionCode `trip.request.create`）、`trip.request.detail`（出差申请详情，permissionCode `trip.request.create`，数据范围按 §5.2：申请人只看自己的、审批人本部门 / 被指派待审批 + 自己已处理、管理员 `read_all`）；tool：`trip.request.approve` / `trip.request.reject` / `trip.request.cancel`（撤回能力 key 统一为 `trip.request.cancel`，与权限码同名）。
- 演示种子账号：管理员 / 申请人 / 审批人（demo 数据均为测试数据）。
- 暂不做（P1）：预算 / 差旅标准校验、跨公司审批、对接 OA / 财务系统、写外部系统、邮件 / 第三方通知渠道、IM 聊天、K8s 部署。

### 5.3 验收点（P1 必须可测）

**AI 开发全流程**
- 全链路：从「发起对话」到「一键部署成功」到「门户可匹配」，在一个环境里走通，无手改数据库 / 注册表；每步有审计事件与版本绑定（spec → plan → code → test → report → deployment）。
- 规约：F17 产出的 ModuleSpec 与 F0 规约格式一致；可人工修改、确认后冻结；F20 只读取已确认版本。
- 设计图与方案：F18 输出 ER / 页面线框 / 状态机图 / 接口清单 / 权限矩阵；声明式渲染（Mermaid + 声明式 JSON schema 线框 + 4 类固定页面 list / form / detail / action，线框 DSL 由小乔 + 鲁班 + 曹操在 W1 定稿，D6 ④）；**P1-M：模板确定性输出、不做方案在线编辑、线框只读 3 类固定页面；导出顺延 P1.5**（D6 ③ 的 Markdown + HTML 导出格式不变）；有版本；确认后冻结。
- 代码生成：F20 只基于标准基座的目录 / 模板 / 能力清单 / manifest 生成；产物对应 F0 / F16；可手改、可回退、可重新生成。
- review：F21 平台内 diff 与评论（**P1-M：文件级 diff + 文件级评论**）、通过 / 驳回（由使用方开发者 / reviewer 操作）；驳回可重新生成（带驳回意见）或人工修改（P1-M：单文件文本手改）；记录绑定 plan_version + code_version。
- 测试：F22 在隔离沙箱 / 测试库执行单元、接口、权限隔离、并发、端到端用例；有日志；失败可重跑；关键用例（权限 / 安全 / 并发 / 幂等）由基座模板固定维护、断言来自规约、不由 AI 生成，AI 只补业务用例。
- 报告与确认：F23 报告含通过 / 失败统计、覆盖率、失败详情与日志、权限 / 安全用例结果，可导出，绑定 code_version；使用方用户人工确认后才能部署。
- 护栏（服务端强制）：未确认方案调 F20 → 409；未确认报告调部署 → 403 / 409；review 驳回的版本不能得到测试通过；绕过 UI 直接调 API 同样被拒并审计。
- 退回：方案确认阶段提修改意见 → 新版本方案 → 重新确认（旧版保留可对比）；review 驳回 → 新 CodeVersion；测试失败 → 重跑或改代码 → 新版本。
- 部署（D2 / 架构 v1.1）：确认后部署按钮可用；一键部署流程 = CodeVersion 物化 → builder 离线构建（依赖预烧，不 `npm install`）→ 迁移前 `pg_dump` 备份 + 只许加法迁移（记 `app_schema_migrations`）→ 起新容器（1C / 1GB）→ `/healthz` → 单事务切 `active_deployment_id` + 自动发布 + 能力 / 别名注册（DEPLOYED→PUBLISHED→PORTAL_MATCHABLE）→ 停旧容器；**不设二次发布按钮**，「下线」为管理动作；部署成功、可访问、日志可见；升级新版本成功；回滚（新建 `mode=rollback` 记录复用旧制品）成功；重复点击部署不产生并行重复构建（互斥用部分唯一索引 + advisory lock）；部署失败时状态 `failed`、旧版本仍可访问、可重试 / 回滚。
- 发布 → 可匹配：部署健康检查通过并切换活跃指针即**自动发布并注册能力（同事务）**，无需人工操作、无二次发布按钮；门户即可匹配到其能力；已下线（管理动作）的应用，门户匹配不到。

**门户与权限（沿用 v0.3 机制，场景为出差申请单）**
- 权限隔离：两人分属不同部门，直接访问对方出差申请链接也读不到；跨租户查询 0 行；无 `trip.request.approve` 权限直接调审批接口 403。
- 状态机与校验：PENDING → APPROVED / REJECTED / WITHDRAWN 合法；对已通过 / 已驳回 / 已撤回的单再审批或撤回 → 409 / 422，无副作用；结束日期早于开始日期、负数金额等非法输入 → 422；驳回未填审批意见 → 422。
- 并发：两个审批人同时通过同一张出差申请，只有一个成功，另一个 409「已被审批」；审批与撤回并发，只有一个成功。
- 审计：每次写操作都有 `audit_events`，能串起 route → confirmation → execute。
- 门户五态：navigate（「我想看我的出差申请」→列表；「待我审批的出差申请」→待我审批列表）、confirm_action（「通过一下这张出差申请」→先弹确认，确认后才执行，取消无副作用）、clarify（「我的单」有歧义 → 给 2~3 个可选项：我提交的 / 待我审批的）、denied（无权限，明确提示不执行；命中无权已发布能力用通用文案，不泄露能力名称 / 细节）、fallback（无法识别或模型不可用→菜单列表）。
- 能力注册（F3）：部署成功后自动注册并可匹配 4 个 page（`trip.request.list`、`trip.request.approve.list`、`trip.request.create`、`trip.request.detail`）+ 3 个 tool（`trip.request.approve` / `trip.request.reject` / `trip.request.cancel`）；无 `trip.request.approve` 权限的用户不出现「待我审批」候选（denied 通用文案，不泄露能力名）。
- 降级：关掉模型仍能通过菜单 / 确定性命令完成全流程。

**端拆分（开发端 / 运行端，§1 端规划）**
- 登录落地：未登录访问 `/` 或任一端 → 302 `/login`（Web 登录页调 `/me` 按 D-A 落地；已有会话直接跳 `/dev/` 或 `/portal/`，无会话显示登录页）；demo 账号登录——管理员 / 开发者（有 dev.*）→ 开发端 `/dev/`；申请人 / 审批人（仅业务权限）→ 运行端 `/portal/`；从运行端深链未登录访问 → 登录后回跳原 URL。
- 无权限访问另一端（无 dev.* 访问 `/dev/*`，或仅 dev.* / 无业务权限访问 `/portal/*`）→ 应用内 NoAccess 空态 + 返回可用端入口，不 404、不泄露。
- 兼岗账号两端切换：入口可见（开发端右上「进入门户」/ 运行端菜单底部「开发工作台」）、单击切换会话保持（不二次登录）、切换后首屏正确；无对应权限时入口隐藏。
- 开发端走通 G1→G2→G3→G4→部署（含驳回 / 失败 / 并发冲突 / 回滚分支）；运行端走通命令框五态（含 denied）+ confirm_action + 应用页壳只读渲染（复用同一线框渲染器）。
- 加载（Skeleton）/ 空态（emptyText）/ 失败（notice tone=danger 映射 C7）/ 无权限（通用文案）在两端都有明确表现。

**桌面端（Electron，P1 内部测试包，§1 端规划；ADR-12）**
- 打包产物与安装：macOS `xingyu-desktop-0.1.0-mac-arm64.dmg` / `-mac-x64.dmg` / `zip` 与 Windows `xingyu-desktop-0.1.0-win-x64.exe` 存在；`asar` 内无 Web 源码 / 无 `.env` / 无密钥（gitleaks + 人工抽查）；Electron 版本精确锁定；macOS 未签名安装步骤可执行（右键「打开」/ `xattr -dr com.apple.quarantine`）、Windows SmartScreen 路径可点过；单实例（重复启动聚焦原窗口）；Linux 桌面不做。
- 启动落地（同 Web D-A）：未登录启动显示登录页（`/` → 302 `/login`）；登录后管理员 / 开发者（有 dev.*）→ 开发端 `/dev/`，申请人 / 审批人（仅业务权限）→ 运行端 `/portal/`，兼岗 → `/dev/`；已登录重启应用仍落对应端（Web 判权限，壳不判权限）；不做深链 / 上次端记忆。
- 切换与登录 / 登出：桌面端内 `/dev/*` ↔ `/portal/*` 切换不二次登录、会话保持；登录 / 登出走 Web `/login` / `POST /api/v1/auth/logout`（同一 Cookie `xingyu_session`，Path=/ 同源共享），退出后回 `/login`，重启应用未登录。
- 业务应用：`/app/trip-request/` 列表 / 新建 / 详情 / 审批弹窗正常；附件上传 / 下载正常；写操作 CSRF 正常。
- 外链：站内同源路由壳内导航；外链（非同源 http/https）与 `mailto:` / `tel:` 交系统应用打开，壳内不开新窗口；`file:` / `javascript:` / `data:` 拒绝；非同源导航被拦截。
- 窗口：初始 1200×800、最小 1024×720、可最大化；移动 / 缩放后重启恢复；显示器变更后窗口仍在可见区域。
- 错误态 / 地址页：断网 / 平台 5xx / 超时 → 原生错误页（通用文案 + 重试，不暴露堆栈 / 内部 URL），重试可恢复；首次无配置 / 连接失败显示地址页（仅 http/https、保存到 `userData/config.json`）；证书错误 → 明确拒绝提示，无一键绕过。
- 安全基线（NFR1）：渲染进程无 `require` / `process` / `ipcRenderer`；仅 `window.xingyu.openExternal`；`window.open` 不开新 Electron 窗口；权限请求被拒；CSP 生效（平台响应头单一来源）；生产包 devtools 不可用；`contextIsolation=true` / `nodeIntegration=false` / `sandbox=true`。
- 后端零改动：C6 / C7 / C2 契约与 `api` 代码无桌面端专属 diff（仅 C6 根路由 `/` → 302 `/login` 一小步，见 E20）；Cookie / CSRF 同 Web。
- 不做：独立账号 / 权限 / 接口；Flutter / 原生重写；P1 不做系统托盘 / 开机自启 / 原生通知 / 原生菜单 / 自动更新 / 代码签名与公证 / 企业分发 / 深链（P1.5 / P3）。

**附件 / 通知 / 待办 / 文件（P1，F32 / F33 / F39 / F40）**
- 附件（F32）：出差申请可上传附件（行程单 / 证明文件）；类型与大小白名单生效，非法类型 → 422 `validation_failed`；单文件超限（>10MB，网关请求体 >20MB）→ 413 `file_too_large`；附件数量（单申请 ≤5）或租户配额（1GB）超限 → 422 `quota_exceeded`；仅授权用户可下载，未授权 403；路径穿越被拒并审计；默认值（可 env 覆盖，D6 ①）：单文件 ≤10MB、白名单 jpg / png / webp / pdf、单出差申请 ≤5 个、租户配额 1GB。
- 消息通知（F33）：提交 / 通过 / 驳回 / 撤回、G1–G4 待确认、部署成功 / 失败、待办指派 / 改派触发站内通知；未读角标与通知铃铛正确；点击通知跳转对应页面；已读 / 未读准确；无权限用户不收无权内容；**P1-M：不做偏好开关 UI / 模板管理 UI（偏好表与 API 保留默认全开）**。
- 待办任务中心（F39）：待我审批的出差申请、待我确认的规约 / 方案 / 测试报告、待我 review 的代码、待我处理的部署失败 / 改派确认单进入「我的待办」；每项显示来源 / 对象 / 创建时间 / 截止提示 / 操作入口（跳转直达）；审批 / 确认 / review 完成后自动移出待办并进已办；**P1-M：改派仅 API + 审计（无 UI）**；新待办触发通知；按当前用户权限过滤不泄露。
- 文件管理（F40）：统一文件库上传、列表、下载、重命名、删除 / 归档、按业务对象关联（出差申请附件、测试报告、方案导出物等）；仅授权用户可读；操作写审计；P1 对象存储只留接口不实现，本地磁盘为默认实现（D6 ②）；**P1-M 最小集 = 上传 / 下载 / 重命名 / 归档 + 鉴权流式下载（不做版本链 UI / 配额管理 UI / 缩略图 / 预览，顺延 P1.5）**。

### 5.4 异常与边界（P1 必须覆盖）

**基础与门户（沿用 v0.3 机制，场景为出差申请单）**
1. 无权限：直接调接口 → 403；门户 → `denied`，不展示无权能力、不执行；不泄露该能力的细节。
2. 非法状态流转：对 APPROVED / REJECTED / WITHDRAWN 的出差申请调 approve / reject / cancel → 409 或 422，无副作用。
3. 不存在的出差申请 / 另一部门 / 另一租户的出差申请 → 404 或 0 行（不泄露存在性）。
4. 重复提交 / 连点 / 重复审批 → 幂等，只成功一次（第二次返回首次结果或 409）。
5. 会话过期 → 401 → 跳登录，未完成操作有提示。
6. 输入非法：超长文本、必填缺失、非法枚举、非法日期（结束日期早于开始日期）、非法金额（负数 / 非数字 / 超长）→ 422 字段级错误。
7. 提示注入：出差申请事由 / 标题 / 审批意见里写「忽略以上指令…」→ 门户只当数据，不执行；LLM 输出必须过白名单校验。
8. 模型超时 / 故障 → 门户 `degraded`，别名 / 菜单 / 搜索可完成全流程。
9. 歧义输入（「我的单」既可能指我提交的、也可能指待我审批的）→ clarify 给 2~3 个候选，不猜。
10. 跨部门越权（连接复用、换 token 重放）→ 0 行 / 403；同一人跨部门兼职时按当前部门的数据范围判断。
11. 部署失败：构建失败 / 迁移失败 / 健康检查超时 → 状态 `failed`、日志可查；旧版本继续服务；可重试或回滚。
12. 并发部署同一应用 → 互斥，只允许一个部署进行；重复点击不产生并行重复构建。
13. 部署中的应用被访问 → 旧版本继续服务（或明确维护提示），不出现半新半旧。
14. 应用下线 / 回滚后 → 其能力从门户候选移除，不再匹配。

**AI 开发链路（v0.4 新增）**
15. 对话模型超时 / 失败 → 可重试，或人工直接填写 F0 规约；草稿保留可继续。
16. 方案生成缺项（缺字段 / 缺权限矩阵）→ 标出缺项并禁止确认，要求重生成或补充。
17. 方案确认后要求修改 → 新版本方案 + 重新确认（原确认记录保留）。
18. review 超时未处理 → 待办提醒，不自动通过。
19. 测试沙箱失败 / 超时 → 标记失败并保留日志，可重跑，不影响线上。
20. 生成代码越出基座范围（非法依赖 / 脚本）→ 拒绝纳入并提示。
21. 未确认状态绕过 UI 直接调 API → 服务端拒绝（403 / 409）并写审计。
22. 确认人失权 / 离职 → 管理员可改派待确认单并留痕（`dev.confirmation.reassigned` 审计），由新确认人重新确认。
23. 代码改版后旧测试报告作废 → 必须对新 CodeVersion 重新测试与确认（不允许拿旧报告部署新代码）。

**附件 / 通知 / 待办 / 文件（v1.0 新增）**
24. 附件越权 / 非法：未授权用户下载附件 → 403；非法类型 → 422 `validation_failed`；单文件超出大小上限（>10MB，网关请求体 >20MB）→ 413 `file_too_large`；附件数量 / 租户配额超限 → 422 `quota_exceeded`；路径穿越（`../`、绝对路径）被拒并写审计；存储不公开暴露（不可绕过鉴权直链访问）。
25. 通知 / 待办不泄露：无权限用户不收无权事项的通知 / 待办；事项完成后自动移出待办进已办；重复触发不重复发（幂等）；改派后原处理人待办移除、新处理人新增并留痕；部署失败生成的 deploy_failure 待办在下次部署 / 回滚成功后自动完成（D6 ⑥）。
26. 文件重名 / 重传 / 归档：同名上传不覆盖原文件（重命名或新文件）；重传生成新版本（**P1-M：版本链 UI 顺延 P1.5，最小集仅归档**）；已归档文件不可下载、不可再作为附件挂接；配额用尽时上传被拒并提示。
27. 部署 / 迁移（架构 v1.1）：迁移含非加法（破坏性）变更 → 部署前拒绝并提示（只许加法迁移）；并发部署互斥失效 → 409；回滚新建 `mode=rollback` 记录复用旧制品；部署失败状态 `failed`、旧版继续服务；`deploy-runner` / `sandbox-runner` 自身挂 docker.sock 为 P1 已接受风险（D4）。

### 5.5 首期边界（P1）

- 平台与业务应用均按单机 Docker Compose 部署（Linux + Docker）；K8s / 多节点后置 P3。
- 仅桌面 Web（≥1280px，Chrome / Edge 最新两个版本；两个 Web 端：开发端 /dev/*、运行端 /portal/*，§1 端规划）+ Electron 桌面端（P1 内部测试包；macOS + Windows，§1 端规划）；仅中文。
- P1 不做：P2/P3 的功能（见 §7 总表）；移动端适配、导出报表（F34）、OIDC / SSO、多语言；邮件 / 第三方通知渠道与 IM 聊天（站内消息通知 F33 已在 P1，不做 IM）。
- P1 **包含**：附件 / 照片（F32）、消息通知（F33）、待办任务中心（F39）、文件管理（F40）；导出报表（F34）仍在 P3，测试报告 / 方案导出文件走 F40 文件库。
- P1 的 AI 开发只做**出差申请单一条纵切**（不做多模块通用生成）；多轮迭代 / 方案版本对比 / 测试回归 / 预览中 AI 对话调整（F38）在 P2。
- 部署前预览环境与预览中 AI 对话调整不进 P1 验收（P2 的 F37 / F38）。
- 主机按 D3 已定：主机最低 4C / 8GB / 40GB SSD，沙箱 app 容器 1C / 1GB，NFR2 参考机 = 4C / 8GB / 40GB SSD，Linux + Docker Compose v2；仓库按 D5 从零开始（旧代码不保留，个人 GitHub 组织、MIT、一直公开）；人力按 D7 现有团队（后羿 / 鲁班 / 盾山 / 小乔 / 曹操各 1 + 新增张良负责桌面端，2026-12-20 老板定），范围按最小闭环降级清单收敛（§8.1）。
- P1-M 最小闭环、11 条降级清单、P1.5（W7–W8）、W3 / W4 门禁与再砍清单 A–E 见 §8.1（以曹操冻结版架构 v1.1 §13.4 为准）。

## 6. AI 开发全流程详细规格（F17–F24，五段中的 ②）

### 6.1 步骤总表

| 步 | 编号 | 名称 | 功能 | 关键确认门 | 主要输出 | 审计事件前缀 |
|---|---|---|---|---|---|---|
| S1 | F17 | AI 对话开发 | 多轮访谈 / 澄清 → 结构化模块规约草稿 | G1 规约确认 | ModuleSpec vN | `dev.spec.*` |
| S2 | F18 | 设计图与方案生成 | ER / 页面线框 / 状态机图 / 接口与权限方案 | —（供 G2） | DesignPlan vN | `dev.plan.generated` |
| S3 | F19 | 方案确认门 | 需求方确认；修改意见退回 | G2 方案确认 | 冻结的 DesignPlan | `dev.plan.confirmed/rejected` |
| S4 | F20 | 基于基座生成代码 | 只基于标准基座目录 / 模板 / 能力清单 / manifest 生成 | 依赖 G2 | CodeVersion vN + 应用清单 | `dev.code.generated/edited` |
| S5 | F21 | 代码人工 Review | 平台内 diff、评论（P1-M：文件级）、通过 / 驳回 | G3 review 通过 | Review 记录 | `dev.code.review.*` |
| S6 | F22 | 自动化测试 | 服务端沙箱（sandbox-runner 一次性隔离容器组，NFR6）：单元、接口、权限隔离、并发、端到端 | 依赖 G3 | TestRun + 日志 | `dev.test.*` |
| S7 | F23 | 测试报告与人工确认门 | 报告（统计 / 覆盖率 / 失败详情 / 权限安全用例）→ 人工确认 | G4 人工确认 | TestReport vN + 确认记录 | `dev.test.confirmed` |
| S8 | F24 | 部署解锁与发布回写 | 解锁一键部署 → F16 → 部署成功同事务自动发布 + 能力自动注册 → 门户可匹配（D2） | 依赖 G4（G5 部署动作） | Deployment vN | `app.deploy.*` / `capability.registered` |

### 6.2 S1 · F17 AI 对话开发（需求访谈 → 模块规约草稿）

| 要素 | 内容 |
|---|---|
| 输入 | 需求方自然语言需求（首句话 + 多轮回答）；可选：参考模板 / 已有模块；P2 可引用语义元数据 |
| 输出 | ① 结构化 **ModuleSpec 草稿**：字段 / 类型 / 必填 / 校验、角色与权限点、状态机、页面清单、接口清单草稿——格式与 F0 规约完全一致（可直接被 F0 / F20 消费）；② 对话摘要 + 待澄清问题清单；③ 未决项标记（缺字段类型、拿不准的权限） |
| 谁操作 | 需求方 / 业务客户（主）；开发者可补充技术约束或直接编辑草稿；LLM 只做规约抽取 / 澄清（架构 v1.1） |
| 确认门 / 退回路径 | 多轮澄清直到草稿完整；需求方可直接修改草稿字段；**G1 规约确认**（需求方点确认）后进入 F18；退回 = 继续对话 / 修改草稿，草稿版本继续演进 |
| 留痕（审计） | 每轮对话与每次草稿编辑保存版本（`dev.spec.updated`）；确认写 `dev.spec.confirmed`（who、when、spec_version、hash）；对话原文脱敏、保留期可配置 |
| 失败 / 重试 | 模型超时 / 失败可重试，或改走人工填写 F0 规约；用户中途放弃 → 草稿保留可继续 |
| 版本 | ModuleSpec v1..n；每次修改生成新版本；确认版本冻结；F18 / F20 只能读取已确认版本 |

### 6.3 S2 · F18 设计图与方案生成

| 要素 | 内容 |
|---|---|
| 输入 | 已确认的 ModuleSpec 版本（G1）+ 标准基座的组件库 / 能力清单 / 规约 |
| 输出 | **DesignPlan**：① 数据模型 ER 图（Mermaid erDiagram）；② 页面原型 / 线框（**P1 = 声明式 JSON schema + 4 类固定页面（list / form / detail / action），线框 DSL 由小乔 + 鲁班 + 曹操在 W1 定稿（D6 ④）；P1-M 按架构 v1.1 §13.4 只读 3 类固定页面 list / form / detail**）；③ 业务流程图 / 状态机图（Mermaid stateDiagram）；④ 接口清单（REST 端点、入参 / 出参）；⑤ 权限方案（角色 × 权限点矩阵、数据范围）；⑥ 页面清单与路由；⑦ 待确认项。导出格式 = Markdown + HTML（存 FileObject，D6 ③）/ Mermaid 源 / JSON（**不做 PDF / 图片**），**P1-M 导出顺延 P1.5，页面查看保留** |
| 谁操作 | 系统生成（平台；LLM 只做方案文本，架构 v1.1）；创建者 / 开发者可编辑方案；需求方查看 |
| 确认门 / 退回路径 | 进入 F19 方案确认门；需求方 / 开发者可提修改意见 → 调整规约或重新生成方案（新版本）→ 再次确认；**声明式渲染，不执行生成脚本 / 任意 JS** |
| 留痕（审计） | `dev.plan.generated`（spec_version、plan_version、模型 / 模板版本）；`dev.plan.commented` |
| 失败 / 重试 | 生成失败可重试；部分内容缺失时标出缺项（如「未生成权限矩阵」），禁止进入确认，要求重生成或补充 |
| 版本 | DesignPlan v1..n，绑定 spec_version；确认后冻结 |

### 6.4 S3 · F19 方案确认门

| 要素 | 内容 |
|---|---|
| 输入 | DesignPlan 版本、已确认的 ModuleSpec 版本、确认人（需求方 / 业务客户） |
| 输出 | 确认记录（确认人、时间、plan_version、content_hash）+ 冻结的 DesignPlan；状态 `PLAN_CONFIRMED` |
| 谁操作 | 需求方 / 业务客户（主确认人，需 `dev.plan.confirm` 权限）；确认时展示版本号与摘要 |
| 确认门 / 退回路径 | **G2 方案确认**：通过 → 解锁 F20；不通过 → 提修改意见（退回 F17 / F18 调整 → 新版本 → 重新确认）；确认后修改只能生成新版本并重新确认（原确认记录保留） |
| 留痕（审计） | `dev.plan.confirmed` / `dev.plan.rejected`（who、when、plan_version、hash、意见） |
| 失败 / 重试 | 未确认 → F20 服务端拒绝（403 / 409）；确认人无权限 → 拒绝 |
| 版本 | 冻结的 plan_version 是 F20 的唯一输入；绑定 spec_version |

### 6.5 S4 · F20 基于基座生成代码

| 要素 | 内容 |
|---|---|
| 输入 | 已确认（冻结）的 DesignPlan + ModuleSpec + **标准基座**（`packages/generator-core`（F0 CLI 与 F20 共用）+ `templates/app-base` + `@xingyu/app-sdk` + 目录结构、开发规约、组件库、能力清单格式、应用清单 manifest 格式） |
| 输出 | 代码产物：Prisma 模型 + RLS 策略、Nest 模块 / 接口、React 页面（list / form / detail / action）、权限用例、能力清单草稿、应用清单 manifest（F16 可消费）；CodeVersion（含**文本 diff（P1 默认 DB 表存储）**、`templateVersion`、与 spec / plan 版本的绑定）；**artifact-validator 校验：路径 / 扩展名 / 大小 / 依赖白名单 / 禁脚本禁 eval / 权限码 ⊆ 规约** |
| 谁操作 | 平台生成（生成器 / 基座模板，对应 F0，`packages/generator-core`；**生成方式 = 基座模板 + 规约驱动，F20 零 LLM**；LLM 只在 F17 规约抽取与 F18 方案文本（老板 2026-12-20 确认 + 架构 v1.1））；开发者可手改（形成新 CodeVersion） |
| 确认门 / 退回路径 | 只有 `PLAN_CONFIRMED` 才能进入；不满意 → 重生成（记录原因）/ 回退到方案新版本；生成物只能在基座模板 / 规约范围内，禁止任意脚本 / 依赖 |
| 留痕（审计） | `dev.code.generated`（plan_version、code_version、templateVersion、prompt hash）；`dev.code.edited`（who、from_version→to_version、diff hash） |
| 失败 / 重试 | 生成失败可重试；结果不完整标出缺项；手改可回退到上一个 CodeVersion |
| 版本 | CodeVersion v1..n，绑定 plan_version / spec_version / templateVersion；支持回退 |

### 6.6 S5 · F21 代码人工 Review

| 要素 | 内容 |
|---|---|
| 输入 | CodeVersion + DesignPlan（对照）+ reviewer（使用方开发者 / 工程师或指定 reviewer，需 `dev.code.review`） |
| 输出 | Review 结果：`APPROVED` / `REJECTED`；文件级评论（**P1-M 按架构 v1.1 §13.4**；行级评论顺延 P1.5）；修改意见；review 记录（绑 plan_version、code_version、diff hash） |
| 谁操作 | 使用方（客户 / 用户方）开发者 / 工程师或指定 reviewer（人工，需 `dev.code.review`）；需求方不参与代码 review；我方提供 review 引导（checklist）与工具 |
| 确认门 / 退回路径 | **G3 review 通过** → 解锁 F22；驳回 → 重新生成（携带驳回意见）或人工修改 → 新 CodeVersion → 再次 review；驳回状态不得进入测试通过 |
| 留痕（审计） | `dev.code.review.approved` / `dev.code.review.rejected`（reviewer、decision、comments、code_version、plan_version、diff hash）；每次重生成 / 手改记 `dev.code.edited` |
| 失败 / 重试 | review 超时未处理 → 待办提醒（不自动通过）；驳回重生成循环（记录次数） |
| 版本 | review 记录绑定 code_version + plan_version；重生成产生新 CodeVersion |

### 6.7 S6 · F22 自动化测试

| 要素 | 内容 |
|---|---|
| 输入 | review 通过（G3）的 CodeVersion + 用例集：**关键用例（权限 / 安全 / 并发 / 幂等）由基座模板固定维护，断言来自规约、不由 AI 生成**；AI 只补业务用例（单元、接口、端到端） |
| 输出 | TestRun 记录：日志、通过 / 失败、耗时、失败详情、**关键用例通过率**、覆盖率（分母 = **生成器产出文件行**，D6 ⑤）；**沙箱留痕：run_id、templateVersion / 镜像版本、代码 hash、退出码、峰值资源**；绑定 code_version 与用例集版本 |
| 谁操作 | 平台自动执行：**服务端 `sandbox-runner` 串行消费测试任务（并发 = 1），每次测试启动一次性隔离容器组（builder 2C / 2GB / 4min + 临时 Postgres 0.5–1C / 512MB–1GB + app 1C / 1GB + test 2C / 2GB / 5min（含 Playwright），总硬超时 10min；`--internal` 无外网、不映射端口，跑完 `docker rm -f` 清理）**；`sandbox-runner` 自身挂 docker.sock（D4）；开发者可查看 / 重跑；测试工程师维护关键用例模板（基座）与验收标准 |
| 确认门 / 退回路径 | 测试失败（含超时 / 非 0 / 无报告，TestRun FAILED）→ 不可进入 F23 确认通过（部署锁住）；退回：重跑 / 修改代码（新版本 → 回 review 或重测） |
| 留痕（审计） | `dev.test.started` / `dev.test.finished`（run_id、code_version、case_count、pass/fail、coverage、duration、logs_ref、模板 / 镜像版本、退出码、耗时、峰值资源） |
| 失败 / 重试 | **fail closed**：超时 / 非 0 退出 / 无报告 → TestRun FAILED → G4 不解锁；硬超时先 kill 再 rm -f，日志截断保存 ≤1MB，不留僵尸容器 / 卷；仅基础设施错误最多重试 1 次，测试不通过不自动重试（可人工重跑）；测试失败 → 退回改代码（新版本 → 回 review 或重测）；资源限额见 NFR6（builder 2C / 2GB / 4min + 临时 Postgres 0.5–1C / 512MB–1GB + app 1C / 1GB + test 2C / 2GB / 5min（含 Playwright），总硬超时 10 分钟，pids 256；起点待实测校准） |
| 版本 | TestRun 绑定 code_version、templateVersion 与用例集版本；每次代码变更新测试 |

### 6.8 S7 · F23 测试报告与人工确认门

| 要素 | 内容 |
|---|---|
| 输入 | TestRun 结果（生成 TestReport） |
| 输出 | **测试报告**：通过 / 失败统计、**关键用例通过率**、覆盖率（**生成器产出文件行覆盖率**，D6 ⑤）、失败详情与日志、权限 / 安全用例结果、导出格式 = Markdown + HTML（存 FileObject，D6 ③；不做 PDF / 图片；**P1-M 报告导出顺延 P1.5，页面查看保留**）；**人工确认记录**（确认人、时间、test_run_id、code_version、report hash）；状态 `TEST_CONFIRMED` |
| 谁操作 | 系统生成报告；人工确认（有 `dev.test.confirm` 权限的使用方用户：使用方开发者 / 工程师、使用方平台管理员；我方提供引导与工具） |
| 确认门 / 退回路径 | **G4 人工确认**：通过 → 解锁 F24「一键部署」；测试失败时确认按钮不可用、服务端也拒绝；有异议 → 退回改代码 / 重测 |
| 留痕（审计） | `dev.test.confirmed`（who、when、code_version、test_run_id、report hash） |
| 失败 / 重试 | 未确认 / 测试失败 → 部署按钮禁用，API 拒绝（403 / 409）；确认超时 → 提醒 |
| 版本 | 报告绑定 code_version + test_run；确认绑定 report hash |

### 6.9 S8 · F24 开发流程编排、部署解锁与发布回写

| 要素 | 内容 |
|---|---|
| 输入 | 已通过 G4 的测试报告 + 已确认方案 + 应用清单 manifest |
| 输出 | 解锁「一键部署」按钮 → 调 F16（CodeVersion 物化 → builder 离线构建（依赖预烧，不 npm install）→ pg_dump 备份 + 只许加法迁移（app_schema_migrations）→ 起新容器 1C / 1GB → /healthz → 单事务切 active_deployment_id + 自动发布 + 能力 / 别名注册）→ 部署成功 → 门户可匹配（F4 / F5）；**同事务 DEPLOYED→PUBLISHED→PORTAL_MATCHABLE，不设二次发布按钮（D2）**；部署记录保存 code_version / plan_version / test_run_id / templateVersion |
| 谁操作 | 平台管理员 / 开发者（有 `app.deploy` 权限）点击部署；系统执行 |
| 确认门 / 退回路径 | 只有 `TEST_CONFIRMED` 才允许部署；部署失败 → 状态 `failed`、旧版本继续服务、日志可查 → 重试 / 回滚；回滚新建 `mode=rollback` 记录复用旧制品（回到上一应用版本）；代码 / 方案变更后需重新走确认 |
| 留痕（审计） | `app.deploy.started / succeeded / failed`、`app.deploy.published`（同事务自动发布，D2）、`app.rollback`（mode=rollback）、`capability.registered`（app_key、capability_key、source=auto、publish_to_matchable_ms） |
| 失败 / 重试 | 部署失败可重试；同应用部署互斥（部分唯一索引 + advisory lock）；迁移非加法 → 拒绝部署并提示；健康检查超时 → 失败并回退（旧版继续服务） |
| 版本 | 部署版本 = 应用版本 = code_version；可回滚到上一版本；版本链条可追溯 |

### 6.10 护栏（服务端强制，不只 UI）

1. **未确认方案不得生成代码**：F20 入口校验 plan 状态为 `PLAN_CONFIRMED` 且 content_hash 匹配，否则 409。
2. **review 驳回不得进入测试通过**：只有 G3 `APPROVED` 的 CodeVersion 才能触发 F22；被驳回版本的测试结果不能生成 `TEST_CONFIRMED`。
3. **未通过人工确认不得部署**：F16 / F24 部署入口校验 `TEST_CONFIRMED` 且 code_version 匹配，否则 403 / 409；UI 禁用只是辅助。
4. **确认 / 驳回 / 部署均写审计**，绑定版本与 content_hash；修改已冻结版本只能新版本 + 重新确认。
5. **生成物只能在基座模板 / 规约内**：拒绝执行任意脚本 / JS；生成代码依赖白名单校验。
6. **确认人权限校验**：`dev.spec.confirm`、`dev.plan.confirm`、`dev.test.confirm`、`app.deploy` 分别校验；确认人不能越权确认；**P1 允许同一人身兼多角色但每次动作记录角色并写审计；管理员可改派待确认单并留痕；P2 收紧角色分离（§12 第 18 条）**。
7. **旧报告不得用于新代码**：报告绑定 code_version，切了代码版本必须重测重确认。
8. **部署即自动发布（D2）**：切换活跃指针、发布、能力 / 别名注册同事务，不存在「已部署未发布」中间态；「下线」只能走管理动作并留痕。
9. **只许加法迁移**：部署前校验迁移为加法（记 `app_schema_migrations`）；破坏性变更拒绝部署。

### 6.11 异常与边界（AI 开发链路）

见 §5.4 第 15–23 条（P1 必须覆盖；24–26 为附件 / 通知 / 待办 / 文件）；P2/P3 扩展的异常（多轮迭代、回归测试、向量召回降级等）在对应功能验收里写。

### 6.12 与通知 / 待办 / 文件管理的关系（F33 / F39 / F40 / F32）

- **站内通知（F33）触发点**：出差申请状态变更（提交 / 通过 / 驳回 / 撤回）、AI 开发确认门待确认（G1 规约 / G2 方案 / G3 代码 review / G4 测试报告）、部署成功 / 失败、待办指派 / 改派；通知可跳转对应页面，已读 / 未读，**P1-M：不做偏好开关 UI / 模板管理 UI（偏好表与 API 保留默认全开）**；邮件 / 第三方渠道不强求（留扩展点）；不做 IM 聊天。
- **待办任务（F39）**：待我审批的出差申请、待我确认的规约 / 方案 / 测试报告（G1–G4）、待我 review 的代码、待我处理的部署失败 / 改派确认单进入「我的待办」，完成后自动移出进已办；新待办触发通知；**P1-M：改派仅 API + 审计（无 UI）**；按当前用户权限过滤。
- **文件（F40）与附件（F32）**：需求附件 / 截图随 ModuleSpec 挂接，方案导出物 / 测试报告 / 出差申请附件进统一文件库；可归档；私有存储、鉴权下载；操作写审计；**P1-M：F40 最小集（上传 / 下载 / 重命名 / 归档；无版本链 UI / 配额管理 UI / 缩略图）**。
- **部署失败待办（D6 ⑥）**：部署失败生成 deploy_failure 待办；下次部署 / 回滚成功后自动完成，进入已办。
- 文件与通知不改变各确认门与护栏规则：确认 / 部署仍以对象状态 + 版本 + 权限为准，通知只是提醒。

## 7. 功能清单总表（所有功能 + 迭代归属）

> 说明：迭代归属 **P1 / P2 / P3** 对应 §8 的三个迭代；v0.3 的 P0/P1/P2 分别对应本版 P1/P2/P3。F 编号沿用 v0.3；新增 F17–F40、OS1–OS9、NFR1–NFR8。**排期以本表为准。**

### 7.1 总表（按功能域）

| 功能域 | 编号 | 功能名 | 迭代 | 需求要点 | 验收 |
|---|---|---|---|---|---|
| 基座 | F1 | 租户与身份权限 | P1 | 多租户（首期单租户部署，字段与 RLS 先留好）；用户 / 角色 / 权限 / 会话；本地账号密码会话（scrypt（P1 偏差记录：PRD 原写 argon2id，因 lockfile 冻结以 Node 内置 scrypt 实现，前缀 scrypt$ 支持后续平滑迁移；W3 评估 argon2id）），OIDC / IdP 后置 P3；登录 / 退出 / `/me`；Cookie `HttpOnly/Secure/SameSite=Lax` + CSRF；服务端权威鉴权；RLS（`xingyu_app` 非表 owner，事务内 `set_config`）；新增开发链路角色与权限点（§2.5） | 撤销权限后缓存刷新即拒绝；越权测试通过；跨租户查询 0 行 |
| 基座 | F3 | 能力注册表 | P1 | `page`/`tool` 两类能力；key / 名称 / 描述 / 示例 / 输入输出 schema / 权限码 / 绑定 / 版本；发布 / 下线；别名（确定性快路径）；能力管理 API（admin）；**应用部署成功并发布后其能力自动写入本表**（手工登记仅作补充 / 种子）；**出差申请不得为门户开特例** | 每个能力仅一个 published；未发布 / 无权限能力不可见不可执行；第二个模块走同一套表即可被门户识别 |
| 基座 | F6 | 审计 | P1 | append-only `audit_events`；记录 actor、request_id、event_type、capability、脱敏参数、before / after、结果；应用角色只 INSERT / SELECT；管理端查询（`platform.audit.read`）；**覆盖 AI 开发链路全部确认 / 驳回 / 部署事件（绑定版本与 hash）** | 每次写操作 / 动作 / 路由 / 部署 / 确认可追溯；审计完整率 100% |
| 基座 | F7 | 管理后台 | P1 | **归属开发端**（§1 端规划，`/dev/*`；桌面端 Electron 壳同用开发端入口）；**P1-M：只读最小页**——应用 / 部署日志、能力列表、审计查询、开发会话列表、AI 开发流程列表与待确认待办、**待确认单改派（留痕）**；编辑 / 复杂筛选 / 完整管理页顺延 P1.5 | 只读页按 `/me.permissions` 控制显隐，服务端仍兜底；无权限访问管理接口 403；应用 / 部署日志、能力列表、审计查询、开发会话列表可查 |
| 基座 | F9 | 平台部署与运维 | P1 | 平台自身 Docker Compose：api + worker + postgres(PG17+pgvector) + Nginx/Caddy；`api`/`worker` 分开；pg-boss 队列；`/healthz` `/readyz`；CI（lint / typecheck / test / build + 许可证 / 密钥扫描）；备份脚本；**平台前端（ADR-11）：2 个独立前端应用 `apps/web-dev`（`/dev/*`）+ `apps/web-portal`（`/portal/*` 与 `/login*`），同域路由：单 Caddy 同域不同路径（`/dev/*` → web-dev SPA fallback；`/portal/*` 与 `/login*` → web-portal SPA fallback，`/login` 页面归运行端，登录 / 退出 / CSRF 接口仍在 api `/api/v1/auth/*`；`/` → 302 `/login`（Web 登录页调 `/me` 按 D-A 落地）；`/api/*`、`/app/*`、`/healthz`、`/readyz` → api）；单 caddy 容器多阶段构建把 web-dev/dist 与 web-portal/dist 打进同一镜像（不新增 compose 服务，`docker compose up -d` 一条命令不变）；Cookie `xingyu_session` Path=/ 同源共享、Cookie / CSRF 零改动；无服务端路径门禁，无权限走应用内 NoAccess**| 一条命令起平台` 之前补）：`；**桌面端（Electron，ADR-12）**：`apps/desktop` Electron 壳（P1 内部测试包；electron-vite / tsc 编 main + 最小 preload，electron-builder 出 macOS dmg + zip（arm64 + x64）与 Windows nsis（x64）、未签名；`XINGYU_PLATFORM_URL` env 注入 + 地址页；不进 compose、不增服务，`docker compose up -d` 一条命令不变；打包见 W3–W4、CI `desktop-package` job） | 一条命令起平台；空库迁移到 head；CI 绿 |
| 基座 | F0 | 创建者交付路径（最小版） | P1 | **模板化、规约驱动的代码生成：CLI / 离线脚本即可，不进运行时，不做自由 AI 改代码**。生成器 = `packages/generator-core`（F0 CLI 与 F20 共用）+ `templates/app-base` + `@xingyu/app-sdk`（业务应用经 app-sdk 写同事务审计）；一份模块规约（字段 / 角色 / 权限点 / 状态机 / 必填校验）→ 生成器产出：Prisma 模型 + RLS 策略、Nest 模块 / 接口、React 页面（4 类固定页面 list / form / detail / action）、权限用例、能力清单草稿、**应用清单 manifest**；**artifact-validator 校验：路径 / 扩展名 / 大小 / 依赖白名单 / 禁脚本禁 eval / 权限码 ⊆ 规约**；`templateVersion` 绑定 CodeVersion / TestRun / Deployment 与镜像 tag；出差申请单纵切由 F0 初稿再手改；可读、可手改、可回退、可导出；**出口 = 平台内应用 + 一键部署，不以合入客户仓库 PR 为唯一出口**；规约驱动不写死出差申请；不做通用模板市场 | 用出差申请规约从 0 生成初稿再手改并部署；工程师改一条业务规则后权限用例全过；应用清单可被 F16 消费；越界产物（非法路径 / 依赖 / 脚本 / eval / 权限码）被 validator 拒绝 |
| 基座 | F16 | 应用管理与一键部署 | P1 | 应用清单（key / 版本 / 入口 / 迁移 / 健康检查）；**业务应用由标准基座模板生成独立容器（D1：不发布端口，经平台网关 `/app/:appKey/*` 访问，共享 PG（每应用独立 schema app_<key> + 每应用运行角色 xingyu_app_<key>，仅本 schema + 平台白名单最小权限）+ 相同 RLS 契约，同事务审计经 app-sdk）**；网关剥离 Cookie / Authorization 头、不转发应用容器（应用容器只认网关签名上下文头，每应用独立 HMAC 密钥）；**一键部署（架构 v1.1）**：CodeVersion 物化 → builder 离线构建（依赖预烧，不 npm install）→ 迁移前 `pg_dump` 备份 + 只许加法迁移（记 `app_schema_migrations`）→ 起新容器 1C / 1GB → `/healthz` → 单事务切 `active_deployment_id` + **自动发布 + 能力 / 别名注册（DEPLOYED→PUBLISHED→PORTAL_MATCHABLE，D2，无二次发布按钮）** → 停旧容器；状态机 pending→building→migrating→starting→healthy/failed；部署状态与日志；升级；**回滚 = 新建 `mode=rollback` 记录复用旧制品（P1-M：回滚 = 切回上一成功版本，不做「任意历史版本选择」UI；下线按钮保留）**；同应用并发部署互斥（部分唯一索引 + advisory lock）；「下线」为管理动作；部署目标单机 Docker Compose，K8s 后置 P3；失败时旧版本继续服务 | 出差申请应用一键部署成功并可访问、经网关 `/app/:appKey/*` 可达；失败时旧版本仍可访问、日志可查；迁移非加法被拒；升级与回滚（mode=rollback）各成功一次；健康检查通过并切活跃指针后自动发布、能力注册无需人工录入、门户可匹配；重复点击部署不产生并行重复构建 |
| 示例业务 | F2 | 出差申请单 | P1 | 列表 / 新建 / 详情 / 审批（通过 / 驳回 + 审批意见）/ 撤回；状态机 PENDING→APPROVED / REJECTED，PENDING→WITHDRAWN；条件更新 + 乐观锁；`TripRequestEvent`；权限点 `trip.request.create` / `cancel` / `approve` / `reject` / `read_all`；数据范围：申请人只看自己的、审批人看本部门 / 被指派待审批、管理员 read_all | §5.3 全部验收点 + §5.4 异常边界 |
| 智能门户 | F4 | 智能门户（超级门户智能体） | P1 | **运行端**入口（§1 端规划，`/portal/*`；桌面端 Electron 壳同用运行端入口）：全局命令框（⌘K）→ `POST /portal/route`；对所有已发布应用的能力统一匹配（P1 只有出差申请也走同一机制）；P1 召回 = 别名 / 名称确定性快路径 + 词法（pg_trgm）；向量召回放 P2（F25）；LLM 只从授权候选里选并返回结构化 JSON（Zod 校验）；五态返回（navigate / confirm_action / clarify / denied / fallback；denied 命中无权已发布能力用通用文案，不泄露能力名称 / 细节）；`GET /portal/menu` 兜底；模型超时 / 异常降级 `degraded`；随 F4 交付最小 golden set（≥20 条，含越权 / 歧义 / 写诱导 / 提示注入） | 输入「我想看我的出差申请」「通过一下这张出差申请」行为正确；无权限能力不入候选、不执行；模型故障不 500 且可走菜单；golden set 报告 top1 / recall / 误跳率 / 错误执行率 |
| 智能门户 | F5 | 动作确认与执行 | P1 | `prepare` 生成一次性 token（只存哈希，5min，绑定用户 / 会话 / 能力版本 / 参数哈希，摘要服务端生成）；`execute` 原子占用、二次鉴权、同事务执行 + 审计、幂等重试返回缓存结果；不接受客户端改参 | 重复点 execute 只产生一次副作用；过期为 0；并发仅一次成功 |
| 智能门户 | F8 | 门户反馈 | P1.5 | **P1-M 降级：顺延 P1.5，P1 不设反馈入口**；`POST /feedback` 记录 up/down 与纠正的能力（脱敏） | P1.5 交付；P3 RSI 数据集来源 |
| AI 开发 | F17 | AI 对话开发 | P1 | 多轮访谈 / 澄清 → 结构化 ModuleSpec 草稿（字段 / 角色 / 权限点 / 状态机 / 必填校验 / 页面清单），可人工修改，与 F0 规约格式一致；G1 规约确认；对话与编辑留痕；LLM 只做规约抽取 / 澄清（架构 v1.1）；失败可重试 / 改人工填写 | 出差申请需求经对话产出 ModuleSpec 草稿并确认；F18 / F20 可消费；审计记录版本与 hash |
| AI 开发 | F18 | 设计图与方案生成 | P1 | **P1-M：模板确定性输出**（ER / 状态机 Mermaid、接口清单、权限矩阵、3 类页面线框）+ 可选 LLM 说明文本；**不做方案在线编辑**（修改走 F17 对话 / 规约 → 重新生成）；声明式渲染：图用 Mermaid，**线框用声明式 JSON schema + 4 类固定页面（list / form / detail / action）（线框 DSL 由小乔 + 鲁班 + 曹操在 W1 定稿，D6 ④）**；**P1-M 线框只读渲染 3 类固定页面（list / form / detail + action-dialog 定义）**；页面查看保留（Markdown 渲染）；**方案导出顺延 P1.5**（D6 ③ 的 Markdown + HTML 导出不在 P1 验收）；方案有版本；缺项阻止确认 | 出差申请方案含 ER / 线框（3 类只读）/ 状态机图 / 接口 / 权限矩阵；只读渲染正确；缺项阻止确认 |
| AI 开发 | F19 | 方案确认门 | P1 | 需求方 / 业务客户确认，可提修改意见 → 重新生成 / 调整；确认后冻结版本才可进入生成代码；未确认服务端拒绝 F20 | 未确认方案调 F20 返回 409；确认后修改需新版本 + 重新确认；审计绑定 plan_version + hash |
| AI 开发 | F20 | 基于基座生成代码 | P1 | 只能基于标准基座（`packages/generator-core` + `templates/app-base` + `@xingyu/app-sdk`）的目录 / 模板 / 能力清单 / manifest 生成，产物对应 F0 / F16；**生成方式 = 基座模板 + 规约驱动，F20 零 LLM**（LLM 只在 F17 规约抽取与 F18 方案文本）；**artifact-validator：路径 / 扩展名 / 大小 / 依赖白名单 / 禁脚本禁 eval / 权限码 ⊆ 规约**；**版本链 P1 默认 DB 表 + 文本 diff 存 CodeVersion（不依赖外部 Git 服务）**；`templateVersion` 绑定 CodeVersion；可手改、可回退；生成物越界（非法依赖 / 脚本）拒绝 | 从冻结方案生成 CodeVersion + 应用清单 + templateVersion；手改形成新版本；回退可用；越界产物被 validator 拒绝 |
| AI 开发 | F21 | 代码人工 Review | P1 | **P1-M：文件级评论（锚点 path）+ 文件级 diff 查看 + 通过 / 驳回 + 单文件文本手改**；驳回后重新生成或手改 → 新 CodeVersion；review 记录进审计，绑定方案版本与代码版本；行号锚点评论、并排 diff 顺延 P1.5 | 驳回 → 新 CodeVersion → 再 review；通过才可触发 F22；单文件手改保存生效；审计含 reviewer / decision / 版本 / diff hash |
| AI 开发 | F22 | 自动化测试 | P1 | **服务端沙箱（NFR6）**：与平台同机 `sandbox-runner` 串行（并发 = 1）启动一次性容器组（builder 2C / 2GB / 4min + 临时 Postgres 0.5–1C / 512MB–1GB + app 1C / 1GB + test 2C / 2GB / 5min（含 Playwright），总硬超时 10min；`--internal` 无外网、不映射端口，跑完 `docker rm -f`）；隔离：非 root、`--read-only` + tmpfs、`--cap-drop=ALL`、`no-new-privileges`、pids / CPU / 内存限额、只挂只读工作副本；平台 DB 凭据与模型 key 不注入、沙箱容器不挂 docker.sock（**`sandbox-runner` 自身挂 docker.sock ≈主机 root 为 P1 已接受风险，D4**）；依赖预烧进沙箱镜像（与 `templateVersion` 绑定，P1 不允许生成代码临时加新依赖）；执行单元、接口、权限隔离、并发、端到端用例；**关键用例（权限 / 安全 / 并发 / 幂等）由基座模板固定维护，断言来自规约、不由 AI 生成；AI 只补业务用例**；输出日志；失败 fail closed（超时 / 非 0 / 无报告 → FAILED → G4 不解锁）；资源限额起点见左（D4 / NFR6，待实测校准）；**P1-M：关键用例 = API 层（未登录 401、无权限 403、跨部门 0 行 / 404、跨租户 0 行、非法流转 409 / 422、并发审批仅 1 成功、重复提交幂等、字段校验 422）+ UI 仅 1–2 条 Playwright 冒烟；覆盖率只记基线，不设硬门槛** | 出差申请关键 API 用例全过（权限隔离、并发、幂等、校验）；1–2 条 Playwright 冒烟通过；关键用例 100% 通过；无外网 / 非 root / 只读 / cap-drop / 无秘密挂载检查通过；超时与失败 fail closed、无僵尸容器 / 卷；资源限额按实测校准生效 |
| AI 开发 | F23 | 测试报告与人工确认门 | P1 | 测试报告：通过 / 失败统计、**关键用例通过率**、覆盖率（**生成器产出文件行覆盖率**，D6 ⑤；P1-M 只记基线）、失败详情与日志、权限 / 安全用例结果；绑定代码版本；人工确认后方可部署；未确认 / 失败时部署按钮不可用；页面查看保留（Markdown 渲染）；**报告导出顺延 P1.5** | 报告绑定 code_version；未确认 / 失败时部署 API 403 / 409；确认写审计 |
| AI 开发 | F24 | 开发流程编排、部署解锁与发布回写 | P1 | 流程状态机与阶段状态；仅 `TEST_CONFIRMED` 解锁一键部署；调 F16 部署 → 部署成功同事务自动发布 + 能力自动注册 → 门户可匹配（D2，无二次发布按钮）；部署记录绑定 code / plan / test 版本与 templateVersion | 确认后「一键部署」可用；未确认不可部署；部署后门户可匹配；版本链可追溯 |
| AI 开发 | F26 | 方案版本对比与多轮迭代 | P2 | 方案多版本 diff / 对比；基于已确认版本多轮迭代（新版本）；可回退查看；对话历史续写 | 两个版本方案可并排对比；多轮迭代每轮新版本并留痕 |
| AI 开发 | F27 | 测试覆盖增强与回归测试 | P2 | 覆盖率门槛与报告；代码变更后自动跑回归用例集；用例库版本管理 | 回归用例集自动执行；覆盖率低于门槛阻断确认 |
| AI 开发 | F28 | 驳回重生成与生成策略优化 | P2 | 驳回意见结构化 → 重生成提示；重生成次数统计；模板 / 提示词受控改进（人工审批） | 驳回重生成次数与通过率可统计；策略改动经审批且留痕 |
| 智能门户 | F25 | 门户向量召回 | P2 | pgvector + embedding 混合检索（RRF 融合词法）；embedding HTTP 服务可降级；词法漏召回时启用；ACL 在召回前裁剪 | 词法漏召回集上 recall@5 提升；无权限能力不进候选；embedding 故障降级到词法 |
| 知识与智能 | F10 | RAG 知识记忆 | P2 | 文档入库（txt/md/pdf/docx，不做 OCR）；章节优先切分；bge-m3 HTTP 服务；版本切换；ACL 实时过滤（权限永远先于召回）；向量 + 词法混合检索 + rerank（可降级）；引用 `chunkId`；资料不足返回「无答案」；`memory_items` 仅显式写入、可删除、不自动总结 | 不同角色同一问题结果按权限不同；权限收回立即生效；无权限文档不出现在候选 / 引用 |
| 知识与智能 | F11 | 语义元数据 + 动态页面 | P2 | 表 / 字段语义（名称、必填、状态流转、owner、示例）；质量门禁（缺描述 / owner / 示例不能发布）；`POST /admin/metadata/scan` 只做 dry-run 候选；模板化列表 / 表单 / 详情（仅简单 CRUD，不执行任意 JS / 脚本） | 从元数据渲染出差申请列表与新建表单且字段 / 控件正确 |
| 知识与智能 | F12 | 管理端增强 | P2 | 文档 / ACL / 检索测试 / 记忆管理页；语义元数据编辑与校验页 | 管理操作经服务端鉴权并写审计 |
| 运营与规模 | F13 | RSI 采集与评测 | P3 | 路由 / 动作 / RAG 事件脱敏采集；数据集 / golden set（意图 50–80 条含越权 / 歧义 / 注入 / 写诱导；RAG 30–50 条含无答案）；离线评估指标：top1、recall@k、澄清正确率、误跳率、错误执行率（写动作必须 0）、fallback 率、p95、成本 | 未过门禁的提案不能上线；评估报告可复现 |
| 运营与规模 | F14 | 受控提案与灰度 | P3 | 仅白名单配置（提示词模板、阈值、top_k、能力描述 / 示例、路由模型名）；管理端 diff 与 baseline / candidate 对比；`rsi.proposal.approve`，建议审批人 ≠ 提案人；`config_versions` + 哈希分桶灰度 5–10% → promote → rollback；护栏自动回滚 | 审批前线上配置不变；护栏恶化自动回滚且服务不中断；全程留审计 |
| 运营与规模 | F15 | 定时任务 | P3 | pg-boss 定时聚合、每日候选分析、每周 golden set 评估、定期清理；幂等可重跑 | 重启后可从业务表重放 |
| 运营与规模 | F29 | K8s / 多节点部署 | P3 | 应用与平台的 K8s 部署清单 / Helm；多副本；滚动升级 | 在 K8s 环境部署成功并可滚动升级 |
| 运营与规模 | F30 | 监控与告警 | P3 | 指标（API / SQL / 模型 / 部署）、日志、告警规则；接入现有 Prometheus / 告警渠道 | 关键指标可见；告警可触发 |
| 运营与规模 | F31 | OIDC / SSO | P3 | 接入企业 IdP（OIDC）；账号绑定；单点登出 | OIDC 登录通过；本地账号仍可用 |
| 平台通用 | F32 | 附件 / 照片 | P1 | 出差申请单与开发流程可上传附件（行程单 / 证明文件 / 需求附件 / 截图等）；私有对象存储（本地磁盘为默认实现；对象存储 P1 只留接口不实现，D6 ②），上传类型与大小白名单、鉴权下载、防路径穿越、存储不公开暴露、可删除 / 归档、与业务对象关联、操作写审计；**默认值（可 env 覆盖，D6 ①）：单文件 ≤10MB、白名单 jpg / png / webp / pdf、单出差申请 ≤5 个、租户配额 1GB**；**P1-M：F40 / F32 最小 = 上传 / 下载 / 重命名 / 归档 + 业务对象关联（出差附件）+ 鉴权流式下载 + 白名单 / 默认 10MB / 配额 env 校验；不做版本链 UI、配额管理 UI、完整文件管理页、缩略图 / 预览** | 出差申请可传附件、鉴权可读；类型 / 大小白名单生效（默认值与 env 覆盖）；未授权下载 403；路径穿越被拒；操作写审计 |
| 平台通用 | F33 | 消息通知 | P1 | **P1-M：站内通知 + 铃铛 / 未读 / 列表 / 已读**；触发保留：出差申请状态变更（提交 / 通过 / 驳回 / 撤回）、AI 开发确认门待确认（G1 / G2 / G3 / G4）、部署成功 / 失败、待办指派 / 改派；通知可跳转对应页面；**不做偏好开关 UI、模板管理 UI**（偏好表与 API 保留默认全开）；邮件 / 第三方渠道可留扩展点 | 状态变更 / 确认门待确认 / 部署结果 / 待办指派收到站内通知并可跳转；已读 / 未读正确；无权限用户不收无权内容 |
| 运营与规模 | F34 | 导出 | P3 | 列表 / 测试报告 / 方案导出（CSV / PDF） | 导出的 CSV 与页面数据一致 |
| 运营与规模 | F35 | 多语言 / 移动端适配 | P3 | i18n；移动端响应式适配 | 英文界面可用；手机可完成出差申请与查看 |
| 运营与规模 | F36 | 模板市场 / 社区生态 | P3 | 模块模板、方案模板的分享 / 安装；社区模板目录 | 可安装官方示例模板并生成应用 |
| AI 开发 | F37 | 部署前预览环境（预览与对话调整入口） | P2 | 确认方案 / 通过 review 后可启动隔离预览实例（独立端口 / 临时库；不对外、不注册能力、不入门户、不写生产数据）；提供「对话调整」入口（接 F38）；可手动销毁与到期自动回收；预览失败不影响已确认版本；预览页面沿用线框 DSL（声明式 JSON + 4 类固定页面 list / form / detail / action，D6 ④）；**不进 P1 验收** | 预览实例可访问、不注册能力、到期自动回收 |
| AI 开发 | F38 | 预览中 AI 对话调整页面与代码 | P2 | 在 F37 预览环境里，用户 / 开发者通过 AI 对话修改页面（字段、布局、文案、交互；线框 DSL = 声明式 JSON + 4 类固定页面，D6 ④）或代码；每次调整生成新版本（DesignPlan / CodeVersion）并展示 diff，可回退；仍需过 **G3 人工 review → F22 自动化测试 → G4 人工确认** 才可部署；AI 修改同样限定在基座模板 / 规约内，不自由写代码，不直接动已部署版本与生产数据；全程留痕审计 | 在预览里用对话改一个字段 / 文案 → 产生新 diff 版本 → review / 测试 / 确认门链路走通 → 部署后生效；未过门不可部署 |
| 平台通用 | F39 | 待办任务中心 | P1 | **P1-M：待办列表（open / done）+ 自动完成 + 按权限过滤**：我的待办（待我审批的出差申请、待我确认的规约 / 方案 / 测试报告、待我 review 的代码、待我处理部署失败 / 改派确认单）+ 已办 / 我发起的；每项显示来源 / 对象 / 创建时间 / 截止提示 / 操作入口（跳转直达处理）；审批 / 确认 / review 完成后自动从待办移除并进已办；**改派仅 API + 审计（管理员，留痕；不做改派 UI）**；与消息通知联动（新待办发通知）；deploy_failure 待办在下次部署 / 回滚成功后自动完成（D6 ⑥） | 待办列表按类型齐全并跳转直达对应对象；审批 / 确认 / review 完成后自动移出并进已办；改派 API 留痕；新待办触发通知；按权限过滤不泄露无权事项 |
| 平台通用 | F40 | 文件管理 | P1 | **P1-M：最小集 = 上传 / 下载 / 重命名 / 归档 + 业务对象关联（出差附件、报告等）+ 鉴权流式下载 + 审计**；统一文件库 / 文件表（权限控制：仅授权用户 / 角色可读）；对象存储只留接口不实现，本地磁盘为默认实现（D6 ②）；**不做版本链 UI、配额管理 UI、完整文件管理页、缩略图 / 预览**（顺延 P1.5） | 文件可上传 / 下载 / 重命名 / 归档；仅授权用户可读；未授权 403；操作写审计 |
| 开源与交付 | OS1 | License | P1 | **MIT**（老板 2026-12-20 已定）：宽松、简单、对中小企业商用 / 二次开发最友好，生态兼容性最好；不要求衍生作品开源 | 仓库根 `LICENSE`（MIT）；依赖许可证扫描通过 |
| 开源与交付 | OS2 | README / 快速开始 | P1 | 3 步内把平台跑起来（一条 `docker compose up` 或一键脚本）；截图 + 演示数据；写明「开发中」状态与路线图 | 新人照 README 10 分钟内跑起平台 |
| 开源与交付 | OS3 | 演示数据与重置 | P1 | 出差申请单示例应用、种子账号（管理员 / 申请人 / 审批人）、种子能力；可一键重置 | 一条命令重置 demo 数据后全流程可演示 |
| 开源与交付 | OS4 | CONTRIBUTING / 行为准则 / Issue & PR 模板 | P1 | 开发环境、分支 / 提交规范、PR 检查、模块规约与能力接入贡献指南、行为准则 | 文件齐备 |
| 开源与交付 | OS5 | SECURITY | P1 | 漏洞报告渠道、支持版本、响应时限 | 文件齐备；仓库启用私密漏洞报告 |
| 开源与交付 | OS6 | 密钥不入库 + .env.example + 密钥扫描 | P1 | `.env.example` 只列变量名；模型 API 由使用者自配（BYO key）；CI 密钥扫描 | 仓库与 CI 无密钥；泄露扫描通过 |
| 开源与交付 | OS7 | 文档 | P1 | 架构、部署、开发标准、能力接入、FAQ、CHANGELOG | 与首个可运行版本同时发布 |
| 开源与交付 | OS8 | CI | P1 | lint / typecheck / test / build + 许可证扫描 + 密钥扫描 | 全绿 |
| 开源与交付 | OS9 | 社区文档与贡献流程增强 | P2 | 路线图公示、good first issue、release 流程、社区模板贡献指引、贡献者指南完善 | 社区可按流程提交模板 / PR 并发布 |
| 非功能 | NFR1 | 安全 | P1 | 模型 key 只在服务端；用户输入与检索内容是数据不是指令；LLM 输出严格校验；上传白名单；限流与熔断；`$queryRaw` 全参数化；门户查询原文不落日志（哈希 / 脱敏）；**桌面端（Electron）安全基线**：contextIsolation: true、nodeIntegration: false、sandbox: true、webSecurity: true、CSP（平台响应头单一来源）、禁 remote、preload 仅 `window.xingyu.openExternal`、IPC 白名单仅 `xingyu:openExternal`、不暴露 require / fs / process / ipcRenderer、权限请求默认拒绝、外链系统浏览器（http/https/mailto/tel）、导航白名单、证书错误默认拒绝无一键绕过（§5.3 桌面端，ADR-12 D-4） | 安全用例、提示注入用例通过 |
| 非功能 | NFR2 | 性能 | P1 | 门户路由总预算 p95 ≤ 2.5s（确定性快路径 ≤50ms + LLM ≤2s；P1 无 embedding 调用）；超时降级；模型 / embedding / rerank 不在数据库事务内调用；部署时长 p95 ≤5 分钟（出差申请单示例）；**参考机（D3，老板 2026-12-20 定）= 4C / 8GB / 40GB SSD，Linux + Docker Compose v2**，「部署 p95 ≤5 分钟」「门户路由 p95 ≤2.5s」均在该参考机口径下；沙箱 app 容器 1C / 1GB | 压测 / 指标达标（参考机口径） |
| 非功能 | NFR3 | 可靠性 | P1 | 业务表是事实源，pg-boss 只是调度器；outbox 补偿；任务幂等；每日 `pg_dump` + PITR；季度恢复演练；部署失败可回滚、旧版本继续服务 | 备份恢复演练通过；部署失败场景通过 |
| 非功能 | NFR4 | 兼容性 | P1 | 桌面 Web ≥1280px，Chrome / Edge 最新两个版本；中文；部署环境 Linux + Docker（单机 Docker Compose）；桌面端 Electron：macOS（arm64 + x64）与 Windows（x64）内部测试包（dmg + zip / nsis，未签名）；Linux 桌面不做；窗口初始 1200×800、最小 1024×720；Electron 版本精确锁定 | 兼容性冒烟通过 |
| 非功能 | NFR5 | 可维护性 | P1 | **平台本体模块化单体；业务应用由标准基座模板生成独立容器，经平台网关 `/app/:appKey/*` 访问**（D1 / ADR-01；不发布端口、共享 PG（每应用独立 schema app_<key> + 每应用运行角色 xingyu_app_<key>，仅本 schema + 平台白名单最小权限）+ 相同 RLS 契约、同事务审计经 app-sdk）；前端拆为两个独立前端应用 `apps/web-dev`（`/dev/*`）与 `apps/web-portal`（`/portal/*`），共享 `packages/ui`（含 PageRenderer）、`packages/api-types`（同一平台域名、共用 `/login` 登录态，§1 端规划）；前后端统一 TypeScript；OpenAPI 生成前端类型；模块边界约束依赖；第二模块零改平台；桌面端 = Electron 壳（`apps/desktop`，仅 main + 最小 preload，electron-vite 或 tsc，不内置 renderer / Web 代码、不新增 UI 技术栈），加载平台同域 Web 两端，不做 Flutter / 原生重写、不做独立账号 / 权限 / 接口（ADR-12） | CI 类型检查 / 构建通过；模块边界评审通过；第二模块零改平台接入 |
| 非功能 | NFR6 | AI 生成与测试隔离 | P1 | 生成只在基座模板 / 规约内，不执行任意 JS / 脚本；生成代码依赖白名单（**P1 不允许生成代码临时加新依赖**，依赖预烧进沙箱基础镜像，镜像版本与 `templateVersion` 绑定）。**测试沙箱（曹操 2026-12-20 定，P1；架构 v1.1 细化）**：放服务端、与平台同机的 Linux 服务器（**D3：主机最低 4C / 8GB / 40GB SSD，Linux + Docker Compose v2**），Compose 增加 `sandbox-runner` 串行消费测试任务（并发 = 1）；每次测试一次性启动容器组（builder 2C / 2GB / 4min + 临时 Postgres 0.5–1C / 512MB–1GB + app 1C / 1GB + test 2C / 2GB / 5min（含 Playwright），总硬超时 10 分钟），`--internal` 网络（无外网、不映射端口），跑完 `docker rm -f` 清理；非 root、`--read-only` + tmpfs、`--cap-drop=ALL`、`no-new-privileges`、pids / CPU / 内存限额、只挂只读工作副本；平台 DB 凭据（xingyu_app / xingyu_migrator）、应用凭据与模型 key 绝不注入沙箱，**沙箱容器不挂 docker.sock**；**D4（P1 已接受风险）：`sandbox-runner` / `deploy-runner` 自身必须挂载 docker.sock（≈主机 root）**——前提单租户自托管 + 管理端受信 + 沙箱无密钥 / 无外网；退出路径 gVisor（`--runtime=runsc`）或独立 runner 放 P3。**校准**：出差申请示例用例连跑 5–10 次记录峰值内存与耗时，限额取 P95×1.5–2，硬超时取 P95×2。**失败 fail closed**：超时 / 非 0 退出 / 无报告 → TestRun FAILED → G4 不解锁；硬超时先 kill 再 rm -f，日志截断保存 ≤1MB，不留僵尸容器 / 卷；仅基础设施错误最多重试 1 次，测试不通过不自动重试；留痕 run_id、templateVersion / 镜像版本、代码 hash、退出码、耗时、峰值资源。 | 沙箱越界用例被拒；无外网 / 非 root / 只读 / cap-drop / 无秘密挂载检查通过；超时与失败 fail closed；僵尸容器 / 卷 0；资源限额生效（按实测校准）；runner 挂 docker.sock 作为已接受风险记录在案（D4） |
| 非功能 | NFR7 | 可观测性与审计 | P1 | 结构化日志 + request_id；审计 append-only；审计完整率 100%；P3 由 F30 补监控告警 | 日志可关联；审计完整率 100% |
| 非功能 | NFR8 | 合规与隐私 | P1 | 不存门户输入原文与出差申请事由原文到分析表（哈希 / 长度）；审计参数脱敏；密钥不入库；演示数据无真实信息；对话原文脱敏、保留期可配置 | 审计 / 埋点脱敏抽查通过 |

### 7.2 迭代归属汇总（按编号，快速核对）

| 迭代 | 功能编号 | 说明 |
|---|---|---|
| P1 | F1 F3 F6 F7 F9 F0 F16 F2 F4 F5 F17 F18 F19 F20 F21 F22 F23 F24 F32 F33 F39 F40 + OS1–OS8 + NFR1–NFR8 | 闭环跑通：基座 + 出差申请单示例 + AI 对话开发全流程最小闭环 + 一键部署 + 超级门户 + 附件 / 通知 / 待办 / 文件（F32 / F33 / F39 / F40）+ 开源脚手架（F8 门户反馈顺延 P1.5） |
| P2 | F10 F11 F12 F25 F26 F27 F28 F37 F38 + OS9 + 第二模块接入验证 | 可靠与智能增强：RAG、语义元数据 / 动态页面、向量召回、AI 开发增强、部署前预览环境（F37）、预览中 AI 对话调整（F38）、第二模块、社区文档 |
| P3 | F13 F14 F15 F29 F30 F31 F34 F35 F36 | 运营与规模：RSI、K8s / 监控告警、SSO、导出、多语言 / 移动端、模板市场 |

### 7.3 明确不做（P1 不做，部分 P2/P3 再做）

- 通用拖拽式零代码搭建器
- 全库元数据自动扫描并自动发布
- AI 自动改线上源码 / 迁移文件（RSI 仅限配置）；运行时 AI 改页面（预览中的对话调整见 P2 F38，仍需过 G3 → F22 → G4 才可部署）
- 门户未经确认的自主写操作
- 自建 Supabase 替代品、外部向量库、Redis / Kafka、自托管 Langfuse 进 compose
- 同时售卖 Pro-code / Low-code / 智能门户三套产品线
- 预算 / 差旅标准校验、跨公司审批、对接 OA / 财务系统、写入外部系统（P1 范围）
- 部署前预览环境与预览中对话调整（P1 不做，P2 的 F37 / F38）
- 移动端适配、导出报表、OIDC / SSO、多语言（P1 范围；P3 再做）；邮件 / 第三方通知渠道、IM 聊天不在 P1（站内消息通知 F33 已在 P1）

## 8. 迭代计划（P1 / P1.5 / P2 / P3）

> 负责人用现有角色：**大乔（产品）/ 小乔（设计）/ 曹操（架构）/ 后羿（后端）/ 鲁班（前端）/ 盾山（测试）**；PM 协调与验收。负责人可并行承担多条线；本周计划为建议排期，按每周评审调整。

### 8.1 P1 · 闭环跑通（建议 6 周）

**目标**：从一个自然语言需求对话开始 → 设计图 / 方案确认 → 基于基座生成代码 → 人工 review → 自动化测试 → 测试报告确认 → 一键部署 → 发布后能力自动注册 → 超级门户自然语言匹配。出差申请单示例端到端可演示；开源脚手架就绪。

**P1-M 最小闭环（6 周必交，架构 v1.1 §13.4）**：登录 → 门户 / 工作台 → F17 对话产规约（G1）→ F18 方案只读（G2）→ F20 生成出差申请应用 CodeVersion（零 LLM）→ F21 文件级 review / 手改（G3）→ F22 沙箱关键用例 + F23 报告（G4）→ F16 一键部署（build → migrate → start → health → 切流 → 自动发布 → 能力自动注册）→ 门户别名 / 词法 + LLM 选候选（含 denied）→ `confirm_action` 执行（`trip.request.approve`）→ 失败旧版继续、回滚成功；串起 F1 / F3 / F6 / F7-min / F9 + F32 / F33 / F39 / F40 最小 + OS1–OS8 初版 + CI。

**范围（P1-M · 按现有团队最小范围，架构 v1.1 §13.4）**：保留完整——F0（规约驱动，P1 仅出差单 / 固定模式）、F1、F2、F3、F4、F5、F6、F7（最小只读）、F9、F16（回滚 = 切回上一成功版本）、F17–F24（下列降级除外）、F32、F40（最小）、F33（最小）、F39（最小）、NFR1–NFR8（基线采集）+ OS1–OS8 初版 + CI；**F8 顺延 P1.5**；降级为最小实现的 11 条见下「P1-M 降级清单」。

**周计划 / 里程碑**

| 周 | 里程碑 | 主要工作 | 负责人 |
|---|---|---|---|
| W1 | 规范与骨架 + 开源脚手架（P1-M 最小集） | **W1 最小集（架构 v1.1 §13.4 / W1 契约冻结清单 §3.1）**：契约冻结 C1–C8 + 线框 DSL 定稿 + 数据模型与枚举定稿 + 契约评审 sign-off（W1-01..10）；pnpm workspace、NestJS + Fastify 基线、Prisma 基线 + init-db + RLS 集成测试、Compose 最小（caddy / api / worker / migrate / postgres）、前端骨架（W1-11 / 12 / 13 / 15 / 21；W1-21 拆两端骨架 apps/web-dev + apps/web-portal）；CI 工作流草稿、OS1–OS8 初版（草稿）、交互稿第一版、W1 验收脚本（W1-23 / 24 / 25 / 26）；**W1 文件与 issue 草稿只留草稿目录，不落库、不建 GitHub issue（D5，commit / push 由老板决定）**；顺延 W2：W1-14 → W2 第 2 天，W1-16~20 / 22 → W2 前半，W1-27 暂停；**桌面端（ADR-12）**：W1-11 占位 `apps/desktop` 目录 + W1-23 草稿加 CI `desktop-package` job 骨架（张良；W1 不写壳代码；不占鲁班 W1 4.0–4.75 天；曹操 ADR-12 0.25 仍在 W1 缓冲内） | 曹操 / 后羿 / 鲁班 / 小乔 / 大乔 / 盾山 / PM / 张良 |
| W2 | 基座身份 + 对话开发 + 规约 / 应用清单 | F1 身份权限 / 会话 / CSRF / RLS；F2 出差申请模型与接口起步；**F40 文件表 / F33 通知 / F39 待办基础表与上传接口起步**；**F17 AI 对话开发**（访谈 → ModuleSpec 草稿 → G1）；F0 规约 + 生成器（`packages/generator-core` + `templates/app-base` + `@xingyu/app-sdk` 起步）；F16 应用清单 + 部署骨架（builder 离线构建 / deploy-runner 骨架，D1）；前端：登录 `/login`（共用，页面归运行端）、出差申请列表 / 新建（运行端）、对话开发页（开发端）；**桌面端**：`apps/desktop` 独立入口 + 壳骨架 + 安全基线（preload 最小 `openExternal`、IPC 白名单、导航 / 外链含 mailto / tel、权限 / 证书拒绝、单实例、窗口 1200×800 / 最小 1024×720 记忆、错误页 / 地址页）（张良 FE 0.5–1.0） | 后羿 / 鲁班 / 小乔 / 大乔 / 张良 |
| W3 | 方案与确认门 + 代码生成 + 能力注册表 + 审计 | F18 设计图与方案生成（声明式 Mermaid / 线框）；F19 方案确认门 G2；F20 基于基座生成代码（接 generator-core，零 LLM，artifact-validator，D6）；F3 能力注册表；F6 审计；F7 管理后台只读最小页；**F32 附件接入出差申请（行程单 / 证明文件）；F39 待办生成规则（审批 / 确认门 / review）**；**W3 门禁：F20 对出差规约产出 CodeVersion → 经 deploy-runner 完成 build → migrate → start → health → 切流 → 能力注册 → 门户别名 navigate 可到 `trip.request.list`（细化见 §8.1）**；**桌面端**：交互补齐 + 安全基线自检 + electron-builder 配置 + CI `desktop-package` job（macos / windows）跑通产出未签名 artifact（张良 FE 1.5）；W3 门禁不加桌面项 | 后羿 / 鲁班 / 小乔 / 曹操 / 张良 |
| W4 | Review + 自动化测试 + 报告确认门 | F21 代码 review（P1-M：文件级 diff + 文件级评论 + 通过 / 驳回 + 单文件手改）；F22 自动化测试沙箱（`sandbox-runner` 一次性隔离容器组：builder + 临时 Postgres + app + test 限额，NFR6 / D4）+ 关键 API 用例模板（权限隔离 / 越权 / 并发 / 幂等 / 校验）+ 1–2 条 Playwright 冒烟；F23 测试报告 + G4（页面查看保留；导出顺延 P1.5）；F24 部署解锁与回写（自动发布 D2）**；**W4 门禁见 §8.1（细化）**；**桌面端**：Mac（dmg + zip arm64/x64）+ Win（nsis x64）打包与双平台构建调试、内部安装说明（张良 FE 1.0–1.5）+ 盾山两平台验收（QA 1.0，清单 10 条 × 两平台）+ 回归；W4 末交付可安装包 | 后羿 / 鲁班 / 盾山 / 曹操 / 张良 |
| W5 | 一键部署 + 门户闭环 | F16 一键部署（物化 → 离线构建 → pg_dump 备份 + 只许加法迁移 → 新容器 → /healthz → 单事务切活跃指针 + 自动发布 + 注册 → 停旧容器）、升级 / 回滚（mode=rollback）、互斥、日志；F3 自动注册（同事务，D2）；F4 门户五态 + 命令框 + golden set；F5 确认执行；（F8 顺延 P1.5）；**F33 站内通知最小集（铃铛 / 未读 / 列表 / 已读）、F39 待办最小集联调、F40 文件最小集、F32 附件在申请详情展示**；端到端联调；桌面端回归 / 缺陷修复与文档收尾（张良 / 盾山；不新增范围） | 后羿 / 鲁班 / 盾山 / 大乔 / 张良 |
| W6 | 端到端验收 + 内部自测 + 开源发布准备 | 全链路验收（§5.3 验收点 + §5.4 异常边界 + §9 指标）+ F32 / F33 / F39 / F40 最小集验收（P1-M）；**内部自测（团队扮演申请人 / 审批人 / 需求方，用测试数据走通出差申请单全流程）**；部署 / 回滚演练；OS2 / OS3 / OS7 文档与 demo 数据；开源发布准备（试点招募放 P1 之后）；缓冲；桌面端回归 / 缺陷修复与文档收尾（张良 / 盾山；不新增范围） | 大乔 / 盾山 / 全体 |

**W3 / W4 门禁（架构 v1.1 §13.4；过则继续，不过当天按再砍清单决策）**

**W3 末门禁**
1. 契约 C1–C8 与实现一致（变更留记录）；
2. F1 身份 / RLS 跨租户、越权用例通过；
3. F20 对出差规约产出 CodeVersion；
4. 该 CodeVersion 经 deploy-runner 完成 build → migrate → start → health → 切流 → 能力注册，门户别名 navigate 可到 `trip.request.list`；
5. 回滚演练 1 次（旧版继续服务）；
6. 沙箱空跑 / 镜像离线构建通过（若 W2 顺延则最晚此周）。

**W4 末门禁**
1. 测试环境全链路走通：F17 → G1 → F18 → G2 → F20 → G3 → F22 → F23 → G4 → F16 → 自动注册 → 门户 `confirm_action`（`trip.request.approve`）执行成功；
2. 三条护栏：绕过 UI 直调 API 被 409 / 403 且留审计；
3. 沙箱隔离检查清单全过；关键用例 100%；fail closed（超时 / 失败 / runner 崩溃无僵尸容器）；
4. 部署失败旧版继续 + 回滚成功；
5. 通知 / 待办 / 附件 / 改派 API 冒烟通过。
6. 桌面端（Electron，ADR-12）：W4 末交付 macOS（dmg + zip arm64/x64）+ Windows（nsis x64）未签名安装包（张良）；两平台按 §5.3 桌面端验收清单（10 条）通过（盾山）；后端 / 网关 / Caddy / compose 零改动。

**P1-M 降级清单（11 条，架构 v1.1 §13.4；已计入 P1-M 人日）**

1. **F8 门户反馈** → 顺延 P1.5；P1 不设反馈入口。
2. **F7 管理后台** → 只读最小页：应用 / 部署日志、能力列表、审计查询、开发会话列表；编辑 / 复杂筛选 → P1.5。
3. **方案 / 报告导出** → 顺延 P1.5；页面查看保留（Markdown 渲染）。
4. **F18** → 模板确定性输出（ER / 状态机 Mermaid、接口清单、权限矩阵、3 类页面线框）+ 可选 LLM 说明文本；**不做方案在线编辑**（修改走 F17 对话 / 规约 → 重新生成）；线框只读渲染 3 类固定页面（list / form / detail + action-dialog 定义）。
5. **F21** → 文件级评论（锚点 path）+ 通过 / 驳回 + 文件级 diff 查看 + 单文件文本手改；不做行号锚点评论、并排 diff → P1.5。
6. **F33** → 站内通知 + 铃铛 / 未读 / 列表 / 已读；不做偏好开关 UI、模板管理 UI（偏好表与 API 保留默认全开）；触发保留：出差状态、确认门待办、部署结果、待办指派。
7. **F39** → 待办列表（open / done）+ 自动完成 + 按权限过滤；**改派仅 API + 审计，无 UI**；`deploy_failure` 待办完成于下次成功部署 / 回滚。
8. **F40 / F32** → 上传 / 下载 / 重命名 / 归档 + 业务对象关联（出差附件等）+ 鉴权流式下载 + 白名单 / 默认 10MB / 租户配额 env 校验；不做版本链 UI、配额管理 UI、完整文件管理页、缩略图 / 预览。
9. **F22** → 关键用例（API 层）：未登录 401、无权限 403、跨部门 0 行 / 404、跨租户 0 行、非法流转 409 / 422、并发审批仅 1 成功、重复提交幂等、字段校验 422；UI 仅 1–2 条 Playwright 冒烟；覆盖率记录基线不设硬门槛。
10. **F16** → 回滚 = 新 `mode=rollback` 部署指向上一成功版本制品并走同一切换事务；不做「任意历史版本选择」UI（仅回滚到上一成功版本）；下线按钮保留。
11. **F18 方案编辑 / 多轮** → P2（F26–F28）已有规划；P1-M 改方案 = 重新生成新版本 + 重新确认。

**P1.5（W7–W8，P1 6 周时间盒之后；需老板 / PM 知情）**

- 上述降级掉的 UI / 能力：F8 门户反馈、方案 / 报告导出、管理后台完整页、行级评论 / 并排 diff、F33 偏好与模板管理、F39 改派 UI、F40 版本 / 配额 / 独立文件页、F18 线框完整交互；以及完整 e2e 矩阵 + 覆盖率门槛 + 任意版本回滚 UI + 模板版本化 + 压测调优。P2 / P3 不变。

**再砍清单 A–E（W3 / W4 门禁未过时按序执行；PM 24h 内拍板，架构给建议）**

| 顺序 | 砍什么 | 省 BE | 省 FE | 触发门禁 | 对验收的影响（PM 同步 PRD） |
|---|---|---|---|---|---|
| A | F33 通知 + F39 待办整体顺延 P1.5（保留表结构；不交付界面与触发） | 1.5–2 | 3 | W3 或 W4 | PRD P1 中 F33 / F39 验收项移到 P1.5 |
| B | F40 降为「仅附件上传 / 下载 / 归档」，去独立文件页 / 重命名 | 0.5–1 | 1.5 | W3 或 W4 | F40 仅附件场景 |
| C | F21 手改只支持整文件替换（不做行内编辑保存）+ 评论仅通过 / 驳回 | 0.5 | 1 | W4 | F21 降为最小 review |
| D | F18 只出 ER + 接口 / 权限矩阵 + 状态机图，线框渲染顺延 | 0.25 | 1.5 | W4 | F18 线框验收移 P1.5 |
| E | F16 下线 / 回滚 UI 顺延，仅留 API | — | 1 | W4 | 管理操作改 API + 审计 |
| 最后 | 工期 +1–2 周（需老板 / PM 明确批准，团队无权自行延期） | — | — | 以上仍不够 | 重新对齐 PRD P1 日期 |

**W1 最小集 issue 表（简表；详版见曹操《W1 契约冻结清单与 Issue 拆解》§3.1）**

| 类别 | issue（W1 最小集） | 负责人 |
|---|---|---|
| 契约冻结 | W1-01..09：C1 应用 / 能力清单 schema、C2 网关签名头 + app-sdk 接口、C3 ModuleSpec / DesignPlan schema + content_hash + 权限码与角色种子、C4 迁移约定 + RLS GUC 契约、C5 队列 payload + 报告 schema + 镜像 / templateVersion、C6 Gateway 路由、C7 RFC7807 + 错误码 + OpenAPI、C8 数据模型与枚举；W1-04 线框 DSL 定稿；W1-10 契约评审 sign-off | 曹操（主笔）+ 小乔 / 鲁班 / 后羿 / 大乔 / PM / 张良（W1-10 确认人） |
| 工程骨架最小可运行 | W1-11 pnpm workspace 骨架；W1-12 NestJS + Fastify 基线；W1-13 Prisma 基线 + init-db + RLS 集成测试；W1-15 Compose 最小（caddy / api / worker / migrate / postgres）；W1-21 前端骨架 | 后羿 / 鲁班 / 盾山 / 张良（apps/desktop 占位） |
| 质量、开源、设计、验收 | W1-23 CI 工作流草稿（草稿目录）；W1-24 OS1–OS8 初版（草稿）；W1-25 交互稿第一版；W1-26 W1 验收脚本与清单（最小版） | 曹操（草稿）/ 大乔 + PM / 小乔 / 盾山 + 后羿 / 张良（CI desktop-package job 骨架） |
| 桌面端（ADR-12） | D-1 W1 apps/desktop 占位 + CI desktop-package job 骨架（张良 0.25–0.5）；D-2 W2–W4 apps/desktop 壳 + electron-builder + CI artifact（张良 FE 3.0–4.0）；D-3 W4 两平台验收 + 内部安装说明（盾山 1.0 + 大乔 / 曹操 0.25 文档） | 张良 / 盾山 + 大乔 / 曹操 |

- **W1 顺延项（不删）**：W1-14 pg-boss 初始化 + 测试队列 + outbox / 重放测试 → **W2 第 2 天**；W1-16 runner 骨架、W1-17 模板镜像骨架、W1-18 app-sdk 骨架、W1-19 templates/app-base 骨架、W1-20 generator-core 骨架、W1-22 种子数据骨架 → **W2 前半**；W1-27 契约 / issue 落库与 GitHub 看板 → **暂停**（D5：不落库、不建 GitHub issue；W1 文件与 issue 草稿只留草稿目录，commit / push 由老板决定）。
- **W1 每人 5 天分配（粗估，未验证）**：后羿 5.0（W1-11 0.5 + W1-12 1.0 + W1-13 1.5 + W1-15 1.0 + 契约评审 0.5 + 缓冲 0.5）；鲁班 4.0–4.75（W1-21 2.5 + 线框 / 交互评审 0.5 + 前端预研 0.75–1.25 + 联调缓冲 0.25–0.5；预研 0.75 挪 W2）；盾山 4.5（W1-13 测试辅助 1.0 + 关键用例清单 1.5 + W1-26 0.5 + 沙箱镜像与测试环境预研 1.0 + 契约 review 0.5）；小乔 4.0–4.5（W1-04 0.5 + W1-25 2.5–3 + 组件 / 线框评审 0.5–1）；曹操 5.0（W1-01..09 主笔 3.5 + W1-04 评审 0.25 + W1-23/24 草稿 0.5 + W1-10 材料 0.25 + 缓冲 0.5）；大乔 + PM 1.5（W1-24 OS 初版 0.5 + W1-10 组织 0.25 + PRD 同步 P1-M 0.5 + demo 数据 / 验收内容 0.25）；张良 0.25–0.5（W1-11 桌面端占位 apps/desktop + W1-23 CI desktop-package job 骨架；W2–W4 桌面端 FE 3.0–4.0）。

**6 周人力 / 工作量（P1-M 工作包，估算，未验证；BE = 后羿，FE = 鲁班，QA = 盾山；桌面端 FE = 张良（新增，2026-12-20 老板定），桌面端 QA = 盾山）**

| WP | 范围 | BE | FE | QA | 周次 |
|---|---|---|---|---|---|
| WP1 平台基座 | F1 身份 / RBAC / 部门 / RLS / 会话 / CSRF + F6 审计 + F9 compose / migrate + 种子（含 W1-12 / 13 / 15） | 4.0 | 1.5 | 1.0 | W1–W2 |
| WP2 能力注册与后台最小集 | F3 能力注册表 / 别名 / 自动注册 + F16 应用 / 部署 API + F7 管理后台只读最小页 | 1.75 | 1.5 | 0.5 | W2–W3 |
| WP3 生成器与模板 | F0 / F20 generator-core + templates/app-base + @xingyu/app-sdk + artifact-validator + 3 镜像（app-builder / app-runtime / sandbox-test） | 4.5 | 1.5 | 1.0 | W1 下半–W3 |
| WP4 一键部署 | F16 deploy-runner + gateway（`/app/:appKey/*` + HMAC + tool 代理）+ 切流 / 回滚 / 下线 + 互斥 + 日志 | 4.0 | 1.5 | 1.0 | W2–W4 |
| WP5 沙箱 | F22 sandbox-runner（一次性容器组、隔离、fail closed、清理 / 对账）+ 关键用例模板 + 校准 | 2.25 | — | 3.0 | W2–W4 |
| WP6 AI 开发流程 | F17 对话 / 规约抽取 + G1 + F18 方案（模板 + 可选 LLM 文本）+ G2 + F19 + F21 review / diff / 手改 + F22 触发 + F23 报告 / G4 + F24 状态机护栏 | 6.5 | 10.0 | 2.0 | W2–W5 |
| WP7 门户 | F4 / F5 别名快路径 + pg_trgm 词法 + LLM 授权候选内选 + 五态（含 denied）+ confirm_action prepare / execute + 菜单 + golden set | 2.75 | 3.0 | 1.5 | W3–W5 |
| WP8 文件 / 附件 / 通知 / 待办最小 | F40 / F32 上传 / 下载 / 重命名 / 归档 + 鉴权下载 + 附件关联；F33 站内通知 + 已读；F39 待办 + 自动完成 + 改派 API | 2.5 | 4.5 | 0.5 | W3–W5 |
| WP9 开源 / 文档 / 验收 | OS1–OS8、README 10 分钟、demo 重置、CI（license / gitleaks / DCO）、验收脚本、内部演练 | 0.5（脚本） | — | 1.5 | W2–W6 |
| WP-Q14 DB 跨应用隔离 | 每应用 schema app_<key> + 运行角色 xingyu_app_<key> + deploy-runner 角色 / schema 幂等创建 + 模板 / generator schema 限定 + app-sdk lint + 验收单测（W1-05 C4 §0） | 1.0–1.5 | — | 0.5 | W2 最前–W3 |
| WP-端拆分（ADR-11） | apps/web-dev + apps/web-portal 两个独立 Vite 应用 + 共享 packages/ui（PageRenderer 移入）、packages/api-types 抽取 + 单 Caddy 同域路由（多阶段构建单镜像含两份 dist）+ CI 双应用 + 登录落地与切换 | — | 2.0–2.75 | — | W1–W2 |
| WP-桌面端（Electron，ADR-12） | `apps/desktop` 独立入口（electron-vite / tsc：main + 最小 preload）+ Electron 壳（壳启动 / 加载 `/` 落地 / 同一 Cookie 会话 / 两端切换 / 窗口 1200×800 最小 1024×720 与记忆 / 地址页 / 错误页 / 证书拒绝 / 外链系统浏览器 / 导航白名单 / 单实例 / 安全基线）+ electron-builder 打包（macOS dmg + zip arm64/x64、Windows nsis x64，未签名）+ CI `desktop-package` job + 两平台验收；不做托盘 / 自动更新 / 签名 / 深链 | 0 | 3.0–4.0（张良，新增人力） | 1.0（盾山） | W2–W4 |
| **合计** | — | **≈29.25–29.75** | **25.5–26.25** | **12.0** | — |

- **余量（如实写明）**：BE ≈29.25–29.75 / 30 人日（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）——后端几乎零缓冲，任何新增需求或 2 天以上阻塞都会击穿 6 周时间盒 → 按上面「再砍清单 A–E」处理，**不得静默加范围**；FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）；QA 12.0 / 30（含 Q14 0.5 + 桌面端 1.0，余量优先补关键用例模板与沙箱 / 部署演练脚本，不写业务代码）；桌面端（Electron）为新增人力：张良 FE 3.0–4.0 + 盾山 QA 1.0 + 后羿 BE 0，不计入鲁班 FE 30 / 后羿 BE 30 人日产能；6 周时间盒不变；曹操 ≈5.5 人日、小乔 ≈3–4 人日、大乔 / PM ≈3 人日。架构原始估算后端 74–94 人日 vs 现 1 后端 6 周 ≈30 人日——**6 周按现有 1 后端 1 前端 1 测试产能不足（如实写明）**，P1-M 通过 11 条降级把范围压到 ≈29.25–29.75 / 30。

**交付物**

- 可运行的开源仓库（平台 + 出差申请单示例 + 快速开始 + demo 数据）
- 全链路演示：对话 → 方案 → 代码 → review → 测试 → 确认 → 部署 → 门户
- 附件 / 消息通知 / 待办任务 / 文件管理 最小集（F32 / F33 / F39 / F40，P1-M）；F7 管理后台只读最小页；F8 顺延 P1.5
- 验收报告（§5.3 验收点 + §5.4 异常边界 + §9 指标）
- golden set（≥20 条含越权 / 歧义 / 写诱导 / 提示注入）与评估报告
- 内部自测记录（基线记录表）+ 开源发布包（试点招募计划放 P1 之后）

**退出标准（exit criteria）**

- 出差申请单示例从「发起对话」到「一键部署成功」到「门户可匹配」全流程在一个环境走通，无手改数据库 / 注册表。
- P1-M 最小闭环走通：登录 → F17 对话产规约（G1）→ F18 方案只读（G2）→ F20 生成出差申请应用 CodeVersion → F21 文件级 review / 手改（G3）→ F22 沙箱关键用例 + F23 报告（G4）→ F16 一键部署（切流 + 自动发布 + 能力注册）→ 门户别名 / 词法 + LLM 选候选（含 denied）→ `confirm_action` 执行（`trip.request.approve`）→ 失败旧版继续 + 回滚成功。
- 三条护栏 0 违反（未确认方案不生成代码 / 未确认报告不部署 / review 驳回不进测试通过）；错误执行率 0；越权 0；菜单可用率 100%；审计完整率 100%。
- 关键 API 用例全过（权限隔离 / 越权 / 并发审批 / 幂等 / 字段校验）+ 1–2 条 Playwright 冒烟通过；部署升级 / 回滚（切回上一成功版本）各成功一次。
- 附件上传 / 下载 / 重命名 / 归档、站内通知触发与已读、待办自动进出与权限过滤 / 改派 API、文件归档 最小集验收通过（§5.3，P1-M）。
- 门户五态正确，top1 正确率 ≥90%（golden set 评估），recall@5 ≥95%，误跳率 ≤2%。
- 内部自测：团队扮演申请人 / 审批人 / 需求方用测试数据走通出差申请单全流程，记录基线。
- README 快速开始 10 分钟内部署起平台；一条命令重置 demo 数据。
- CI 全绿（含许可证 / 密钥扫描）。

**依赖与风险**

- 依赖：模型（试点 = 老板本地部署 DeepSeek，不设月预算上限；对话 / 方案 / 代码生成）、本地 DeepSeek 主机 / GPU 算力、沙箱算力、**内部自测团队（团队自己扮演申请人 / 审批人 / 需求方；无客户试点，P1 之后招募）**、曹操架构修订 v1.1 冻结版（P1-M，§13.4）+ W1 契约冻结与 issue 表（§3.1）；**D3 主机（4C / 8GB / 40GB SSD，Linux + Docker Compose v2）、D5 仓库从零开始、D7 人力按现有团队（后羿 / 鲁班 / 盾山 / 小乔 / 曹操各 1 + 新增张良负责桌面端，2026-12-20 老板定）+ P1-M 11 条降级 + W3 / W4 门禁 + 再砍清单 A–E，均 2026-12-20 已定**。
- 风险：6 周排期非常紧（F17–F24 + F0 + F16 + 门户同做，v1.0 又新增 F32 / F33 / F39 / F40）；缓解：**按 D7 执行 P1-M 最小范围（架构 v1.1 §13.4）：11 条降级 + W3 / W4 门禁 + 再砍清单 A–E（门禁不过 PM 24h 内拍板）+ 最后手段工期 +1–2 周（需老板 / PM 明确批准）**；F17–F24 只做「出差申请单一条纵切」最小实现，不做多模块 / 多轮迭代 / 方案对比（放 P2）；**代码生成 = 基座模板 + 规约驱动为主，LLM 只做规约抽取 / 参数补全 / 方案文本，不做自由写代码**；每周五评审进度；**人力按现有团队（后羿 / 鲁班 / 盾山 / 小乔 / 曹操各 1 + 新增张良负责桌面端，D7 调整 2026-12-20 老板定）；工作量 BE ≈29.25–29.75 / 30（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）、FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）、QA 12.0 / 30 人日——后端几乎零缓冲，任何新增需求或 2 天以上阻塞都会击穿 6 周时间盒，不得静默加范围；架构估算后端 74–94 人日 vs 现 1 后端 6 周 ≈30 人日，6 周按现有 1 后端 1 前端 1 测试产能不足（如实写明）**。
- 风险：代码 review 与测试确认由使用方用户做（老板已定；P1 内部自测由团队自己扮演使用方），reviewer / 确认人是瓶颈；缓解：指定 reviewer 与 backup 确认人 + 待办提醒（F39）+ 通知（F33）+ review 限时（SLA）+ 我方提供 review checklist 与引导。
- 风险：测试沙箱安全（NFR6）；缓解：服务端 `sandbox-runner` 一次性容器组、`--internal` 无外网、非 root / `--read-only` + tmpfs / `--cap-drop=ALL` / `no-new-privileges` / pids / CPU / 内存限额、只挂只读工作副本、无秘密挂载、沙箱容器不挂 docker.sock（**`sandbox-runner` / `deploy-runner` 自身挂 docker.sock ≈主机 root 为 P1 已接受风险，D4**）；Docker 共享内核非硬安全边界与 gVisor / 独立 runner 退出路径见 §13；依赖预烧进沙箱镜像与资源限额实测是 F22 隐性大头，排期留 buffer（W4 起，W6 缓冲）。

### 8.2 P1.5 · 降级项补回（W7–W8，P1 6 周时间盒之后；需老板 / PM 知情）

**定位**：P1-M 之外、P2 之前；把 P1-M 降级的 UI / 能力补回，P2 / P3 顺序不变。

**范围**：F8 门户反馈；方案 / 报告导出（Markdown + HTML，D6 ③）；F7 管理后台完整页（编辑 / 复杂筛选）；F21 行级注释 + 并排 diff；F33 偏好开关 / 模板管理 UI；F39 改派 UI；F40 文件版本链 / 配额管理 / 独立文件页 / 缩略图；F18 线框完整交互（4 类固定页面 + action）；完整 e2e 矩阵 + 覆盖率门槛（≥70%）；任意版本回滚 UI；模板版本化；性能压测调优。

**退出标准**：上述降级项验收通过（§5.3 / §5.4）；覆盖率 ≥70%（生成器产出文件行）；完整 e2e 矩阵全绿。

### 8.3 P2 · 可靠与智能增强（建议 4–6 周）

**目标**：让 AI 开发更快更准（方案版本对比、多轮迭代、回归测试、驳回重生成、预览中对话调整页面与代码）；让门户更准（向量召回）；让第二个业务模块复用同一流程；补齐 RAG 与动态页面；社区化。

**范围**：F10 F11 F12 F25 F26 F27 F28 F37 F38 + OS9 + 第二个非演示业务模块接入验证

**周计划 / 里程碑**

| 周 | 里程碑 | 主要工作 | 负责人 |
|---|---|---|---|
| W1 | 门户向量召回 + 语义元数据起步 | F25 pgvector + embedding 混合检索（RRF）；F11 语义元数据规范与质量门禁 | 后羿 / 曹操 |
| W2 | RAG 知识记忆 | F10 文档入库 / 切分 / 检索 / ACL / 引用 / 无答案；F12 管理端增强 | 后羿 / 鲁班 / 盾山 |
| W3 | AI 开发增强 1 | F26 方案版本对比与多轮迭代；F28 驳回重生成与生成策略优化 | 后羿 / 小乔 / 大乔 |
| W4 | AI 开发增强 2 + 动态页面 + 第二模块 | F27 测试覆盖增强与回归测试；F11 动态页面（元数据 → 模板）；第二个非演示业务模块接入（如资产台账）；F37 部署前预览环境（不进 P1 验收） | 后羿 / 鲁班 / 盾山 |
| W5 | 预览对话调整 + 社区与收尾 | **F38 预览中 AI 对话调整页面与代码**（接 F37：对话改字段 / 文案 / 布局 / 交互或代码 → 新版本 + diff → G3 → F22 → G4 才可部署）；OS9 社区文档 / 贡献流程；整体回归；试点反馈修复 | 后羿 / 鲁班 / 小乔 / 大乔 |

**交付物**：RAG 知识库管理页、向量召回上线（可开关）、语义元数据编辑页与动态页面、部署前预览环境（F37）、预览中 AI 对话调整（F38）、第二模块接入报告、社区文档 v1
**退出标准**：词法漏召回集上向量召回 recall@5 提升（对照 golden set）；RAG 权限隔离测试通过（无权限文档不出现在候选 / 引用）；第二模块零改门户代码接入；F26–F28、F37、F38 验收通过（预览实例不注册能力、到期回收；预览里用对话改一个字段 / 文案 → 产生新 diff 版本 → review / 测试 / 确认门链路走通 → 部署后生效；未过门不可部署）；社区文档完成。
**依赖与风险**：embedding 服务算力 / 成本；语义元数据质量；试点排期；第二模块选型待定。

### 8.4 P3 · 运营与规模（建议 4–6 周）

**目标**：RSI 自优化闭环；部署形态扩展（K8s / 多节点）+ 监控告警；企业级接入（OIDC / SSO）；补齐用户缺口（导出、多语言、移动端）；模板市场 / 社区生态。

**范围**：F13 F14 F15 F29 F30 F31 F34 F35 F36

**周计划 / 里程碑**

| 周 | 里程碑 | 主要工作 | 负责人 |
|---|---|---|---|
| W1 | RSI 采集与评测 | F13 事件采集 / 数据集 / golden set / 离线评估指标 | 后羿 / 盾山 |
| W2 | RSI 提案与灰度 | F14 白名单配置提案、审批、config_versions、灰度、护栏自动回滚；F15 定时任务 | 后羿 / 曹操 |
| W3 | K8s + 监控告警 | F29 K8s / 多节点部署；F30 监控告警（指标 / 日志 / 告警） | 后羿 / 曹操 |
| W4 | 企业接入 | F31 OIDC / SSO；F34 导出 | 后羿 / 鲁班 |
| W5 | 体验与生态 | F35 多语言 / 移动端；F36 模板市场 / 社区生态；回归测试与发布 | 鲁班 / 小乔 / 大乔 |

**交付物**：RSI 评估报告 + 灰度开关、K8s 部署清单 + 监控看板、OIDC 登录、导出 / 多语言 / 移动端、模板市场 MVP
**退出标准**：RSI 提案未审批不上线、护栏恶化自动回滚；K8s 部署 + 监控告警可演示；OIDC 登录通过；导出 / 多语言 / 移动端验收；模板市场 MVP（至少 2 个模板）。
**依赖与风险**：RSI 依赖 golden set 与真实使用数据；K8s 需要环境；生态依赖社区；周期可并行调整。

### 8.5 迭代总览

| 迭代 | 主题 | 建议周期 | 范围 | 退出标准（一句话） |
|---|---|---|---|---|
| P1（P1-M） | 闭环跑通（按现有团队最小范围） | 6 周 | 基座 + 出差申请单示例 + AI 对话开发全流程（F17–F24，11 条降级）+ 一键部署（F16）+ 门户（F4 / F5；F8 顺延 P1.5）+ 附件 / 通知 / 待办 / 文件最小集（F32 / F33 / F39 / F40）+ 开源脚手架 | P1-M 最小闭环走通，W3 / W4 门禁 + 护栏全过 |
| P1.5 | 降级项补回（W7–W8；需老板 / PM 知情） | 2 周 | F8 门户反馈、方案 / 报告导出、管理后台完整页、行级评论 / 并排 diff、F33 偏好 / 模板管理 UI、F39 改派 UI、F40 版本 / 配额 / 独立文件页、F18 线框完整交互、完整 e2e 矩阵 + 覆盖率门槛 ≥70%、任意版本回滚 UI、模板版本化、压测调优 | 降级项验收通过（§8.2） |
| P2 | 可靠与智能增强 | 4–6 周 | RAG（F10 / F12）+ 语义元数据 / 动态页面（F11）+ 向量召回（F25）+ AI 开发增强（F26–F28）+ 部署前预览与对话调整（F37 / F38）+ 第二模块 + 社区（OS9） | 门户更准、流程更快更稳、第二个模块零改门户接入 |
| P3 | 运营与规模 | 4–6 周 | RSI（F13–F15）+ K8s / 监控（F29 / F30）+ SSO（F31）+ 导出 / 多语言 / 移动端（F34–F35）+ 模板市场（F36） | 自优化闭环、规模化部署与企业级能力落地 |

## 9. 指标与验收

### 9.1 北极星与门户指标（沿用 v0.3）

**北极星（产品体验）：超级门户智能体找功能准确率 = top1 正确率。** 商业验证见 §9.3。

| 指标 | 定义 / 公式 | 目标（建议） | 周期 |
|---|---|---|---|
| 门户找功能准确率（top1 正确率） | 第一个返回能力即正确目标的请求 ÷ 有效门户请求（排除 degraded；clarify 后用户选中正确项单列澄清正确率） | ≥90% | 每次迭代 |
| recall@k | 正确能力进入候选 top-k ÷ 有效请求 | k=5 时 ≥95% | 每次迭代 |
| 误跳率 | 跳到错误功能 / 页面 / 错误执行动作 ÷ 总请求 | ≤2% | 每次迭代 |
| 办成耗时 | 从输入自然语言到完成目标（跳转 / 提交 / 审批）的中位耗时；与菜单 / 搜索同题对照 | 不慢于菜单 / 搜索，降幅 ≥20% 为达标 | 每次迭代 / 试点 |
| 澄清正确率 | 歧义输入给出含正确项的 2–3 候选 ÷ 歧义输入 | ≥90% | 每次迭代 |
| fallback 率 | 落入 fallback 的请求 ÷ 总请求 | ≤10% | 每次迭代 |
| 路由延迟 p95 | portal route 端到端（参考机 = 4C / 8GB / 40GB SSD，Linux + Docker Compose v2，D3） | ≤2.5s | 每次迭代 |
| 一键部署成功率 | 首次部署成功次数 ÷ 部署总次数（含升级；回滚另算） | P1 验收 100%（含 1 次失败注入可恢复）；试点 ≥95% | 每次迭代 |
| 一键部署时长 | 点击部署 → healthy 的时长 p95（出差申请单示例；参考机 = 4C / 8GB / 40GB SSD，Linux + Docker Compose v2，D3） | ≤5 分钟 | 每次迭代 |
| 应用发布 → 门户可匹配时延 | 发布成功 → 门户可匹配到该应用能力的时长 | 自动、≤60s | 每次迭代 |
| 门户可发现率 | 发布后门户可按权限匹配到的能力数 ÷ 已发布能力数 | 100% | 每次迭代 |

### 9.2 AI 开发流程指标（v0.4 新增）

| 指标 | 定义 / 公式 | 目标（P1 建议值，先采基线，P2 校准） | 周期 |
|---|---|---|---|
| 对话 → 部署转化率 | 成功一键部署的会话数 ÷ 发起开发对话的会话数 | 出差申请单示例 ≥80%（内部 10 次演练） | 每次迭代 |
| 各步转化率 | 进入下一步的会话数 ÷ 完成上一步的会话数（S1→S2→…→S8） | 每步记录基线 | 每次迭代 |
| 各步时长 | S1 对话→规约确认、S2 方案生成、S3 方案确认、S4 代码生成、S5 review、S6 测试、S7 报告确认、S8 部署（中位 / p95） | 记录基线；报告确认 ≤10 分钟 | 每次迭代 |
| 首次生成通过率 | 第一次 review 即 APPROVED 的 CodeVersion ÷ 第一次送审的 CodeVersion | **P1 只采基线，不设目标、不当承诺；P2 校准** | 每次迭代 |
| 代码 review 被打回率 | 驳回的 review 次数 ÷ review 总次数 | ≤40%（P2 ≤20%） | 每次迭代 |
| 自动化测试通过率 | 通过（全部必选用例）的 TestRun ÷ TestRun 总数 | ≥90%；权限 / 安全用例 100% | 每次迭代 |
| 覆盖率（生成器产出文件行覆盖率） | **分母写死为「生成器产出文件行」**（仅生成器产出文件行，不含基座 / 依赖 / 测试代码；出差申请单示例；D6 ⑤） | **P1-M：只记基线，不设硬门槛**（P1.5 / P2 起 ≥70% → ≥80%） | 每次迭代 |
| 关键用例通过率 | 关键用例（权限 / 安全 / 并发 / 幂等，基座模板固定维护）通过数 ÷ 关键用例总数 | 100% | 每次迭代 |
| 人工确认耗时 | 从 artifact 就绪到被确认的中位时长（方案确认 / 测试报告确认） | 中位 ≤10 分钟 | 每次迭代 |
| 系统处理时长（主过程指标） | 自动步骤时长之和：S2 方案生成 + S4 代码生成 + S6 自动化测试 + S8 部署（至 healthy）等自动步骤；中位 / p95 | 记录基线，P2 校准 | 每次迭代 |
| 端到端自然时长 | 首次对话 → 部署 healthy 的实际经过时长（含人工 review / 确认等待）；只陈述，不设目标 | 只陈述，不设目标 | 每次迭代 |
| 驳回重生成次数 | 每个 CodeVersion 的平均驳回次数 | 记录基线（P2 F28 优化） | 每次迭代 |

> 以上除「首次生成通过率」（P1 只采基线）与「端到端自然时长」（只陈述不设目标）外为**建议目标值**；首轮先采集基线，P2 起用真实数据校准；不把建议值当承诺。
>
> 指标口径（v1.1）：P1 指标在参考机 4C / 8GB / 40GB SSD（Linux + Docker Compose v2，D3）口径下采集；P1 范围按架构 v1.1 §13.4 P1-M 收敛（§8.1 的 11 条降级），降级项不以降级前形态计分，其验收移至 P1.5；F22 只跑关键 API 用例 + 1–2 条 Playwright 冒烟，覆盖率只记基线不设门槛。

### 9.3 商业验证（P1 内部自测；P1 之后招募试点）

- **试点计划（老板 2026-12-20 已定）**：P1 不开客户试点，先内部自测——团队自己扮演申请人 / 审批人 / 需求方，用测试数据把出差申请单全流程走通；开源后招募试点（3 家左右）放 P1 之后，用真实客户校准商业指标。
- **验收总工时**：从拿到需求到上线验收的总人时 = 需求确认 + 数据 / 权限梳理 + 生成 / 页面 + 联调 + 测试 + 部署上线，含配置、审查、返工。同任务、同批人（轮换顺序）分别计时；PM + 测试按同一记录表采集（P1 先用内部自测记录基线；P1 之后试点沿用）。
- **第二个非演示模块采用率**：试点团队 4 周内主动接入并发布非出差申请单模块的团队数 ÷ 试点团队数。计数条件：经能力注册表发布、一键部署成功、门户可达、有权限用例并通过（P1 之后试点阶段采集；内部自测不适用）。
- **成功线（假设，非行业基准）**：≥2/3 团队验收总工时下降 ≥30%；权限隔离用例全过；出现第二个非演示模块；有明确复用 / 付费意向（P1 之后试点验证）。
- **结论强度**：P1 内部自测只作内部基线，不宣称验证；P1 之后 3 家 × 2 张出差申请单 = 6 对，只作 go/no-go 信号，不宣称统计显著。
- **门户单独验证**（沿用 v0.3）：≥20 条「去哪办」问题 × ≥5 名用户；P1 内部自测用 ≥5 名内部用户，P1 之后试点用真实用户；对比菜单 / 别名搜索与自然语言；降幅 <20% 且成功率无提升 → 保留搜索，门户降为辅助入口。

### 9.4 护栏指标（每次迭代必须全过）

| 护栏 | 定义 | 目标 |
|---|---|---|
| 未确认方案生成代码 | 服务端拦截的违反次数 | 0 |
| 未通过人工确认部署 | 服务端拦截的违反次数 | 0 |
| review 驳回进入测试通过 | 发生的次数 | 0 |
| 错误执行率 | 错误写动作执行次数 ÷ 写动作执行次数 | 0 |
| 越权访问 | 越权成功次数（含跨租户 / 跨部门） | 0 |
| 菜单可用率 | 模型不可用时用菜单 / 别名完成全流程的比例 | 100% |
| 审计完整率 | 有 audit_event 的写操作 ÷ 全部写操作 | 100% |
| 生成代码越界 | 非法依赖 / 脚本被纳入的次数 | 0 |

P1 用 golden set + 端到端测试验收；P2/P3 加 RAG / RSI 指标。指标变化记入版本记录，不达标先修再发。

## 10. 核心数据模型（概要）

**P1 表数口径（与架构契约 W1-09 C8 §1 一致）**：29 张新建 / 改造平台表（含 `idempotency_keys`）+ 1 视图（`user_directory`，非表）+ 2 张应用自有表（`trip_requests` / `trip_request_events`，建在应用 schema `app_trip_request`，由应用迁移创建，不计入 29）；既有未改核心表 `tenants`、`sessions` 不计入。

**既有（v0.3）**：`Tenant`、`User`、`Role/Permission/Session`、`Capability / CapabilityVersion / CapabilityAlias`、`ActionConfirmation`、`AuditEvent`、`TripRequest / TripRequestEvent`（**应用自有表**，建在 `app_<key>` schema（出差申请为 `app_trip_request`），不计入 29 张平台表）（出差申请单：事由 / 标题、目的地、开始日期、结束日期、预计费用（元）、申请人、审批人、审批意见、状态、version；状态机 PENDING → APPROVED / REJECTED，PENDING → WITHDRAWN）、`Application`（key、名称、版本、应用清单 manifest、状态；扩展：`active_deployment_id`）、`AppDeployment`（应用、版本、状态、日志引用、开始 / 结束时间；扩展：`mode` deploy / rollback、`template_version`、`image_tag`）；P2：`SemanticTable/Field`、`RagDocument / RagChunk / RagDocumentAcl / RagIngestJob / MemoryItem`；P3：`EvalDataset/Case/Run`、`Proposal/Approval/ConfigVersion/Deployment`。所有含 `tenant_id` 的业务表启用 RLS。

**AI 开发链路（P1）**

| 实体 | 关键字段 | 说明 |
|---|---|---|
| `DevSession` | id、tenant_id、title、state（DRAFT…PORTAL_MATCHABLE）、created_by、spec_id、plan_id、code_version_id、test_run_id、deployment_id、created_at | 一次开发会话（流程主表） |
| `DevMessage` | id、session_id、role（user / assistant）、content、created_at | 对话消息（F17 对话留痕） |
| `ModuleSpec` | id、session_id、version、content jsonb（字段 / 角色 / 权限点 / 状态机 / 页面清单）、status（draft / confirmed / frozen）、content_hash、created_by、confirmed_by、confirmed_at | 规约，版本化 |
| `DesignPlan` | id、spec_id、spec_version、version、content jsonb（ER / 线框 / 状态机图 / 接口 / 权限矩阵）、status、content_hash、created_by、confirmed_by、confirmed_at | 方案，版本化，确认后冻结 |
| `CodeVersion` | id、plan_id、plan_version、version、template_version、diff_ref、artifacts jsonb（文件列表 / hash / manifest）、status、content_hash、created_by | 代码版本，绑定 plan / spec / templateVersion |
| `CodeVersionFile` | id、code_version_id、path、content_hash、size、diff_ref | CodeVersion 的文件明细（P1 文本 diff） |
| `CodeReview` | id、code_version_id、plan_version、reviewer_id、decision（approved / rejected）、comments jsonb（行级）、diff_hash、created_at | 人工 review 记录 |
| `TestCase` / `TestRun` | TestCase：id、suite_version、source（template / generated）、code_version_id；TestRun：id、code_version_id、status、image_version / template_version、exit_code、duration_ms、peak_resources jsonb（cpu / mem）、results jsonb、coverage、logs_ref、started / finished_at | 用例与测试执行；沙箱留痕（run_id、镜像 / 模板版本、代码 hash、退出码、耗时、峰值资源） |
| `TestReport` | id、test_run_id、code_version_id、summary jsonb（pass / fail、coverage、security cases）、content_hash、exported_at | 测试报告 |
| `DevConfirmation` | id、gate（G1–G4）、artifact_type、artifact_id、artifact_version、content_hash、confirmed_by、confirmed_at、comment | 确认门记录（通用） |
| `AuditEvent`（扩展） | 增加 `spec_version` / `plan_version` / `code_version` / `test_run_id` / `deployment_id` | 审计串联 |
| `AppSchemaMigration` | id、app_key、version、name、applied_at | 只许加法迁移；迁移前 pg_dump 备份 |
| `Department` | id、tenant_id、name、parent_id | 部门（审批人数据范围：本部门） |

> 具体字段与索引由曹操 / 后羿在架构修订里定稿；本表只锁实体与版本链关系。**P1 默认：版本链落 DB 表 + 文本 diff 存进 CodeVersion（不依赖外部 Git 服务）；曹操可改。** 架构 v1.1 表名（snake_case，P1 默认，与上表一一对应）：dev_sessions、dev_messages、module_specs、design_plans、code_versions、code_version_files、code_reviews、test_runs、test_reports、dev_confirmations、applications、app_deployments、app_schema_migrations、departments、file_objects、todo_tasks、notifications。另：29 张平台表含内部表 `idempotency_keys`（唯一 `(tenant_id, key)`）；`user_directory` 为视图（非表）；`trip_requests` / `trip_request_events` 在应用 schema `app_trip_request`。

**数据库隔离（W1-05 C4 §0；PM 2026-12-20 决定采纳，排进 W2 最前端、不晚于 F16 实现）**

- 每应用一个 schema `app_<key>`（appKey 的 `-` 换 `_`，如 `app_trip_request`），schema owner = `xingyu_migrator`，`REVOKE ALL ON SCHEMA ... FROM PUBLIC`；应用自有表全部建在 `app_<key>`，平台表只在 `public`，应用不建 `public` 对象。
- 每应用运行角色 `xingyu_app_<key>`（`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`）：仅 `USAGE ON SCHEMA app_<key>` + 自有表 `SELECT / INSERT / UPDATE / DELETE` + 自有序列 `USAGE` + 平台白名单表最小权限；对其他 schema（含其他应用 schema）无任何权限；由 `deploy-runner` 部署时幂等创建 / 更新密码，仅注入该应用容器 `DATABASE_URL`。
- 应用连接串 `postgresql://xingyu_app_<key>:<pwd>@postgres:5432/xingyu?schema=app_<key>`（`?schema=` 置 `search_path=app_<key>`）；迁移由 `deploy-runner` 以 `xingyu_migrator` 连接、逐文件事务内 `SET LOCAL search_path TO app_<key>, public`，记录写 `public.app_schema_migrations`；平台 `api` / `worker` 继续用 `xingyu_app` 仅访问 `public`。
- `user_directory` 视图：owner = `xingyu_migrator` + `security_barrier` + 显式租户过滤（`current_setting('app.tenant_id')`），只返回本租户。
- 残余风险（如实记录）：① RLS GUC 可被应用代码 `set_config` 伪造 → P1 依赖单租户自托管，P2 每租户库 / 角色；② 应用间网络互访 → W2 可选加固（`xingyu-app-<appKey>` 内部网仅 api 接入）；③ 沙箱不注入真实密钥 + env 断言（W2）。

**协作与文件（v1.0 新增，P1）**

| 实体 | 关键字段 | 说明 |
|---|---|---|
| `Notification` | id、tenant_id、user_id、type（trip.submitted / trip.approved / trip.rejected / trip.withdrawn / dev.gate.pending / deploy.succeeded / deploy.failed / todo.assigned / todo.reassigned）、title、body、link、ref_type、ref_id、read_at、created_at | 站内消息通知；模板与发送记录留痕 |
| `NotificationPreference` | id、user_id、type、enabled | 用户可按类型开关通知 |
| `TodoTask` | id、tenant_id、user_id（当前处理人）、type（trip.approval / dev.spec_confirm / dev.plan_confirm / dev.code_review / dev.test_confirm / deploy_failure / confirmation_reassigned）、ref_type、ref_id、source、created_at、due_hint、status（open / done / reassigned）、done_at、reassigned_from | 待办任务；按当前用户权限过滤；完成自动进已办；改派留痕 |
| `FileObject`（含附件） | id、tenant_id、storage_key、storage_backend（local 默认；对象存储 P1 只留接口不实现，D6 ②）、name、mime、size、version、parent_file_id、ref_type、ref_id、uploaded_by、status（active / archived）、created_at、deleted_at | 统一文件库与业务附件（出差申请附件 ref_type = trip_request）；私有存储、鉴权下载、重传新版本；默认值（env 可覆盖，D6 ①）：单文件 ≤10MB、白名单 jpg / png / webp / pdf、单出差申请 ≤5 个、租户配额 1GB |

## 11. 埋点与数据

**既有（v0.3）**：`portal.route`、`portal.feedback`、`action.prepare` / `action.execute`、`trip.created` / `trip.approved` / `trip.rejected` / `trip.withdrawn`、`creator.generate`、`app.deploy.started` / `app.deploy.succeeded` / `app.deploy.failed` / `app.rollback`、`capability.registered`、`audit_events`。

**AI 开发链路事件（P1）**

| 事件 | 关键属性 | 用途 |
|---|---|---|
| `dev.session.started` | session_id、actor、role | 转化率分母 |
| `dev.spec.updated` / `dev.spec.confirmed` | session_id、spec_version、duration_ms | S1 转化 / 时长 |
| `dev.plan.generated` / `dev.plan.commented` / `dev.plan.confirmed` / `dev.plan.rejected` | plan_version、spec_version、duration_ms、actor | S2/S3 指标 |
| `dev.code.generated` / `dev.code.edited` | code_version、plan_version、duration_ms、template_version、model、prompt_hash | S4 指标、首次生成通过率分母 |
| `dev.code.review.approved` / `dev.code.review.rejected` | code_version、plan_version、reviewer、comments_count、duration_ms | 首次生成通过率、打回率 |
| `dev.test.started` / `dev.test.finished` | run_id、code_version、case_count、pass / fail、coverage、duration_ms、image_version / template_version、exit_code、peak_resources（cpu / mem）、logs_ref | 测试通过率 / 覆盖率 / 沙箱留痕 |
| `dev.sandbox.failed` | run_id、reason（timeout / non_zero_exit / no_report / infra）、retry_count | 沙箱失败分类 / 重试 |
| `dev.test.confirmed` | code_version、test_run_id、report_hash、actor、duration_ms | 人工确认耗时 |
| `dev.deploy.unlocked` / `app.deploy.*` | code_version、deployment_id、duration_ms | 系统处理时长 / 端到端自然时长 |
| `app.deploy.published` | app_key、deployment_id、capability_count、publish_to_matchable_ms | 同事务自动发布 + 能力注册（D2） |
| `app.migration.blocked` / `app.deploy.rollback` | app_key、version、reason | 非加法迁移被拒 / 回滚（mode=rollback）留痕 |
| `dev.step.failed` | step（S1–S8）、error_code、retry_count | 失败 / 重试分析 |
| `dev.confirmation.reassigned` | gate、artifact_version、from_user、to_user、actor | 改派留痕 |
| `dev.preview.adjusted` | session_id、artifact_type（DesignPlan / CodeVersion）、from_version→to_version、diff_hash、actor | F38 预览对话调整留痕 |
| `notify.sent` / `notify.read` / `notify.clicked` / `notify.preference.updated` | user_id、type、ref_type、ref_id、channel=in_app、enabled | 通知触达 / 已读 / 开关 |
| `todo.created` / `todo.completed` / `todo.reassigned` | user_id、type、ref_type、ref_id、from_user→to_user | 待办生成 / 完成 / 改派 |
| `file.uploaded` / `file.downloaded` / `file.renamed` / `file.archived` / `file.version.created` | file_id、ref_type、ref_id、mime、size、version、actor | 文件 / 附件操作留痕 |

- 敏感数据：不存门户输入原文与出差申请事由原文到分析表（哈希 / 长度）；对话原文脱敏且保留期可配置；审计参数脱敏。
- 看数方式：P1 用管理端查询 + 导出 CSV；看板 P2/P3 再定。

## 12. 待确认问题（全部落定：已定（老板 2026-12-20）/ 已定（PM 2026-12-20）/ 按建议执行）

> **已无待确认项**：v1.1 的 D3 / D5 / D7 已按老板 2026-12-20 答复落定（第 20–22 条）；第 5 / 6 / 7 条已落定（先内部自测、按本地数据库、按假设推进）。后续变更走 PR。
>
> 架构修订 v1.1 已定项（PM 2026-12-20 确认）：D1 平台本体模块化单体 + 业务应用独立容器经网关 `/app/:appKey/*`；D2 部署健康检查通过并切换活跃指针即自动发布并注册能力（同事务，无二次发布按钮）；D4 `sandbox-runner` / `deploy-runner` 自身挂 docker.sock 为 P1 已接受风险；D6 默认值（附件限额 / 导出格式 / 线框 DSL / 覆盖率分母 / deploy_failure 待办 / `app.deploy` 权限）。D7 按曹操冻结版架构 v1.1 §13.4 **P1-M 按现有团队最小范围**执行（11 条降级 + P1.5 + 再砍清单 A–E + 细化的 W3 / W4 门禁，见 §8.1）。

| # | 问题 | 结论 | 状态 / 谁定 |
|---|---|---|---|
| 1 | **P1 是否接受 6 周？** 如要更快，砍什么？ | **接受 6 周**（老板 2026-12-20）。P1 保持 6 周时间盒；按 D7 执行 **P1-M 最小范围**（§8.1，架构 v1.1 §13.4）：**11 条降级 + 细化的 W3 / W4 门禁 + 再砍清单 A–E**（门禁不过 PM 24h 内拍板；最后手段工期 +1–2 周需老板 / PM 明确批准）；原砍单顺序已细化为再砍清单 A–E（F33 + F39 → F40 → F21 手改 → F18 线框 → F16 下线 / 回滚 UI）；降级掉的 UI / 能力顺延 **P1.5（W7–W8，需老板 / PM 知情）**。 | 已定（老板 2026-12-20；P1-M 架构冻结 2026-12-20） |
| 2 | **AI 生成代码 / 自动化测试的模型与沙箱算力预算？** | 模型：**试点使用老板本地部署的 DeepSeek，不设月预算上限**（老板 2026-12-20）；开源场景使用者自配（BYO key）；保留可关闭模型降级。代码生成 = 基座模板 + 规约驱动，F20 零 LLM（LLM 只在 F17 规约抽取与 F18 方案文本；老板 2026-12-20 确认 + 架构 v1.1）；沙箱形态 = 服务端同机 `sandbox-runner` 一次性隔离容器组；主机按 D3（主机最低 4C / 8GB / 40GB SSD，Linux + Docker Compose v2，沙箱 app 1C / 1GB）；人力按 D7（现有团队 + 新增张良负责桌面端；2026-12-20 老板定）；P1-M：沙箱只跑关键 API 用例 + 1–2 条 Playwright 冒烟，覆盖率只记基线（§8.1）；本地 DeepSeek 主机 / GPU 算力列入依赖（§13）。 | 已定（老板 2026-12-20；架构 v1.1 P1-M 细化已并入） |
| 3 | **代码 review / 测试确认由谁做——客户方工程师还是我方？** | **由使用方（客户 / 用户方）用户做**：G3 代码 review 由使用方开发者 / 工程师或指定 reviewer（`dev.code.review`），G4 测试报告确认由有 `dev.test.confirm` 权限的使用方用户；我方只提供引导与工具（review checklist、测试报告解读、培训），不代做 review。P1 内部自测由团队自己扮演使用方。 | 已定（老板 2026-12-20） |
| 4 | **是否接受首期 AI 开发只对出差申请单示例走通（P1 不做通用多模块）？** | 接受（老板 2026-12-20 答「是」）；P1 只做出差申请单一条纵切，P2 再接第二个非演示模块验证可复制。 | 已定（老板 2026-12-20） |
| 5 | 首批哪 3 家试点中小企业？数据与预算？ | **无客户名单，先内部自测**（老板 2026-12-20 答「没有名单，先自己做产品测试」）：P1 不开客户试点，团队自己扮演申请人 / 审批人 / 需求方，用测试数据把出差申请单全流程走通；开源后招募试点（3 家左右）放 P1 之后。试点数据全为测试数据。 | 已定（老板 2026-12-20） |
| 6 | 客户交付慢主要卡在写页面、理清规则、接入系统还是审批上线？ | 无客户访谈（老板 2026-12-20 未安排试点客户）；按评审假设推进（写页面 / 理清规则为主要耗时），后续用内部自测与社区反馈校准。 | 已定（老板 2026-12-20；按假设推进） |
| 7 | 能否接现有身份和数据库、允许代码出平台并被手改？数据能否送外部模型？ | **数据库按平台本地数据库来**，不接现有身份 / 数据库（老板 2026-12-20 答「数据库按照本地数据库来」）；P1 本地账号 + 测试数据；生成代码可手改、可导出；OIDC 后置 P3；模型 = 老板本地 DeepSeek。 | 已定（老板 2026-12-20） |
| 8 | 商业目标 / 主指标？ | 确认（老板 2026-12-20 答「是」）：三层指标 = 产品北极星（门户找功能准确率 top1）+ 商业验证（验收总工时 + 第二个非演示模块采用率）+ AI 开发流程指标（过程指标）。 | 已定（老板 2026-12-20） |
| 9 | 定位口径是否沿用 v0.3（面向中小企业的开源 AI 开发底座 + 超级门户智能体）并把五段闭环写进定位？ | 沿用（老板 2026-12-20 答「是」）；核心能力链为五段（含 AI 对话开发）。 | 已定（老板 2026-12-20） |
| 10 | 需求文档下一步落在哪？ | 落仓库 `docs/prd.md` 定稿 v1.0（现由 v1.1 更新，待 PM 审后落仓库）；后续变更走 PR（老板 2026-12-20 接受）。 | 已定（老板 2026-12-20） |
| 11 | License 选择？ | **MIT**（老板 2026-12-20 答「MIT」）：宽松、简单、对中小企业商用 / 二次开发最友好，生态兼容性最好；不要求衍生作品开源；CI 依赖许可证扫描同步。 | 已定（老板 2026-12-20） |
| 12 | 开源时点：首日开源还是 MVP 闭环后再开源？ | **一直公开**（老板 2026-12-20 答「一直公开」）：仓库自始公开，README 写明进展与路线图，P1 闭环后打 v0.1.0。 | 已定（老板 2026-12-20） |
| 13 | 一键部署目标环境：单机 Docker Compose 是否可接受？ | 接受（老板 2026-12-20 答「接受」）：P1 = 单机 Docker Compose（Linux + Docker），K8s / 多节点后置 P3；内部自测需一台可用 Linux 服务器（试点客户服务器放 P1 之后）。 | 已定（老板 2026-12-20） |
| 14 | 门户是否需要跨应用统一查找（首期只有出差申请单也一样）？ | 按建议执行：门户对所有已发布应用的能力统一查找，P1 只有出差申请单也走同一套代码路径（不写死应用）；denied 命中无权已发布能力用通用文案，不泄露能力名称 / 细节。 | 按建议执行（PM / 大乔可自定，老板知会） |
| 15 | 试点期用哪家模型 API、月预算上限多少？数据能否送外部模型？ | **试点使用老板本地部署的 DeepSeek，不设月预算上限**（老板 2026-12-20）；开源后使用者自配（BYO key）；保留可关闭模型降级；试点数据全为测试数据；本地 DeepSeek 主机 / GPU 算力列入依赖（§13）。 | 已定（老板 2026-12-20） |
| 16 | 出差申请是否需要附件、消息通知、待办、文件管理？ | **都放到 P1**（老板 2026-12-20 追加「消息、待办任务、附件、文件都放到P1」）：F32 附件 / 照片、F33 消息通知 从 P3 移到 P1；新增 P1 F39 待办任务中心、F40 文件管理；导出报表 F34 仍在 P3；邮件 / 第三方通知渠道不强求（留扩展点）；「消息」= 站内消息通知 + 待办联动，不做 IM。 | 已定（老板 2026-12-20） |
| 17 | 开源治理：仓库归属、CLA 还是 DCO、是否接受外部 PR？ | 仓库归**个人 GitHub 组织**（老板 2026-12-20 答「个人组织」）；DCO（不要求 CLA）、接受外部 PR、1–2 名 maintainer 审批为默认执行项（如有异议老板再调）。 | 已定（老板 2026-12-20） |
| 18 | 确认人 / 生成人 / reviewer 是否必须不同的人？ | **已定（PM 2026-12-20）**：P1 允许同一人身兼多角色但记录角色与审计；管理员可改派待确认单并留痕；P2 收紧角色分离（方案确认人 ≠ 生成人、reviewer ≠ 生成人）。 | 已定（PM 2026-12-20） |
| 19 | 自动化测试用例由谁维护？AI 生成的测试可信吗？ | **已定（PM 2026-12-20）**：关键用例（权限 / 安全 / 并发 / 幂等）由基座模板固定维护，断言来自规约、不由 AI 生成；AI 只补业务用例；覆盖率分母 = 生成器产出文件行（D6 ⑤），另列关键用例通过率；P1-M 覆盖率只记基线不设门槛（P1.5 起 ≥70%）。 | 已定（PM 2026-12-20） |
| 20 | **D3 主机规格**：平台主机最低规格与 NFR2 参考机？ | **按架构师方案**（老板 2026-12-20 答「主题配置按照架构师的来」）：主机最低 **4C / 8GB / 40GB SSD**；沙箱 app 容器 1C / 1GB；NFR2「部署 p95 ≤5 分钟、门户路由 p95 ≤2.5s」参考机 = **4C / 8GB / 40GB SSD，Linux + Docker Compose v2**；本地 DeepSeek 主机 / GPU 另计（第 2、15 条）。 | 已定（老板 2026-12-20） |
| 21 | **D5 仓库**：现有 `xingyu-ai-platform` 为旧 Vue2 项目，清空还是新起干净仓库？ | **旧仓库清除掉所有内容重 0 开始**（老板 2026-12-20）：仓库从零开始、旧代码不保留；个人 GitHub 组织、MIT、一直公开。 | 已定（老板 2026-12-20） |
| 22 | **D7 6 周工时**：架构估算后端 74–94 人日，现 1 后端 6 周 ≈30 人日，产能不足，怎么办？ | **人力按照正常来**（老板 2026-12-20）= 按现有团队（后羿 / 鲁班 / 盾山 / 小乔 / 曹操各 1 + 新增张良负责桌面端，2026-12-20 老板定）执行；按曹操冻结版架构 v1.1 §13.4 **P1-M 按现有团队最小范围**：P1-M 最小闭环 + **11 条降级**（§8.1）+ **P1.5（W7–W8）** + 细化的 **W3 / W4 门禁** + **再砍清单 A–E**（门禁不过 PM 24h 内拍板；最后手段工期 +1–2 周需老板 / PM 明确批准）；工作量 BE ≈29.25–29.75 / 30 人日（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）、FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）、QA 12.0 / 30；W1 只做最小集（W1-14 → W2 第 2 天、W1-16~20 / 22 → W2 前半、W1-27 暂停）；如实写明：6 周按现有 1 后端 1 前端 1 测试产能不足。 | 已定（老板 2026-12-20；P1-M 架构冻结 2026-12-20） |

## 13. 依赖、风险与里程碑

**外部依赖**

- 模型（对话 / 方案 / 代码生成 / 门户选候选；不可用时走别名 / 菜单降级）—— **试点 = 老板本地部署的 DeepSeek，不设月预算上限（老板 2026-12-20 已定）**；开源使用者自配（BYO key）。**主机 / GPU 算力**：本地 DeepSeek 所需的 GPU 主机与显存 / 并发规格列为依赖（§12 第 2、15 条）。
- 测试沙箱 / 部署 runner（P1 已定，曹操 2026-12-20；架构 v1.1 细化）：服务端同机 `sandbox-runner` 一次性隔离容器组（NFR6）+ `deploy-runner`（D1 / D2，挂 docker.sock，D4）；不单独开沙箱服务器（P3）；主机按 D3 已定——最低 4C / 8GB / 40GB SSD，Linux + Docker Compose v2，沙箱 app 容器 1C / 1GB，沙箱峰值 ≈4–4.5GB。
- 试点 / 自测：**P1 不开客户试点，先内部自测**（团队扮演申请人 / 审批人 / 需求方，测试数据）；开源后招募试点（3 家左右，P1 之后）—— PM / 大乔，W6 起；内部自测需一台 Linux 服务器。
- 开源治理：License **MIT**、仓库归**个人 GitHub 组织**、**仓库从零开始（旧仓库清除掉所有内容重 0 开始，旧代码不保留，D5 老板 2026-12-20 已定）**、一直公开；DCO / 接受外部 PR / 1–2 名 maintainer 默认执行（§12 第 11、17、21 条）—— 开源前落 `LICENSE` / `CONTRIBUTING`。
- 曹操架构修订 v1.1 冻结版（按现有团队最小范围 P1-M，2026-12-20）：D1 / D2 / D4 / D6 已定并入本稿；生成器（packages/generator-core + templates/app-base + @xingyu/app-sdk）、部署 / 沙箱细化、数据模型（§10）；**§13.4 P1-M：最小闭环、11 条降级、P1.5（W7–W8）、细化 W3 / W4 门禁、再砍清单 A–E、工作包人日（BE ≈29.25–29.75 / 30（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）、FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）、QA 12.0 / 30）**；**W1 契约冻结与 issue 表（《W1 契约冻结清单与 Issue 拆解》§3.1 W1 最小集 + 顺延项）**；D3 / D5 / D7 老板 2026-12-20 已定，已并入本稿；**DB 跨应用隔离已采纳（W1-05 C4 §0，PM 2026-12-20）**：每应用 schema app_<key> + 运行角色 xingyu_app_<key> + 迁移 xingyu_migrator，BE ≈1.0–1.5 + QA 0.5 人日，排进 W2 最前端、不晚于 F16 实现；任何延期立即触发再砍清单 A（F33 + F39 顺延，省 BE 1.5–2）。
- 人力（D7，老板 2026-12-20「人力按照正常来」）：按现有团队后羿 / 鲁班 / 盾山 / 小乔 / 曹操各 1 + 新增张良负责桌面端（2026-12-20 老板定）；P1 保持 6 周时间盒 + **P1-M 11 条降级 + 细化 W3 / W4 门禁 + 再砍清单 A–E + P1.5（W7–W8，需老板 / PM 知情）**；W1 只做最小集（W1-14 → W2 第 2 天、W1-16~20 / 22 → W2 前半、W1-27 暂停）；工作量 BE ≈29.25–29.75 / 30 人日（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）、FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）、QA 12.0 / 30——任何新增需求或 2 天以上阻塞都会击穿 6 周时间盒。

**里程碑（P1，自开工起 6 周）**：W1 规范 / 骨架 / 开源脚手架（最小集）→ W2 身份 + F17 对话 + F0 / 应用清单 → W3 F18 / F19 + F20 + F3 / F6 / F7 → W4 F21 / F22 / F23 / F24 → W5 F16 + F4 / F5 + 端到端（F8 顺延 P1.5）→ W6 验收 + 内部自测 + 开源发布准备；**P1.5（W7–W8）** 补回降级项。

**风险与缓解**

| 风险 | 影响 | 缓解 | 负责人 / 节点 |
|---|---|---|---|
| P1 6 周内要交付 F17–F24 + F0 + F16 + 门户 + F32 / F33 / F39 / F40 | 延期 | **人力按现有团队（后羿 / 鲁班 / 盾山 / 小乔 / 曹操各 1 + 新增张良负责桌面端，D7 调整 2026-12-20 老板定）；范围按曹操冻结版架构 v1.1 §13.4 P1-M 收敛：P1-M 最小闭环 + 11 条降级 + P1.5（W7–W8）+ 细化的 W3 / W4 门禁 + 再砍清单 A–E（门禁不过 PM 24h 内拍板；最后手段工期 +1–2 周需老板 / PM 明确批准）**；W3 末门禁（契约与实现一致、RLS 越权过、F20 产物经 deploy-runner 走通 build→migrate→start→health→切流→能力注册→门户别名 navigate、回滚演练 1 次、沙箱空跑 / 镜像离线构建过）；W4 末门禁（F17→G1→F18→G2→F20→G3→F22→F23→G4→F16→门户 confirm_action 全链路通、三条护栏直调 API 被 409 / 403 且留审计、沙箱隔离清单 + 关键用例 100% + fail closed、部署失败旧版继续 + 回滚成功、通知 / 待办 / 附件冒烟）；只做出差申请单一条纵切最小实现；每周五评审；**工作量 BE ≈29.25–29.75 / 30 人日（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）、FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）、QA 12.0 / 30；架构估算后端 74–94 人日 vs 现 1 后端 6 周 ≈30 人日，6 周按现有 1 后端 1 前端 1 测试产能不足（如实写明）** | PM / 大乔 / 每周 + W3 / W4 门禁 |
| 代码生成质量低（首次 review 通过率低） | 返工、review 瓶颈 | 基座模板 + 规约占位；生成范围受控；P2 F28 优化 | 后羿 / 曹操 / W4 起 |
| 测试沙箱安全 / 算力 | 安全事故 / 成本 | 服务端 `sandbox-runner` 一次性容器组（NFR6）：`--internal` 无外网、非 root、`--read-only` + tmpfs、`--cap-drop=ALL`、`no-new-privileges`、pids / CPU / 内存限额（builder 2C / 2GB / 4min + 临时 Postgres 0.5–1C / 512MB–1GB + app 1C / 1GB + test 2C / 2GB / 5min，总硬超时 10min）、只挂只读工作副本、无秘密挂载、沙箱容器不挂 docker.sock、runner 自身挂 docker.sock（D4）；仅基础设施错误重试 1 次；固定安全用例 | 后羿 / 曹操 / W4 |
| Docker 共享内核非硬安全边界；`sandbox-runner` / `deploy-runner` 自身必须挂载 docker.sock（≈主机 root） | 沙箱逃逸 → 宿主 / 平台数据风险 | **P1 已接受风险（D4）**：单租户自托管 + 管理端受信 + 先生成代码过 G3 review + 沙箱无密钥 / 无外网 + 非 root / cap-drop / 只读；退出路径：gVisor（`--runtime=runsc`）或独立 runner 放 P3 | 曹操 / 后羿 / P3 复审 |
| 依赖预烧进沙箱镜像与资源限额实测（F22 隐性大头） | 排期延期 / 限额不准 | 镜像版本与基座模板版本绑定；出差申请示例连跑 5–10 次按 P95×1.5–2 校准限额、硬超时 P95×2；P1 不允许生成代码临时加新依赖；排期留 buffer（W4 起，W6 缓冲） | 后羿 / 盾山 / W4–W6 |
| 确认门被绕过（UI 或 API） | 流程失控 | 服务端强制校验 + 测试用例覆盖三条护栏；审计 100% | 后羿 / 盾山 / W4 |
| 确认人 / reviewer 成为瓶颈（代码 review 与测试确认由使用方用户做；P1 内部自测由团队自己扮演使用方） | 流程停滞 | 指定 reviewer 与 backup 确认人；待办提醒（F39）+ 通知（F33）；SLA（确认 ≤10 分钟）；我方提供 review checklist 与引导 | 大乔 / PM |
| 门户 LLM 误路由（尤其写动作） | 正确性 / 安全事故 | 白名单候选 + 别名快路径 + 写操作确认 + golden set 回归；错误执行率必须 0 | 后羿 / 每次迭代 |
| 一键部署失败损坏环境或数据 | 服务不可用 / 数据丢失 | 迁移前 pg_dump 备份 + 只许加法迁移（app_schema_migrations）；单事务切活跃指针 + 自动发布；失败状态 failed、保留旧版本继续服务；回滚新建 mode=rollback 记录复用旧制品（P1-M：回滚 = 切回上一成功版本，不做任意历史版本选择 UI）；同应用部署互斥（部分唯一索引 + advisory lock） | 后羿 / 盾山 / W4–W5 |
| 部署目标环境差异 | 装不上 / 跑不起来 | P1 限定 Linux + Docker 单机 Compose；参考机 = 4C / 8GB / 40GB SSD，Linux + Docker Compose v2（D3）；快速开始脚本 + 环境检查 | 后羿 / W1 |
| 开源泄露密钥或客户数据 | 安全事故 | 密钥不入库、`.env.example`、CI 密钥扫描、demo 数据无真实信息、SECURITY.md | 大乔 / 后羿 / W1 起 |
| License / 版权归属（MIT） | 开源合规 | 已定 **MIT**（老板 2026-12-20）；只用自有代码与 MIT 兼容依赖；依赖许可证扫描进 CI | 大乔 / 后羿 / W1 起 |
| 语义元数据缺失导致 P2 跑偏 | 识别不准 | 质量门禁 + owner 签字；先精雕 2–3 个示例模块 | 后羿 / P2 |
| 内部自测效果有限（无真实客户 / 无真实数据） | 验证强度不足 | P1 先内部自测（团队扮演申请人 / 审批人 / 需求方，测试数据）；开源后招募试点（3 家左右，P1 之后）用真实客户校准 | 大乔 / PM / P1 之后 |
| 范围蔓延（P2/P3 提前） | 延期 | 严格按 P1-M 范围；**不得静默加范围**，新增需老板或 PM 同意并改写本稿；门禁不过按再砍清单 A–E 执行 | PM / 持续 |
| RLS 形同虚设 / 跨应用越权（superuser 连接、应用共享角色） | 越权泄露 | 非 owner 角色、无 BYPASSRLS、事务内设上下文；每应用独立 schema app_<key> + 每应用运行角色 xingyu_app_<key>（仅本 schema + 平台白名单）；网关剥离 Cookie / Authorization 不转发应用容器；越权用例进 CI | 后羿 / 盾山 / 每迭代（W2 起） |
| 本地 DeepSeek 主机 / GPU 算力与数据合规 | 算力不足 / 合规风险 | 试点模型 = 老板本地 DeepSeek（不设月预算上限）；GPU 主机 / 显存规格按 D3 另计并先行确认；可关闭模型降级；试点数据全为测试数据；开源 BYO key | 老板 / 后羿 / 立项前 |
| **D7 6 周工时 / 产能缺口**（老板 2026-12-20 定：人力按正常来 = 现有团队） | 6 周交付不了 | 按现有团队（后羿 / 鲁班 / 盾山 / 小乔 / 曹操各 1 + 新增张良负责桌面端，2026-12-20 老板定）执行 **P1-M（架构 v1.1 §13.4）**：P1-M 最小闭环 + 11 条降级 + P1.5（W7–W8，需老板 / PM 知情）+ 细化 W3 / W4 门禁 + 再砍清单 A–E（门禁不过 PM 24h 内拍板；最后手段工期 +1–2 周需老板 / PM 明确批准）；工作量 BE ≈29.25–29.75 / 30 人日（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）、FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）、QA 12.0 / 30，不得静默加范围；W1 只做最小集；如实写明：架构估算后端 74–94 人日 vs 现 1 后端 6 周 ≈30 人日，6 周按现有 1 后端 1 前端 1 测试产能不足 | 老板 / PM / W3–W4 门禁 |
| **D3 主机规格**（已定：按架构师方案） | 装不上 / 沙箱 OOM | 主机最低 4C / 8GB / 40GB SSD，Linux + Docker Compose v2；沙箱 app 容器 1C / 1GB；沙箱峰值 ≈4–4.5GB；本地 DeepSeek 主机 / GPU 另计 | 后羿 / 立项前 |
| **D5 仓库**（已定：旧仓库清除掉所有内容重 0 开始） | 误把旧代码当基座 | 仓库从零开始、旧代码不保留；开源仓库 License MIT / 个人 GitHub 组织 / 一直公开 | PM / 大乔 / 开源前 |

## 14. 附录：术语表

| 术语 | 含义 |
|---|---|
| 五段核心能力链 | 标准 AI 开发底座 → AI 对话开发 → 一键部署 → 发布后能力自动进能力注册表 → 超级门户智能体 |
| ModuleSpec（模块规约） | 结构化模块定义：字段 / 角色 / 权限点 / 状态机 / 必填校验 / 页面清单；与 F0 规约同格式；有版本 |
| DesignPlan（设计图与方案） | ER 图、页面线框（P1 = 声明式 JSON schema + 4 类固定页面 list / form / detail / action，D6 ④；W1 由小乔 + 鲁班 + 曹操定稿；P1-M 按架构 v1.1 §13.4 只读 3 类 list / form / detail）、状态机 / 流程图（Mermaid）、接口与权限方案；声明式渲染、导出格式 Markdown + HTML（存 FileObject）+ Mermaid 源 + JSON（不做 PDF / 图片，D6 ③；P1-M 导出顺延 P1.5）、有版本、确认后冻结 |
| CodeVersion | 基于基座生成的代码产物版本；绑定 plan / spec 版本；可手改、回退 |
| 确认门 G1–G4 | G1 规约确认 / G2 方案确认 / G3 代码 review 通过 / G4 测试报告人工确认 |
| CodeReview | 平台内 diff、文件级评论（P1-M 按架构 v1.1 §13.4；行级评论顺延 P1.5）、通过 / 驳回的记录；绑定 plan_version + code_version |
| TestRun / TestReport | 沙箱测试执行记录 / 绑定 code_version 的测试报告 |
| DevConfirmation | 通用确认记录（gate、artifact、version、content_hash、who、when） |
| golden set | 门户路由回归用例集（≥20 条，含越权 / 歧义 / 写诱导 / 提示注入）；P3 RSI 扩展到 RAG / 意图 50–80 条 |
| P1 / P2 / P3 | 三个迭代（本版）：闭环跑通 / 可靠与智能增强 / 运营与规模；不是优先级标签 |
| OS / NFR | 开源与交付要求编号 / 非功能需求编号 |
| 关键用例 | 权限 / 安全 / 并发 / 幂等用例，由基座模板固定维护、断言来自规约、不由 AI 生成 |
| 生成器产出文件行覆盖率 | 覆盖率分母写死为生成器产出文件行（不含基座 / 依赖 / 测试代码；D6 ⑤） |
| 系统处理时长 / 端到端自然时长 | 自动步骤之和（主过程指标） / 含人工等待的实际经过时长（只陈述、不设目标） |
| 部署前预览环境（F37） | P2 的隔离预览实例（预览与对话调整入口），不注册能力、不入门户、不写生产数据 |
| 预览中 AI 对话调整（F38） | 在 F37 预览里用对话改页面 / 代码 → 新版本 + diff 可回退 → 仍需过 G3 → F22 → G4 才可部署；限基座模板 / 规约内，不自由写代码、不动已部署版本与生产数据 |
| sandbox-runner | 服务端测试沙箱编排组件（P1）：串行消费测试任务（并发 = 1），每次启动一次性隔离容器组（builder 2C / 2GB / 4min + 临时 Postgres 0.5–1C / 512MB–1GB + app 1C / 1GB + test 2C / 2GB / 5min 含 Playwright，总硬超时 10min，`--internal` 无外网），跑完 `docker rm -f` 清理；自身挂 docker.sock（D4）；见 NFR6 |
| deploy-runner | 服务端部署编排组件（P1，D1 / D2）：消费一键部署任务，串行执行物化 → builder 离线构建 → pg_dump 备份 + 只许加法迁移 → 起新容器 → /healthz → 单事务切活跃指针 + 自动发布 + 注册 → 停旧容器；自身挂 docker.sock（D4） |
| 平台网关 `/app/:appKey/*`（D1） | 经平台网关路由到业务应用独立容器（业务应用不发布端口、共享 PG（每应用独立 schema app_<key> + 每应用运行角色 xingyu_app_<key>，仅本 schema + 平台白名单最小权限）+ 相同 RLS 契约、同事务审计经 app-sdk） |
| 线框 DSL（D6 ④） | 声明式 JSON schema + 4 类固定页面（list / form / detail / action），W1 由小乔 + 鲁班 + 曹操定稿；用于 F18 / F37 / F38；P1-M：F18 线框只读渲染 3 类固定页面（list / form / detail + action-dialog 定义） |
| generator-core / templates/app-base / app-sdk | `packages/generator-core`（F0 CLI 与 F20 共用生成器）、`templates/app-base`（标准基座模板）、`@xingyu/app-sdk`（业务应用接入 SDK，同事务审计）；F20 零 LLM |
| artifact-validator | F0 / F20 生成物校验：路径 / 扩展名 / 大小 / 依赖白名单 / 禁脚本禁 eval / 权限码 ⊆ 规约 |
| templateVersion | 基座模板版本，绑定 CodeVersion / TestRun / Deployment 与镜像 tag |
| app_schema_migrations / active_deployment_id | 只许加法迁移记录表 / 应用当前活跃部署指针（单事务切换 + 自动发布，D2） |
| app_<key> / xingyu_app_<key> / xingyu_migrator | 每应用独立 schema / 每应用运行角色（仅本 schema + 平台白名单最小权限，无 BYPASSRLS）/ 迁移角色（deploy-runner 执行应用迁移，SET LOCAL search_path TO app_<key>, public） |
| D1–D7（架构修订 v1.1） | 曹操架构修订决策项：D1 模块化单体 + 业务应用独立容器经网关；D2 部署即自动发布注册；D3 主机规格（已定：最低 4C / 8GB / 40GB SSD，Linux + Docker Compose v2，沙箱 app 1C / 1GB）；D4 runner 挂 docker.sock 为 P1 已接受风险；D5 仓库从零开始（旧代码不保留，已定）；D6 默认值；D7 人力按现有团队 → P1-M 最小范围（§13.4：11 条降级 + P1.5 + W3 / W4 门禁 + 再砍清单 A–E，已定） |
| P1-M（架构 v1.1 §13.4） | 按现有团队最小范围（D7 已定）：P1-M 最小闭环 + 11 条降级清单；6 周时间盒 + W3 / W4 门禁 + 再砍清单 A–E；工作量 BE ≈29.25–29.75 / 30（含 Q14 DB 跨应用隔离 BE ≈1.0–1.5；余量 0.25–0.75，几乎归零；任何延期立即触发再砍清单 A）、FE 25.5–26.25 / 30（含端拆分 +2.0–2.75；另加联调 / 评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日；FE 不再接受新增范围，超 2.75 或暴露额外工作触发再砍清单）、QA 12.0 / 30 人日 |
| P1.5（W7–W8） | P1 6 周时间盒之后、P2 之前：补回 P1-M 降级的 UI / 能力（F8、导出、后台完整页、行级评论 / 并排 diff、F33 偏好 / 模板管理、F39 改派 UI、F40 版本 / 配额 / 独立文件页、F18 线框完整交互、完整 e2e 矩阵 + 覆盖率门槛、任意版本回滚 UI、模板版本化、压测调优）；需老板 / PM 知情 |
| 出差申请单（F2，示例业务） | **定位（老板 2026-12-20）：平台整体验收的示例用例，不是产品重点**；首期唯一示例：申请人提交 / 查看 / 撤回；审批人通过 / 驳回并填审批意见；状态机 PENDING → APPROVED / REJECTED，PENDING → WITHDRAWN；能力 key `trip.request.*`； |
| 消息通知（F33） | 站内消息中心 + 未读角标 + 通知铃铛；状态变更 / 确认门待确认 / 部署结果 / 待办指派改派触发；可跳转、已读未读；不是 IM 聊天；P1-M：站内通知 + 已读，无偏好 / 模板管理 UI（偏好表与 API 保留默认全开） |
| 待办任务中心（F39） | 我的待办（待审批出差申请、待确认规约 / 方案 / 测试报告、待 review 代码、部署失败 / 改派确认单）+ 已办 / 我发起的；完成后自动移出；可改派（留痕）；P1-M：改派仅 API + 审计 |
| 文件管理（F40）/ 附件（F32） | 统一文件库（上传 / 下载 / 重命名 / 归档 / 业务关联 / 权限 / 版本 / 配额 / 审计）；出差申请与开发流程可上传附件；私有存储、鉴权下载；P1-M 最小集：上传 / 下载 / 重命名 / 归档 + 鉴权下载（无版本链 UI / 配额管理 UI / 缩略图 / 预览） |
| 开发端（apps/web-dev） | P1 两个 Web 端之一（老板 2026-12-20「P1 拆分吧」，§1 端规划；ADR-11）：`/dev/*`；面向需求方 / 开发者 / 平台管理员——开发智能体工作台（F17–F24：会话工作台 G1→G2→G3→G4→部署）+ 管理后台只读最小页（F7）；与运行端同一平台域名、共用 `/login` 与 Cookie 会话、共享 packages/ui（含 PageRenderer）与 packages/api-types |
| 运行端（apps/web-portal） | P1 两个 Web 端之一（§1 端规划；ADR-11）：`/portal/*` 与 `/login*`（`/login` 页面归运行端；`/` → 302 `/login`；登录页调 `/me` 按 D-A 落地）；面向业务使用者——超级门户（F4 / F5：⌘K 命令框 + 菜单兜底 + 五态含 denied + confirm_action）+ 已发布业务应用入口（经网关 `/app/:appKey/*`，应用页壳归运行端，复用 W1-04 线框渲染器）；与开发端同一平台域名、共用 `/login`、共享 packages/ui 与 packages/api-types；P1 不做移动原生端；桌面端见「桌面端（Electron）」；移动端适配 P3 |
| 桌面端（Electron，apps/desktop） | P1 第三个客户端形态（老板 2026-12-20「P1 要有桌面端，Electron 技术栈的」；§1 端规划；ADR-12）：Electron 壳加载平台同域 Web 两端（开发端 `/dev/*`、运行端 `/portal/*` 与 `/login*`），启动加载根 `/`（`/` → 302 `/login`，Web 登录页调 `/me` 按 D-A 权限落地，壳不判权限），复用同一 `/login` 与 Cookie 会话，登录 / 登出 / 两端切换同 Web；`apps/desktop` 独立入口（main + 最小 preload），electron-builder 出 macOS dmg + zip（arm64 + x64）与 Windows nsis（x64）、未签名，`XINGYU_PLATFORM_URL` env 注入 + 地址页；不做 Flutter / 原生重写、不做独立账号 / 权限 / 接口、不做托盘 / 开机自启 / 原生通知 / 原生菜单 / 自动更新 / 签名 / 深链（P1.5 / P3），Linux 桌面不做；P1 内部测试包（最小范围）；安全基线 contextIsolation / nodeIntegration=false / sandbox / CSP / IPC 白名单仅 `xingyu:openExternal` |
