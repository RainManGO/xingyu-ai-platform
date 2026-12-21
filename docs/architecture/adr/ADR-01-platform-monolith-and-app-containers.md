# ADR-01 · 平台本体模块化单体 + 业务应用独立容器（网关 `/app/:appKey/*`）

- 状态：**已采纳（PM 2026-12-20 D1 定稿；Q14 每应用 schema / 角色 2026-12-20 采纳）**
- 主笔：曹操；相关：后羿（网关 / 部署）、盾山（安全与 RLS）、PM
- 落点：`docs/architecture/adr/ADR-01-platform-monolith-and-app-containers.md`；契约：C4 `docs/architecture/contracts/migrations-rls.md`、C6 `gateway.md`、C2 `gateway-app-sdk.md`；架构 §4.4 / §6.1 / §10.4 / §13.1 D1、Q14

## 1. 背景与约束

- PRD 要求 F16「应用清单 / 一键部署 / 升级回滚 / 部署失败旧版本继续服务 / 回滚或下线后能力移除 / 发布后能力自动注册」，F0 / F20 产出独立可审查、可手改的页面 / 接口 / Prisma + RLS / manifest；而 NFR5 写「模块化单体」。两者存在张力，需明确「模块化单体」限定的是**平台本体**。
- 约束：单机 Docker Compose（P1）；共享 PostgreSQL 17；第二模块应「零改平台」接入；业务应用不是平台重点（出差申请单 F2 只是 P1 平台验收示例 / 测试夹具）；应用间不能互改数据 / 伪造上下文（越权 = 0）。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **平台本体 = 模块化单体** | `apps/api`（NestJS + Fastify）内按模块（auth / dev / portal / apps / capabilities / files / notifications / todos / admin + 内置 gateway）划分；NFR5「模块化单体」限定为平台本体 |
| D-2 | **业务应用 = 标准基座模板生成的独立容器** | 由 `templates/app-base` + `generator-core` 生成：NestJS API + React 静态 + Prisma 客户端 + 纯 SQL 迁移 + `@xingyu/app-sdk` + `xingyu.app.json` + `capability-manifest.json`；经 `deploy-runner` 构建 / 启动（NestJS + React 同镜像，`APP_BASE_PATH=/app/<appKey>`） |
| D-3 | **唯一入口 = 平台网关 `/app/:appKey/*`** | 应用容器不发布宿主端口，仅加入内部网络 `xingyu-apps`；`api` 内置 gateway 按 `applications.active_deployment_id` 代理到活跃部署容器；转发路径原样不剥前缀；`/app/:appKey/internal/*` 对外 404（仅 `api` 可直连内部 tool 端点） |
| D-4 | **上下文传递 = C2 签名头** | 网关先剥离客户端 `X-Xingyu-*`、`Cookie`、`Authorization`，再附加签名头（每应用派生 HMAC 密钥，见 ADR-10）；应用只信任经验签的上下文，不接触平台会话 Cookie；CSRF 由网关校验 |
| D-5 | **数据库隔离（Q14，2026-12-20 采纳）** | 平台表在 `public`；每个业务应用独立 schema `app_<key>`（`-` 换 `_`）+ 每应用运行角色 `xingyu_app_<key>`（仅本 schema + 白名单平台对象最小权限）+ `xingyu_migrator`（owner / 迁移）；应用连接串 `?schema=app_<key>`；平台 `api` / `worker` 用 `xingyu_app` 仅访问 `public` |
| D-6 | **共享库约定与内部 tool** | 应用表（如 `trip_requests`、`trip_request_events`）在 `app_<key>`，不计入平台 29 表；业务动作经 `POST /app/<appKey>/internal/tools/<capabilityKey>`（签名头 + `X-Xingyu-Confirmation-Id`，超时 5s，平台不自动重试） |
| D-7 | **退出与回退** | 若 W3 结束前「stub 应用经网关 + 容器 + 迁移 + 切流 + 能力注册」端到端走不通 → 触发评审回退内嵌方案（整平台蓝绿，不推荐）；P3 上 K8s 时应用容器即天然部署单元，网关换 Ingress |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 | 成本 | 风险 | 结论 |
|---|---|---|---|---|---|
| A. 平台单体内嵌业务模块（部署 = 生成文件进平台源码 + 重建平台镜像 + 整平台蓝绿） | 低：部署业务应用 = 重发平台，不能按应用独立回滚 / 下线 / 升级 | 低（最省中间件） | 低 | 平台与客户应用代码耦合；一个坏模块牵连全平台；第二模块不能独立部署；与 F16 验收冲突 | 不采纳（仅作退出回退） |
| **B. 业务应用独立容器 + 平台网关（采纳）** | 高：按应用升级 / 回滚 / 下线成立，失败旧版继续服务 | 中：网关代理、签名上下文、跨进程 tool、runner | **9–11 人日 BE（估算，未验证）** | 网关为请求路径单点（单机 P1 已接受）；共享 PG 需靠 schema / 角色 / RLS 隔离 | **采纳** |
| C. 每应用独立数据库实例 | 高 | 高（多实例运维 / 备份 / 连接池） | 远超单机约束 | 单机资源不够 | 不采纳（P2 多租户再评估） |

## 4. 代价与风险

**代价**：网关代理（流式 / 上传 / 大响应）+ 签名上下文 + 跨进程 tool 调用 + 每应用 schema / 角色的额外开发（BE 9–11 人日，估算未验证）；网关是请求路径单点（P1 单机已接受）；应用间网络在 P1 共享 `xingyu-apps`。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 网关代理流式 / 上传 / 超时 | 成熟代理实现（`@fastify/http-proxy` 或 undici 流式）+ e2e 覆盖上传 / 静态 / 大响应（C6） |
| 应用容器逃逸 | 非 root + `--read-only` + `--cap-drop=ALL` + `no-new-privileges` + 内部网络无端口 + pids 限额（C5） |
| 跨应用表访问（共享 PG） | Q14 每应用 schema `app_<key>` + 每应用运行角色 `xingyu_app_<key>` + 平台白名单最小权限；W2 最前端落地，不晚于 F16 |
| 伪造上下文 / 应用间互签 | 网关剥离入站 `X-Xingyu-*` + 每应用派生 HMAC 密钥（ADR-10）+ ±60s 窗口 |
| 迁移破坏旧版 | 只许加法迁移 + 迁移前备份（保留 3 份）+ 旧版保持活跃（ADR-02 / C4） |
| 网关单点 | P1 单机接受；`api` 进程崩溃由 Compose 重启；活跃指针缓存 + `pg_notify` 保证 ≤2s 生效 |

## 5. 落地与验收

- **契约**：C4（§0 每应用 schema / 角色 / GRANT）、C6（路由 / 剥离头 / 缓存）、C2（签名头 / 内部 tool）、C8（平台 29 表在 `public`）。
- **实现 / issue**：W1-05（C4）、W1-07（C6）、W1-13（Prisma + RLS）、W1-15（Compose 服务 / 网络）、W1-16 / W1-17（runner / 镜像）、W1-18（app-sdk）；W2 deploy-runner 真实部署与 Q14 落地。
- **验收**：
  - stub 应用经 `/app/:appKey/*` 网关到容器 + 迁移 + 切流 + 能力注册端到端通过（W3 门禁 ④）；
  - 跨租户 RLS 0 行；`xingyu_app_<key>` 对其他 schema（含其他应用 schema）无权限；`xingyu_app` 不访问应用 schema；
  - `/app/:appKey/internal/*` 外部请求 404；无有效签名头请求（除 `/healthz`）401。

## 6. 复审条件

- W3 结束前 stub 应用端到端走不通 → 触发评审（回退 A 或调整方案）；
- 多租户 / 跨主机部署 / 上 K8s → 重评隔离模型（每租户库 / 角色、Ingress 替代网关）；
- 应用间需要互调或对外暴露 → 另出 ADR（服务间认证与网络隔离），不沿用本 ADR。
