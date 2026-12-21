# ADR-11 · P1 平台前端拆分为两个应用：开发端 `web-dev` + 运行端 `web-portal`

- 状态：**已定（老板 2026-12-20「P1 拆分吧」；PM 定 D-A / D-B / D-C）**；W1-10 会上确认并签字
- 主笔：曹操；相关：小乔（信息架构）、鲁班（前端骨架）、大乔（PRD 措辞）、PM
- 落点：`docs/architecture/adr/ADR-11-frontend-split.md` + `docs/architecture/contracts/gateway.md`（C6 路由）

## 1. 背景与目标

老板决定 P1 把**开发端**（开发智能体工作台 + 管理后台 P1-M 只读最小页）与**运行端**（超级门户 + 已发布业务应用入口）拆为两个前端，不再是一个 SPA 里的两个工作区。

目标：两个独立前端应用、同域同源共用登录态、各自独立构建与路由边界；仍满足 F9「一条命令起平台」、NFR5 平台本体模块化单体、NFR1 安全（不因拆分放宽 Cookie/跨域/CSRF）。**不做**：不改后端模块化单体、不新增服务、不改线框 DSL 4 类页面、不拆业务应用网关 `/app/:appKey/*`。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **两个独立 Vite 应用** | `apps/web-dev`（base `/dev/`）：开发工作台（F17–F24 开发流程、通知/待办入口）+ 管理后台只读最小页（应用/部署日志、能力列表、审计查询、开发会话列表）；`apps/web-portal`（base `/portal/`）：超级门户（⌘K + 菜单兜底 + 五态含 denied + 确认执行）+ 应用页壳 + 共用 `/login` 页面 |
| D-2 | **共享包** | `packages/ui`（shadcn/ui 组件、主题、布局原子、状态组件 + **`PageRenderer`，从 `apps/web` 移入**，W1-04 渲染器）；`packages/api-types`（`openapi-typescript` 生成 `openapi.d.ts`，两端共用）；**不抽公共 API client 包**（两端各自薄封装：Cookie/CSRF/RFC7807/401 跳转）；依赖方向 `web-dev/web-portal → ui + api-types`，共享包不反向依赖应用 |
| D-3 | **同域路径（D-B）** | 生产硬约束：同一 origin，开发端 `/dev/*`、运行端 `/portal/*`、共用 `/login`、平台 API `/api/*`、业务应用 `/app/:appKey/*`、`/` → 302 `/login`；**跨子域不采纳**；Cookie/CSRF 零改动 |
| D-4 | **登录与落地（D-A）** | 单一 `/login`（页面 shell 归运行端 `web-portal`，caddy `/login*` → web-portal index；登录/退出/CSRF 接口在平台 `api` `/api/v1/auth/*`）；Cookie `xingyu_session`：`HttpOnly; Secure(生产); SameSite=Lax; Path=/` 同源共享（零改动）。登录成功：`next` 合法（相对路径，`/` 开头且非 `//`）→ 回跳原目标 URL；否则有任一 `dev.*` 权限（developer / requester / platform_admin）→ `/dev/`；仅业务权限（employee / approver）→ `/portal/`；兼岗默认 `/dev/`，可切换。退出 → `POST /api/v1/auth/logout` 后回 `/login` |
| D-5 | **切换入口（D-C）与 NoAccess** | 开发端右上「进入门户」具**任一业务权限**（非 `dev.*` / `app.*` / `platform.*` 前缀的权限码，示例 `trip.request.*`）可见；运行端菜单底部「开发工作台」仅具 `dev.*` 权限可见；均按 `GET /api/v1/me` 的 `permissions` 显隐；单击跳转对应路径，**不换会话、不二次登录**；无权限访问另一端 → 应用内通用无权限空态（NoAccess）+ 返回可用端链接（不 404；**无服务端路径门禁**；API 为 403 `forbidden`）：无 `dev.*` 访问 `/dev/*`，或仅 `dev.*` / 无业务权限访问 `/portal/*` → NoAccess（Q-01） |
| D-6 | **应用页壳与渲染器** | 已发布业务应用经 `/app/:appKey/*` 网关访问，**应用页壳归运行端**（入口/导航/返回门户）；页面渲染复用 `packages/ui` 的 `PageRenderer`（W1-04 同一渲染器）；**线框 DSL 4 类页面不变** |
| D-7 | **托管：单 caddy 容器、两份静态产物** | 构建期多阶段产出 `web-dev/dist` 与 `web-portal/dist`，打进 caddy 镜像（`/srv/web-dev`、`/srv/web-portal`）；caddy 路由：`/dev/*` → web-dev（SPA fallback `/dev/index.html`）；`/portal/*` → web-portal（SPA fallback `/portal/index.html`）；`/login*` → web-portal index（前端路由 `/login`）；`/` → 302 `/login`；`/api/*`、`/app/*`、`/healthz` → `api:3000`。**不新增 compose 服务**（对比：两容器需 +1 服务与额外 nginx 配置；子域需 Cookie Domain/CSRF/CORS 复杂化，均不采纳） |
| D-8 | **与 F9 / NFR5 / NFR1 的关系** | F9：`docker compose up -d` 一条命令不变（caddy 镜像内含两份构建）；NFR5：平台本体仍模块化单体，前端只是静态产物拆分，OpenAPI 类型共享；NFR1（安全）：同源不放宽 Cookie/CORS，CSRF 仍由网关校验；「一条命令起平台」属 F9 / README 快速开始（PRD NFR1 为安全项，PRD NFR4 兼容性桌面 Web 不受影响） |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 | 成本 | 风险 | 团队掌握 | 演进空间 |
|---|---|---|---|---|---|---|
| ① 单 SPA 两工作区（原） | 中（边界耦合） | 低 | 0 | 发布耦合、权限落地单一 | 高 | 差 |
| ② 两容器两构建产物 | 高 | 中（+1 compose 服务、双 nginx/静态卷） | +0.25–0.5 运维 | 端口/健康检查/部署面增加 | 中 | 好 |
| ③ 两子域 | 高 | 高（Cookie Domain、CSRF、CORS、TLS） | +0.5–1 | 跨域配置出错即登录态失效 | 低 | 好 |
| **④ 两 Vite 应用 + 同域路径 + 单 caddy（采纳）** | 高 | 低–中 | **FE +2.0–2.75 人日，无新增服务** | 共享包抽取与 W1 排期略紧 | 高 | 好（P2 可拆容器/子域，路径不变） |

## 4. 最小落地设计（给鲁班/小乔/大乔）

### 4.1 代码结构

- `apps/web-dev/`：Vite + React + Tailwind + shadcn/ui；`base: '/dev/'`；路由 basename `/dev`；页面：开发工作台（对话/规约/方案/线框、diff review、测试报告、应用管理、审计查询等只读最小页）+ 管理后台只读最小页；顶栏右上「进入门户」按权限显隐。
- `apps/web-portal/`：同样栈；`base: '/portal/'`；路由 `/portal/*` + `/login`；页面：门户首页（⌘K + 菜单兜底 + 五态结果/denied/确认执行）+ 应用页壳（`/app/:appKey/*` 入口/导航）+ 我的应用/最近使用 + 菜单底部「开发工作台」按权限显隐 + `/login` 登录页。
- `packages/ui/`：组件（Button/Dialog/Table/StatusBadge/Skeleton/Notice/EmptyState/ForbiddenState…）+ **`PageRenderer`（从 `apps/web` 移入，W1-04 渲染器，供运行端应用页壳与模板共用）**。
- `packages/api-types/`：`openapi.d.ts`（生成脚本 `pnpm gen:types`，CI 校验无 diff）。
- **API client**：不抽公共包，两端各自薄封装（`credentials: 'same-origin'`、`X-CSRF-Token`、RFC7807 解析、401 → `/login?next=<当前相对路径>`）。
- 登录页 `/login` 页面归 `web-portal`；登录/退出/CSRF 接口在平台 `api`（`/api/v1/auth/*`）。

### 4.2 路由与 caddy 示意

```
/                      302 → /login
/login*                caddy → /srv/web-portal index（前端路由 /login）
/dev/*                 caddy → /srv/web-dev（try_files → /dev/index.html）
/portal/*              caddy → /srv/web-portal（try_files → /portal/index.html）
/api/v1/*              api（/api/v1/auth/* 登录/退出/CSRF）
/app/:appKey/*         api（gateway → 业务应用容器；路径不剥前缀）
/healthz, /readyz      api
```

### 4.3 权限与页面守卫

- `/dev/*`：需任一 `dev.*` 权限（`dev.request.create` 等，取自 `/me` permissions）；无权限 → 无权限空态 + 「返回门户」链接（若用户有业务权限）或退出登录；前端守卫仅体验，API 侧仍 403 强制。
- `/portal/*`（含 `/portal/` 首页、`/portal/notifications`、`/portal/todos`、`/portal/files`）：需**任一业务权限**（非 `dev.*` / `app.*` / `platform.*` 前缀）；仅含 `dev.*` / 无业务权限的已登录用户访问 → NoAccess 空态 + 返回可用端链接（不展示空壳、不 404；Q-01，PM 2026-12-21）；前端守卫仅体验，API 侧仍 403 强制。
- `/app/:appKey/*`：业务应用自身鉴权（网关会话 + 权限），不归两端前端。

## 5. W1 / CI / 契约改动清单

| 对象 | 改动 |
|---|---|
| W1-11 骨架 | workspace 含 `apps/web-dev`、`apps/web-portal`、`packages/ui`（含 PageRenderer，从 `apps/web` 移入）、`packages/api-types`；根脚本 `pnpm -r build` 覆盖两端 |
| W1-15 Compose | caddy 镜像构建/挂载两份静态产物；`/` 302 `/login`；`/login*` → web-portal；验收补 `/dev/`、`/portal/` 直达（同域 Caddy） |
| W1-21 前端骨架 | 拆为两个应用骨架（各 1 个壳 + 路由 + 登录跳转 + `/me` 调用），共享 `packages/ui`（含 PageRenderer）与 `packages/api-types`，两端薄 API client；估 1.5 → **2.5** 人日 |
| W1-23 CI 草稿 | `pnpm -r build` 含两端；e2e 冒烟覆盖 `/portal/` 与 `/dev/` 登录落地/切换；无需新增 job |
| W1-25 交互稿 | 信息架构按两端拆分（开发端 / 运行端两套导航 + 切换入口 + 无权限空态） |
| C6 路由 | 已补 `/dev/*`、`/portal/*`、`/`、`/login*`（web-portal）、落地/切换/`next` 校验/验收；无服务端路径门禁 |
| C7 | OpenAPI 类型 `packages/api-types` 两端共用；前后端登录与错误处理约定；不抽公共 API client 包 |
| W1-04 / PageRenderer | 渲染器从 `apps/web` 迁入 `packages/ui`（PageRenderer），W1-04 落库目标同步；线框 DSL 4 类页面不变 |
| W1 人力表/预算 | W1 鲁班：W1-21 2.5 + 评审 0.5 + 预研 0.75–1.25（原 1.5–2 挪 0.75 到 W2）+ 联调缓冲 0.25–0.5 = 4.0–4.75；P1-M FE 25.5–26.25 / 30（另加联调/评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日） |

## 6. 工作量估算（估算，未验证；鲁班评估，PM 已采纳计入基线）

| 项 | 人日 |
|---|---|
| 第二 Vite 应用骨架 + 共享包抽取（`packages/ui` 含 PageRenderer 从 `apps/web` 迁入、`packages/api-types`） | 1.0–1.25 |
| `/login` 落地（按权限 + `next` 回跳）+ 两端切换入口 + NoAccess 空态 | 0.5–0.75 |
| caddy 同域双静态托管 + 构建脚本 + 本地 dev 代理 | 0.25–0.5 |
| e2e/联调与 CI 适配 | 0.25 |
| **合计** | **FE +2.0–2.75 人日** |

- 原 FE 23.5–26.5/30 + 2.0–2.75 → **FE 25.5–26.25 / 30（另加联调/评审约 3 → ≈28.5–29.25；余量 0.75–1.5 人日）**（计入基线）。
- 结论：**不触发再砍**（W3 门禁不变、W4 门禁加 1 条桌面验收（Q16），无服务端路径门禁）；最坏余量 0.75 人日较紧，纳入 W3/W4 门禁观察；鲁班 W1 4.0–4.75 天（W1-21 1.5→2.5，预研挪 0.75 到 W2）。
- 后端/QA 无增量（BE 29.25–29.75/30、QA 11.0/30 不变）。

## 7. 风险与缓解 / 复审条件

- 风险：共享包抽取拖延 → 只抽组件 + PageRenderer 最小集，宁可在两端各留少量页面级代码，不追求完美抽象；W1 鲁班排期 → W1-21 2.5 天，预研挪 0.75 到 W2（W1 4.0–4.75 天），W2 前半继续 `templates/app-base` web 模板。
- 风险：两端权限/落地不一致 → 落地判定规则集中（web-portal `/login` 页 + 共享权限判定 helper）；e2e 覆盖 4 个账号（admin/developer/requester/employee）。
- 复审条件：需要两端独立发布/独立域名/多团队并行 → 把 caddy 拆为两个静态服务或子域（保留 `/dev`、`/portal` base path）；若门户需独立到无后端 SPA 缓存策略再评估。
