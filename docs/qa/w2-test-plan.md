# W2 测试计划（纳入曹操架构澄清 + 大乔验收用例清单）

- 作者：盾山；日期 2026-12-21；状态：**执行版（W1-26 后续）**；落库：`docs/qa/w2-test-plan.md`
- 依据：
  - 曹操《W2 架构澄清》`chat-scratch/e08d693da710036d21cf3b4f23395d5f/w2-arch-clarifications.md`（§1 outbox/队列、§2 sandbox-runner、§3 模板镜像/templateVersion、§4 网关签名头与 API 路径、§5 PageRenderer 偏差）
  - 大乔《出差申请单端到端验收用例清单》`docs/acceptance-trip-request.md` v0.4（71 新 + 31 引用，映射 E1–E21 / PRD §5.4-27 / W3/W4 门禁）
  - `docs/copy-guide.md`（22 错误码文案 + 字段级文案，用作 UI 断言）
  - `docs/development.md` §9.2–§9.11、C1–C8、PRD v1.3
- 口径：用例 ID 沿用大乔清单，不重造；本文只补**执行层映射、前置数据、断言口径、W2 排期、复核缺口**，不复制清单正文。未验证项标「需实测」，不写结论。

## 1. 纳入原则

1. **一份用例清单**：`docs/acceptance-trip-request.md` 是 W3/W4 门禁的唯一用例集；`docs/qa/w2-e2e-cases.md`（K01–K08 + G01–G03）是其中 K/G 编号的可执行草稿，迁入 `tests/e2e/` 后由其统一引用。
2. **文案即断言**：UI 层错误/空态/状态徽标断言直接取 `docs/copy-guide.md` §2/§3/§4/§5/§6 文案；服务端 `title` 取 C7 冻结值，不自行编造。
3. **澄清即执行口径**：曹操 W2 澄清文件是 W2 实现/测试的单一答复，冲突以 C1–C8 契约为准并反馈曹操改澄清文件。

## 2. W2 周任务（按优先级，QA 12.0/30 口径内）

| 优先 | 任务 | 关联用例 / 澄清 | 交付 |
|---|---|---|---|
| P0 | RLS 九条断言补全 + 真迁移接入 CI + `REQUIRE_RLS_TESTS=1` | §3 缺口清单、W3-2、澄清 §1.6 | `apps/api/test/rls.integration.spec.ts` 九条真跑；CI 注入 `TEST_DATABASE_URL`/`TEST_APP_KEY` |
| P0 | 契约单测迁移（C1–C5 向量逐条转单测） | W3-1、GEN-01/04、SEED-01 | `packages/app-sdk`、`packages/generator-core`、`apps/api` 单测 |
| P0 | `demo:reset` 验证 + 种子口径核对（24 权限码/5 角色/29 表+1 视图+2 应用表） | SEED-01/04、大乔 §14 E5–E7/E11 | 脚本可重复执行；种子逐项等于 C3/§10；`seed.integration` 接进 CI |
| P1 | 队列幂等 / outbox-dispatcher 集成测试 | 澄清 §1、W1-14（#140，W2 D2）、SBX 相关 | 重复 `singletonKey` 只执行一次；条件更新 0 副作用；重启重投 |
| P1 | 沙箱 runner 验收（隔离清单 + 判定优先级 + 9 原因） | 澄清 §2、SBX-01..09、W4-3 | `docker inspect` env 断言；9 原因逐注入；`REQUIRE` 防 skip |
| P1 | 模板镜像 / templateVersion 离线验证 | 澄清 §3、GEN-04、W3-6 | `--network none` 构建 hello app；固定 fixture `0.1.0+sha256.a4d54d27d0f1` 或当前实际模板版本（2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`，以 `node scripts/template-version.mjs` 为准） |
| P1 | 网关签名头 / 路由 / 错误文案联调断言 | 澄清 §4、GW-01/02、K01–K08、G01–G03 | 头剥离、他应用密钥 401、C7 §3 写接口路径、copy-guide 文案 |
| P2 | PageRenderer 两处偏差回归（澄清 §5） | UI-*、DEV/PORTAL 渲染 | `primary→default` 映射；`confirm:true` 走 action-dialog，无 `window.confirm` |

## 3. RLS 九条断言缺口（交后羿 W2 前半，已直接发后羿）

| # | 断言 | W1 现状 | W2 要点 | 落地状态（W2 已合入 main，CI run 50764753264 实跑） |
|---|---|---|---|---|
| 1 | 空库 `prisma migrate deploy` 到 head + 幂等 | 无 `prisma/migrations/` | 落 C4 手写迁移（建表+RLS+GRANT），CI 接真迁移 | ✅ `①` + beforeAll 连跑两次；CI migrate deploy ×2 通过 |
| 2 | 含 `tenant_id` 表 `relrowsecurity`/`relforcerowsecurity` = true | 未实现 | 查 `pg_class`，无 false 行 | ✅ `②`（24 张含 audit_events） |
| 3 | `xingyu_app` `rolbypassrls`=false；owner=`xingyu_migrator` | 未实现 | 查 `pg_roles`/`pg_tables.tableowner` | ✅ `③` |
| 4 | 租户 A 查租户 B = 0 行 | 已有（依赖表存在） | 表建好真跑 | ✅ `④` |
| 5 | 跨租户 INSERT 被 WITH CHECK 拒 | 未实现 | set_config tenantA 后插 tenantB 行 rejects | ✅ `④` 后半 |
| 6 | 无 `app.tenant_id` 查询 = 0 行 | 未实现 | 不 set_config 查询为空 | ✅ `⑥` |
| 7 | `user_directory` 只返回本租户 | 未实现 | 视图 + 租户过滤 + security_barrier（C4 §5） | ✅ `⑦` |
| 8 | `audit_events` UPDATE/DELETE 被拒 | 已有（依赖表存在） | 表建好真跑 | ✅ `⑧` |
| 9 | 权限撤销后 403/0 行；Q14 跨应用 schema 拒 | 部分（需 `TEST_APP_KEY`，当前 return 跳过） | 补撤权用例；CI 注入 `TEST_APP_KEY` | ✅ `⑨`（REQUIRE 下缺 env 抛错）+ `⑩` 部分唯一索引 + `⑪` pgboss schema |

> W1 处理：表不存在时 spec 显式 skip 并打印原因；W2 `REQUIRE_RLS_TESTS=1` 时 skip 即失败，防 skip 冒充通过。W2 已合入 main（PR #164，merge `bd4bc9d`）：`rls.integration.spec.ts` 10 tests **全过、0 skip**（CI run 50764753264）；本地实跑见 §11。

## 4. 澄清 §1 队列 / outbox 测试映射

| 澄清要点 | 测试断言 | 用例 |
|---|---|---|
| 同 `singletonKey` 重复投递只执行一次 | 两次 `boss.send(planId)` → handler 恰好一次；业务行只更新一次 | W1-14 #140 |
| 条件更新幂等（pending/queued→running，0 行直接 return） | 模拟重复消费，第二次 0 副作用、无重复审计 | 同上 |
| 入队失败不回滚业务行 | 业务行保留待处理，outbox 5s 扫描重投 | 同上 |
| 重启后未完成任务重投 / 重放 | kill worker 后重启，待处理行被重新 send | 同上 |
| 事务边界（模型/沙箱/Docker 不在 DB 事务内） | 长调用期间事务不持有；并发 DB 写不阻塞 | SBX/DEP 相关 |
| `boss.send` 前 Zod + 消费前 parse；不合法标失败+审计 `dev.step.failed` | 畸形 payload → 失败 + 审计，不重试 | 同上 |

## 5. 澄清 §2 sandbox-runner 测试映射

| 澄清要点 | 测试断言 | 用例 |
|---|---|---|
| 一次 TestRun 步骤（review→running→物化→PG→build→migrate→app→test→判定→finally 清理） | 每步状态迁移 + 容器 label `xingyu.sandbox.run=<runId>`；跑完无残留容器/卷/网络 | SBX-01..08 |
| `/healthz` ≤30s；build 4min/test 5min/总 10min | 注入各阶段超时，失败原因归阶段；总超时 `timeout` | SBX-02/04 |
| 不注入项（平台 DB 凭据/LLM key/SESSION_SECRET/MIGRATE_URL/MASTER_SECRET/docker.sock） | `docker inspect` env 断言 absence | SBX-06（E12g） |
| 随机 `GATEWAY_HMAC_SECRET`；临时库 `DATABASE_URL` | env 存在且为 fixture/随机值，非真实密钥 | SBX-06 |
| 判定优先序 + critical 重算 + skipped 拒 | 9 原因逐注入；声明 total 与实际不符 → `no_report` | SBX-02/04/05、K 系列 |
| 并发=1 + advisory lock | 同 runId 两次入队只跑一次 | SBX-03 |

## 6. 澄清 §3 模板镜像 / templateVersion 测试映射

- fixture `0.1.0+sha256.a4d54d27d0f1`（2 文件）计算断言（C3 §4.2）；改模板/SDK 必须升版本并重建三镜像（GEN-04）。
- 仓库实际模板版本随 `templates/app-base/**` 变化，以 `node scripts/template-version.mjs` 为准（2026-12-21 加入 critical/business 测试后为 `0.1.0+sha256.7f55b01f6e3a`，或当前实际模板版本）；固定 2 文件 fixture 向量仍为 `0.1.0+sha256.a4d54d27d0f1`。
- `--network none` 构建 hello app 成功；`scripts/offline-images.sh save|load` 离线导入（W3-6 / GEN-04）。
- 已生成 CodeVersion 的 `template_version` 冻结，沙箱报告不匹配 → `template_version_mismatch`（SBX-05）。
- 模板不得引入锁定集外依赖；artifact-validator 同集校验（GEN-02）。
- **关键缺口**：`templates/app-base/tests/critical/placeholder.test.ts` 只有 `it.todo`，generator-core 尚无 critical 用例生成器 → 按 C5 判定公式（`critical.total > 0` 且至少 1 条 business passed），任何生成应用的 TestRun 必为 `test_failed`（见 §10 第 5 条）。

## 7. 澄清 §4 网关签名头 / API 路径测试映射

- **签名向量**（C2 §1）：正例 signature `3e4049b5abd06092068a9ff35a8239988eac4c610577ba2d9db53b34058352a4`（master fixture `testing-gateway-master-0001` + appKey `trip-request` + 表内 timestamp/requestId/userId/tenantId/permissions）；7 条反例（篡改字段、超窗、缺头、大小写 hex、他应用派生密钥等）→ 401；canonical 首行必须等于自身 appKey；appSecret 用 64 字符 ASCII 字节作 key（禁 hex 解码）。
- **头剥离**：客户端伪造 `X-Xingyu-Permissions: *`、`Cookie`、`Authorization` 被网关删除后重写 → 不生效（GW-01）。
- **内部路径**：外部 `/app/:appKey/internal/*` → 404（GW-02）。
- **API 路径（C7 §3，架构旧路径作废）**：`POST /api/v1/apps/:key/deployments|rollback|offline`、`POST /api/v1/portal/actions/prepare|execute`、`.../confirmations/:id/cancel`；部署/回滚/确认门/execute 必带 `Idempotency-Key`，同 key 不同 body → 409。
- **路由**：`/`→302 `/login`；`/api/*`、`/app/*`、`/healthz`、`/readyz` → api；`/app/:appKey/*` 不剥前缀；CSP 基线注入；`/login*` 与 SPA fallback（UI-01、GW）。
- **文案断言**：22 码错误体服务端 `title` 取 C7 冻结值，用户可见文案取 copy-guide §2；字段级 `errors[]` 文案取 §3 模板（如「结束日期不能早于开始日期」「驳回时必须填写审批意见」）；五态/空态/徽标取 §4–§6。

## 8. 大乔清单纳入方式

- 71 新 + 31 引用全量纳入 W3/W4 门禁执行集；我不复制条目，只在 `docs/qa/w2-e2e-cases.md` 提供 K/G 编号的可执行实现，其余按大乔清单步骤执行并记录证据（用例ID/时间/commit/环境/结果/证据/缺陷号）。
- E1–E21 中「文档口径」类（E14/E16/E17/E19）不产生运行用例，评审核对 PRD 文本；可测类映射到 PORTAL/TRIP/SEED/DEP/GW/UI/DESK。
- PRD §5.4 27 条异常边界已由大乔 §15 全覆盖映射，我的 e2e 草稿只实现其中 K01–K08 + G01–G03。
- Q-01（仅 dev.* 访问 `/portal/*` → NoAccess）与 Q-02（K03 用现有 admin 覆盖，不新增 demo 账号）按大乔裁定执行；e2e 如需独立账号放测试夹具，不进 demo 列表。

## 9. 未验证 / 风险

- 所有性能数字（NFR-01/02）、沙箱资源峰值、镜像大小/启动时间、桌面包体/内存、覆盖率基线均「需实测」，不作承诺。
- W1 main 的 quality job 已绿（run 50746564836），但 RLS 集成测试在 CI 中是显式 skip（表未建）；W2 已合入 main（PR #164，merge `bd4bc9d`）且 CI run 50764753264 全绿：真迁移 + `REQUIRE_RLS_TESTS=1` 等五个 REQUIRE 开关均生效，全量测试 0 skip（证据见 §10）。W1 的 skip 不作为通过依据，W2 以真跑结果为准。
- 仍未实跑：Docker Compose 起平台、Caddy 运行期路由、模板镜像 `--network none` 离线构建、桌面双平台打包、§9.2 e2e K01–K08 + G01–G03（需 API/DB 全栈；脚本 `scripts/qa/e2e.sh` 已在合并后 main 实跑，平台基线 P01–P05 PASS、K/G 路由未实装 SKIP，见 §12.3）——原因与真实缺口见 `docs/qa/w2-acceptance-report.md`。
- 不 commit/push；阶段检查点回报 PM。

## 10. W2 第一批复核（盾山，2026-12-21；已关闭）

**对象**：PR #164（已合入 main，merge `bd4bc9d`，head `e00fbf88`；含前端 `7c7d01c` / 桌面 `ca916af` + `4c8af26` / 后端 `11b68b3` / 第二批 `e00fbf88` / 文档 `535fc7fd`、`9eb73f08`）。

### 10.1 CI 实测（run `50764753264`，head `e00fbf88`，gh 复核）

- 全部 check SUCCESS：DCO sign-off / gitleaks / License allowlist / desktop build check / lint·typecheck·test·build（quality）。
- quality 测试汇总（日志原文）：apps/api 8 files / 47 passed；desktop 10 pass / 0 skipped；app-sdk 2 files / 21 passed；generator-core 5 files / 27 passed；ui 2 files / 49 passed；web-dev 1 file / 3 passed；web-portal 2 files / 9 passed。**全量 0 skip**（五个 `REQUIRE_*=1` 生效，skip 即失败）。
- 注：本节为 **W2 第一批历史计数**（以 §12 PR #165 合并后计数为准）；CI run 50764753264 的 desktop 计数 **10** 是合并前 head `e00fbf88` 的计数；`fc2065f` 增加状态机单测后为 **28**（security 10 + pages 8 + state 10），本地实跑（HEAD `7ce2229`）为 **28 pass / 0 skipped**（见 §11）。
- 历史记录：修复前 run `50759957381`（head `535fc7fd`）quality FAILURE，`packages/app-sdk/test/context.integration.spec.ts` `permission denied for schema public`；根因是当时 `docker/init-db.sql` 未把 `public` schema owner 给 `xingyu_migrator`；已在 `e00fbf88` 修复并入 main。

### 10.2 复核缺口关闭情况（对照首轮 6 项）

| # | 首轮缺口 | 当前状态（main `bd4bc9d`） | 证据 |
|---|---|---|---|
| 1 | skip 只覆盖 RLS spec（queue/app-sdk/seed/api 集成可静默 skip） | **已关闭**：ci.yml 注入 `REQUIRE_RLS_TESTS/REQUIRE_QUEUE_TESTS/REQUIRE_APP_SDK_TESTS/REQUIRE_SEED_TESTS/REQUIRE_API_TESTS=1`；app-sdk RLS catch 在 REQUIRE 时 throw；seed 用独立 `xingyu_seed_test` 库（建库+迁移）；api/seed 集成加 REQUIRE 抛错 | ci.yml；各 spec；CI run 50764753264 0 skip |
| 2 | 集成测试并行互踩（fileParallelism） | **已关闭**：`apps/api/vitest.config.ts` `fileParallelism: false`；CI `--workspace-concurrency=1`；seed 独立库 | 配置文件 + CI 日志 |
| 3 | pgboss schema 未建/未 GRANT | **已关闭**：`20261221000100_pgboss_schema`（owner migrator，GRANT USAGE,CREATE TO xingyu_app）；`boss.ts` `createSchema:false`；rls `⑪` 实跑 | 迁移文件 + CI run 50764753264 |
| 4 | audit_events 清理 0 行 | **已关闭**：rls spec 清理改用 `ADMIN_DATABASE_URL`（postgres） | rls.integration.spec.ts + ci.yml |
| 5 | `tests/critical/placeholder.test.ts` 仅 `it.todo` | **已替换为可执行用例**：`tests/critical/api-guard.test.ts`（5 条）+ `tests/business/health.test.ts`（1 条）；`render.spec.ts` 路径同步；本地渲染实跑通过（见 §11 / 验收报告） | 模板目录 + §11 |
| 6 | 桌面端仅 10 个纯函数单测 | **部分补强**：后续提交 `fc2065f` 增加地址/错误页状态机单测；desktop 总数 **28**（security 10 + pages 8 + state 10，本地实跑 28 pass / 0 skipped，见 §11；CI run 50764753264 的 10 为合并前计数）；窗口/IPC/证书拒绝仍仅审阅，打包在 W3 | git log fc2065f；§11 |

### 10.3 遗留观察项（不阻塞 W2 第一批，记录在案）

1. **模板 critical 用例是静态契约断言，不是 HTTP 端到端**：`api-guard.test.ts` 验证 `verifyGatewayHeaders` 正反例 + 读 `gateway.guard.ts` 字符串 + manifest/迁移文本断言，未真正向运行中的应用发 401/403 请求。形式上满足 C5 判定（5 critical + 1 business 全 passed），但 K01–K08 级别的真实 HTTP 断言仍待 W3/W4 e2e 补齐。
2. **模板测试的运行期解析风险**：`templates/app-base/package.json` 未声明 `@xingyu/app-sdk` 与 vitest 依赖，测试依赖 sandbox-test 镜像预装（`/opt/xingyu/test/node_modules/@xingyu/app-sdk` + `NODE_PATH`）；ESM 下 `NODE_PATH` 不生效，需 sandbox runner 将 `node_modules` 挂入 `/workspace` 或改为显式依赖——待 W2 sandbox 实装验证（本地实跑是用临时 symlink 验证用例本身通过）。
3. **Compose / Dockerfile.api 仍为 W1 占位**：`docker/Dockerfile.api` CMD 为 `console.log('xingyu api placeholder (W1)...')`、compose `migrate` 为 `echo` 占位；runner 骨架已随 PR #165（`a51f7c2`）落库（`apps/api/src/runner.ts` + `runner/`、compose `sandbox-runner`/`deploy-runner`），但执行 handler 未实装、未实跑，main 仍不能靠 Compose 起真实平台。
4. **`server.ts`/模板路由无运行时测试**：模板仅静态断言，未起模板应用做 HTTP 探测。

### 10.4 复核结论

首轮 6 项缺口：1–5 **已在 main 关闭并经 CI 实跑验证**（run 50764753264 全绿、全量 0 skip）；第 6 项由后续提交补了状态机单测。**W2 第一批 + 第二批测试门禁通过**；遗留观察项 1–4 转入 W2 后续 / W3 验收（见 `docs/qa/w2-acceptance-report.md`）。

## 11. 本地实跑回填（2026-12-21，盾山）

- **历史说明**：本节为 W2 第一批合并后首次本地实跑（HEAD `7ce2229`）的计数与证据；PR #165（`a51f7c2`）合并后最新计数与实跑见 §12（api 117 / desktop 40 / ui 53 / web-dev 15 / web-portal 18 等），本节旧计数不删除、仅作历史。
- 环境：macOS（darwin 24.6.0）、Node v22.16.0、pnpm 10.13.1、本地临时 PostgreSQL 15.12（Homebrew，独立 data dir，端口 55432，非任何共享环境）；**Docker daemon 不可用**。
- 命令：`bash scripts/qa/acceptance.sh`（在 HEAD `7ce2229` 的干净 worktree 中执行；主工作树含其他 worker 未提交改动，未触碰）。脚本步骤与 `docs/qa/w2-acceptance-report.md` §2 一一对应。
- 结果：**exit 0，无 FAIL**；执行项全 PASS，未执行项均为 SKIP（原因见 §9 与验收报告 §4）。
- 实跑证据（日志原文汇总）：
  - PG15 init-db：`docker/init-db.sql` 实跑（角色/扩展/public owner/sdk 角色）→ PASS。
  - `prisma migrate deploy` ×2：3 个迁移全部应用（`20261220000000_init`、`20261221000000_rls_indexes_grants`、`20261221000100_pgboss_schema`）；第二次 0 new（幂等）→ PASS。
  - Q14 fixture（`app_trip_request` + `xingyu_app_trip_request` + `app_other`）+ 独立 `xingyu_seed_test` 库建库+迁移 → PASS。
  - `REQUIRE_RLS_TESTS/REQUIRE_QUEUE_TESTS/REQUIRE_APP_SDK_TESTS/REQUIRE_SEED_TESTS/REQUIRE_API_TESTS=1` 下 `pnpm -r test`（`--workspace-concurrency=1`），**0 skip**：
    - apps/api：8 files / **47 passed**（rls 10、api 5、queue 5、seed 4、errors 8、seed.spec 5、queue.spec 5、auth-files 5）
    - desktop：**28 pass / 0 skipped**（含 `fc2065f` 状态机单测；CI run 50764753264 的 10 为合并前计数）
    - app-sdk：2 files / **21 passed**（headers 12 + context.integration 9）
    - generator-core：5 files / **27 passed**（hash 4、validate-spec 6、render 5、alias 2、artifact-validator 10）
    - ui：2 files / **49 passed**（permissions 15、PageRenderer 34）；web-dev 3；web-portal 9
  - `pnpm -r build` → PASS。
  - 模板渲染 + critical/business：`generator-core` CLI 渲染 `module-spec-trip.json` 到临时目录，`vitest run tests/critical tests/business` → **6 passed**（`tests/critical/api-guard.test.ts` 5 + `tests/business/health.test.ts` 1）。
  - `demo:reset`（`DEMO_SEED=true`，指向独立 `xingyu_seed_test` 库）→ `{"ok":true,"clearedTables":[...]}`；`DEMO_SEED=false` → 非零退出（防误删）→ PASS。

### 11.1 按 §4–§7 逐项回填

| 计划节 | 项 | 本轮结论 | 证据 / 说明 |
|---|---|---|---|
| §4 | 队列 outbox / 幂等（W1-14） | **实跑 PASS（单元+PG 集成）；部分未覆盖** | `queue.spec.ts` 5 + `queue.integration.spec.ts` 5（真实 PG，REQUIRE_QUEUE_TESTS=1，CI + 本地均通过）；pgboss schema 迁移 + GRANT 生效。集成覆盖：投递/消费、同 singletonKey 在 queued/active 期间重复投递只执行一次、重启后未完成任务重放一次、条件更新幂等 0 副作用。**未覆盖**：入队失败不回滚业务行/outbox 5s 重投、畸形 payload 标失败+审计、事务边界（长调用不在 DB 事务内）——仅代码审阅，无测试。 |
| §5 | sandbox-runner（SBX-01..08） | **未跑（未验证）** | runner 骨架已随 `a51f7c2` 落库（`runner.ts` + `runner/{service,docker,reconcile}.ts`；`runner.spec.ts` 16 + `runner-docker.spec.ts` 37 单测通过），但执行 handler 未实装（stub：claim → failed，fail closed）、未实跑；本机 Docker daemon 不可用；容器 label/不注入 env/超时/并发锁/advisory lock 均未实跑。 |
| §6 | 模板镜像 / templateVersion（GEN-04、GEN-02） | **部分实跑 PASS；离线镜像未跑** | 模板渲染 + critical/business 6 条通过（本地临时 symlink `@xingyu/app-sdk` + vitest 127.0.0.1 config）；generator-core 27 含 hash/validate-spec/render/alias/artifact-validator。`--network none` 镜像离线构建/`offline-images.sh` 需 Docker → SKIP。模板 critical 为静态契约断言非 HTTP e2e（§10.3-1）；模板依赖解析风险待 sandbox 验证（§10.3-2）。 |
| §7 | 网关签名头 / API 路径 / 路由 / 文案 | **单测与静态 PASS；运行期未跑** | app-sdk `headers.spec.ts` 12（签名向量正反例/头剥离/canonical）、`context.integration.spec.ts` 9（真实 PG）；模板 `api-guard.test.ts` 5（verifyGatewayHeaders 正反例、守卫源码/manifest/迁移文本）；Caddyfile 静态核对 PASS（`/api/*`、`/app/*`、`/healthz`、`/readyz`、`/dev/*`、`/portal/*`、`/`→302 `/login`、`/login*`、CSP）。Caddy 运行期路由/头注入、网关实际转发、22 码文案 UI 断言、K01–K08/G01–G03 e2e **均未执行**。 |
| §3/S6 | C4 迁移 / RLS 10 条 | **实跑 PASS** | CI run 50764753264 + 本地 `rls.integration.spec.ts` 10 tests 全过、0 skip（含 `⑪` pgboss schema、`⑩` 3 个部分唯一索引、24 表 FORCE RLS、`user_directory`、audit_events 只读、Q14 schema 隔离）。 |
| W2-2 | C8 schema / auth/dev-sessions/files | **实跑 PASS（集成）** | `api.integration.spec.ts` 5：healthz/readyz 探测 DB、401/422 RFC7807、登录 Cookie（HttpOnly session / 可读 csrf）+ `/me` + `/auth/csrf`、dev sessions 权限/CSRF/创建/分页/详情/消息/审计、files 上传/下载/列表/版本/重命名/归档/删除/限额/越权；`auth-files.spec.ts` 5：scrypt 哈希、Cookie 解析属性、游标编码/非法拒绝、字段与二进制解析、文件名路径穿越/控制字符。CI + 本地均通过。 |
| W1-22/S11 | seed / demo:reset | **实跑 PASS** | `seed.integration.spec.ts` 4（独立 `xingyu_seed_test` 库，REQUIRE_SEED_TESTS=1）+ 本地 CLI `demo:reset` 实跑与 `DEMO_SEED=false` 拒绝。 |

### 11.2 本轮实跑修正的记录

1. 本地 PG15 `initdb`/启动在 zh_CN locale 下报 `postmaster became multithreaded during startup` → 脚本固定 `LC_ALL=C LANG=C` + `initdb --no-locale`。
2. 本机 `/etc/hosts` 无 `localhost`，模板 vitest 报 `getaddrinfo ENOTFOUND localhost` → 脚本写临时 vitest config `test.api.host = "127.0.0.1"`。
3. pnpm 10 解析 `packageManager: pnpm@9.15.9` 卡住 → 脚本以 `npm_config_manage_package_manager_versions=false` 调用 pnpm。

### 11.3 未跑 / 未验证（如实记录）

- Docker daemon 不可用 → `docker compose config`、`scripts/verify-offline-build.sh`（模板镜像 `--network none` 离线构建）未跑。
- Compose 运行期启动平台 / Caddy 运行期路由 / `/readyz` 真服务探测：SKIP；且 main HEAD `docker/Dockerfile.api` CMD 与 compose `migrate` 仍为 W1 占位，即使有 Docker 也不能完成（W2 缺口，见验收报告 §4）。
- 桌面双平台打包（dmg/zip/nsis）：ADR-12 D-9 / W3 范围，未跑。
- OpenAPI / `gen:types` 无 diff：未实现，未验证。
- K01–K08 + G01–G03 e2e（`docs/qa/w2-e2e-cases.md`）：需完整应用生成+部署+网关链路，未执行。
- 负向 CI 门禁（GPL 依赖 / 假密钥 / 缺 DCO）：未做。
- 性能/资源/镜像大小数字：需实测，未承诺。


## 12. W3 批次（PR #165 合并后）复核与实跑回填（2026-12-21，盾山）

- 对象：PR #165（**MERGED**，merge `a51f7c2`，head `94ef820`；含后羿 outbox F-01/F-02 + Q-01..Q-09、W1-16 runner 骨架、鲁班/小乔前端测试与 UI 组件单测、张良桌面 5xx 错误页、以及盾山 QA 文档/脚本提交）。
- #142 / #152 已关闭。

### 12.1 CI 实测（PR run `50773619058`，head `94ef820`，gh 复核）

- 5/5 全绿：DCO sign-off / gitleaks / License allowlist / desktop build check / **lint·typecheck·test·build（quality）**。
- quality 测试计数（日志原文，全量 **0 skip**）：
  - apps/api：10 files / **117 passed**——`queue.integration.spec.ts` **15**（原 5 + Q-01..Q-09 新增 10；真实 PG `REQUIRE_QUEUE_TESTS=1`）、`queue.spec.ts` **10**（原 5 + worker 配置 2 + Q-07 1 + Q-08 2）、`rls.integration.spec.ts` 10、`runner.spec.ts` 16、`runner-docker.spec.ts` 37、`errors.spec.ts` 9、`auth-files.spec.ts` 6、`seed.integration.spec.ts` 4、`seed.spec.ts` 5、`api.integration.spec.ts` 5。
  - apps/desktop：**34 pass / 0 skipped**（`08d981a` 5xx→error 页 +6；**head `94ef820` 早于 `77f7bcb`**，`77f7bcb` 又增 `artifact.test.mjs` 6 条 → 本地当前 main 后 40/40，见 §12.2 注）。
  - packages/app-sdk：2 files / 21；packages/generator-core：5 files / 27；packages/ui：3 files / **53**（permissions 15、components 3、PageRenderer 35）。
  - apps/web-dev：3 files / **15**（client 6、adminTypes 6、SessionDetailPage 3）；apps/web-portal：3 files / **18**（portalMock 7、client 9、PortalHome 2）。
- 历史：同 PR 上一轮 run `50772867587`（head `19f1566`）quality FAILURE——新前端测试 import `@xingyu/ui` 在 fresh checkout 无 `packages/ui/dist` 时解析失败；`121a263` 在 web-dev/web-portal `vitest.config.ts` 加 `resolve.alias` 指向 `packages/ui/src/index.ts` 后转绿。

### 12.2 本地实跑（合并后 main 干净 worktree `689c796`，临时 PG15，`bash scripts/qa/acceptance.sh`）

- 结果：**exit 0，无 FAIL**；SKIP：Docker daemon 不可用（compose config / 模板镜像离线构建）、compose 运行期（`docker/Dockerfile.api` 仍 W1 占位；compose `worker`/`sandbox-runner`/`deploy-runner` 虽已改 `node dist/worker.js|runner.js`，镜像未实装）、桌面打包（W3）。
- `REQUIRE_*=1` 下 `pnpm -r --workspace-concurrency=1 test` **0 skip**：与 CI 一致——api 10 files/117（queue.integration 15、queue.spec 10、rls 10、runner 16、runner-docker 37、errors 9、auth-files 6、seed.integration 4、seed.spec 5、api.integration 5）；desktop 34/0 skipped（`689c796` 时；**当前 main `77f7bcb` 后本地 40/40**，见下注）；app-sdk 21；generator-core 27；ui 3 files/53；web-dev 3 files/15；web-portal 3 files/18。
- **desktop 计数差异说明**：CI run `50773619058` 的 head `94ef820` 早于 `77f7bcb`（两平台未签名打包 workflow + `check-artifact.mjs` + `artifact.test.mjs` 6 条），故 CI 值 **34**；合入 `77f7bcb` 后盾山在当前 main 本地执行 `node --test apps/desktop/tests/*.test.mjs` 实测 **40 pass / 0 fail / 0 skipped**（security 10 + pages 8 + state 16 + artifact 6）。下次 CI 全量跑应显示 desktop 40。
- 迁移 ×2 幂等（3 applied / 2nd 0 new）、Q14 夹具、独立 `xingyu_seed_test`、模板 critical/business、demo:reset + `DEMO_SEED=false` 拒绝均 PASS。
- §4 队列 / outbox 映射更新：入队失败不回滚+重投、outbox 真实表 stale 扫描、消费前 parse 失败+审计、advisory lock 真实并发、事务边界、过期/不重试等已由 PR #165 补齐并在 CI/本地真实 PG 实跑（Q-01..Q-09）；Q-10 按 C5 §1/澄清 §1 跳过；Q-04 缺合法 tenantId 时仅日志的偏差记录在案。关闭明细见 `docs/qa/queue-outbox-gaps.md` §4。
- 说明：本地 worktree 的 `node_modules` 为软链主仓库（含已构建 `packages/ui/dist`），fresh-checkout 的 `@xingyu/ui` 解析由 CI run `50773619058` 验证（`121a263` 修复后）。

### 12.3 e2e 脚本实跑（合并后 main，`bash scripts/qa/e2e.sh`）

- 结果：**exit 0，PASS 5 / FAIL 0 / SKIP 11**（同 §11 / `docs/qa/w2-e2e-cases.md`）。
- PASS：P01 healthz、P02 readyz(DB)、P03 未登录 `/me` RFC7807 401+requestId、P04 无效口令 401 + 空 body 422、P05 登录 Cookie/CSRF/退出。
- SKIP（未验证）：K01–K03、K05–K08（`POST /app/trip-request/api/trips` → 404，应用路由未实装/未部署）；K04（已由 rls.integration 覆盖）；G01–G03（OpenAPI 无 `/api/v1/dev/sessions/{id}/code/generate`、`/api/v1/apps/{key}/deployments`、`/api/v1/dev/sessions/{id}/tests`，护栏路由未实装）。

### 12.4 仍未验证（继续记缺口）

- `docker/Dockerfile.api` W1 占位 → Compose 起平台 / Caddy 运行期路由 / 模板镜像 `--network none` 离线构建仍未跑；compose 新增 worker/sandbox-runner/deploy-runner 仅 `docker compose config` 级（本地 Docker 不可用）。
- worker 进程级冒烟（后羿本地已做）未进 CI/验收脚本；`runWorkerCleanup` / `runWorkerReconcile` 占位未测试。
- 桌面双平台打包（W3）；K01–K08 + G01–G03 e2e 需应用/护栏路由实装后真跑；负向 CI 门禁（`docs/qa/ci-negative-gates.md`）未执行；OpenAPI / `gen:types` 门禁未验证。

## 13. W3 待办（PR #167 合并后关闭情况；明细见 §14）

- 关闭状态（2026-12-21，PR #167 合并后）：第 2 条 **W3 e2e 已关闭**（`scripts/qa/e2e-w3.mjs` 19 条实跑 PASS，见 §14.3）；第 3 条中 **OpenAPI / `gen:types` 门禁已进 CI**（`ci.yml` quality 执行 `pnpm gen:types` + `git diff --exit-code -- packages/api-types/src/openapi.d.ts`）；第 1 条 worker 进程冒烟仍未进 CI；Docker/Compose、模板镜像离线构建、桌面双平台打包（见 `docs/qa/w3-desktop-acceptance.md`）、负向 CI 门禁（`docs/qa/ci-negative-gates.md`）仍未关闭。

1. **worker 进程冒烟纳入 CI**：当前 `worker.ts`（`node dist/worker.js`）只有单测（`queue.spec.ts` worker 配置/占位 2 条）与后羿本地 PG15 冒烟（自动扫描 stale design_plan → 建 job → stub 完成、SIGINT/SIGTERM exit 0），CI 未启真实 worker 进程。建议在 ci.yml quality 或独立 job 增加一步：临时 PG（或复用 postgres service）→ init-db + migrate + Q14 → 起 `node dist/worker.js`（`WORKER_OUTBOX_INTERVAL_MS=1000`）→ 插入 stale `design_plans` 行 → 断言 pgboss `dev.plan.generate` job 被消费（或 stub 日志）→ SIGTERM 后 exit 0；同时验证 `DATABASE_URL` 缺失时 exit 1。落地后把 `docs/qa/queue-outbox-gaps.md` §4 的「worker 进程级冒烟未进 CI」标为关闭。
2. **W3 e2e 用例（下一批后羿/鲁班面板/端点落地后补进 `scripts/qa/e2e-critical-api.mjs` 或新增 `scripts/qa/e2e-w3.mjs`）**：
   - 门户路由入口：`POST /api/v1/portal/route`（body `{ utterance }`），五态按架构 §8.4 为 **navigate / confirm_action / clarify / denied / fallback**；断言响应 `type` 与各态字段（navigate 的 capability/route；confirm_action 的 confirmation.params/summary/expiresAt 必填；clarify 的 options/missingParams；fallback 的 menu 与 `degraded?`），以及 `route` 阶段不写业务数据、`portal.route` 审计含 route_kind/degraded 等；**denied 返回通用文案，不泄露能力细节**。
   - 动作确认链路（与五态路由分开）：`confirm_action` → `POST /api/v1/portal/actions/execute`（body `{ confirmationId, comment? }`，`comment` 按 `stateMachine.transitions[].commentField` 写入 params、不入 `params_hash`、`commentRequired` 必填校验且 ≤500 字；`Idempotency-Key` 必填、同 key 同 body 重放同响应、同 key 不同 body → 409 conflict）；`POST /api/v1/portal/actions/prepare`；`POST /api/v1/portal/actions/confirmations/:id/cancel`。
   - 管理只读端点：`GET /api/v1/admin/dev/sessions`、`GET /api/v1/admin/audit/events`、`GET /api/v1/app-deployments/:id` 等权限/分页/字段断言（对照 C7 §3 与 `docs/copy-guide.md`）；**最终路径以后羿 §7.11 路径调整回报为准**（audit/events、app-deployments/:id、admin/dev/sessions）。
   - 验收前先核对 C7 冻结路径与 `docs/architecture.md` §8.4 字段口径（`b9b8f84` execute body 支持 comment）；不可用的路由按 SKIP 如实报告，不伪造 PASS。
3. **其他遗留**：Docker Compose 运行期 / Caddy 路由 / 模板镜像离线构建（待 `docker/Dockerfile.api` 实装 + Docker 环境）；桌面双平台打包（W3）；负向 CI 门禁（`docs/qa/ci-negative-gates.md` 未执行）；OpenAPI / `gen:types` 无 diff 门禁。

## 14. W3 第二批（PR #167 合并后）验收与实跑回填（2026-12-21，盾山）

- 对象：PR #167（`w3-batch2-clean`，**MERGED**，merge `3a2bddd`，head `458ade5`；含后羿 W3 门户五态/动作确认/管理只读端点、Q-1 门户/动作限流、Q-2 compose api 透传 LLM_*、Q-5 prepare 拒绝 params[commentField]、R-1..R-3/R-5..R-8 修复、鲁班前端、张良桌面打包 workflow、OpenAPI/`gen:types` CI 门禁、迁移 `20261221000200_action_confirmation_params`、文档与 QA 回填、盾山 `scripts/qa/e2e-w3.mjs` + `e2e.sh` 接入）。
- 历史：前一 PR #166 已关闭——其分支历史残留旧提交 `aa129d2`（`w3.integration.spec.ts` 测试夹具高熵字面量触发 gitleaks `generic-api-key`），force-push 在旧 head 上追加未移除旧 commit，gitleaks 扫 `base^..head` 仍命中；改为从 main 重建干净分支 `w3-batch2-clean`（单 squash commit）后 #167 转绿。

### 14.1 CI 实测（PR #167 run `50789790644`，head `458ade5`，gh 复核）

- 5/5 全绿：DCO sign-off / **gitleaks** / License allowlist / **lint·typecheck·test·build（quality）** / desktop build check。
- quality 测试计数（本地合并后 main 实跑一致，全量 **0 skip**）：
  - apps/api：**12 files / 169 passed**——`w3.integration.spec.ts` **19**、`portal-unit.spec.ts` **19**、`queue.integration.spec.ts` **16**、`queue.spec.ts` 10、`rls.integration.spec.ts` 10、`runner.spec.ts` 16、`runner-docker.spec.ts` **50**、`errors.spec.ts` 9、`auth-files.spec.ts` 6、`seed.integration.spec.ts` 4、`seed.spec.ts` 5、`api.integration.spec.ts` 5。
  - apps/desktop：**40 pass / 0 skipped**（security 10、pages 8、state 16、artifact 6）。
  - packages/app-sdk：2 files / 21；packages/generator-core：5 files / 27；packages/ui：3 files / **53**。
  - apps/web-dev：**4 files / 21**（原 3/15）；apps/web-portal：**3 files / 24**（原 3/18）。
  - 模板 critical/business：6 passed。
- 新增 CI 门禁：quality 中 `pnpm gen:types` 后 `git diff --exit-code -- packages/api-types/src/openapi.d.ts`（OpenAPI / 类型产物无 diff）。
- 限流（Q-1）：portal route 默认 20 次/分/用户、execute 默认 30 次/分/用户（`PORTAL_RATE_LIMIT_PER_MIN` / `PORTAL_ACTION_RATE_LIMIT_PER_MIN`）；429 `rate_limited` 由 `w3.integration`/`portal-unit` 覆盖。

### 14.2 本地实跑（合并后 main 干净 worktree `acc4126`（= PR #167 最终树），临时 PG15 端口 55452，`bash scripts/qa/acceptance.sh`）

- 结果：**exit 0，无 FAIL**；SKIP 仅 Docker daemon 不可用（compose config / 运行期 / 模板镜像离线构建）与桌面打包（W3）。
- `REQUIRE_*=1` 下 `pnpm -r --workspace-concurrency=1 test` **0 skip**：api **12 files / 169**；desktop **40** pass / 0 skipped；app-sdk 21；generator-core 27；ui 3 files/53；web-dev 4 files/**21**；web-portal 3 files/**24**；模板 6。
- 迁移 **4 个**（新增 `20261221000200_action_confirmation_params`：`action_confirmations.params/summary`）：`prisma migrate deploy` ×2 幂等（**4 applied / 2nd 0 new**）；Q14 夹具、独立 `xingyu_seed_test`、demo:reset + `DEMO_SEED=false` 拒绝均 PASS。

### 14.3 e2e 脚本实跑（合并后 main，`bash scripts/qa/e2e.sh --no-build`，临时 PG15 端口 55453 / API 3120）

- 结果：**exit 0**。
- `e2e-critical-api.mjs`：**PASS 5 / FAIL 0 / SKIP 11**（P01–P05 通过；K01–K03/K05–K08 应用路由未实装；K04 由 rls.integration 覆盖；G01–G03 护栏路由未实装）。修正：G01–G03 前置探测由「OpenAPI 有路径」收紧为「OpenAPI 有该路径 **POST 操作**」——PR #167 新增 GET `/api/v1/apps/{key}/deployments` 后旧探测误把 G02 当已实装并跑出 404 FAIL，修正后恢复 SKIP。
- `e2e-w3.mjs`（新增，§7.11 最终路径）：**PASS 19 / FAIL 0 / SKIP 0**：
  - W3-01..06 五态 route：401 未登录 / 422 入参；navigate（page 别名 + menu 权限过滤与 route 规则）；clarify（tool 缺 id）；confirm_action（5 分钟确认单）；denied（响应仅 type/message，无能力 key/route/名称泄露）；fallback（授权菜单；DB 断言路由阶段不给员工新增 action_confirmations）。
  - W3-07..08 prepare 校验（200 pending 5min / 403 无权限 / 422 缺参·多余字段·params[commentField] / 404 不存在·page）；cancel 幂等 200×2、已取消 execute 409 `invalid_transition`、他人/非法/不存在 404。
  - W3-09..14 execute：缺/非法 Idempotency-Key、缺/非法 confirmationId、body 覆盖 params、comment 501 字 → 422 且确认单仍 pending；他人确认单 404；过期确认单 409 且 pending→expired；成功执行走本机 127.0.0.1 stub tool（断言路径、64 位 hex 签名头、确认单/用户/租户/权限头、params 含 comment 映射）；同 key 同 body 重放同响应且 tool 只调 1 次；同 key 异 body/异 comment 409 `conflict`；used 再 execute/cancel 409；commentRequired 缺/空白 422、comment 按 stateMachine.commentField 映射且不入确认单 params；幂等窗口 expires_at≈24h，窗口过期后按新请求处理并清理 key。
  - W3-15..19 管理只读端点：未登录 401、employee 403、admin 200；`/api/v1/admin/audit/events` 分页无重复倒序 + eventType 过滤 + 4 组非法参数 422；`/api/v1/admin/dev/sessions` 分页；`/api/v1/app-deployments/:id` 日志脱敏（dbPassword/postgres URL/SECRET 值 → `[REDACTED]`）与旧 `/api/v1/apps/:key/deployments/:id/logs` 别名等价、空日志 200、不存在/非 UUID/跨租户 404；`/api/v1/apps/:key/deployments` 两页倒序且无 db_password。
- 限流 env 说明：`e2e.sh` 起 API 时设 `PORTAL_RATE_LIMIT_PER_MIN=120` / `PORTAL_ACTION_RATE_LIMIT_PER_MIN=120`（可用 `E2E_PORTAL_RATE_LIMIT_PER_MIN` / `E2E_PORTAL_ACTION_RATE_LIMIT_PER_MIN` 覆盖），避免 e2e-w3 同一审批人连续 execute 接近默认 30 次误触发 429；默认 20/30 与 429 由集成/单测覆盖，不在 e2e 重复断言。
- 夹具：`e2e-w3.mjs` 仅在 `E2E_DB_URL` 存在时（`e2e.sh` 自动注入临时 PG 的 migrator URL）用 `apps/api` 的 `pg` 插入 application/deployment（runtime 指向本进程 stub tool）/capability（stateMachine commentField）/dev_session/跨租户夹具，跑完清理；无 `E2E_DB_URL` 时依赖夹具的用例如实 SKIP。

### 14.4 仍未验证（继续记缺口）

- Docker daemon 不可用：Compose 运行期 / Caddy 路由 / 模板镜像 `--network none` 离线构建未跑；`docker/Dockerfile.api` 仍 W1 占位。
- worker 进程级冒烟未进 CI/验收脚本；`runWorkerCleanup` / `runWorkerReconcile` 占位未测试。
- K01–K08 + G01–G03 e2e 仍需 trip-request 应用路由与护栏路由实装后真跑（当前 SKIP）。
- 负向 CI 门禁（GPL / 假密钥 / 缺 DCO，`docs/qa/ci-negative-gates.md`）未执行。
- 真实网关内部 tool 对端签名校验未在 e2e 验证（stub 仅断言签名头存在且为 64 位 hex；签名算法正确性由 `packages/app-sdk` / api 集成测试覆盖）。
- LLM 选候选路径未配置 LLM（降级词法/fallback）未做真实模型端到端验证。
- 限流 429 行为由集成/单测覆盖，e2e 以调高 env 运行。
- 桌面双平台打包与安装验收见 `docs/qa/w3-desktop-acceptance.md`（修复后 CI run `50808554260` 两平台 job success + artifact（Windows NSIS exe、macOS dmg/zip）；张良回报 + 盾山独立复跑 `dist:mac` 双架构 4 包通过；盾山本机实测 DEF-1/DEF-2 已由 PR #169（`7b2e840`）修复并复验：打包 x64 冒烟 10/10 PASS，D3-05 PASS，桌面单测 50；两平台真实安装/登录仍未执行，D3-04/D3-07 未验证）。
