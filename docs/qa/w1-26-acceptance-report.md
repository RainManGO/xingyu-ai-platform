# W1-26 · W1 验收报告（最终版 · 以 main + CI 为准）

- 日期：2026-12-21；作者：盾山；状态：**最终版（交 PM，已按 W2 合入后事实更新）**；落库：`docs/qa/w1-26-acceptance-report.md`
- 基准：PR #157（MERGED, head `8763a7a`）；PR #158（MERGED, main `ec7d34e9`，修复 quality job）；CI run **`50746564836`**（W1 push main，全部成功）
- W2 合入后：PR #164 **已合并**（merge `bd4bc9d`，head `e00fbf88`），CI run **`50764753264`** 全绿；W1-14/17/18/19/20/22 及 RLS 真迁移/真跑全部落 main（见 §1 W2 段、§2、§4）
- 口径：skip / 未验证项如实列出，**不把 skip 当通过**；W1 报告保留 W1 当时的 skip 记录（run 50746564836），W2 后以 run 50764753264 的真跑结果为准；**W3 批次（PR #165 合并 `a51f7c2`，head `94ef820`，CI run `50773619058` 全绿，本地实跑 `689c796`）见 §9**
- 更正记录（2026-12-21，PM 裁定）：前一版写「CI env 未注入 TEST_DATABASE_URL」**已过时**。run `50742622795` 的 quality 日志显示 **TEST_DATABASE_URL 已注入**，vitest 真跑了 `rls.integration.spec.ts`，失败原因是 `relation "public.audit_events" does not exist`（Migrate 是占位、init-db 只建角色/扩展）。PR #158 后改为表不存在时显式 skip，已复核转绿（见 §1）。

## 1. CI 实测状态（gh 独立复核，2026-12-21）

### 1.1 W1 基线（run `50746564836`，main `ec7d34e9`）

`gh run view 50746564836`（repo `RainManGO/xingyu-ai-platform`）：

| Check | 结论 | 说明 |
|---|---|---|
| DCO sign-off | SKIPPED（push main 非 PR） | 仅 PR 触发，符合 ci.yml `if` |
| gitleaks | SUCCESS | 全量扫描 |
| License allowlist | SUCCESS | 运行依赖白名单 |
| desktop build check (W1 skeleton) | SUCCESS | W1 骨架检查（非双平台打包） |
| **lint / typecheck / test / build（`quality`）** | **SUCCESS** | quality 日志见下 |

**quality 日志（run 50746564836，已用 `gh run view --log` 核对原文）**：

- `apps/api test: test/rls.integration.spec.ts > [RLS] public.audit_events 不存在，跳过集成测试（W1 未落手写迁移；W2 落 C4 迁移后强制真跑）`
- `apps/api test: ✓ test/rls.integration.spec.ts (3 tests | 3 skipped)`
- `apps/api test: Test Files 2 passed (2)` / `Tests 3 passed | 3 skipped (6)`
- **W1 当时 RLS 3/3 显式 skip，不是通过**（历史记录；W2 已真跑，见 1.2）。

### 1.2 W2 合入后（run `50764753264`，head `e00fbf88`，PR #164 合并 `bd4bc9d`）

- 全部 check SUCCESS：DCO sign-off / gitleaks / License allowlist / desktop build check / **lint·typecheck·test·build（quality）**。
- quality 日志汇总（`gh run view 50764753264 --log` 核对原文）：apps/api 8 files **47 passed**（含 rls 10 / api 5 / queue 5 / seed 4 集成）；desktop **10 pass / 0 skipped**（合并前 head 计数；`fc2065f` 后为 **28**：security 10 + pages 8 + state 10，本地实跑 28 pass / 0 skipped，见 §8）；app-sdk 2 files **21 passed**（headers.spec + context.integration 9）；generator-core 5 files **27 passed**；ui 2 files **49 passed**；web-dev 1 file **3 passed**；web-portal 2 files **9 passed**。**全量 0 skip**（**历史：W2 第一批计数；PR #165 合并后最新计数以 §9 为准**）（`REQUIRE_RLS_TESTS/REQUIRE_QUEUE_TESTS/REQUIRE_APP_SDK_TESTS/REQUIRE_SEED_TESTS/REQUIRE_API_TESTS=1` 生效，skip 即失败）。
- CI 步骤实测：`init-db.sql`（含 `GRANT CREATE ON DATABASE`、`ALTER SCHEMA public OWNER TO xingyu_migrator`、sdk RLS 角色）→ `prisma migrate deploy` ×2（幂等）→ Q14 fixture → 独立 `xingyu_seed_test` 库建库+迁移 → 全量 test → build。

## 2. S0–S12 逐项结果（W2 合入后状态）

| 步骤 | 项 | 结果 | 依据 / 缺口 |
|---|---|---|---|
| S0 | 主机与工具 | **本地 PASS（部分）** | 本地 Node 22 / pnpm / PG15 可用；Docker daemon 不可用 → Docker 段 SKIP（见 §4） |
| S1 | workspace build | **CI PASS** | W1 run 50746564836 + W2 run 50764753264 quality 均 SUCCESS |
| S2 | health / readyz | **CI 集成 PASS / Compose 运行期 SKIP** | `api.integration.spec.ts` 实测 healthz/readyz（CI 通过）；Compose 起平台未跑（Docker 不可用 + Dockerfile.api/compose 仍 W1 占位） |
| S3 | OpenAPI | **未验证** | 未见 OpenAPI 生成/`gen:types` 无 diff 的 CI 步骤（仍为 W2/W3 缺口） |
| S4 | Prisma 迁移到 head | **CI PASS（W2）** | 迁移 `20261220000000_init` + `20261221000000_rls_indexes_grants` + `20261221000100_pgboss_schema` 已合入 main；CI `prisma migrate deploy` ×2 通过；`rls.integration.spec.ts ①` 实测 29 表 + sessions + user_directory + 3 个部分唯一索引 |
| S5 | init-db 角色/扩展 | **CI PASS（W2）** | `docker/init-db.sql` 已在 CI 实跑（角色/扩展/public owner/sdk 角色）；本地临时 PG15 实跑见 §8 |
| S6 | RLS 集成测试 | **CI PASS（W2，真跑不再 skip）** | run 50764753264：`rls.integration.spec.ts (10 tests)` 全过；覆盖 §3 九条缺口 + `⑩` 部分唯一索引 + `⑪` pgboss schema（REQUIRE=1，0 skip） |
| S7 | pg-boss / 幂等 | **CI PASS（W2）** | `queue.integration.spec.ts` 5 tests 通过（真实 PG，REQUIRE_QUEUE_TESTS=1）；pgboss schema 迁移 + GRANT 已落 |
| S8 | 双前端骨架 / 路由 | **静态 PASS / 运行期 SKIP** | Caddyfile 含 `/api/*`、`/app/*`、`/healthz`、`/readyz`、`/dev/*`、`/portal/*`、`/`→302 `/login`、`/login*`、CSP 基线（脚本静态核对 PASS）；Caddy 运行期未跑（Docker 不可用） |
| S9 | 桌面占位 + CI job | **CI PASS（构建/单测；打包 W3）** | desktop build check SUCCESS；security.test.mjs 10 pass 0 skipped；`fc2065f` 增地址/错误页状态机单测 28 条（含在 desktop 测试）；双平台打包按 ADR-12 D-9 属 W3，未跑 |
| S10 | CI 门禁文件检查 | **CI 通过；负向验收未做** | ci.yml 含 DCO/gitleaks/License/quality/desktop-package（静态核对 PASS）；负向验收（GPL/假密钥/缺 DCO）未做 |
| S11 | demo:reset | **CI PASS（W2）** | `seed.integration.spec.ts` 4 tests 在独立 `xingyu_seed_test` 库通过（REQUIRE_SEED_TESTS=1，不再 skip）；本地 CLI `demo:reset` 实跑见 §8 |
| S12 | 验收报告 | **本文件 + `docs/qa/w2-acceptance-report.md`** | 模板镜像离线构建标「未跑（Docker 不可用）」，见 §4 |

## 3. W1-13 九条 RLS 断言缺口清单（W2 已关闭）

W1 现状（main `ec7d34e9`）：`apps/api/test/rls.integration.spec.ts` 只有 3 个 `it()`，在 CI 中 3/3 显式 skip。W2 已全部补齐并在 CI 真跑（run 50764753264，10 tests 全过）：

| # | 断言 | W1 状态 | W2 状态（main `bd4bc9d`） |
|---|---|---|---|
| 1 | 空库 `prisma migrate deploy` 到 head 且重复执行幂等 | 未实现（无 `prisma/migrations/`） | ✅ `①` + beforeAll 连跑两次 deploy；CI 也连跑两次 |
| 2 | 所有含 `tenant_id` 表 `pg_class.relrowsecurity` + `relforcerowsecurity` = true | 未实现 | ✅ `②`（24 张含 audit_events） |
| 3 | `pg_roles.rolbypassrls`（`xingyu_app`）= false；表 owner = `xingyu_migrator` | 未实现 | ✅ `③` |
| 4 | 租户 A 查租户 B 行 = 0 行 | 已有（依赖表存在，skip） | ✅ `④` 真跑 |
| 5 | 跨租户 INSERT 被 WITH CHECK 拒 | 未实现 | ✅ `④` 后半 |
| 6 | 无 `app.tenant_id` 时查询 = 0 行 | 未实现 | ✅ `⑥` |
| 7 | `user_directory` 视图只返回本租户行 | 未实现 | ✅ `⑦` |
| 8 | `xingyu_app` 对 `audit_events` UPDATE/DELETE 被拒 | 已有（依赖表存在，skip） | ✅ `⑧` |
| 9 | 权限撤销后重放 = 403 / 0 行；Q14 跨应用 schema 访问被拒 | 部分（schema 隔离需 `TEST_APP_KEY` 且 `return` 跳过） | ✅ `⑨`（REQUIRE 下缺 env 抛错）+ `⑩` 部分唯一索引 + `⑪` pgboss schema |

> W1 处理（历史）：表不存在时 spec 显式 `skip` 并打印原因。W2 已把 `REQUIRE_RLS_TESTS=1` 写入 CI，skip 即失败；run 50764753264 中 10 条全过、0 skip。

## 4. 实测覆盖缺口（如实记录）

1. **RLS 在 W1 CI 中为显式 skip**（历史，已在 W2 关闭）：W1 run 50746564836 `test/rls.integration.spec.ts` 3/3 skipped；W2 run 50764753264 已 10/10 真跑通过。
2. **Migrate 占位（W1）已关闭**：main 已有 3 个迁移（init / rls_indexes_grants / pgboss_schema），CI `prisma migrate deploy` ×2 通过；`rls.integration.spec.ts ①` 断言到 head 且幂等。
3. **Compose 起平台 / Caddy 运行期 / 模板镜像离线构建未跑**：本机 Docker daemon 不可用（`docker info` 失败）；且当前 main 的 `docker/Dockerfile.api` CMD 仍为 W1 占位（`console.log('xingyu api placeholder...')`）、compose `migrate` 仍为 `echo` 占位 → 即使有 Docker 也不能完成「起平台」运行期验收（W2 缺 Dockerfile.api/compose 实装，记 W2 后续/W3 缺口）。Caddyfile 已做静态核对 PASS，但 `/`→302 `/login`、`/readyz`、`/app/*` 反代、CSP 运行期未验证。
4. **§9.2 关键 API 8 条 + 3 护栏 e2e 未执行**：`docs/qa/w2-e2e-cases.md` 仍是草稿；API 虽有 auth/dev-sessions/files 集成测试（CI 通过），但 K01–K08 是面向 `trip-request` 应用的端到端用例，需应用生成+部署+网关全链路，本轮未跑。
5. **桌面双平台打包（dmg/zip/nsis）未跑**：ADR-12 D-9 / W3 范围；W2 只做 typecheck/build/图标检查 + 纯函数与状态机单测。
6. **W2 第一批 PR #164 首轮 CI 失败已修复**（历史）：run `50759957381`（head `535fc7fd`）quality FAILURE，`app-sdk context.integration.spec.ts` `permission denied for schema public`（当时 init-db.sql 未给 public schema owner）；`e00fbf88` 修复后 run 50764753264 全绿。
7. **模板 critical/business 用例为静态契约断言**（非 HTTP 端到端）：`tests/critical/api-guard.test.ts` 验 `verifyGatewayHeaders` + 守卫源码/manifest/迁移文本；`templates/app-base/package.json` 未声明 `@xingyu/app-sdk`/vitest 依赖，sandbox-test 镜像需正确挂载 node_modules（见 `docs/qa/w2-test-plan.md` §10.3）。
8. **负向门禁未做**：gitleaks/License/DCO 只验证了正向通过，未做注入 GPL 依赖/假密钥/缺 Signed-off-by 的负向验收。

## 5. 结论

- **W1 基线（run 50746564836）**：静态质量门禁（DCO/gitleaks/license/desktop 骨架/quality）全过；当时 RLS 集成测试为显式 skip（3/3，表未建），**不出「W1 运行期验收通过」**。
- **W2 合入后（run 50764753264，main `bd4bc9d`）**：C4 迁移 + RLS 10 条、queue 幂等 5 条、seed/demo:reset 4 条、auth/dev-sessions/files api 5 条、app-sdk context 9 条 + headers 12 条、generator-core 27 条、ui 49 条、前端 12 条、desktop 28 条（`fc2065f` 后；CI 合并前 10）**全部实跑通过、0 skip**；静态门禁全绿。**可判「W2 第一批 + 第二批测试门禁通过（CI 真跑）」**。
- **仍不能判通过**：Compose/Caddy 运行期（Docker 不可用 + Dockerfile.api/compose 占位）、模板镜像离线构建（Docker 不可用）、桌面打包（W3）、K01–K08 端到端 e2e（未执行）、OpenAPI（未实现）。详见 `docs/qa/w2-acceptance-report.md`。

## 6. 下一步

- W2 后续 / W3：补 `docker/Dockerfile.api` 与 compose migrate 真实构建；在有 Docker 的环境跑 `scripts/qa/acceptance.sh` 的 Docker 段（compose 起平台 + Caddy 路由 + `scripts/verify-offline-build.sh` 离线构建）；补 OpenAPI 与 `gen:types` 无 diff 门禁；执行 `docs/qa/w2-e2e-cases.md` K01–K08 + G01–G03；补模板 critical 用例的真实 HTTP 断言与 sandbox node_modules 挂载验证。
- 验收脚本：`scripts/qa/acceptance.sh`（一条命令，可重复执行，输出 PASS/FAIL/SKIP 汇总）；验收报告：`docs/qa/w2-acceptance-report.md`。
- 不 commit/push；改动交 PM 统一提交 PR。

## 7. 纳入的材料（2026-12-21 PM 转来，已纳入 W1/W2 计划）

- **曹操《W2 架构澄清》**（`chat-scratch/e08d693da710036d21cf3b4f23395d5f/w2-arch-clarifications.md`）：§1 outbox/队列写入顺序与幂等、§2 sandbox-runner 一次 TestRun 步骤与不注入清单、§3 模板镜像/templateVersion 与 `--network none`、§4 网关签名头与 C7 §3 写接口路径、§5 PageRenderer 两处偏差。已逐节映射为 W2 测试项，见 `docs/qa/w2-test-plan.md` §4–§7；冲突以契约为准（澄清文件 §0 规则）。
- **大乔《出差申请单端到端验收用例清单》v0.4**（`docs/acceptance-trip-request.md`，71 新 + 31 引用（v0.4；TRIP-07），映射 E1–E21 / PRD §5.4-27 / W3/W4 门禁）：作为 W3/W4 门禁**唯一用例集**；`docs/qa/w2-e2e-cases.md`（K01–K08 + G01–G03）是其 K/G 编号的可执行草稿。Q-01（仅 dev.* 访问 `/portal/*` → NoAccess）、Q-02（K03 用现有 admin 覆盖，不新增 demo 账号）按裁定执行。
- **`docs/copy-guide.md`**（22 错误码文案 + 字段级文案）：UI 层错误/文案断言直接取该文件 §2/§3，不自行编造（见 `docs/qa/w2-test-plan.md` §7）。

## 8. 本地临时 PG15 实跑（2026-12-21，对应 S5/S11 及验收脚本）

> 历史说明：本节为 W2 第一批（HEAD `7ce2229`）实跑计数；PR #165 合并后最新计数与实跑见 §9。

- 环境：Node v22.16.0 / pnpm 10.13.1 / 本地临时 PostgreSQL 15.12（独立 data dir，端口 55432，执行后已停止并清理）；Docker daemon 不可用。
- 执行位置：HEAD `7ce2229` 的干净 worktree（主工作树含其他 worker 未提交改动，未触碰），命令 `bash scripts/qa/acceptance.sh`（Issue #152 交付物，可重复执行，逐步 PASS/FAIL/SKIP 汇总 + exit code）。
- 结果：**exit 0，无 FAIL**；执行项全 PASS，未跑项 SKIP 并带原因。
- 关键证据：
  - S5：`docker/init-db.sql` 在本地 PG15 实跑（xingyu_migrator / xingyu_app / sdk 角色、扩展、public schema owner）→ PASS。
  - S4：`prisma migrate deploy` ×2 → 3 个迁移应用，第二次 0 new（幂等）；Q14 夹具建 `app_trip_request` / `xingyu_app_trip_request` / `app_other` → PASS。
  - S6/S7/S11：`REQUIRE_*=1` 下 `pnpm -r test` 全量 **0 skip**——api 47（rls 10、api 5、queue 5、seed 4、errors 8、seed.spec 5、queue.spec 5、auth-files 5）、desktop 28 pass/0 skipped、app-sdk 21、generator-core 27、ui 49、web-dev 3、web-portal 9。
  - S11：独立 `xingyu_seed_test` 库迁移后 `demo:reset`（`DEMO_SEED=true`）返回 `{"ok":true,...}`；`DEMO_SEED=false` 非零退出拒绝 → PASS。
  - 模板：`generator-core` 渲染 `module-spec-trip.json` 后 critical/business 6 passed（5 + 1）。
- 修正记录：本地 PG15 在 zh_CN locale 下启动报 `postmaster became multithreaded` → 脚本固定 `LC_ALL=C LANG=C` + `--no-locale`；本机无 `localhost` 解析导致 vitest `ENOTFOUND` → 脚本写临时 vitest config `test.api.host=127.0.0.1`；pnpm 10 解析 `packageManager` 卡住 → `npm_config_manage_package_manager_versions=false`。
- 仍 SKIP（原因不变）：Docker daemon 不可用（`docker compose config`、`verify-offline-build.sh` 模板镜像 `--network none` 离线构建、Caddy/Compose 运行期）；`Dockerfile.api`/compose `migrate` 仍 W1 占位；桌面打包属 W3。详见 `docs/qa/w2-acceptance-report.md` §2/§4 与 `docs/qa/w2-test-plan.md` §11。


## 9. W3 批次同步（PR #165 合并后，2026-12-21）

- PR #165 **已合并**（merge `a51f7c2`，head `94ef820`）；CI run **`50773619058`** 5/5 全绿；#142 / #152 已关闭。
- 新增/变更：后羿 outbox F-01/F-02 + Q-01..Q-09（`apps/api/src/worker.ts`、`queue/invalid-payload-audit.ts`、compose worker/sandbox-runner/deploy-runner）、W1-16 runner 骨架（`runner.ts` + `runner/`）、鲁班/小乔前端测试与 UI 组件、张良桌面 5xx→错误页。
- 测试计数（CI run 50773619058 与本地 `689c796` `bash scripts/qa/acceptance.sh` 一致，`REQUIRE_*=1` 0 skip；**PR #165 合并后最新计数**）：apps/api **117**（10 files：queue.integration 15、queue.spec 10、rls 10、runner 16、runner-docker 37、errors 9、auth-files 6、seed.integration 4、seed.spec 5、api 5）；desktop **40**（当前 main `77f7bcb` 后本地 40/40；CI run 50773619058 head `94ef820` 为 34，差异 6 条来自 `77f7bcb` 新增 `artifact.test.mjs`）；app-sdk 21；generator-core 27；ui **53**（3 files）；web-dev **15**（3 files）；web-portal **18**（3 files）；模板 critical/business 6。迁移 ×2 幂等、Q14 夹具、独立种子库、demo:reset 全部 PASS。
- e2e：`scripts/qa/e2e.sh` exit 0，PASS 5（平台基线 P01–P05）/ FAIL 0 / SKIP 11（K/G 路由未实装）。
- 仍未验证（不变）：Docker daemon 不可用 → Compose/Caddy 运行期、`docker/Dockerfile.api` 仍 W1 占位、模板镜像离线构建；runner 骨架已随 `a51f7c2` 落库但执行 handler 未实装、未实跑；桌面双平台打包（W3）；OpenAPI / `gen:types`；K01–K08 + G01–G03 e2e；负向 CI 门禁（`docs/qa/ci-negative-gates.md`）。
- 明细见 `docs/qa/w2-test-plan.md` §12、`docs/qa/queue-outbox-gaps.md` §4、`docs/qa/w2-acceptance-report.md` §1/§4。

### 9.1 PR #167 合并后同步（2026-12-21，最新计数）

- PR #167（`w3-batch2-clean`，merge `3a2bddd`，head `458ade5`，CI run `50789790644` 5/5 全绿）合并后本地 main `acc4126` 实跑 `bash scripts/qa/acceptance.sh`：**exit 0 无 FAIL**；迁移 **4** 个（新增 `20261221000200_action_confirmation_params`，×2 幂等 4 applied / 2nd 0 new）。
- 最新测试计数（本地 + CI 一致，`REQUIRE_*=1` 0 skip）：apps/api **12 files / 169**（w3.integration **19**、portal-unit **19**、queue.integration **16**、queue.spec 10、rls 10、runner 16、runner-docker **50**、errors 9、auth-files 6、seed.integration 4、seed.spec 5、api 5）；desktop **40**；app-sdk 21；generator-core 27；ui 3 files/**53**；web-dev **4 files/21**；web-portal **3 files/24**；模板 critical/business 6。
- e2e：`scripts/qa/e2e.sh` exit 0——critical PASS 5 / FAIL 0 / SKIP 11；新增 `e2e-w3.mjs` **PASS 19 / FAIL 0 / SKIP 0**（五态 route、prepare/cancel、execute 幂等/comment/过期/24h 窗口、管理只读端点权限/分页、部署日志脱敏与旧别名；`e2e.sh` 设 `PORTAL_*_RATE_LIMIT_PER_MIN=120` 避免默认 20/30 限流误触发）。
- 新增 CI 门禁：`pnpm gen:types` + `git diff --exit-code -- packages/api-types/src/openapi.d.ts`（OpenAPI 类型无 diff）。
- 仍未验证：Docker/Compose 运行期、`Dockerfile.api` 占位、模板镜像离线构建、worker 进程冒烟进 CI、K/G e2e、负向 CI 门禁；桌面打包修复后 CI 两平台 job success + artifact、本机 `dist:mac` 双架构 4 包通过（张良回报 + 盾山独立复跑），DEF-1/DEF-2 已由 PR #169（`7b2e840`）修复并复验（D3-05 PASS，打包 x64 冒烟 10/10，桌面单测 50），两平台真实安装/登录未执行（见 `docs/qa/w3-desktop-acceptance.md`）。
- 明细见 `docs/qa/w2-test-plan.md` §14、`docs/qa/w2-acceptance-report.md` §1/§4。
