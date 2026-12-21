# W1-26 · W1 验收报告（最终版 · 以 main + CI 为准）

- 日期：2026-12-21；作者：盾山；状态：**最终版（交 PM）**；落库：`docs/qa/w1-26-acceptance-report.md`
- 基准：PR #157（MERGED, head `8763a7a`）；PR #158（MERGED, main `ec7d34e9`，修复 quality job）；CI run **`50746564836`**（push main，全部成功）
- 后续 main 前进：PR #159/#160/#161/#162/#163（文档与清理类改动）；W2 第一批 PR **#164**（OPEN，head `535fc7fd`）见 §4 第 5 条
- 口径：skip / 未验证项如实列出，**不把 skip 当通过**；本机无 Docker daemon 与 PG，vitest/RLS/Compose 未实跑
- 更正记录（2026-12-21，PM 裁定）：前一版写「CI env 未注入 TEST_DATABASE_URL」**已过时**。run `50742622795` 的 quality 日志显示 **TEST_DATABASE_URL 已注入**，vitest 真跑了 `rls.integration.spec.ts`，失败原因是 `relation "public.audit_events" does not exist`（Migrate 是占位、init-db 只建角色/扩展）。PR #158 后改为表不存在时显式 skip，已复核转绿（见 §1）。

## 1. CI 实测状态（gh 独立复核，2026-12-21）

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
- **RLS 3/3 显式 skip，不是通过**。代码已预埋 `REQUIRE_RLS_TESTS=1` 强制开关（表不存在且置 1 → 抛错失败，拒绝 skip）；CI（main 版本）当前**未设**该 env（W2 接真迁移后由 CI 设为 1，见 §6）。

## 2. S0–S12 逐项结果

| 步骤 | 项 | 结果 | 依据 / 缺口 |
|---|---|---|---|
| S0 | 主机与工具 | **未验证** | PM 报本机无 Docker daemon、无 PG、`/etc/hosts` 无 localhost；未做本地验收 |
| S1 | workspace build | **本地 PASS / CI quality SUCCESS** | CI quality run 50746564836 转绿（RLS 显式 skip，见 §1） |
| S2 | health / readyz | **SKIP（本机）** | 无 Docker，Compose 未起；CI 未覆盖运行期健康（只构建）。W2 已补 `api.integration.spec.ts` 的 healthz/readyz 断言（未提交、未在 CI 跑） |
| S3 | OpenAPI | **未验证** | 源码 `apps/api/src` 仅 health/errors 骨架，未见 OpenAPI 生成配置落地断言 |
| S4 | Prisma 迁移到 head | **W1 占位 → W2 已写迁移待 CI 实跑** | W1 仓库无 `prisma/migrations/`（RLS 表不存在的根因）。W2 手写迁移 `20261220000000_init` + `20261221000000_rls_indexes_grants` 已在本地工作树（后羿 2nd worker，**未提交、未入 PR #164**），待入 PR + CI 实跑 |
| S5 | init-db 角色/扩展 | **部分存在，未实跑** | `docker/init-db.sql` 存在；W2 工作树补 `GRANT CREATE ON DATABASE` + `ALTER SCHEMA public OWNER TO xingyu_migrator`（未提交）；未连库实跑验证 |
| S6 | RLS 集成测试 | **CI 显式 SKIP（3/3 skipped）→ W2 已扩 10 条待 CI 真跑** | run 50746564836：`public.audit_events` 不存在，3 条 it 全部 `ctx.skip()` 并打印原因。W2 工作树已扩为 10 条（覆盖 §3 九条缺口 + 部分唯一索引）并加 `REQUIRE_RLS_TESTS=1`（未提交、未在 CI 跑） |
| S7 | pg-boss / 幂等 | **W2 已实现待 CI/环境实跑** | W1-14 顺延；W2 commit `8930f96` 已落 `apps/api/src/queue/{boss.ts,queues.ts,outbox-dispatcher.ts}` + `queue.integration.spec.ts` / `queue.spec.ts`；PR #164 CI 未绿（见 §4 第 5 条） |
| S8 | 双前端骨架 / 路由 | **部分存在，未实跑** | `apps/web-dev`、`apps/web-portal`、`docker/Caddyfile` 存在；W2 工作树补 `/readyz`、`/app/*` 反代、CSP、SPA fallback（未提交）；`/`→302 `/login` 与登录落地未运行验证 |
| S9 | 桌面占位 + CI job | **CI PASS（骨架）** | `apps/desktop/` 存在；CI `desktop build check` SUCCESS；W1 只做骨架不执行双平台打包（ADR-12 D-9）。W2 D-2 增量 `83d29bd`（10 个单测）见 §4 |
| S10 | CI 门禁文件检查 | **草稿存在 / CI 质量门禁已绿** | `.github/workflows/ci.yml` 含 dco/secrets/licenses/quality/desktop-package；licenses/gitleaks/desktop/quality SUCCESS，DCO skipped（push 非 PR）；负向验收（GPL/假密钥/缺 DCO）未做 |
| S11 | demo:reset | **W2 已实现待 CI/环境实跑** | W1-22 顺延；W2 commit `8930f96` 已落 `apps/api/prisma/seed.ts` + `apps/api/scripts/demo-reset.ts` + `seed.integration.spec.ts`。**注：`seed.integration.spec.ts` 仅在设 `SEED_TEST_DATABASE_URL` 时运行，CI 未注入 → 当前会整文件 skip**（见 `docs/qa/w2-test-plan.md` §10） |
| S12 | 验收报告 | **本文件** | 模板镜像离线构建标「W2 待实测」 |

> W2 已实现待 CI/环境实跑项：**W1-14（队列/幂等）、W1-17（模板镜像）、W1-18（app-sdk）、W1-19（generator-core）、W1-20（templates）、W1-22（seed/demo:reset）**——代码在 `8930f96`，单测在 PR #164 CI 中部分跑过（app-sdk `headers.spec` 通过、`context.integration` 失败），整批未绿，见 §4 第 5 条。

## 3. W1-13 九条 RLS 断言缺口清单（交后羿 W2 前半补）

W1 现状（main `ec7d34e9`）：`apps/api/test/rls.integration.spec.ts` 只有 3 个 `it()`（跨租户查询 0 行 / audit_events 无 UPDATE-DELETE / 应用 schema 隔离，且后者需 `TEST_APP_KEY` 否则 `return` 跳过），在 CI 中 3/3 显式 skip。以下九条断言为实现口径：

| # | 断言 | W1 状态 | W2 实现要点 | W2 工作树现状（未提交） |
|---|---|---|---|---|
| 1 | 空库 `prisma migrate deploy` 到 head 且重复执行幂等 | 未实现（无 `prisma/migrations/`） | 落 C4 手写迁移（建表 + RLS 策略 + GRANT），CI 接真迁移 | ✅ `①` + beforeAll 连跑两次 deploy |
| 2 | 所有含 `tenant_id` 表 `pg_class.relrowsecurity` + `relforcerowsecurity` = true | 未实现 | 查询 `pg_class` 断言，无 false 行 | ✅ `②`（24 张） |
| 3 | `pg_roles.rolbypassrls`（`xingyu_app`）= false；表 owner = `xingyu_migrator` | 未实现 | 查询 `pg_roles` / `pg_tables.tableowner` | ✅ `③` |
| 4 | 租户 A 查租户 B 行 = 0 行 | 已有（依赖表存在，skip） | 保留；表建好后真跑 | ✅ `④` |
| 5 | 跨租户 INSERT 被 WITH CHECK 拒 | 未实现 | `set_config('app.tenant_id', tenantA)` 后 INSERT tenantB 行，断言 rejects | ✅ `④` 后半 |
| 6 | 无 `app.tenant_id` 时查询 = 0 行 | 未实现 | 不 set_config 查询，断言空 | ✅ `⑥` |
| 7 | `user_directory` 视图只返回本租户行 | 未实现 | 视图 + 租户过滤 + security_barrier（C4 §5） | ✅ `⑦` |
| 8 | `xingyu_app` 对 `audit_events` UPDATE/DELETE 被拒 | 已有（依赖表存在，skip） | 保留；表建好后真跑 | ✅ `⑧` |
| 9 | 权限撤销后重放 = 403 / 0 行；Q14 跨应用 schema 访问被拒 | 部分（schema 隔离需 `TEST_APP_KEY` 且 `return` 跳过） | 补权限撤销用例；`TEST_APP_KEY` 在 CI 注入 | ✅ `⑨`（需 `TEST_APP_KEY`/`TEST_APP_DATABASE_URL`，REQUIRE 下缺则抛错）+ `⑩` 部分唯一索引 |

> W1 处理：表不存在时 spec 显式 `skip` 并打印「W1 迁移占位，RLS 断言顺延 W2」原因。W2 加 `REQUIRE_RLS_TESTS=1`（已预埋，CI 设 1 时任何 skip 即失败），防止 skip 被当成通过。W2 工作树改动**未提交、CI 未跑**，不判通过。

## 4. 实测覆盖缺口（如实记录）

1. **RLS 在 CI 中为显式 skip**：quality 已绿，但 `test/rls.integration.spec.ts` 3/3 skipped（`public.audit_events` 表未建）；W2 落真迁移 + CI 设 `REQUIRE_RLS_TESTS=1` 才算真覆盖。
2. **Migrate 是占位（W1）**：main 无 `prisma/migrations/`；W1-13「空库到 head 幂等」不能判通过（W2 迁移在工作树待入 PR）。
3. **健康 / OpenAPI / 双前端路由未运行验证**：本机无 Docker；CI 只做静态构建，不做运行期 HTTP 断言。
4. **§9.2 关键 API 8 条 + 3 护栏**：已写成可执行 e2e 草稿（`docs/qa/w2-e2e-cases.md`），但 API 未就绪、本机无 PG，**未执行**；写了用例 ≠ 测试通过。
5. **W2 第一批 PR #164 CI 失败（2026-12-21 复核）**：PR #164（OPEN，head `535fc7fd`）run `50759957381` quality **FAILURE**；失败点 `packages/app-sdk/test/context.integration.spec.ts`：`permission denied for schema public`（ensureTable 建 `public.audit_events`），afterAll 再报 `table "audit_events" does not exist`。根因：PR #164 分支的 `docker/init-db.sql` 没有把 `public` schema owner 给 `xingyu_migrator`（PG15+ PUBLIC 无 CREATE）——修复在工作树未提交（后羿 2nd worker 的 `init-db.sql` 改动 + 迁移）；合入前 W2 不能判绿。其余 check（DCO/gitleaks/License/desktop）SUCCESS。

## 5. 结论

W1 首批（PR #157）与 CI 修复（PR #158，main `ec7d34e9`）的**静态质量门禁**（DCO/gitleaks/license/desktop 骨架/quality lint+typecheck+test+build）已全部通过（run 50746564836，gh 复核）；**RLS 集成测试在 CI 中为显式 skip（3/3 skipped，表未建，日志打印原因）**，`REQUIRE_RLS_TESTS=1` 开关已预埋待 W2 启用。**运行期验收（health/OpenAPI/RLS/迁移/双前端路由/关键 API）本轮没有一项可判 PASS**——不是失败就是 skip。W1-26 只出「清单 + 脚本骨架 + e2e 草稿 + 本报告」，**不出「W1 验收通过」的运行期结论**。W2 第一批（PR #164）实现已落，CI 未绿，待修复后按 `docs/qa/w2-test-plan.md` 实跑。

## 6. 下一步

- W2 前半：落 C4 手写迁移（建表 + RLS 策略 + GRANT）+ CI 接真迁移 + CI 设 `REQUIRE_RLS_TESTS=1`（skip 即失败）+ 补 §3 九条断言 —— 工作树已写，待入 PR 并修复 PR #164 的 `init-db.sql` / app-sdk 集成失败。
- W2：契约单测迁移、`demo:reset` 验证（需把 `seed.integration` 接进 CI）、队列幂等测试、sandbox、网关签名向量、模板离线构建（见 `docs/qa/w2-test-plan.md`）。
- 运行期验收（health/OpenAPI/双前端路由/关键 API）待 API 与 Compose 可用后执行 `docs/qa/w2-e2e-cases.md`。
- 不 commit/push；阶段检查点回报 PM。

## 7. 纳入的材料（2026-12-21 PM 转来，已纳入 W1/W2 计划）

- **曹操《W2 架构澄清》**（`chat-scratch/e08d693da710036d21cf3b4f23395d5f/w2-arch-clarifications.md`）：§1 outbox/队列写入顺序与幂等、§2 sandbox-runner 一次 TestRun 步骤与不注入清单、§3 模板镜像/templateVersion 与 `--network none`、§4 网关签名头与 C7 §3 写接口路径、§5 PageRenderer 两处偏差。已逐节映射为 W2 测试项，见 `docs/qa/w2-test-plan.md` §4–§7；冲突以契约为准（澄清文件 §0 规则）。
- **大乔《出差申请单端到端验收用例清单》v0.2**（`docs/acceptance-trip-request.md`，70 新 + 31 引用，映射 E1–E21 / PRD §5.4-27 / W3/W4 门禁）：作为 W3/W4 门禁**唯一用例集**；`docs/qa/w2-e2e-cases.md`（K01–K08 + G01–G03）是其 K/G 编号的可执行草稿。Q-01（仅 dev.* 访问 `/portal/*` → NoAccess）、Q-02（K03 用现有 admin 覆盖，不新增 demo 账号）按裁定执行。
- **`docs/copy-guide.md`**（22 错误码文案 + 字段级文案）：UI 层错误/文案断言直接取该文件 §2/§3，不自行编造（见 `docs/qa/w2-test-plan.md` §7）。
- W1-26 的 §0–§5 结论不变，仍不出「W1 验收通过」。
