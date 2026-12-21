# 队列 / outbox 测试缺口清单（交后羿补测试）

- 作者：盾山；日期：2026-12-21；状态：**已关闭（PR #165 合并 `a51f7c2`，head `94ef820`，CI run `50773619058` 5/5 全绿；缺口全部关闭，Q-10 按裁定跳过，Q-04 偏差记录在案）**；落库：`docs/qa/queue-outbox-gaps.md`
- 对象代码（关单时 main：PR #165 合并 `a51f7c2` / head `94ef820`）：`apps/api/src/queue/outbox-dispatcher.ts`、`apps/api/src/queue/boss.ts`、`apps/api/src/queue/queues.ts`、`apps/api/src/queue/invalid-payload-audit.ts`、`apps/api/src/worker.ts`；测试 `apps/api/test/queue.spec.ts`（**10 条**）、`apps/api/test/queue.integration.spec.ts`（**15 条**，真实 PG，`REQUIRE_QUEUE_TESTS=1`）。
- 已有覆盖（实跑通过，0 skip）：三队列 name/singletonKey/expire/retryLimit=0 配置、payload Zod 校验（sendQueueJob 入队前）、pg-boss 真实 PG 投递/消费、同 singletonKey 在 queued/active 期间去重、重启后未完成 job 重放一次、条件更新幂等 0 副作用；outbox mock 单测 2 条（advisory lock 抢不到跳过、扫描 stale 行重发 + deduped 计数）。
- 判定口径：以下场景**目前无测试**（或仅审阅），不是「已通过」；每条给出建议断言与验收标准。

## 0. 先决问题（代码事实，需后羿确认）

- **F-01 outbox 调度器未接入运行期**：main HEAD 中 `dispatchOutbox` / `startOutboxDispatcher` 只被 `outbox-dispatcher.ts` 导出与 `queue.spec.ts` 引用；`src/main.ts` / `src/app.module.ts` 无启动调用（`grep -rn "outbox" apps/api/src` 无其他命中）。即运行期没有任何定时扫描在跑——「入队失败后 5s 自动重投」在真实进程里不会发生。请确认接入点（worker 进程启动时 `startOutboxDispatcher` + `ensureQueues`），或确认由后续 worker 实装并登记。
- **F-02 outbox SQL 依赖的状态值无真实表测试**：`OUTBOX_SOURCES` 用 `design_plans.status='draft'`、`test_runs.status='queued'`、`app_deployments.status='pending'` 与 `created_at < now() - staleSeconds`；只有 mock 单测，未对真实迁移后的表跑过。

## 1. 缺口用例清单

| ID | 场景（澄清 §1 / 测试计划 §4） | 现状 | 建议测试（文件 / 类型） | 断言与验收标准 |
|---|---|---|---|---|
| Q-01 | 入队失败不回滚业务行；outbox 5s 后重投 | 无测试 | `queue.integration.spec.ts`（真实 PG）：插入 stale `test_runs(status='queued')` 行，用一个会抛错的 boss stub 调 `dispatchOutbox`，断言业务行仍在（未被回滚/删除）且 `failed=1`；再换正常 boss 调第二次，断言 `dispatched=1` 且 job 被消费一次 | 业务行保留；失败后下一轮成功重投；不产生重复 job |
| Q-02 | outbox 对真实表的 stale 扫描（三张表） | 仅 mock | 集成测试：分别插入 `design_plans(draft)` / `test_runs(queued)` / `app_deployments(pending)` 的「新行」与「stale 行」（`created_at` 早于阈值），调 `dispatchOutbox(pool, boss, { staleSeconds })` | 只有 stale 行被投递；新鲜行 `scanned=0`；同事务/跨表各自 payload 字段与 schema 匹配（planId/testRunId/deploymentId + tenantId） |
| Q-03 | staleSeconds 边界（等于阈值）与 limit 截断/顺序 | 仅 mock 传参 | 集成测试：`created_at = now() - interval '60 seconds'` 恰等于边界；插 `limit+2` 条 stale 行，`limit=2` | 明确 `<` 语义（等于阈值不投/投，以实现为准写入断言）；一次最多 limit 条且按 `created_at ASC`；剩余行下一轮继续（不丢） |
| Q-04 | 消费前 Zod parse 失败：标失败 + 审计 `dev.step.failed`，不重试 | 无（`workQueue` parse 抛错路径无测试） | 集成测试：直接 `boss.send` 一条畸形 payload（绕过 `sendQueueJob`）或调用 `workQueue` handler；查 pg-boss job 状态与 `audit_events` | job 失败（state=failed），由于 `retryLimit:0` 不重试；写 `dev.step.failed` 审计（若当前实现未写审计，请补实现或登记偏差） |
| Q-05 | 事务边界：长调用（模型/沙箱/Docker）不在 DB 事务内 | 仅代码审阅 | 集成/单测：模拟 handler 持锁/慢调用期间，另一连接对同表并发写不阻塞（`lock_timeout` 下成功） | 长调用期间不持有业务表事务；并发写不超时 |
| Q-06 | 真实 PG 并发下 advisory lock 互斥 | 仅 mock 单测 | 集成测试：两个 pool 连接同时 `dispatchOutbox`（可用查询闸门同步），或 `SELECT pg_try_advisory_lock(hashtext('xingyu:outbox-dispatcher'))` 占锁后调 `dispatchOutbox` | 只有一个实例执行（另一 `skippedLock=true`）；锁在异常路径也释放（`finally` 验证） |
| Q-07 | 单行失败不阻断其他行/其他 source；`onError` 回调 | 无 | 单测/集成：3 条 stale 行中第 2 条 `boss.send` 抛错 | `dispatched=2, failed=1, scanned=3`，后续行继续投递；`onError` 收到 `{source, row}`；捕获异常不外抛 |
| Q-08 | `startOutboxDispatcher` 定时器行为 | 无 | 单测（fake timers）：`intervalMs` 首次立即 tick、周期触发、`running` 重入保护（上一轮未完成不重入）、`stop()` 后不再触发 | 首次立即执行；重叠调用不并发；stop 后 0 次调用 |
| Q-09 | 队列过期 / retryLimit=0 行为 | 无 | 集成测试：job 过期（`expireInSeconds` 极小值）后状态；handler 抛错后不重试 | 过期 job 不重复消费；失败 job 重试次数为 0（pg-boss 状态断言） |
| Q-10 | 三队列 payload 缺少/多出字段、跨租户 tenantId 校验 | 有 Zod 基础单测 | 现有 `queue.spec.ts` 已覆盖缺字段/错 UUID；如 C5 要求 tenantId 与业务行一致，再补「payload tenantId 与行 tenant_id 不一致」的消费拒绝用例 | 与 C5 §1 对齐；若合约无此要求可不做 |

## 2. 建议优先级

- **P0（本迭代补）**：F-01（接入确认）+ Q-01、Q-02、Q-04、Q-06（直接对应 §4 映射表里已写但未覆盖的澄清要点）。
- **P1**：Q-03、Q-05、Q-07、Q-08。
- **P2**：Q-09、Q-10。

## 3. 完成后回填

- 后羿补测试并入 PR 后，CI `REQUIRE_QUEUE_TESTS=1` 下应仍 0 skip；盾山在 `docs/qa/w2-test-plan.md` §4/§11.1 与 `docs/qa/w2-acceptance-report.md` §4 更新覆盖状态（仅在 CI 或本地真实 PG 跑过后才改为 PASS）。


## 4. 关闭状态（2026-12-21，PR #165 合并后复核）

**证据**
- CI：PR #165 run **`50773619058`**（head `94ef820`，merge `a51f7c2`）5/5 全绿；quality 日志：apps/api 10 files / **117 passed**，其中 `queue.integration.spec.ts` **15 passed**（0 skip）、`queue.spec.ts` **10 passed**（0 skip）；其余 `rls 10`、`runner.spec 16`、`runner-docker.spec 37` 等 117 全过。
- 本地：`docs/qa/w2-test-plan.md` §12（合并后 main 干净 worktree 实跑 acceptance.sh，PG15 真实库，`REQUIRE_QUEUE_TESTS=1` 0 skip）。

| ID | 关闭状态 | 实现 / 测试证据 |
|---|---|---|
| F-01 outbox 调度器未接入运行期 | **已关闭** | 新增 `apps/api/src/worker.ts`（`node dist/worker.js`，由 `apps/api/scripts/write-runner-shim.mjs` 生成 shim；compose `worker` 改 `command: ["node","dist/worker.js"]`）：启动 `startPgBoss`（pgboss schema + 幂等 `ensureQueues`）+ `startOutboxDispatcher` 默认 5s（`WORKER_OUTBOX_INTERVAL_MS` / `WORKER_OUTBOX_DISABLED`）+ `dev.plan.generate` 消费者（Zod 校验，handler 为 W2 stub，不改 `design_plans` 状态）；缺 `DATABASE_URL` fail-closed exit 1；SIGINT/SIGTERM 优雅退出。单测见 `queue.spec.ts` worker 段 2 条；后羿本地 PG15 冒烟（自动扫描 stale design_plan → 建 job → stub 完成，信号退出 0）——**盾山未独立复跑进程级冒烟**（CI 只跑单测/集成测试，不启 worker 进程）。`runWorkerCleanup` / `runWorkerReconcile` 仍为占位（TODO W2，未测试）。 |
| F-02 outbox SQL 状态值无真实表测试 | **已关闭** | 实测发现 FORCE RLS 下 outbox 扫描未设上下文会 0 行；`dispatchOutbox` 已用短事务 `set_config('app.is_system','true',true)` 包三张表扫描（COMMIT 后再 `boss.send`，外部调用不在事务内，finally 解锁）。`queue.integration.spec.ts` Q-02 对三张真实表验证新鲜行不投 / stale 行投递且 payload 匹配 schema。 |
| Q-01 入队失败不回滚业务行 + 下一轮重投 | **已关闭** | `queue.integration.spec.ts`『Q-01 入队失败不回滚业务行；下一轮重投且只消费一次/不重复 job（真实 PG）』CI 通过。 |
| Q-02 真实表 stale 扫描 | **已关闭** | 同上 Q-02 集成测试。 |
| Q-03 staleSeconds 边界 / limit / created_at ASC | **已关闭** | `Q-03 limit 截断按 created_at ASC；消费释放后剩余行下一轮继续（不丢）` + `Q-03 边界：created_at 恰等于阈值（同一 now()）按严格 < 不投，超阈值才投`。 |
| Q-04 消费前 Zod parse 失败 → job failed + 审计 `dev.step.failed` | **已关闭（含偏差）** | `boss.ts` `workQueue` 增 `onInvalidPayload` hook；`invalid-payload-audit.ts` 写 `dev.step.failed`（`result=failure, reason=internal_error, queue/jobId/error`），接入 worker 与 runner 消费者；`Q-04` 集成测试通过（job failed、retryLimit=0 不重试、审计存在）。**偏差**：payload 缺合法 UUID `tenantId` 时 `audit_events.tenant_id NOT NULL + RLS` 无法归属租户，仅 error 日志不写假租户（有合法 tenantId 时才写审计）；C5/架构仅要求「非法 → 标失败 + 审计（internal_error）」，该边界未明文，记录在案不阻塞。 |
| Q-05 事务边界（长调用不在 DB 事务内） | **已关闭** | `Q-05 长外部调用不在 DB 事务内：慢 send 期间另一连接写同表不阻塞（lock_timeout 成功）`。 |
| Q-06 真实 PG advisory lock 互斥 / finally 释放 | **已关闭** | `Q-06 真实 PG advisory lock：外部占锁跳过、释放后可执行；异常路径 finally 释放` + `Q-06 真实 PG 并发 dispatchOutbox：仅一个实例执行，另一个 skippedLock=true`。 |
| Q-07 单行失败不阻断其他行/onError/计数 | **已关闭** | `queue.spec.ts`『Q-07 单行入队失败不阻断其余行和其他 source；onError 收到 {source,row} 且异常不外抛』；`startOutboxDispatcher` onError 默认值修正。 |
| Q-08 startOutboxDispatcher 定时器 | **已关闭** | `queue.spec.ts` Q-08 两条：首次立即 tick/按间隔触发/stop 后不再触发；上一轮未完成不重入、完成后恢复。 |
| Q-09 过期 job / retryLimit=0 | **已关闭** | `queue.integration.spec.ts`：`Q-09 retryLimit=0：handler 抛错后 job failed、retryCount=0 且不再重试（真实 pg-boss）` + `Q-09 过期 active job（expireInSeconds=1）：supervise 后 failed 且不重复消费`。 |
| Q-10 tenantId 与业务行一致性 | **按裁定跳过** | C5 §1 / 澄清 §1 未要求消费方显式拒绝 tenantId 不一致；runner 以 payload `tenantId` 设 `app.tenant_id`，条件更新带 `tenant_id`，跨租户自然 0 行幂等（后羿说明，盾山复核 `runner/service.ts` 条件更新口径一致）。 |

**遗留（不属本清单，继续记缺口）**
- `docker/Dockerfile.api` 仍为 W1 占位；compose `worker` / `sandbox-runner` / `deploy-runner` 的真实容器启动未验证（Docker daemon 不可用 + 镜像未实装）。
- `runWorkerCleanup` / `runWorkerReconcile` 占位未测试；`stubPlanGenerate` 不改状态不写产物（W2 stub，按设计）。
- worker 进程级冒烟未进 CI/验收脚本（仅后羿本地冒烟）。
