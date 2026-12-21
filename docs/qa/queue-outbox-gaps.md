# 队列 / outbox 测试缺口清单（交后羿补测试）

- 作者：盾山；日期：2026-12-21；状态：**缺口清单（待后羿补测试；本轮实跑结论见 `docs/qa/w2-test-plan.md` §11.1 §4）**；落库：`docs/qa/queue-outbox-gaps.md`
- 对象代码（main HEAD `99ad46a`）：`apps/api/src/queue/outbox-dispatcher.ts`、`apps/api/src/queue/boss.ts`、`apps/api/src/queue/queues.ts`；测试 `apps/api/test/queue.spec.ts`（5 条）、`apps/api/test/queue.integration.spec.ts`（5 条，真实 PG，`REQUIRE_QUEUE_TESTS=1`）。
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
