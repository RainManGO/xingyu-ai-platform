# ADR-05 · 同机 `sandbox-runner` 一次性隔离容器组，fail closed

- 状态：**已采纳（架构 v1.1；D4 `docker.sock` 风险 2026-12-20 PM 已接受；沙箱 app `/healthz` 30s 2026-12-20 已定）**
- 主笔：曹操；相关：后羿（`sandbox-runner` / 镜像）、盾山（隔离清单 / 越界用例验收）、PM
- 落点：`docs/architecture/adr/ADR-05-sandbox-once-off-isolated-containers.md`；契约：C5 `docs/architecture/contracts/jobs-and-images.md`、C4 `migrations-rls.md`；架构 §8.3 / §10.6 / §13.1 D4

## 1. 背景与约束

- F22 / F23 需要对生成的代码在测试环境执行：构建、迁移、启动、关键 API 用例 + 业务用例（含 Playwright 冒烟），输出 `report.json` 供 G4 人工确认。
- 生成代码不可信：可能越界、带漏洞、尝试读平台密钥 / 访问外网 / 攻击宿主；测试不得污染平台库与业务数据；无外网环境 / 离线镜像；单机 4C / 8GB / 40GB（D3）。
- 约束：P1 不放任意外部沙箱服务器；测试失败不自动重试；报告不可信时按 `no_report` fail closed；`sandbox-runner` 是除 `deploy-runner` 外唯一挂 `/var/run/docker.sock` 的服务（D4 已接受风险）。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **位置与形态：服务端同机 `sandbox-runner`** | Compose 服务 `xingyu-sandbox-runner`（`dist/runner.js`，`RUNNER_ROLE=sandbox`），消费 `dev.test.run`，队列并发 = 1（`pg_try_advisory_lock` 双保险）；不另开沙箱服务器（P3 退出路径） |
| D-2 | **一次性隔离容器组** | 每次 TestRun 独立 `--internal` 临时网络 `xingyu-test-<runId>`（无外网、无端口映射）；容器组：builder / app / test / 临时 `postgres:17`；镜像随 `templateVersion` 预烧：`xingyu-app-builder:<tpl>`、`xingyu-app-runtime:<tpl>`、`xingyu-sandbox-test:<tpl>`（vitest + Playwright + Chromium + 关键用例模板）、`postgres:17` |
| D-3 | **执行步骤（确定性）** | 消费任务 → 复验 CodeVersion 有 approved review → `test_runs: queued → running` → 物化到 `/data/sandbox/<runId>/src`（只读挂载）→ 起临时 PG（随机密码，`pg_isready` ≤30s）→ build（`--network none`，2C/2GB/4min）→ 迁移（runtime 镜像 migrate 入口，owner 角色，≤1min）→ 启动 app（1C/1GB，`--read-only` + tmpfs，`/healthz` **≤30s，C5 / PM 2026-12-20 裁定；生产部署健康检查 60s 不变**）→ test（2C/2GB/5min）→ 收集 `report.json` + 日志 + 退出码 + 耗时 + 峰值资源 → 判定 → 清理 |
| D-4 | **密钥与凭据边界** | 沙箱 app 环境仅：临时库 `DATABASE_URL`、**随机 `GATEWAY_HMAC_SECRET`**（不注入真实值）、`APP_BASE_PATH=/app/<appKey>`、`NODE_ENV=test`；**不注入**平台 DB 凭据、模型 key、`SESSION_SECRET`、`MIGRATE_DATABASE_URL`、`GATEWAY_MASTER_SECRET`、`docker.sock`；W2 加 `docker inspect` env 断言 |
| D-5 | **隔离与限额（起点值，需实测校准）** | 全部容器：非 root、`--cap-drop=ALL`、`no-new-privileges`、pids 限额（builder/test/app 256、PG 128）、只读根 + tmpfs；总硬超时 **10min**；build 2C/2GB/4min、app 1C/1GB、test 2C/2GB/5min、PG 0.5–1C/512MB–1GB（D3：主机最低 4C/8GB/40GB；沙箱 app 1C/1GB） |
| D-6 | **fail closed** | 任意失败 → `test_runs.status = failed`，**不产出「通过」的 TestReport**、不前进到 `TESTED`；判定优先级：`no_report` / 解析失败 → `template_version_mismatch` → `exitCode` → 报告判定规则；9 个失败原因枚举：`build_failed` / `migrate_failed` / `app_start_failed` / `test_failed` / `timeout` / `no_report` / `template_version_mismatch` / `infra` / `runner_crash`；runner 重算 critical 计数，不自洽按 `no_report` |
| D-7 | **清理与对账** | `finally` 无论成败：`docker rm -f` 所有 run 容器、`docker volume rm`、`docker network rm`、删 `/data/sandbox/<runId>`；启动与定时对账清理带 label `xingyu.sandbox.run=<runId>` 的孤儿（超 30 分钟）；`running` 超 15 分钟的孤儿运行 → `runner_crash` |
| D-8 | **重试与报告** | 测试失败不自动重试（人工重跑新建 TestRun 绑定同 CodeVersion）；`infra` 类由对账 / 重新投递处理；`report.json` 写入 `test_reports`（`content_hash = sha256(report.json 原始字节)`）；覆盖率分母 = 生成器产出文件行（P1-M 只记基线，`<70%` 不阻断） |
| D-9 | **D4 风险的接受与退出** | `sandbox-runner` 挂 `docker.sock`（≈ 主机 root）为 P1 已接受风险（PM 2026-12-20 D4）；缓解：G3 人工 review 先于沙箱 + 无秘密挂载 + 无外网 + 非 root / 只读 / cap-drop + fail closed；退出路径：gVisor（`--runtime=runsc`）或 rootless Docker / 独立沙箱主机（同一队列协议，不改业务） |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 / 成本 | 风险 | 结论 |
|---|---|---|---|---|
| ① 在平台 `api` / `worker` 进程内直接跑测试 | 低 | 低 | 生成代码可访问平台密钥 / DB / 网络；无隔离 | 不采纳 |
| ② 远程 / 独立沙箱服务器 | 中 | 高：额外主机 / 部署 | 单机交付约束（一台机器一条命令起）不被满足 | 不采纳（P3 退出路径：runner 走同一队列协议） |
| **③ 同机 `sandbox-runner` 一次性隔离容器组，并发 1，fail closed（采纳）** | 高：与生产同镜像、离线、一次性 | 中：runner + 4 镜像 + 网络 / 卷管理 | runner 挂 `docker.sock`（D4 已接受）；Docker 共享内核非硬边界 | **采纳** |
| ④ gVisor / Kata / Firecracker（P1 即上） | 高 | 高：运行时 / 内核兼容 / 运维复杂度；需实测 | 超出 6 周范围 | 不采纳（退出路径，P3 触发再上） |

## 4. 代价与风险

**代价**：runner 需挂 `docker.sock`（≈ 主机 root，D4 已接受）；Docker 共享内核非硬安全边界；并发 = 1（测试串行）；临时 PG / 镜像占磁盘与内存，资源限额起点值需实测校准；4 个镜像随 `templateVersion` 维护。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 生成代码越界读宿主 / 密钥 | 不挂 `docker.sock` / 密钥 env / 平台库；只读根 + tmpfs；非 root + cap-drop ALL；无外网 `--internal` 网络；G3 人工 review 先于沙箱；W2 `docker inspect` env 断言 |
| 沙箱残留 / 僵尸容器 | `finally` 必清理 + 启动对账 + 定时清理 label 孤儿（>30min）；`running` 超 15 分钟 `runner_crash` |
| 临时 PG / 测试超时 | 阶段超时归阶段原因（`build_failed` / `migrate_failed` / `app_start_failed` / `test_failed`），仅总超时 `timeout`；总 10min 硬超时 |
| 报告不可信 / 被篡改 | `report.json` 原始字节 hash 入库；runner 重算 critical 计数；不自洽按 `no_report`；`template_version_mismatch` 优先 |
| `docker.sock` 权限过大（D4） | 已接受为 P1 风险；非 root / 只读 / cap-drop / 无外网 / 人工 review 前置；退出路径 gVisor / rootless / 独立主机 |
| 测试拖慢平台延迟 | 并发 = 1 + 资源限额 + 10min 硬超时；若并发 >1 影响平台延迟 → 触发复审 |

## 5. 落地与验收

- **契约**：C5（`dev.test.run` payload、`report.json` schema、9 失败原因、阶段超时、判定优先级、容器 / 资源限额、镜像 / `templateVersion`、容器命名）。
- **实现 / issue**：W1-06（C5）、W1-16（runner 骨架）、W1-17（模板镜像骨架 + 离线验证，W2 前半最高优先）、W1-18（app-sdk `runMigrations`）；W2 sandbox-runner 主流程。
- **验收**：
  - 隔离清单全过（`docker inspect` 断言：`NetworkMode=internal`、无端口、只读根、`CapDrop=ALL`、`no-new-privileges`、非 root、无 `docker.sock`、env 不含平台密钥）；
  - 空跑 / 正常 / 失败 / 超时 / 无报告 / 模板版本不匹配样例按 9 枚举判定；fail closed 无僵尸容器；
  - 关键用例 100%（未登录 401、无权限 403、跨部门 / 跨租户 0 行、非法流转、并发、幂等、校验）；镜像离线构建通过（W3 门禁 ⑥、W4 门禁 ③）。

## 6. 复审条件

- 多租户 / 外部租户、并发测试 > 1 影响平台延迟、合规要求 → 重评 gVisor / rootless / 独立沙箱主机；
- 发现容器逃逸或沙箱越界成功 → 立即复盘并升级隔离（gVisor / 独立主机）；
- 资源限额实测偏离起点值 → 校准并更新 C5。
