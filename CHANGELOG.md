# 更新日志（CHANGELOG）

本文件记录星宇AI 开发平台的重要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

> 当前状态：开发中（W2 · 基座身份 / 对话开发 / 规约 / 应用清单；W1-16 runner 骨架 + worker/outbox 接入 + 7 服务 Compose 已落库），尚未发布首个可运行版本。首个版本将从 `0.1.0` 起。

## [Unreleased]

### Added

- **文档基线**
  - `docs/prd.md` v1.3（唯一需求基线，含 E1–E21）
  - `docs/architecture.md` v1.0（2026-12-21 W1-10 定稿冻结；架构决策、数据模型、接口契约、安全架构、6 周计划）
  - `docs/development.md` 最终稿（目录与环境、后端 / 前端 / 桌面端开发详解、测试与验收对照、W1 issue 映射）
- **开源与交付文档（OS1–OS7 初版）**
  - `LICENSE`（MIT）
  - `README.md`（定位、五段闭环、快速开始、技术栈、文档地图、路线图）
  - `CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`CHANGELOG.md`
  - `docs/deploy.md`（部署与运维）、`docs/dev-standard.md`（开发标准）、`docs/capability-guide.md`（能力接入）、`docs/faq.md`（常见问题）
- **W2 产品 / 文档草案（大乔，2026-12-21）**
  - `docs/acceptance-trip-request.md`：出差申请单端到端验收用例清单（71 条新增 + 31 条引用；映射 E1–E21、PRD §5.3 / §5.4、W3 / W4 门禁；含 L-02 审批授权 TRIP-07）
  - `docs/copy-guide.md`：用户可见文案规范（22 错误码中文文案 + 下一步建议、字段级模板、门户五态、空态 / 登录 / 状态徽标、禁用词）
  - `docs/demo-data.md`：演示数据与重置说明（OS3；3 账号 / 2 部门 / 24 权限码 / 5 角色 / 7 能力 / 出差申请书签 / 与 W1-22 对齐清单）
  - `docs/w3-gate-record-template.md`：W3 门禁演练验收记录表模板（W3 末门禁 6 条 → 用例 / 判定证据 / 缺陷登记 / 结论签字）
  - `docs/user-guide.md`：用户指南（公开文档 A；登录与落地、运行端门户五态与确认框、出差申请、开发端 G1 → 部署分阶段、待办 / 通知 / 文件、权限白话、桌面端、术语小抄）
  - `docs/architecture-overview.md`：架构总览导读（公开文档 B；五段闭环 → 7 服务拓扑、核心概念速查 / 术语表并入、门户请求生命周期、数据与隔离、版本链与护栏、推荐阅读顺序、ADR-01..12 索引）
  - `docs/contributor-guide.md`：贡献者上手指引（公开文档 C；能贡献什么、10 分钟本地跑起来（最终态 3 步 + 当前进度如实标注）、仓库地图、开发工作流与 CI 5 job、契约驱动、测试 L0–L8、常见坑、第一个 PR 清单）
  - `docs/w1-10-review-record.md`：W1-10 契约评审记录（模板 + 大乔签字意见：C1–C8 / W1-04 / ADR-10..12 逐项结论、遗留项、跨对象一致性问题）
  - `docs/w2-doc-coverage.md`：W2 功能 → 文档对照与缺口清单（草稿）
- **W2 第一批实现（2026-12-21，PR #164 / `e4ee537`）**
  - 后端与数据：C4 手写迁移（建表 / RLS 与 GRANT / pgboss schema）、种子 `apps/api/prisma/seed.ts` + `demo:reset`、认证 / 会话 / CSRF、开发会话、文件上传下载、队列 outbox、健康检查与 C7 错误过滤器；CI `quality` 接真迁移与 `REQUIRE_*` 强制开关
  - 生成与 SDK：`@xingyu/app-sdk`、`packages/generator-core`、`templates/app-base`（含 critical / business 测试）；当前实际模板版本 `0.1.0+sha256.7f55b01f6e3a`（固定 2 文件 fixture 仍为 `0.1.0+sha256.a4d54d27d0f1`）
  - 前端与桌面端：`apps/web-dev` / `apps/web-portal` 登录落地、门户五态与只读页、`PageRenderer` 契约对齐；`apps/desktop` 壳增量（地址页 / 错误页 / 导航与安全基线）
- **W2 第二批（2026-12-21，W1-16 runner 骨架 + worker/outbox 接入 + 7 服务 Compose）**
  - `apps/api/src/runner.ts`（`node dist/runner.js`，`RUNNER_ROLE=sandbox|deploy`）+ `apps/api/src/runner/{service,docker,reconcile}.ts`（队列 claim / 条件更新幂等 / docker 参数白名单 / 启动与定时对账；`scripts/write-runner-shim.mjs` 生成 `dist/runner.js`；M-1..M-6 已修）
  - `apps/api/src/worker.ts`（`node dist/worker.js`，F-01）：`startPgBoss` + 幂等 `ensureQueues` + `startOutboxDispatcher` 默认 5s（`WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED`）、`dev.plan.generate` 消费占位 `stubPlanGenerate`（不改状态、TODO W2）、清理 / 对账占位（TODO W2）；缺 `DATABASE_URL` 退出 1，SIGINT/SIGTERM 优雅停止；`apps/api/src/queue/invalid-payload-audit.ts`（非法 payload 写 `dev.step.failed` 审计、reason `internal_error`，worker 与两 runner 共用 `onInvalidPayload` hook）；`queue/outbox-dispatcher.ts` 扫描短事务用 `app.is_system` 解 FORCE RLS；compose `worker` 改 `node dist/worker.js`（`user: 1000:1000`、`LLM_*` 注入、去 `SESSION_SECRET`、无 `GATEWAY_MASTER_SECRET` / `MIGRATE_DATABASE_URL`、不挂 `docker.sock`、仅 `xingyu-net`）；`scripts/write-runner-shim.mjs` 同时生成 `dist/worker.js`
  - 测试：`apps/api/test/runner.spec.ts`（16 用例）、`runner-docker.spec.ts`（37 用例）、`queue.spec.ts` +5 / `queue.integration.spec.ts` +10 用例（api 合计 117）；`apps/api/test/` 共 10 个 spec
  - `docker/compose.yml` 扩为 **7 服务**（+ `sandbox-runner` / `deploy-runner`，复用 `xingyu/api:w1` 镜像、`node dist/runner.js`；卷 `xingyu-data`；内部网络 `xingyu-apps`；postgres / api 加入 `xingyu-apps`），`.env.example` 增 `RUNNER_ROLE` / `RUNNER_RECONCILE_INTERVAL_MS` / `RUNNER_RECONCILE_DISABLED`
  - 说明：Caddy 未加 `request_body` 限额，请求体上限由 Fastify 全局 `GATEWAY_MAX_BODY_MB`（默认 20MB）承担
- **品牌资源（Logo A1，2026-12-21 定稿）**
  - `assets/brand/`：图标 / 横向组合 / favicon / 桌面图标（SVG / PNG / ICO）与使用规范 `assets/brand/README.md`

### Changed

- 基线更新：PRD → 974 行 / 189,239 字节 / md5 `6f4bb47e…`（E21 附件超限状态码：非法类型 422 `validation_failed`、单文件超限 413 `file_too_large`、附件数量 / 租户配额超限 422 `quota_exceeded`）；架构 → v1.0-draft.5（D-C 通用业务权限判定、`platform_admin` 全业务权限、需求基线同步）；开发文档 → 最终稿（DG-01..DG-13 全部关闭，Logo A1 图标段）。

### Security

- 文档明确：密钥不入库（`.env` 不提交、`.env.example` 只列变量名）；模型 API 为使用者自配（BYO key）；安全漏洞走 `SECURITY.md` 私密报告渠道。

### 尚未包含（开发中）

- 仍需 W3–W6 合入：F17 AI 对话开发、F18 方案、F21 review、F22 沙箱测试、F23 报告、F16 部署 / 回滚 / 下线（deploy-runner 实际构建 / 部署 handler）、sandbox-runner 实际执行 handler、网关 `/app/:appKey/*`、门户五态联调、`scripts/quickstart.sh`、`tests/e2e/`、`eval/portal_golden.jsonl`、`.github/ISSUE_TEMPLATE/`、`PULL_REQUEST_TEMPLATE.md`；`docker compose up -d` 尚未实跑（7 服务 compose 已落库；Caddy 未加 `request_body` 限额，由 Fastify 全局 20MB 承担）。已落库：W1 monorepo 骨架、契约与 ADR、`.env.example`、CI；W2 第一批（迁移与 RLS / 认证会话 / 文件 / 种子与 `demo:reset` / 队列 outbox / app-sdk / generator-core / templates/app-base / 两端前端 / 桌面端增量）；W2 第二批（W1-16 runner 骨架 + worker/outbox 接入 + 7 服务 compose + `RUNNER_*` / `WORKER_OUTBOX_*` env；worker 的 `dev.plan.generate` 执行器与清理 / 对账 / 备份任务仍为占位）。
- 首个可运行版本发布时再补 `0.1.0` 条目与日期。
