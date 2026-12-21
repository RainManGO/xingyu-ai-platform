# W2 验收报告 · Issue #152（W1-26 验收演练脚本与清单）

- 日期：2026-12-21；作者：盾山；状态：**本轮验收结论已出（W2 合入后）**；落库：`docs/qa/w2-acceptance-report.md`
- 对象：PR #164（合并 `bd4bc9d`）→ **PR #165 已合并**（merge `a51f7c2`，head `94ef820`，CI run `50773619058` 5/5 全绿；含后羿 outbox F-01/F-02 + Q-01..Q-09、W1-16 runner 骨架、前端/UI/桌面增量）；本地实跑在合并后 main 干净 worktree `689c796`（详见 `docs/qa/w2-test-plan.md` §12）；#142 / #152 已关闭
- 交付物：
  - 验收脚本：`scripts/qa/acceptance.sh`（一条命令、可重复执行；退出码 0 = 无 FAIL，1 = 有 FAIL；SKIP 单列并带原因）
  - 验收报告：本文件；配套 `docs/qa/w1-26-acceptance-report.md`、`docs/qa/w2-test-plan.md` §9–§11
  - 清单：本文件 §1（步骤 ↔ 脚本步骤 ↔ 判定标准 ↔ 本轮结果）
- 口径：skip / 未验证项如实列出，**不把 SKIP 当 PASS**；改动未 commit，交 PM 统一提交 PR。

## 1. W1-26 验收清单与结果

脚本用法：`bash scripts/qa/acceptance.sh [--no-build] [--no-docker]`；`ACCEPTANCE_KEEP_WORK=1` 保留临时目录与日志。

| # | 步骤 | 脚本段 | 通过标准 | 本轮结果（本地 + CI） |
|---|---|---|---|---|
| 1 | 环境与工具 | §0 | node/pnpm/PG15 可用；docker 可选 | PASS（Node v22.16.0 / pnpm 10.13.1 / PG 15.12）；Docker **SKIP**（daemon 不可用） |
| 2 | lint + typecheck | §1 | `pnpm -r lint`、`pnpm -r typecheck` 退出 0 | PASS（本地）；CI quality PASS |
| 3 | Caddyfile 路由/CSP 静态核对 | §2 | `/api/*`、`/app/*`、`/healthz`、`/readyz`、`/dev/*`、`/portal/*`、`/`→302 `/login`、`/login*`、CSP、`frame-ancestors 'none'` | PASS（静态）；运行期未跑（见 §4） |
| 4 | CI 门禁 job 静态核对 | §2 | `ci.yml` 含 REQUIRE_* 五个开关、`xingyu_seed_test`、DCO/gitleaks/lint-license/desktop/quality | PASS（静态）；CI run 50764753264（W2）/ **50773619058（W3 批次 PR #165）** 全绿 |
| 5 | 桌面图标 | §2 | `icon.icns` + `desktop.ico` 存在 | PASS |
| 6 | 临时 PG15 + init-db | §3 | 独立 data dir 启动；`docker/init-db.sql` 建角色/扩展/public owner/sdk 角色 | PASS（本地 PG，端口 55432） |
| 7 | 迁移 ×2（幂等） | §3 | 空库 `prisma migrate deploy` 到 head；第二次 0 new | PASS（3 applied；2nd 0 new） |
| 8 | Q14 夹具 + 种子库 | §3 | `app_trip_request` + `xingyu_app_trip_request` + `app_other`；`xingyu_seed_test` 建库+迁移 | PASS |
| 9 | 全量测试（REQUIRE_*=1，无 skip） | §4 | api/app-sdk/generator-core/ui/web-dev/web-portal/desktop 全过；skip 检测正则命中即 FAIL | PASS（合并后 main 本地 + CI run 50773619058）：api 10 files/**117**；desktop **40** pass 0 skip（本地当前 main `77f7bcb` 后 40/40；`689c796`/CI head `94ef820` 为 34，+6 来自 `77f7bcb` `artifact.test.mjs`）；app-sdk 21；generator-core 27；ui 3 files/**53**；web-dev 3 files/**15**；web-portal 3 files/**18** |
| 10 | workspace build | §5 | `pnpm -r build` 退出 0 | PASS |
| 11 | 模板 critical/business | §6 | 渲染后 `tests/critical` + `tests/business` 全过，critical.total>0 且 business ≥1 | PASS（6 passed：5 + 1） |
| 12 | demo:reset + 防误删 | §7 | `DEMO_SEED=true` 重置成功；`DEMO_SEED=false` 非零退出 | PASS |
| 13 | Compose 起平台 / 迁移 / Caddy 运行期 | §8 | `docker compose config`、compose up、路由/CSP 探测 | **SKIP**：Docker daemon 不可用；且 main `docker/Dockerfile.api` 仍为 W1 占位 CMD、compose `migrate` 为 echo 占位（compose 已新增 `worker`/`sandbox-runner`/`deploy-runner` 的 `node dist/*.js` 命令，但镜像未实装，运行期未验证） |
| 14 | 模板镜像离线构建（`--network none`） | §8 | `scripts/verify-offline-build.sh` 通过 | **SKIP**：Docker daemon 不可用 |
| 15 | 桌面双平台打包 | §9 | dmg/zip/nsis 产物 | **SKIP**：ADR-12 D-9，属 W3 范围 |

本轮结论（脚本输出）：**exit 0，无 FAIL；SKIP 项：Docker daemon、compose 运行期、compose config、模板镜像离线构建、桌面打包**（原因如上）。

## 2. 本地实跑证据（W2 时 HEAD `7ce2229`；合并后 main 最新一轮为 `689c796`，见下表与 §6 / `docs/qa/w2-test-plan.md` §12）

- 执行：`bash scripts/qa/acceptance.sh`（主工作树含其他 worker 未提交改动，未触碰；在 HEAD `7ce2229` 的临时 worktree 执行并 symlink workspace node_modules）。
- 运行环境：macOS darwin 24.6.0、Node v22.16.0、pnpm 10.13.1、临时 PostgreSQL 15.12（Homebrew，独立 data dir，端口 55432）。
- 测试明细（`REQUIRE_RLS_TESTS/REQUIRE_QUEUE_TESTS/REQUIRE_APP_SDK_TESTS/REQUIRE_SEED_TESTS/REQUIRE_API_TESTS=1`，`--workspace-concurrency=1`，**0 skip**）：

| workspace | 结果（合并后 main `689c796`，与 CI run 50773619058 一致） | 主要文件 |
|---|---|---|
| apps/api | 10 files / **117 passed** | queue.integration **15**、queue.spec **10**、rls.integration 10、runner.spec 16、runner-docker.spec 37、errors 9、auth-files 6、seed.integration 4、seed.spec 5、api.integration 5 |
| apps/desktop | **40 pass / 0 skipped**（当前 main `77f7bcb` 后本地 40/40；`689c796`/CI 94ef820 为 34） | security 10、pages 8、state 16（`fc2065f` + `08d981a`）、artifact 6（`77f7bcb`） |
| packages/app-sdk | 2 files / 21 passed | headers 12、context.integration 9 |
| packages/generator-core | 5 files / 27 passed | hash 4、validate-spec 6、render 5、alias 2、artifact-validator 10 |
| packages/ui | 3 files / **53 passed** | permissions 15、components 3、PageRenderer 35 |
| apps/web-dev | 3 files / **15 passed** | client 6、adminTypes 6、SessionDetailPage 3 |
| apps/web-portal | 3 files / **18 passed** | portalMock 7、client 9、PortalHome 2 |
| 模板 critical/business | 6 passed | tests/critical/api-guard 5、tests/business/health 1 |

> 历史（W2 合并 `bd4bc9d` 时）：api 8 files/47、desktop 10（`fc2065f` 后 28）、app-sdk 21、generator-core 27、ui 2 files/49、web-dev 1 file/3、web-portal 2 files/9。上表为 PR #165 合并后最新值。

- 迁移：`20261220000000_init`、`20261221000000_rls_indexes_grants`、`20261221000100_pgboss_schema`；第二次 deploy 0 new。
- `demo:reset`：`{"ok":true,"clearedTables":[...]}`；`DEMO_SEED=false` 非零退出。
- 本地修正（已写入脚本）：PG15 zh_CN locale 启动失败 → `LC_ALL=C LANG=C` + `--no-locale`；本机无 `localhost` 解析导致 vitest `ENOTFOUND` → 临时 vitest config `test.api.host = "127.0.0.1"`；pnpm 10 解析 `packageManager` 卡住 → `npm_config_manage_package_manager_versions=false`。

## 3. CI 实跑证据（gh 独立复核）

- **W3 批次（PR #165，merge `a51f7c2`，head `94ef820`）**：run **`50773619058`** 5/5 SUCCESS（DCO / gitleaks / License / desktop build / quality）；quality：api 117（10 files）、desktop 34（head `94ef820` 早于 `77f7bcb`；本地当前 main 40）、app-sdk 21、generator-core 27、ui 53（3 files）、web-dev 15（3 files）、web-portal 18（3 files），全量 **0 skip**。
- 历史 W2：run **`50764753264`**（head `e00fbf88`，PR #164 合并 `bd4bc9d`）5/5 SUCCESS：api 47、desktop 10（合并前计数，`fc2065f` 后 28）、app-sdk 21、generator-core 27、ui 49、web-dev 3、web-portal 9，全量 **0 skip**。
- PR #165 同 PR 上一轮 run `50772867587`（head `19f1566`）quality FAILURE：web-dev `SessionDetailPage.test.ts` / web-portal `PortalHome.test.ts` 解析 `@xingyu/ui` 失败（fresh checkout 无 `packages/ui/dist`）；`121a263` 在两端 `vitest.config.ts` 加 `resolve.alias` 指向 `packages/ui/src/index.ts` 后转绿。
- 步骤：`init-db.sql` → `prisma migrate deploy` ×2 → Q14 夹具 → `xingyu_seed_test` 建库+迁移 → `pnpm -r --workspace-concurrency=1 test` → `pnpm -r build`。
- 历史：W1 run `50746564836`（RLS 3/3 显式 skip）；PR #164 首轮 run `50759957381` quality FAILURE（`permission denied for schema public`，init-db 缺 public schema owner），`e00fbf88` 修复后转绿。

## 4. 未跑 / 未验证项（如实记录，不计通过）

| 项 | 状态 | 原因 / 缺口 |
|---|---|---|
| Docker Compose 起平台 + Caddy 运行期路由/CSP/`/`→302 `/login`/`/readyz` | **未验证（SKIP）** | 本机 Docker daemon 不可用；且 main HEAD `docker/Dockerfile.api` CMD 仍为 W1 占位（`console.log('xingyu api placeholder...')`）、compose `migrate` 服务为 `echo` 占位 → 即使有 Docker 也不能完成运行期验收（W2 缺口，需后续 PR 实装） |
| 模板镜像 `--network none` 离线构建（`scripts/verify-offline-build.sh`） | **未验证（SKIP）** | Docker daemon 不可用 |
| 桌面双平台打包（dmg/zip/nsis） | **未验证（SKIP）** | ADR-12 D-9 / W3 范围；W2 仅 typecheck/build/图标 + 单测 |
| OpenAPI / `gen:types` 无 diff 门禁 | **未实现/未验证** | 未见生成步骤与 CI 门禁 |
| K01–K08 + G01–G03 e2e（`docs/qa/w2-e2e-cases.md`） | **未执行** | 需应用生成+部署+网关全链路；当前为草稿 |
| sandbox-runner（§5：容器 label、不注入 env、超时、并发锁） | **未验证** | runner 骨架已随 `a51f7c2` 落库（`runner.spec.ts` 16 + `runner-docker.spec.ts` 37 单测通过），但执行 handler 未实装、未实跑；Docker 不可用；容器 label/不注入 env/超时/并发锁未验证 |
| 模板 critical 用例真实性 | **部分** | `api-guard.test.ts` 为静态契约断言（verifyGatewayHeaders 正反例 + 源码/manifest/迁移文本），非 HTTP 端到端；满足 C5 判定形式但需 W3/W4 e2e 补真实 HTTP 401/403 断言 |
| 模板测试依赖解析 | **未验证** | `templates/app-base/package.json` 未声明 `@xingyu/app-sdk`/vitest；本地用临时 symlink 通过，sandbox 镜像需挂载 node_modules（ESM 下 `NODE_PATH` 不生效），待 sandbox 实装验证 |
| 负向 CI 门禁（GPL 依赖 / 假密钥 / 缺 DCO） | **未做** | 只验证正向通过 |
| 队列 outbox 部分场景（入队失败不回滚/5s 重投、畸形 payload、事务边界） | **已关闭（PR #165）** | 后羿补齐 worker 入口（F-01，`node dist/worker.js`）+ outbox 扫描 `app.is_system` 短事务（F-02）+ Q-01..Q-09 单测/真实 PG 集成；CI run 50773619058 + 本地 `689c796` queue.integration 15/queue.spec 10 全过、0 skip；关闭明细 `docs/qa/queue-outbox-gaps.md` §4（Q-10 按裁定跳过、Q-04 缺 tenantId 仅日志偏差记录；cleanup/reconcile 占位未测试；worker 进程冒烟仅后羿本地做过，未进 CI） |
| 性能 / 资源峰值 / 镜像大小 / 覆盖率基线 | **需实测** | 不作承诺 |

## 5. 结论

- **W2 + W3 批次测试门禁（CI + 本地 PG 实跑）通过**：C1–C8 契约相关单测与集成测试全部真跑、0 skip；最新计数（PR #165 / main `689c796`）：api 117（rls 10、queue.integration 15、queue.spec 10、runner 16、runner-docker 37、api 5、errors 9、auth-files 6、seed 4+5）、app-sdk 21、generator-core 27、ui 53、web-dev 15、web-portal 18、desktop 40（当前 main `77f7bcb` 后本地；CI 94ef820 为 34）、模板 critical/business 6 全部通过。
- **W1-26 验收脚本可重复执行**：`scripts/qa/acceptance.sh` 一条命令覆盖环境→静态→PG15 迁移→全量测试→构建→模板→demo:reset→Docker/桌面段；已跑三轮：W2 时 run1（暴露本地 PG locale 与 vitest localhost 问题并修入脚本）、run2 exit 0；PR #165 合并后 main `689c796` run3 **exit 0、无 FAIL**（PASS 项全过，SKIP 仅 Docker/桌面打包）。
- **e2e 脚本**：`scripts/qa/e2e.sh` 在合并后 main 实跑 exit 0：PASS 5（healthz/readyz/401 RFC7807/422/Cookie+CSRF）FAIL 0 SKIP 11（K01–K03/K05–K08 应用路由未实装、K04 已由 rls.integration 覆盖、G01–G03 护栏路由未实装）。
- **不能判通过**：Compose/Caddy 运行期、模板镜像离线构建、桌面打包、OpenAPI、K01–K08/G01–G03 e2e、sandbox-runner、负向门禁——见 §4。
- **下一步（W2 后续 / W3）**：实装 `docker/Dockerfile.api` + compose `migrate`；在可用 Docker 环境跑 `bash scripts/qa/acceptance.sh`（不带 `--no-docker`）完成 compose/Caddy/离线镜像段；补 OpenAPI 门禁；补齐 sandbox-runner 测试与 e2e K/G；模板 critical 增真实 HTTP 断言；负向 CI 门禁。
- 改动均未 commit/push，交 PM 统一提交 PR；本轮（W3 复核）修改文件：`docs/qa/w2-acceptance-report.md`、`docs/qa/w1-26-acceptance-report.md`、`docs/qa/w2-test-plan.md`、`docs/qa/w2-e2e-cases.md`、`docs/qa/queue-outbox-gaps.md`（按文件显式路径提交，避免混入主工作区其他 W3 改动）。
