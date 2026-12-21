# W2 测试计划（纳入曹操架构澄清 + 大乔验收用例清单）

- 作者：盾山；日期 2026-12-21；状态：**执行版（W1-26 后续）**；落库：`docs/qa/w2-test-plan.md`
- 依据：
  - 曹操《W2 架构澄清》`chat-scratch/e08d693da710036d21cf3b4f23395d5f/w2-arch-clarifications.md`（§1 outbox/队列、§2 sandbox-runner、§3 模板镜像/templateVersion、§4 网关签名头与 API 路径、§5 PageRenderer 偏差）
  - 大乔《出差申请单端到端验收用例清单》`docs/acceptance-trip-request.md` v0.2（70 新 + 31 引用，映射 E1–E21 / PRD §5.4-27 / W3/W4 门禁）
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

| # | 断言 | W1 现状 | W2 要点 | 工作树状态（2026-12-21，未提交） |
|---|---|---|---|---|
| 1 | 空库 `prisma migrate deploy` 到 head + 幂等 | 无 `prisma/migrations/` | 落 C4 手写迁移（建表+RLS+GRANT），CI 接真迁移 | ✅ `①` + beforeAll 连跑两次 |
| 2 | 含 `tenant_id` 表 `relrowsecurity`/`relforcerowsecurity` = true | 未实现 | 查 `pg_class`，无 false 行 | ✅ `②`（24 张含 audit_events） |
| 3 | `xingyu_app` `rolbypassrls`=false；owner=`xingyu_migrator` | 未实现 | 查 `pg_roles`/`pg_tables.tableowner` | ✅ `③` |
| 4 | 租户 A 查租户 B = 0 行 | 已有（依赖表存在） | 表建好真跑 | ✅ `④` |
| 5 | 跨租户 INSERT 被 WITH CHECK 拒 | 未实现 | set_config tenantA 后插 tenantB 行 rejects | ✅ `④` 后半 |
| 6 | 无 `app.tenant_id` 查询 = 0 行 | 未实现 | 不 set_config 查询为空 | ✅ `⑥` |
| 7 | `user_directory` 只返回本租户 | 未实现 | 视图 + 租户过滤 + security_barrier（C4 §5） | ✅ `⑦` |
| 8 | `audit_events` UPDATE/DELETE 被拒 | 已有（依赖表存在） | 表建好真跑 | ✅ `⑧` |
| 9 | 权限撤销后 403/0 行；Q14 跨应用 schema 拒 | 部分（需 `TEST_APP_KEY`，当前 return 跳过） | 补撤权用例；CI 注入 `TEST_APP_KEY` | ✅ `⑨`（REQUIRE 下缺 env 抛错）+ `⑩` 部分唯一索引 |

> W1 处理：表不存在时 spec 显式 skip 并打印原因；W2 `REQUIRE_RLS_TESTS=1` 时 skip 即失败，防 skip 冒充通过。工作树迁移/断言**未提交、CI 未跑**，不判通过（见 §10）。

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

- 70 新 + 31 引用全量纳入 W3/W4 门禁执行集；我不复制条目，只在 `docs/qa/w2-e2e-cases.md` 提供 K/G 编号的可执行实现，其余按大乔清单步骤执行并记录证据（用例ID/时间/commit/环境/结果/证据/缺陷号）。
- E1–E21 中「文档口径」类（E14/E16/E17/E19）不产生运行用例，评审核对 PRD 文本；可测类映射到 PORTAL/TRIP/SEED/DEP/GW/UI/DESK。
- PRD §5.4 27 条异常边界已由大乔 §15 全覆盖映射，我的 e2e 草稿只实现其中 K01–K08 + G01–G03。
- Q-01（仅 dev.* 访问 `/portal/*` → NoAccess）与 Q-02（K03 用现有 admin 覆盖，不新增 demo 账号）按大乔裁定执行；e2e 如需独立账号放测试夹具，不进 demo 列表。

## 9. 未验证 / 风险

- 所有性能数字（NFR-01/02）、沙箱资源峰值、镜像大小/启动时间、桌面包体/内存、覆盖率基线均「需实测」，不作承诺。
- W1 main 的 quality job 已绿（run 50746564836），但 RLS 集成测试在 CI 中是显式 skip（表未建）；W2 真迁移 + `REQUIRE_RLS_TESTS=1` 入 PR 并跑绿后才算覆盖；不把 W1 skip 当通过。
- 不 commit/push；阶段检查点回报 PM。

## 10. W2 第一批复核（盾山，2026-12-21）

**对象**：PR #164（OPEN，head `535fc7fd`，4 commits：前端 `a8a794e` / 桌面 `83d29bd` / 后端 `8930f96` / 文档 `5b9bb28`）+ 本地工作树未提交改动（后羿 2nd worker：C4 迁移 / C7 filter / C8 / auth / dev-sessions / files / Caddyfile / ci.yml / rls spec）。**结论：不通过（CI 未绿 + 以下缺口）。**

### 10.1 CI 实测（PR #164，run `50759957381`，gh 复核）

| Check | 结论 |
|---|---|
| DCO sign-off / gitleaks / License allowlist / desktop build check | SUCCESS |
| **lint / typecheck / test / build（quality）** | **FAILURE** |

失败原文：
- `packages/app-sdk test: FAIL test/context.integration.spec.ts > W1-18 @xingyu/app-sdk（真实 Postgres）` → `permission denied for schema public`（`ensureTable` 第 106 行 `CREATE TABLE IF NOT EXISTS public.audit_events`）
- afterAll 二次报错：`table "audit_events" does not exist`（第 335 行）
- `packages/app-sdk test: Test Files 1 failed | 1 passed (2)`（`headers.spec.ts` 通过）
- 其余包（api/generator-core/ui/web-*/desktop）结果未在 failed 日志中展开 → **未验证**

根因：PR #164 分支的 `docker/init-db.sql` 没有 `GRANT CREATE ON DATABASE` / `ALTER SCHEMA public OWNER TO xingyu_migrator`（PG15+ PUBLIC 对 public 无 CREATE），migrator 连上也建不了表。修复在工作树未提交（后羿 2nd worker 的 `init-db.sql` 改动）；需随下一批入 PR 后重跑 CI。

### 10.2 `REQUIRE_RLS_TESTS=1` CI 方案复核（工作树未提交，仅静态核读，未实跑）

**已做到**：
- `ci.yml` quality job 注入 `REQUIRE_RLS_TESTS: '1'`、`TEST_APP_KEY: trip-request`、`TEST_APP_DATABASE_URL`；Migrate 步骤改为真 `prisma migrate deploy` 连跑两次；新增 Q14 fixture 步骤 + `ALTER ROLE xingyu_app_trip_request PASSWORD`。
- `rls.integration.spec.ts` 扩为 10 条 `it()`（①–⑩，覆盖 §3 九条 + 部分唯一索引），`REQUIRE_RLS_TESTS=1` 时缺 `TEST_DATABASE_URL` 顶层抛错、`⑨` 缺 `TEST_APP_KEY`/`TEST_APP_DATABASE_URL` 抛错（不 skip）。
- 手写迁移核对：24 张含 `tenant_id` 表 = 23 张 `*_tenant` 策略 + `audit_events`（仅 SELECT/INSERT 策略，无 UPDATE/DELETE）；`user_directory` 视图定义与 C4 §5 冻结写法一致（security_barrier + 租户过滤 + owner `xingyu_migrator`）；3 个部分唯一索引齐；GRANT 与 C4 §5 一致（`xingyu_app` 无 `app_schema_migrations` 权限）。

**缺口（需在入 PR 前补）**：
1. **「skip 即失败」只覆盖 RLS spec**：`queue.integration.spec.ts` 需 `REQUIRE_QUEUE_TESTS=1`（CI 未设）；`packages/app-sdk/test/context.integration.spec.ts` 需 `REQUIRE_APP_SDK_TESTS=1`（CI 未设），且其 RLS demo 准备失败分支只 `console.log` 并置 `rlsReady=false` → `ctx.skip()`，**即便 REQUIRE=1 也会静默 skip**（catch 里缺 REQUIRE 抛错）；`seed.integration.spec.ts` 仅当 `SEED_TEST_DATABASE_URL` 存在才运行（CI 未注入 → 整文件 `describe.skip`，W1-22 实际未验）；`api.integration.spec.ts` 无 REQUIRE 守卫。建议：CI 统一注入 `REQUIRE_QUEUE_TESTS=1`、`REQUIRE_APP_SDK_TESTS=1`、`SEED_TEST_DATABASE_URL`，并给 `api.integration` / `seed.integration` 加 REQUIRE 抛错；或加一步「vitest 输出出现 `skipped`/`todo` → 失败」的检查。
2. **同一 PG 并行跑集成测试互相踩**：`apps/api/vitest.config.ts` 未设 `fileParallelism: false`；`seed.integration` 的 `resetDemoData` 会 `TRUNCATE` 平台表，与 `rls`/`api.integration`/`context.integration` 并行会互踩（demo 租户、users、audit_events）。启用 `seed.integration` 前须串行（`--no-file-parallelism` 或独立 step/独立测试库）。
3. **`pgboss` schema 权限缺**（澄清 §1.6）：手写迁移未创建 `pgboss` schema，也未 GRANT 给 `xingyu_app`；目前只有测试以 migrator 建 `pgboss_w114_test`。`api` 运行期用 `xingyu_app` 连 `pgboss` 会 permission denied（需补迁移/启动步骤 + GRANT，或说明由 migrator 初始化并授权）。
4. **`audit_events` 清理无效（不阻塞）**：`audit_events` 只有 SELECT/INSERT 策略且 FORCE RLS，`rls.integration.spec.ts` 里 migrator 的 `DELETE FROM public.audit_events WHERE event_type LIKE 'rls.test.%'` 实际删 0 行（不报错）→ 本机会残留 `rls.test.*` 行；CI 每次新库不受影响。
5. **`templates/app-base/tests/critical/placeholder.test.ts` 仅占位**：只有 `it.todo('generated critical cases by generator-core')`；`render.spec.ts` 证实占位文件原样复制；generator-core 无 critical 用例生成器（全局 grep `critical` 仅 render.spec 路径断言）。按 C5 判定公式（`critical.total > 0` 且 `cases` 至少 1 条 `suite === "business"` 且全 passed；`it.todo` 属 skipped/todo 不计 passed），**任何生成应用的 TestRun 必判 `test_failed`**。W2 须由 generator-core 生成 ≥1 条可执行 critical 用例（401/403/跨租户/非法流转/并发/幂等骨架）或模板提供参数化用例；占位不作数。
6. **桌面端 10 个单测覆盖面窄**：`apps/desktop/tests/security.test.mjs` 10 条均为纯函数（`normalizePlatformOrigin`、`isPlatformOrigin`、`isAllowedNavigation`、`isAllowedExternal`、`isPermissionAllowed` 恒 false、`shouldTakeSingleInstanceLock`）；无 `pages.ts`/`index.ts` 状态机测试（曹操 D-1 启动无 origin→地址页、D-2 运行期加载失败→`/error` 重试，修正在工作树），窗口/IPC/导航拒绝/证书拒绝仅靠代码审阅；ADR-12 D-9 桌面打包 CI 在 W3，W2 不阻塞但 W3/W4 验收需补 DESK 用例证据。

### 10.3 已通过项（PR #164 CI + 曹操审阅，供交叉确认）

- app-sdk `headers.spec.ts` 在 PR #164 CI 通过（从 `docs/architecture/contracts/gateway-app-sdk.md` 读 C2 向量，含派生密钥 ASCII 字节作 key、canonical 首行、±60s 等反例）。
- generator-core hash 3 组向量、validate-spec、artifact-validator、alias；queue/outbox 单测与集成测试；seed/demo:reset 单测；前端 PageRenderer 修复版 4 点与两端守卫；桌面 `productName` 加固 —— 曹操 §5.1 抽检已记通过；其中 R-01（`manifest.permissions ⊆ 已注册 24 码`）与 `normalizeAlias` 单空格统一为 2 项待补（已发后羿）。

### 10.4 复核结论

W2 第一批**不通过**：PR #164 quality 失败（app-sdk 集成测试 permission denied，根因 init-db.sql 缺 public schema owner 设置）；`REQUIRE_RLS_TESTS=1` 方案方向正确但入 PR 前需补 §10.2 的 1–4；`templates/app-base/tests/critical` 占位必须在 W2 内替换为可执行 critical 用例（§10.2 第 5 条），否则 TestRun 判定恒失败。修复并入 PR 并跑绿 CI 后，按本文 §4–§7 逐项实跑并回填证据。
