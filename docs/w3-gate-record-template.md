# W3 门禁演练验收记录表（模板）

> 状态：**W2 草案 v0.2**（2026-12-21，大乔；v0.2 同步 templateVersion 口径）。用途：W3 末门禁演练（PRD §8.1「W3 末门禁」6 条 / `docs/development.md` §9.9）现场填写与留档；用例与判定证据来自 [`acceptance-trip-request.md`](acceptance-trip-request.md) §16。
> 用法：复制本文件为 `w3-gate-record-<YYYYMMDD>-r<批次>.md`（或放团队约定的记录目录），逐格填写；「结果」只填 `pass` / `fail` / `blocked`；任何 `fail` 必须在 §4 登记缺陷并关联用例 ID。W4 门禁复用同一模板（§1 换成 W4 6 条，其余不变）。

## 0. 演练信息

| 项 | 填写 |
|---|---|
| 演练批次 / 名称 | 例：W3 门禁演练 r1 |
| 日期 / 起止时间 | `YYYY-MM-DD hh:mm–hh:mm` |
| 执行人 / 见证人 | 例：后羿 / 盾山（见证：PM、大乔） |
| 代码版本 | commit `<sha>`（`main`，`git rev-parse --short HEAD`） |
| 环境 | 参考机 4C / 8GB / 40GB SSD、Linux、Docker + Compose v2（`docker compose version` ≥ 2.20）、端口 8080 |
| 镜像 / 模板版本 | `xingyu/api:<version>`、caddy 镜像 tag、`templateVersion` = 当前实际模板版本（2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`，或当前实际值；固定 2 文件 fixture 为 `0.1.0+sha256.a4d54d27d0f1`） |
| 数据基线 | 演练前已执行 `pnpm demo:reset`（或等同于 OS3 的目标命令）；执行时间：`hh:mm` |
| `.env` 关键项 | `LLM_ENABLED`=____、`LLM_BASE_URL`=____（不记 key）、`GATEWAY_MASTER_SECRET` 已设（不记值）、`DEMO_SEED`=____ |
| 证据归档位置 | 例：本文件 §6 链接 / 团队共享目录 / CI artifact |

## 1. 门禁判定汇总（W3 末门禁 6 条）

| # | 门禁（PRD §8.1） | 用例 / 脚本 | 判定证据 | 结果 | 证据链接 / 位置 | 缺陷号 | 负责人 |
|---|---|---|---|---|---|---|---|
| W3-1 | 契约 C1–C8 与实现一致（变更留记录） | 契约单测向量（C1–C5）、§12.2 口径核对 | 单测报告 + 变更记录 | ☐ pass ☐ fail ☐ blocked | | | 后羿 / 曹操 |
| W3-2 | F1 身份 / RLS 跨租户、越权用例通过 | SEED-01 / SEED-02 / SEED-04、K02 / K03 / K04、R01–R03、GW-01 / GW-02 | 集成测试报告 | ☐ pass ☐ fail ☐ blocked | | | 后羿 / 盾山 |
| W3-3 | F20 对出差规约产出 CodeVersion | GEN-01、GEN-04、E2E-02 前半 | 产物 + 单测报告 | ☐ pass ☐ fail ☐ blocked | | | 后羿 / 盾山 |
| W3-4 | 该 CodeVersion 经 deploy-runner 完成 build → migrate → start → health → 切流 → 能力注册，门户别名 navigate 到 `trip.request.list` | E2E-02、DEP-01、DEP-02、PORTAL-01、PORTAL-03 | 部署日志 + 门户截图 + 审计 | ☐ pass ☐ fail ☐ blocked | | | 后羿 / 鲁班 / 盾山 |
| W3-5 | 回滚演练 1 次（旧版继续服务） | DEP-05、DEP-04 | 演练记录（§3） | ☐ pass ☐ fail ☐ blocked | | | 后羿 / 盾山 |
| W3-6 | 沙箱空跑 / 镜像离线构建通过 | SBX-06、SBX-07、GEN-04（当前实际模板版本，或固定 fixture `0.1.0+sha256.a4d54d27d0f1`） | 空跑报告 + `--network none` 构建日志 | ☐ pass ☐ fail ☐ blocked | | | 后羿 / 盾山 |

**汇总**：通过 ___ / 6；失败 ___；阻塞 ___。结论：☐ 门禁通过，继续 W4　☐ 未通过，当天按再砍清单 A–E 报 PM 决策。

## 2. 逐条门禁明细

> 每条按「执行 → 实际 → 证据」填写；证据以文件路径 / 截图名 / 请求 ID / 审计事件 ID 列出，不贴大段日志。

### W3-1 契约一致（C1–C8）

- 执行命令：`pnpm --filter @xingyu/generator-core test`（C3 hash 向量 / C1 manifest / C2 签名向量）＋ api 契约测试（C7 22 码表驱动、C6 路由）＋ `pnpm -r typecheck`（可选）。
- 实际：单测 ___ 项，通过 ___，失败 ___（失败项：________）。
- 变更记录核对：自 W1-10 冻结后契约变更 ___ 条（无 / 列编号与说明：________）；`docs/architecture/contracts/` md5 与 W1 冻结版一致：☐ 是 ☐ 否（差异：________）。
- 证据：单测报告 `apps/api/test` / `packages/generator-core` 输出、变更记录链接：________。
- 备注：________。

### W3-2 F1 身份 / RLS 跨租户与越权

- 执行命令：RLS 套件（`pnpm --filter api test:rls` 或 W1-26 验收脚本）＋ K02 / K03 / K04 / R01–R03 / GW-01 / GW-02 / SEED-01 / SEED-02 / SEED-04。
- 逐项结果：
  - SEED-01 24 权限码 / 5 角色矩阵：☐ pass ☐ fail — 实测：________
  - SEED-02 撤权立即生效：☐ pass ☐ fail — 实测：________
  - SEED-04 表数 29 + 1 视图 + 2 应用表、`xingyu_app` `rolbypassrls=false`：☐ pass ☐ fail — 实测：________
  - K02 无权限 403 / K03 跨部门 404 / K04 跨租户 0 行：☐ pass ☐ fail — 实测：________
  - R01 跨应用表隔离 / R02 租户部门 RLS / R03 审计不可篡改：☐ pass ☐ fail — 实测：________
  - GW-01 剥离伪造头 + 验签 / GW-02 内部路径外网 404：☐ pass ☐ fail — 实测：________
- 证据：集成测试报告：________；失败请求 `requestId`：________。
- 备注：________。

### W3-3 F20 对出差规约产出 CodeVersion

- 前置：出差 ModuleSpec 已确认（G1）/ 方案已确认（G2）（按 W3 范围，走 F17→G1→F18→G2 或固定 fixture）。
- 执行：调 F20（UI 或 `POST /api/v1/dev/.../code-versions`，以实际接口为准）。
- 实际：CodeVersion `id=____`、`templateVersion=____`、文件数 ___、总大小 ___；产物清单含 `xingyu.app.json`、`capability-manifest.json`、`migrations/0001_init.sql`、`tests/critical/*`：☐ 是 ☐ 否；GEN-01 零 LLM：☐ 通过 ☐ 失败（LLM 关闭下产出：________）；GEN-04 绑定：☐ 通过 ☐ 失败。
- 耗时：生成 ___ s（仅记录，不设门禁）。
- 证据：产物目录 / 文件清单：________；单测报告：________。
- 备注：________。

### W3-4 部署 → 能力注册 → 门户 navigate

- 执行：`deploy-runner` 对 W3-3 的 CodeVersion 执行 build → migrate → start → health → 切流 → 能力注册；打开门户，用有权账号说「我想看我的出差申请」。
- 时间线：触发 `hh:mm:ss` → build 完成 `hh:mm:ss` → migrate 完成 `hh:mm:ss` → healthy `hh:mm:ss` → 切流完成 `hh:mm:ss` → 门户可匹配 `hh:mm:ss`（总时长 ___ 分 ___ 秒；p95 目标 ≤5 分钟仅记录）。
- 检查项：
  - 部署状态终态 `healthy`，`active_deployment_id` 已切换：☐ 是 ☐ 否 — 值：________
  - 旧容器已停、新容器无宿主端口且在 `xingyu-apps`（DEP-02）：☐ 是 ☐ 否 — 实测：________
  - 能力 7 个（4 page + 3 tool）同事务 `published`（PORTAL-01）：☐ 是 ☐ 否 — 计数：________
  - 门户别名 navigate 到 `/app/trip-request/trips`（`trip.request.list`）（PORTAL-03）：☐ 是 ☐ 否 — 截图：________
  - 部署日志 `/data/logs/deploy-<id>.log` 可读（DEP-01）：☐ 是 ☐ 否 — 路径：________
  - 审计：`app.deploy.*` 与能力注册审计存在：☐ 是 ☐ 否 — 审计事件 ID：________
- 证据：部署日志路径：________；门户截图：________；审计查询：________。
- 备注：________。

### W3-5 回滚演练（1 次）

- 前置：当前有一版 `healthy` 部署（W3-4 或已存在的上上版）；触发方式：`POST /api/v1/apps/trip-request/rollback`（或 UI「回滚」；带 `Idempotency-Key`）。
- 时间线：触发 `hh:mm:ss` → 新 `mode=rollback` 部署记录 `id=____` → healthy `hh:mm:ss` → 旧版恢复服务 `hh:mm:ss`。
- 检查项：
  - 新记录 `mode=rollback`、复用上一成功版本制品：☐ 是 ☐ 否 — 版本：________
  - 回滚后应用可访问、门户仍可 navigate：☐ 是 ☐ 否 — 证据：________
  - 回滚期间/回滚后旧版（或上一成功版）继续服务、无半新半旧：☐ 是 ☐ 否 — 实测：________
  - 审计留痕：☐ 是 ☐ 否 — 审计事件 ID：________
- 耗时：___ 秒。
- 证据：演练记录：________。
- 备注：________。

### W3-6 沙箱空跑 / 镜像离线构建

- 执行：沙箱空跑（fixture 应用 / `templateVersion` = 当前实际模板版本，如 `0.1.0+sha256.7f55b01f6e3a`，或固定 fixture `0.1.0+sha256.a4d54d27d0f1`）；镜像离线构建（`--network none`）。
- 检查项：
  - 空跑 TestRun `id=____`，`status=passed`（或按 C5 判定公式成立）：☐ 是 ☐ 否 — 报告：________
  - 失败原因 9 枚举与 `skipped` 拒、重算不信任自报（SBX-02/03/04/05）：本批次已覆盖 ___ / 9 个原因：________
  - 隔离清单 `docker inspect` 逐条符合（SBX-06：`--internal` 无外网无端口 / uid 1001 / `--read-only`+tmpfs / `--cap-drop=ALL` / `no-new-privileges` / pids 256 / 限额 / 无秘密 / 无 docker.sock）：☐ 是 ☐ 否 — 抽查记录：________
  - 跑完容器 / 卷 / 网络已清理，无孤儿（SBX-07）：☐ 是 ☐ 否 — `docker ps -a` 核对：________
  - `--network none` 下离线构建成功（无 `npm install`）：☐ 是 ☐ 否 — 构建日志：________
- 证据：空跑报告路径：________；构建日志：________。
- 备注：________。

## 3. 缺陷与偏差登记

| 缺陷号 | 级别（P0–P3） | 现象 | 关联用例 ID | 发现时间 | 负责人 | SLA 期限 | 状态 |
|---|---|---|---|---|---|---|---|
| | | | | | | | |
| | | | | | | | |

> 定级口径：P0 阻断（数据丢失 / 越权 / 安全破防 / 门禁不过）当天修或触发再砍清单；P1 门禁前修；P2 本周迭代内；P3 W5–W6 缓冲；安全 / 越权类一律 P0（dev §9.6）。

## 4. 演练结论与签字

- 门禁结果：6 条中通过 ___ 条；阻断项：________。
- 是否触发再砍清单 A–E：☐ 否　☐ 是（项：____；PM 24h 内拍板：________）。
- 本批次额外观察（耗时 / 资源峰值 / 未实测项补充数据）：________。
- 执行人签字 / 日期：________；见证人签字 / 日期：________；PM 确认 / 日期：________。

## 5. 后续行动项

| # | 行动 | 负责人 | 期限 | 状态 |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |

## 6. 证据归档清单

| 证据 | 路径 / 链接 | 说明 |
|---|---|---|
| 单测 / 集成测试报告 | | |
| 部署日志 | | |
| 门户 navigate 截图 | | |
| 回滚演练记录 | | |
| 沙箱空跑报告 / 构建日志 | | |
| 审计查询结果 | | |

## 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-12-21 | W2 草案 v0.1 | 首版 W3 门禁演练验收记录表模板（依据 PRD §8.1 W3 6 条 + acceptance-trip-request §16 判定证据列）；待 PM 审 |
| 2026-12-21 | v0.2 | templateVersion 口径：模板版本取当前实际模板版本（2026-12-21 为 `0.1.0+sha256.7f55b01f6e3a`），固定 2 文件 fixture `0.1.0+sha256.a4d54d27d0f1` 仅测试向量 |
