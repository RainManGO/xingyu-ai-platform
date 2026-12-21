# C5 · 队列 payload、`report.json`、失败枚举、镜像与 templateVersion（W1-06）

- owner：曹操 + 后羿（review：盾山；W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**
- 落点：`docs/architecture/contracts/jobs-and-images.md`；样例：`examples/report.json`

## 1. 队列（pg-boss）payload 定稿

| 队列 | payload | 生产方 | 消费方 | 说明 |
|---|---|---|---|---|
| `dev.plan.generate` | `{ "tenantId": "uuid", "sessionId": "uuid", "specId": "uuid", "planId": "uuid" }` | api（F18 触发） | worker | 只填 `design_plans.content` + `missingItems`；状态由 api 写；失败标 job 失败，api 可重试（同 planId 重试或新 planId） |
| `dev.test.run` | `{ "tenantId": "uuid", "testRunId": "uuid" }` | api（F22 触发） | `sandbox-runner` | 状态机 `queued → running → passed\|failed`；报告落 `test_reports` |
| `app.deploy` | `{ "tenantId": "uuid", "deploymentId": "uuid" }` | api（F16 触发 / 回滚） | `deploy-runner` | deployment 行含 `mode=deploy\|rollback`；状态见 C8 |

**队列通用约定**

- `jobId` 幂等：每次入队用业务主键（`planId` / `testRunId` / `deploymentId`）作为 pg-boss `singletonKey`，重复入队不重复执行。
- 重试：队列级 `retryLimit=0`（业务状态机自管重试）；worker 崩溃由 pg-boss 过期重投（`expireInMinutes` = 沙箱 15 / 部署 20 / 方案 5）。
- payload 校验：消费方用 Zod parse，不合法 → 标失败 + 审计 `dev.step.failed`（`internal_error`），不重试。

## 2. `report.json`（test 容器写到 `out/report/report.json`）

JSON Schema（摘要，完整样例见 `examples/report.json`）：

```json
{
  "schemaVersion": 1,
  "exitCode": 0,
  "cases": [
    { "id": "critical:unauthorized-401", "suite": "critical", "name": "未登录访问返回 401", "status": "passed", "durationMs": 12 },
    { "id": "critical:no-permission-403", "suite": "critical", "name": "无权限审批返回 403", "status": "passed", "durationMs": 18 },
    { "id": "critical:cross-tenant-0-rows", "suite": "critical", "name": "跨租户查询 0 行", "status": "passed", "durationMs": 9 },
    { "id": "critical:cross-dept-0-rows", "suite": "critical", "name": "跨部门审批人查不到他部门申请", "status": "passed", "durationMs": 9 },
    { "id": "critical:illegal-transition-409", "suite": "critical", "name": "非法状态流转 409", "status": "passed", "durationMs": 11 },
    { "id": "critical:concurrent-approve-one-wins", "suite": "critical", "name": "并发审批仅 1 成功", "status": "passed", "durationMs": 33 },
    { "id": "critical:duplicate-submit-idempotent", "suite": "critical", "name": "重复提交幂等", "status": "passed", "durationMs": 21 },
    { "id": "critical:validation-required-422", "suite": "critical", "name": "必填/类型校验 422", "status": "passed", "durationMs": 10 },
    { "id": "business:create-trip", "suite": "business", "name": "新建出差申请", "status": "passed", "durationMs": 45 }
  ],
  "critical": { "total": 8, "passed": 8 },
  "coverage": { "generatedLinesTotal": 420, "generatedLinesCovered": 310, "pct": 73.8 },
  "meta": { "runner": "vitest", "templateVersion": "0.1.0+sha256.a4d54d27d0f1", "durationMs": 12345 }
}
```

| 字段 | 约束 |
|---|---|
| `schemaVersion` | 固定 `1` |
| `exitCode` | number（容器测试进程退出码） |
| `cases[]` | 非空（≥1）；`id` 唯一；`status ∈ passed \| failed \| skipped`；`suite ∈ critical \| business`；`durationMs` number ≥0 |
| `critical` | `{ total, passed }`；`total = cases.filter(suite=critical).length`；**`passed === total` 才算关键用例全过**；`critical.total > 0`；sandbox-runner 按 `cases` **重算** `total/passed`，与报告声明不一致 → 报告无效（按 `no_report` 处理） |
| `coverage` | `{ generatedLinesTotal, generatedLinesCovered, pct }`（分母 = 生成器产出文件行，D6 ⑤；P1-M 只记基线不设门槛） |
| `meta` | `{ runner, templateVersion, durationMs }`；`templateVersion` 必须等于本次运行的镜像 templateVersion；不等 → `template_version_mismatch` |

**判定（sandbox-runner，收敛定稿 2026-12-20 盾山 ②）**

```
passed = exitCode === 0
      && critical.total > 0
      && critical.passed === critical.total
      && 无 cases[].status ∈ { "failed", "skipped" }
      && cases 中 suite === "business" 至少 1 条（且全为 passed）
```

- **skipped 也拒**：任何 `cases[].status ∈ {failed, skipped}`（含 business）→ 不得判 passed。
- **报告自洽校验**：runner 从 `cases` 重算 `critical.total` / `critical.passed`（critical.passed 仅计 `status === "passed"`），与 `report.critical` 声明不一致 → 报告视为无效 → `no_report`；`id` 重复、`schemaVersion ≠ 1`、`cases` 为空同 `no_report`。
- **判定优先级**：① 报告缺失 / 不可解析 / schema 不符 / 计数不自恰 → `no_report`；② 报告 `meta.templateVersion ≠ test_runs.template_version` → `template_version_mismatch`；③ `exitCode !== 0` → `test_failed`（即使报告写了全过）；④ 报告判定规则不满足 → `test_failed`；⑤ 以上均过 → `passed`。
- **阶段超时归阶段原因，仅总超时 = `timeout`**：构建阶段超时 → `build_failed`；迁移阶段超时 → `migrate_failed`；应用启动阶段超时 → `app_start_failed`；测试阶段超时 → `test_failed`；仅整体 10min 硬超时强杀 → `timeout`。

## 3. 失败原因枚举（定稿 9 个：`test_runs.failure_reason` / 审计 `dev.sandbox.failed.params.reason`）

`build_failed | migrate_failed | app_start_failed | test_failed | timeout | no_report | template_version_mismatch | infra | runner_crash`

| 原因 | 触发条件（起点值，需校准） |
|---|---|
| `build_failed` | builder 容器构建退出码 ≠ 0 或构建阶段超 4min（**2C/2GB**） |
| `migrate_failed` | 临时库迁移失败/non-zero 或迁移阶段超时 |
| `app_start_failed` | app 容器 30s 内 `/healthz` 未 200 或启动失败/启动阶段超时（**1C/1GB**） |
| `test_failed` | 测试进程退出码 ≠ 0、测试阶段超时，或报告判定规则不满足（含 critical/business 失败或 skipped）且报告可读自洽 |
| `timeout` | **仅总时长超 10min**（硬超时，runner 强杀容器组，各阶段未单独归因时） |
| `no_report` | 测试结束但 `out/report/report.json` 缺失/不可解析/`schemaVersion` 不符/`cases` 为空/`id` 重复/critical 计数与 cases 重算不一致 |
| `template_version_mismatch` | 报告 `meta.templateVersion` ≠ `test_runs.template_version`（与镜像 templateVersion 绑定一致） |
| `infra` | 宿主/网络/临时库不可用（如临时 PG 起不来）、磁盘满、未捕获的 runner 级错误 |
| `runner_crash` | runner 进程中断后由启动对账发现的孤儿运行 |

**审计载荷**：`dev.sandbox.failed` 的 `params` 必须含 `{ "reason": "<上表 9 枚举之一>", "stage": "build|migrate|app_start|test|total|none" }`；失败时 `test_runs.failure_reason` 与审计 `params.reason` 同值。

**fail closed**：任意失败 → `test_runs.status = failed`，**不产出「通过」的 TestReport**；`finally` 清理临时网络/卷/容器；启动时对账清理带 `xingyu.sandbox.run` label 的孤儿资源。

## 4. 镜像 tag、`templateVersion` 与 `templateVersion` 计算

- `templateVersion` 格式：`^\d+\.\d+\.\d+\+sha256\.[0-9a-f]{12}$`。
- 计算（C3 §4.2 代码 hash 规则）：对 `templates/app-base/**` + `packages/app-sdk/**` 文件清单排序取 `code_hash` 前 12 hex；semver 取 `templates/app-base/package.json` 的 `version`（当前起点 `0.1.0`）。
- 固定 fixture（C3 测试向量）：2 文件 + `0.1.0` → `0.1.0+sha256.a4d54d27d0f1`。`examples/report.json` / `examples/xingyu.app.json` 的 `templateVersion` 即此 fixture 向量（说明见 [README.md](README.md) 约定 6）；仓库实际模板版本以 `node scripts/template-version.mjs` 为准（2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`），运行时清单 / 报告须写实际模板版本（= `test_runs.template_version`），不得填 fixture 值。
- 镜像 tag（本地/离线与 GHCR 一致）：
  - `ghcr.io/<org>/xingyu-app-builder:<templateVersion>`
  - `ghcr.io/<org>/xingyu-app-runtime:<templateVersion>`
  - `ghcr.io/<org>/xingyu-sandbox-test:<templateVersion>`
  - `<org>` 默认 `RainManGO`（D5 个人组织，PM 2026-12-20 定；老板另定再改）——确认记为遗留项 L1（后羿+PM，W2 D2）。
- **密钥轮换规程（后羿 Q1 复核补充）**：轮换 `GATEWAY_MASTER_SECRET` 后必须**全量重新部署所有应用**（各应用派生 `appSecret` 全部变化，旧容器验签 401）；`deploy-runner` 批量更新各应用容器 env 并重启；P1 不做新旧 master 双读平滑轮换。
- `TestRun.image_version` / `app_deployments.image_tag` 记录实际 tag（或 `@sha256:` digest）；`templateVersion` 绑定 `code_versions.template_version`、`test_runs.template_version`、`app_deployments.template_version`。
- **模板镜像离线构建要求**：`app-builder` 镜像内预烘全部依赖（无 `npm install`、无外网）；`app-runtime` 含 Node 运行时 + `app-sdk` 运行依赖；`sandbox-test` 含 vitest + Playwright/Chromium（需实测镜像大小与启动时间）。

## 5. 容器命名、labels、网络、目录布局

| 类别 | 名称 | labels / 网络 |
|---|---|---|
| 生产应用容器 | `xingyu-app-<appKey>-<deploymentId 前 8 位>` | `xingyu.app=<appKey>`、`xingyu.deployment=<id>`、`xingyu.role=app`；网络 `xingyu-apps`（`internal`）；**不发布端口** |
| 沙箱容器组 | `xingyu-test-<runId>-pg` / `-app` / `-test`（builder 容器一次性 `xingyu-test-<runId>-build`） | `xingyu.sandbox.run=<runId>`、`xingyu.role=build\|pg\|app\|test`；网络 `xingyu-test-<runId>`（`--internal`；builder 用 `--network none`） |
| 平台服务 | `xingyu-api` / `xingyu-worker` / `xingyu-deploy-runner` / `xingyu-sandbox-runner` / `xingyu-postgres` / `xingyu-caddy` / `xingyu-migrate`（一次性） | compose 默认网络 + `xingyu-apps`（仅 api、deploy-runner、app 容器） |

**目录布局（宿主机卷 `xingyu-data`）**

- 版本制品：`/data/apps/<appKey>/versions/<codeVersionId>/{src,dist}`（`src` 为 CodeVersion 文件物化，`dist` 为 builder 产物）
- 部署日志：`/data/logs/deploy-<deploymentId>.log`
- 迁移前备份：`/data/backups/pre-deploy-<deploymentId>.dump`
- 测试报告/日志：`/data/test-runs/<runId>/report.json`、`/data/test-runs/<runId>/test.log`（日志截断 ≤1MB）
- 文件对象（F40）：`/data/files/<tenantId>/<rootId>/<version>`（`storageKey` = `<rootId>/<version>`；`<rootId>` 首次上传生成 uuid、`<version>` 为整数版本，不含用户文件名；与 ADR-06 / C8 `file_objects` 一致）

**资源限额（主机 D3：4C/8GB/40GB SSD；起点值，需实测校准）**

| 沙箱容器 | CPU | 内存 | 超时 | 其它 |
|---|---|---|---|---|
| builder | 2 | 2GB | 4min | `--network none`；只读根 + tmpfs；非 root；`--cap-drop=ALL`；`no-new-privileges`；pids 256 |
| test | 2 | 2GB | 5min | `--internal`；同上；含 Playwright |
| app | 1 | 1GB | 总 10min 共享 | 同上 |
| 临时 Postgres | 0.5–1 | 512MB–1GB | — | 同上 |

- 总硬超时 10min；并发 = 1（`sandbox-runner` 串行）；日志输出 ≤1MB；沙箱容器不注入平台密钥与库 URL（应用用临时库专属连接串）；**沙箱容器**不挂 `docker.sock`（`sandbox-runner` 自身挂载以创建容器组，D4 已接受）。
- 生产应用容器：1C/1GB，只读根 + tmpfs，非 root，`--cap-drop=ALL`，pids 256，`no-new-privileges`；不发布端口，仅 `xingyu-apps`。

## 6. 验收（W2 转单测 / 集成）

1. 三个队列 payload 样例 Zod 校验通过；缺字段/错类型拒绝。
2. `report.json` 正样例通过；缺 `critical`、`pct` 超界、`id` 重复、`templateVersion` 不符被拒。
3. **判定样例**：① 正样例（8 critical 全 passed + 1 business passed，exitCode 0）→ passed；② 报告声明 `critical:{total:8,passed:8}` 但 `cases` 只有 5 条 critical → `no_report`（不自洽被拒）；③ 任一 case `skipped` → 不 passed；④ 无 business case → 不 passed；⑤ 报告全过但 exitCode=1 → `test_failed`；⑥ exitCode=0 但报告缺失 → `no_report`；⑦ `meta.templateVersion` 不符 → `template_version_mismatch`。
4. 9 个失败原因枚举与触发条件单测（模拟容器退出码/阶段超时/总超时/无报告/模板版本不符）：阶段超时分别归 `build_failed`/`migrate_failed`/`app_start_failed`/`test_failed`，仅总超时 → `timeout`；`dev.sandbox.failed` 审计 `params.reason` 与枚举一致。
5. `templateVersion` fixture 计算结果 = `0.1.0+sha256.a4d54d27d0f1`。
6. 容器命名/labels/网络断言（集成测试检查 `docker inspect`）。
