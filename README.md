# 星宇AI 开发平台

![星宇AI 开发平台](assets/brand/lockup-cn-light.svg)

**面向中小企业的开源 AI 开发底座 + 超级门户智能体：按标准快速开发业务应用，一键部署，发布后由智能体用自然语言精准定位功能。**

*Open-source AI development base for SMBs — build by conversation, deploy in one click, find any feature by asking.*

> **状态：开发中（W2 · 基座身份 / 对话开发 / 规约 / 应用清单）**。W1 已落库并完成 W1-10 契约评审定稿（2026-12-21，C1–C8 / W1-04 / ADR-10 冻结）：文档基线（`docs/`）、契约与 ADR（`docs/architecture/`）、品牌资源（`assets/brand/`）、OS1–OS8 开源文档与 monorepo 脚手架。W2 第一批已合入 main（PR #164，CI 绿）：C4 手写迁移与 RLS、认证 / 会话 / CSRF、文件上传、种子与 `demo:reset`、队列 outbox、`@xingyu/app-sdk`、`generator-core`、`templates/app-base`（含 critical / business 测试）、两端前端登录落地与门户五态、桌面端增量；W2 第二批已随 PR #165 合并 main（`a51f7c2`，CI 绿）：W1-16 runner 骨架（`apps/api/src/runner.ts` + `runner/`）、worker 入口 `apps/api/src/worker.ts`（`node dist/worker.js`：outbox 定时扫描默认 5s + `dev.plan.generate` 消费占位 + 非法 payload 审计 `dev.step.failed`，`WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED` 可调）、`queue/invalid-payload-audit.ts`、7 服务 `docker/compose.yml`（`sandbox-runner` / `deploy-runner` + `xingyu-data` 卷 + internal `xingyu-apps` 网络；worker 仅 `xingyu-net`、非 root、无 `SESSION_SECRET`；未实跑）、前端真实 DTO 与 API 对接（web-dev 会话 / 详情接真实 dev-sessions，门户仍 mock）+ W2 视觉走查对齐、桌面端主框架 5xx 落本地错误页、`docs/qa/` 验收报告与脚本；架构基线同步 v1.0.1（契约变更 C7-2026-12-21-01：门户 execute body `{ confirmationId, comment? }`，评论按 ModuleSpec `commentField` 写入 tool params、不入 `params_hash`）。2026-12-22 契约补丁 C3/C7/C8-2026-12-22-01 已落盘工作区（模型配置管理 + F17 最小对话开发）：权限码 25（新增 `platform.model.manage` 仅 `platform_admin`）、平台表 30（新增 `model_configs` #30）、`module_specs.missing_items`，PRD 升 v1.4（997 行 / 205,863 字节 / md5 `3de3635e237d52eb4f8f5774001f446e`，E22–E23）；架构 `docs/architecture.md` v1.0.2 工作树已含契约补丁，但其需求基线行仍写 v1.3（待曹操 / PM 同步）。W3 第二批（PR #167 合并 `3a2bddd` / head `458ade5`；后羿 `5c873e4` + `acc4126` + 鲁班 `602deff`；CI 实测待回填）：门户五态与动作确认真实 API（route / menu / prepare / execute / cancel；execute 支持 `comment`、`Idempotency-Key` 24h 重放；prepare 拒 `params[commentField]` 422）、门户限流（route 默认 20/min、execute 默认 30/min，每用户 60s 滑窗，env 可调）、管理只读端点（`GET /api/v1/admin/audit/events`、`/admin/dev/sessions`、`/app-deployments/:id`、`/admin/todos|files`、`/apps` 系等，契约 §7.11 路径）、迁移 `20261221000200_action_confirmation_params`、根 `pnpm gen:types` 与 CI 无 diff 检查、`GET /api/openapi.json`（生产需管理员会话）、runner R-1..R-3 加固（network 必填 / 默认 `--user 1001:1001` / 镜像白名单 / `--pull never` / env 黑名单扩展）、compose api 挂 `xingyu-data:/data/files` + 透传 `LLM_*`（Q-2）+ api/migrate `user: 1000:1000`；前端管理只读页全部接真实 API、门户 execute 校验 comment（门户默认仍 `VITE_PORTAL_MOCK`，可切真实接口）；测试计数 api 12 files/169（w3.integration 19、portal-unit 19 等）、web-dev 4 files/21、web-portal 3 files/24、ui 53、desktop 40（本地口径，CI 实测待回填）。F17 对话开发、网关 / 部署 / 沙箱实际运行链路在 W3–W6 合入，**尚未发布首个可运行版本**。本 README 的快速开始为最终形态口径（对齐 `docs/development.md` §2 与 `docs/architecture.md` §12.5），落地后即可照此 10 分钟跑起平台。

## 这是什么

一句话：**开源、可自托管、MIT、数据不出域**的 AI 开发底座——身份 / 权限 / RLS / 审计 / 能力注册表 / 部署开箱即用，需求方用自然语言对话 → 方案确认 → 基于基座生成代码 → 人工 review → 自动化测试 → 报告确认 → 一键部署 → 发布后能力自动注册 → 超级门户用自然语言精准定位并确认执行。

**定位澄清**：业务应用不是平台的重点——**平台本体**（基座、生成器、网关、能力注册表、门户、部署、沙箱、权限与审计）才是产品主体。仓库里的**出差申请单**只是 P1 用来验收整体平台的**示例 / 测试用例**，不是交付重点；平台不为它开特例，**第二模块零改平台即可接入**是通用性验收方向。

## 五段闭环

| 段 | 名称 | 做什么 |
|---|---|---|
| ① | 标准 AI 开发底座 | 身份、RBAC、PostgreSQL RLS、审计、能力注册表、应用管理与部署 |
| ② | AI 对话开发（F17–F24） | 对话 → 规约（G1）→ 方案（G2）→ 生成代码 → 人工 review（G3）→ 沙箱测试 → 报告（G4）；生成受基座模板与规约约束，不自由写代码 |
| ③ | 一键部署（F16） | 构建 → 只许加法迁移 → 启动 → 健康检查 → 单事务切流；失败旧版继续服务，可回滚 |
| ④ | 发布后能力自动注册（F3） | 切流同事务发布能力（page / tool），门户无需二次发布 |
| ⑤ | 超级门户智能体（F4 / F5） | 自然语言定位功能（别名快路径 + LLM 选候选 + 菜单兜底）；写操作必须确认（5 分钟一次性确认单）；无权限不泄露 |

三条服务端硬护栏：未确认方案（G2）不得生成代码；未通过 review（G3）不得进测试 / 部署；未确认测试报告（G4）不得部署。

## 截图

> 截图位：开发端工作台 / 运行端门户 / 部署日志，随首个可运行版本（W3–W6）补齐。当前尚无界面可截。

## 快速开始（≤10 分钟，3 步）

前提：Linux + Docker Compose v2（`docker compose version` ≥ 2.20），主机最低 **4C / 8GB / 40GB SSD**；本地开发另需 Node.js 22 + pnpm 9（`corepack enable`）。

```bash
git clone https://github.com/RainManGO/xingyu-ai-platform.git && cd xingyu-ai-platform
cp .env.example .env          # 可填 LLM_BASE_URL / LLM_MODEL / LLM_API_KEY；本地 DeepSeek 可留空走降级
docker compose up -d          # migrate 一次性 + 种子数据
```

浏览器打开 **http://localhost:8080** → 302 `/login` → 用 demo 账号登录（管理员 / 申请人 / 审批人，测试数据；账号见 `.env.example` 的 `DEMO_ADMIN_EMAIL` / `DEMO_ADMIN_PASSWORD` 与 `prisma/seed.ts`）。

**演示路径**：开发端对话开发 → 规约确认（G1）→ 方案确认（G2）→ 生成代码 → 文件级 review（G3）→ 沙箱关键用例 → 测试报告确认（G4）→ 一键部署 → 运行端门户输入「我想看我的出差申请」→ 确认后执行审批（`confirm_action`）。

**重置 demo 数据**：

```bash
docker compose run --rm api node dist/scripts/demo-reset.js   # 或 pnpm demo:reset
scripts/quickstart.sh                                         # 检查 Docker / 内存 / 磁盘 / 端口
```

> 更完整的部署、配置、备份恢复与故障排查见 [`docs/deploy.md`](docs/deploy.md)。模型 API 由使用者自配（BYO key）；密钥不入库，`.env` 不提交仓库。

## 技术栈

- 全栈 TypeScript：`apps/api` NestJS + Fastify + Prisma；PostgreSQL 17（+ `pg_trgm`，P1 不做向量召回）
- 前端：`apps/web-dev` 开发端（`/dev/*`）+ `apps/web-portal` 运行端（`/portal/*`，含 `/login*`）+ `packages/ui`；单 Caddy 同域托管
- 桌面端：`apps/desktop` Electron 壳（内部测试包，macOS + Windows，未签名）
- 生成器：`packages/generator-core` + `templates/app-base`（F20 零 LLM，模板 + 规约驱动）
- 单机 Docker Compose：`caddy` / `api` / `worker` / `migrate` / `deploy-runner` / `sandbox-runner` / `postgres`，不引入 Redis 等额外中间件

## 仓库结构（目标形态）

```text
xingyu-ai-platform/
├── LICENSE · README.md · CONTRIBUTING.md · CODE_OF_CONDUCT.md · SECURITY.md · CHANGELOG.md
├── .env.example
├── .github/workflows/ci.yml
├── docs/            # prd.md、architecture.md、development.md、deploy.md、dev-standard.md、capability-guide.md、faq.md
├── assets/brand/    # Logo A1（SVG / PNG / ICO，见 assets/brand/README.md）
├── docker/          # Dockerfile.*、compose.yml、init-db.sql
├── apps/            # api、web-dev、web-portal、desktop
├── packages/        # app-sdk、generator-core、ui、api-types
├── templates/app-base/
├── eval/portal_golden.jsonl
├── scripts/         # template-version.mjs、build-template-images.sh、offline-images.sh、verify-offline-build.sh、fixtures/（quickstart.sh 待落库）
└── tests/e2e/
```

## 文档地图

| 文档 | 内容 |
|---|---|
| [`docs/prd.md`](docs/prd.md) | 唯一需求基线（PRD v1.4）：做什么、为什么、验收口径 |
| [`docs/architecture.md`](docs/architecture.md) | 架构决策与 ADR、模块边界、数据模型、接口契约、安全架构 |
| [`docs/development.md`](docs/development.md) | 怎么开发：目录、环境、各端实现详解、测试与验收、issue 映射 |
| [`docs/deploy.md`](docs/deploy.md) | 部署运维：配置、启动、HTTPS、备份恢复、升级回滚、桌面端 |
| [`docs/dev-standard.md`](docs/dev-standard.md) | 开发标准：目录边界、零业务硬编码、RFC 7807、迁移白名单、测试分层 |
| [`docs/capability-guide.md`](docs/capability-guide.md) | 能力接入：`xingyu.app.json`、`capability-manifest.json`、app-sdk 与内部 tool 协议 |
| [`docs/faq.md`](docs/faq.md) | 常见问题 |
| [`docs/acceptance-trip-request.md`](docs/acceptance-trip-request.md) | 出差申请单端到端验收用例清单（W2 草案；W3/W4 门禁依据，映射 E1–E21 与 PRD §5.4） |
| [`docs/copy-guide.md`](docs/copy-guide.md) | 用户可见文案规范（W2 草案）：22 错误码、门户五态、空态 / 登录 / 状态徽标 |
| [`docs/demo-data.md`](docs/demo-data.md) | 演示数据与重置说明（OS3 / 与 W1-22 对齐）：3 账号 / 2 部门 / 25 权限码 / 7 能力 / 示例书签 |
| [`docs/w3-gate-record-template.md`](docs/w3-gate-record-template.md) | W3 门禁演练验收记录表模板（W3 6 条门禁 → 用例 / 判定证据 / 缺陷登记 / 签字） |
| [`docs/user-guide.md`](docs/user-guide.md) | 用户指南（W2 草案）：登录与落地、运行端门户五态与确认框、出差申请、开发端 G1 → 部署分阶段、待办 / 通知 / 文件、权限白话、桌面端 |
| [`docs/architecture-overview.md`](docs/architecture-overview.md) | 架构总览导读（W2 草案）：五段闭环 → 7 服务拓扑、核心概念速查（术语表并入）、门户请求生命周期、数据与隔离、版本链与护栏、阅读顺序、ADR-01..12 索引 |
| [`docs/contributor-guide.md`](docs/contributor-guide.md) | 贡献者上手指引（W2 草案）：能贡献什么、10 分钟本地跑起来（最终态 + 当前进度）、仓库地图、开发工作流与 CI、契约驱动、测试 L0–L8、常见坑、第一个 PR |
| [`docs/w1-10-review-record.md`](docs/w1-10-review-record.md) | W1-10 契约评审记录（模板 + 大乔签字意见）：C1–C8 / W1-04 / ADR-10..12 逐项结论（R-01..R-09）、遗留项、跨对象一致性问题 |
| [`docs/w2-doc-coverage.md`](docs/w2-doc-coverage.md) | W2 功能 → 文档对照与缺口清单（草稿）：15 项功能对应文档 / 用例 / 文案 / demo 数据与 8 个缺口 |
| [`docs/qa/`](docs/qa/) | W2 验收与测试记录：W2 验收报告 / W1-26 验收报告 / W2 测试计划 / e2e 草稿 / 负向 CI 门禁清单 / 队列 outbox 缺口清单 |

协作：参与开发见 [`CONTRIBUTING.md`](CONTRIBUTING.md)，行为准则见 [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)，漏洞报告见 [`SECURITY.md`](SECURITY.md)，变更见 [`CHANGELOG.md`](CHANGELOG.md)。

## 路线图

| 阶段 | 范围 |
|---|---|
| **P1 · 闭环跑通**（6 周） | 五段闭环全链路；出差申请单示例端到端可演示；OS1–OS8（MIT、README、demo 重置、CI、文档）就绪；发布后能力自动注册 + 超级门户（别名 / 词法 + LLM 选候选 + 菜单兜底） |
| **P1.5**（W7–W8） | 降级项补回：门户反馈、导出、改派 UI、版本链 UI、完整文件管理页等 |
| **P2 · 可靠与智能增强**（4–6 周） | RAG 知识记忆、向量召回、语义元数据 / 动态页面、AI 开发增强、部署前预览环境、**第二个业务模块零改平台接入验证** |
| **P3** | K8s / 多节点、监控告警、OIDC / SSO、多语言 / 移动端、模板市场等 |

**P1 不做**：RAG / 向量召回、预览环境、多节点 / K8s、SSO、监控告警、对象存储实现（只留接口）、移动端、桌面端签名 / 自动更新 / Linux 包。

## 贡献

欢迎 Issue 与 PR：提交前请读 [`CONTRIBUTING.md`](CONTRIBUTING.md)；每个 commit 需带 DCO `Signed-off-by`（`git commit -s`），并遵守 [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)。安全问题请走私密渠道（[`SECURITY.md`](SECURITY.md)），不要公开提 Issue。

## 许可证

[MIT](LICENSE) © 2026 RainManGO
