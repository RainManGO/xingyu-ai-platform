# ADR-12 · P1 Electron 桌面端（单壳加载平台 Web 两端）

- 状态：**已定（老板 2026-12-20「P1 要有桌面端，Electron 技术栈的」）；预算来源已定：老板 2026-12-20「新增张良进行桌面端开发」——张良承接桌面端，不选 A/B、不砍 F33/F39、6 周不变**；W1-10 议程 Q16 确认
- 2026-12-20 更新：FE 评估改按鲁班数 **3.0–4.0 人日**（含 CI、错误页、安全基线、双平台构建调试；曹操初估 1.75–2.25 作废）；FE 真实余量纠正为 **0.75–1.5 人日**（FE 25.5–26.25 + 联调/评审约 3 ≈28.5–29.25；原「0.75–4.5」口径有误）；**W3 门禁不加桌面项、W4 门禁加 1 条桌面验收**（W4 末交付可安装包）；根 `/` → 302 `/login` 已同步大乔 PRD
- 2026-12-20 追加（老板定「新增张良进行桌面端开发」）：桌面端由 **张良**（AI 应用开发张良）承接，按本 ADR 范围与安全基线 D-4 实现/打包/CI，**增量人力 3.0–4.0 人日**（W2 0.5–1.0 / W3 1.5 / W4 1.0–1.5，另 W1 占位目录 + CI job 骨架约 0.25）；**鲁班 FE 预算不动**（25.5–26.25 + 约 3 ≈28.5–29.25 / 30，余量 0.75–1.5）；**不选方案 A（不砍 F33/F39）、不选方案 B（不延期），6 周工期不变，F33 通知与 F39 待办留在 P1**；BE 29.25–29.75 / 30 不变；QA 原 11.0 + 桌面端验收 1.0 = **12.0 / 30**；W1 占位目录与 W1-23 `desktop-package` job 骨架由张良做，鲁班只保留 Web 侧 `/` → 302 `/login` 与登录落地；W2 D1 起张良开工
- 主笔：曹操；相关：张良（`apps/desktop` 实现、打包、CI job 骨架、占位目录）、鲁班（Web 侧 `/` → 302 `/login` 与登录落地；评估）、小乔（最小交互要点）、盾山（两平台验收）、后羿（无需改后端）、大乔（PRD 端规划）、PM
- 落点：`docs/architecture/adr/ADR-12-desktop-electron.md`；代码 `apps/desktop/`（W1 占位 + CI job 骨架张良；W2 D1 起壳实现）

## 1. 背景与目标

老板决定 P1 要有桌面端，Electron 技术栈。结论先行：**做 Electron 壳，加载现有平台 Web 两端，零重写 UI、零后端改动、零新 compose 服务**；P1 只做内部测试可安装包（macOS + Windows，未签名），不做离线、不做本地数据、不做自动更新与签名/公证（P1.5/P3）。

目标与约束：
- 复用 Web 两端（`apps/web-dev` `/dev/*`、`apps/web-portal` `/portal/*`、`/login`）与 `packages/ui`、`packages/api-types`、PageRenderer；桌面端只是浏览器壳，不是第三套前端。
- 同一平台同源 URL、同一 Cookie 会话与 CSRF；不绕过后端鉴权、不在壳里写权限判断。
- 不新增 compose 服务、不改网关/后端接口/Caddy 静态托管；壳不内嵌 Web 静态产物（随平台升级即时生效，无需重装）。
- OS 目标：**macOS（arm64 + x64）与 Windows（x64）** 开发包；Linux 桌面不做；P1 内部测试不签名/不公证。

**非目标（P1 不做）**：Flutter/原生重写；离线模式/本地缓存/本地数据库；托盘、开机自启、原生通知、自定义原生菜单；`myapp://` 深链、协议唤起、多窗口/多标签；自动更新；代码签名/公证/企业分发；Linux 包；移动端；系统级文件集成。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **形态：单 Electron 应用、单窗口、单入口** | 新增 `apps/desktop`（`@xingyu/desktop`，仅 main + 最小 preload，TypeScript → `dist/`）。**一个 App、一个窗口**：启动加载平台根 `/`，由 Web 按 D-A 落地——**C6 最小修订**：`/` → 302 `/login`（原 `/portal/`；否则 `/` → `/portal/`、未登录 `/portal/` → `/login?next=/portal/` 会绕过 D-A 让 dev 用户落到门户）；`/login` 已有会话时调 `/me` 按 D-A 直接跳 `/dev/` 或 `/portal/`，无会话显示登录页；权限判断只在 Web，不在壳里。不记上次端、不做两个桌面 App、不做 `myapp://` 深链。两端切换沿用 Web D-C 入口（同一窗口、不换会话、不二次登录）。 |
| D-2 | **平台地址** | 默认 `http://localhost:8080`（本机 Compose）；环境变量 `XINGYU_PLATFORM_URL` 覆盖；首次启动（无 env 且无已存配置）或连接失败时显示壳内置本地「平台地址」页（默认值预填、仅允许 http/https、保存到 `userData/config.json`、重试）。只允许单一平台 origin（scheme+host+port）；生产/跨机内部测试用 HTTPS（`xingyu_session` 的 `Secure` 在非 localhost HTTP 下不生效；仅内部测试可临时用平台侧 cookie Secure 开关，壳不降级）。 |
| D-3 | **代码边界** | `apps/desktop` 自包含，独立入口（electron-vite 或 tsc 编 main + 最小 preload，不内置 renderer/Web 代码）；不 fork/不复制 Web 代码、不把 Web 静态产物打进桌面包；`web-dev`/`web-portal`/`packages/*` 业务零改动（仅 C6 `//` 登录落地一小步，见 D-1）；后端/网关零改动。运行时依赖 0；devDependencies 仅 `electron`（**精确版本锁定**）+ `electron-builder`（+ 可选 `electron-vite`）。`pnpm -r build` 覆盖 `apps/desktop`。 |
| D-4 | **安全基线（强制验收，缺一不过）** | 1) `webPreferences`: `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、`allowRunningInsecureContent: false`、`nodeIntegrationInSubFrames: false`、`webviewTag: false`；不启用 remote 模块。2) preload 最小 API：只 `contextBridge.exposeInMainWorld('xingyu', { openExternal(url) })`；IPC 白名单仅 1 条 `xingyu:openExternal`（主进程校验 scheme），不暴露 `require`/`fs`/`process`/`ipcRenderer`，其余 IPC 不注册。3) 导航白名单：仅平台 origin 在壳内导航（`will-navigate` / `will-redirect` 拦截非同源）；新窗口 `setWindowOpenHandler` 一律 `deny`，绝不在壳内开新窗口；**外链与非本应用域名（含 `mailto:`/`tel:`）交 `shell.openExternal` 给系统浏览器/邮件/电话**，scheme 白名单 `{http, https, mailto, tel}`，其余（`file:`、`javascript:`、`data:` 等）拒绝。4) CSP：平台 Web 响应头单一来源，壳不改写/不放宽（Caddy 统一注入基线：`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`，W2 与 C6 一起落）；壳内置本地页自身 CSP `default-src 'self'`。5) 权限：`session.setPermissionRequestHandler` / `setPermissionCheckHandler` 默认全部拒绝（定位/摄像头/麦克风/系统通知/剪贴板读取等）；`<input type=file>` 原生选择框不受影响。6) 证书：`certificate-error` 默认拒绝并提示，**无一键绕过**；自签/内网 CA 走显式配置（把 CA 加入操作系统信任库，不在壳内关闭校验）。7) 其他：不注入 JS（不用 `executeJavaScript`）、生产包禁用 devtools、单实例锁、不写 Cookie/Token 到文件、不写遥测、本地错误页不回显堆栈。 |
| D-5 | **登录态：同源 Cookie 复用可行，零改动** | 渲染进程就是 Chromium，加载平台同源 URL：`xingyu_session`（HttpOnly/Secure(生产)/SameSite=Lax/Path=/）由 Electron 默认 session 持久化在 `userData`，页面内 `fetch`（`credentials: 'same-origin'`）与 `X-CSRF-Token` 行为与 Chrome/Edge 一致；登录/退出/CSRF 接口不变（`/api/v1/auth/*`；退出走 Web `POST /api/v1/auth/logout`）；壳不传 token、不读/写 Cookie。`/app/:appKey/*` 同源同样正常。 |
| D-6 | **窗口与错误态（小乔 §3/§4/§5）** | 初始 `1200×800`、最小 `1024×720`、可最大化；记住尺寸与位置（`userData/window.json` 最小 JSON；恢复时按当前显示器可用区域夹取，防 off-screen）。离线/5xx/超时/加载失败 → 壳内置原生错误页（通用文案 + 「重试」`reload`，不暴露堆栈/内部 URL）；证书错误 → 专用提示页（无「继续访问」按钮）。 |
| D-7 | **打包选型：electron-builder** | 选 `electron-builder`（配置集中在 `apps/desktop/electron-builder.yml`；DMG/zip/NSIS 目标成熟、零插件链；无 renderer 构建，Forge 的 Vite 插件优势用不上）。产物：macOS `dmg` + `zip`（arm64 + x64）、Windows `nsis` exe（x64）（至少一种安装器）。应用 ID `com.xingyu.platform.desktop`；产物名 `xingyu-desktop-<version>-<os>-<arch>.<ext>`（ASCII）；图标 `apps/desktop/build/icon.icns|ico`（小乔提供占位；若 W2/W3 前未交付，内部测试包先用 electron-builder 默认图标，不影响验收，后续替换）。`asar: true`；**P1 不做 `electronFuses`**（禁 `RunAsNode`/`EnableNodeOptionsEnvironmentVariable`/`OnlyLoadAppFromAsar` 等留 P1.5 加固——fuses 需新增 `@electron/fuses` 依赖并改写 Electron 二进制；P1 内部测试包已有的 `asar` + `contextIsolation` + `sandbox` + 禁 remote/禁 Node 已覆盖主要攻击面，不改变 D-3 devDependencies 白名单）。版本号：桌面壳独立 semver `0.1.0`（P1 预发布，写入包名与 `About`/user-agent 可选），与平台 Web 版本无关（Web 随服务器即时更新）。 |
| D-8 | **分发与更新（P1）** | P1 内部测试**不签名/不公证**：macOS 首次右键「打开」或 `xattr -dr com.apple.quarantine`（内部安装说明写明）；Windows SmartScreen 提示「更多信息 → 仍要运行」。手动安装新包覆盖（同 appId，`userData` 保留）；**不做自动更新**；对外分发/正式客户必须补 macOS Developer ID + notarize、Windows 代码签名与更新包校验，放 P1.5/P3（届时另出 ADR）。 |
| D-9 | **CI 产物** | 新增 job `desktop-package`：`workflow_dispatch` + tag `desktop-v*` + main 上改动 `apps/desktop/**` 触发；matrix `macos-latest`（dmg+zip arm64/x64）与 `windows-latest`（nsis x64）：`pnpm install --frozen-lockfile` → `pnpm --filter @xingyu/desktop build` → `pnpm --filter @xingyu/desktop dist:mac|dist:win` → 上传 artifact（保留 30 天；tag 时挂 Release）；未签名（`CSC_IDENTITY_AUTO_DISCOVERY=false`，不配证书）；`quality` job 的 `pnpm -r build` 覆盖 `apps/desktop`。W1-23 草稿先落 job 骨架（W1 不执行）。 |
| D-10 | **与 F9 / NFR5 / NFR1 的关系** | F9：桌面端不进 compose、不增服务，`docker compose up -d` 一条命令不变；NFR5：不新增前端技术栈（Electron 壳最小，无 UI 重写）；NFR1（安全）：同源 Cookie/CSRF 零改动、不绕过后端鉴权，新增的是壳侧安全基线（D-4）。NFR4 兼容性：P1 桌面端仅 macOS/Windows 内部测试；Linux 不做。 |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 | 成本 | 风险 | 团队掌握 | 演进空间 |
|---|---|---|---|---|---|---|
| ① Electron 壳加载 Web（采纳） | 高（P1 已有 Web 两端全复用） | 低（独立 `apps/desktop`，无渲染器） | **张良增量 3.0–4.0（鲁班评估）+ QA 1.0**；无新增服务 | 包体 100MB+、内存高；需守安全基线 | 高（TS） | 好（可加托盘/更新/签名） |
| ② Flutter Desktop | 低（Dart 重写两端 UI 与交互） | 高（第二套 UI 栈） | 远超 FE 余量（击穿 30 人日） | 与 Web 双栈漂移、团队无 Dart | 低 | 仅原生移动立项才划算 |
| ③ Tauri | 中（Web 前端可复用） | 中–高（Rust 工具链、系统 WebView 差异、签名分发） | 团队无 Rust 栈，估不准 | 内网/旧系统 WebView 行为差异 | 低 | P3 备选 |
| ④ PWA | 低（非安装包形态，不满足「桌面端」交付） | 低 | 0 | 离线/系统集成弱 | 高 | 可作为 Web 补充，不替代桌面端 |

**不采纳 ②③④**；Electron 的代价明确接受：安装包约 100MB+ 级、内存占用高于原生（未实测，需打包后实测记录）；对策为安全基线 + 锁定 Electron 版本 + 内部测试范围。

## 4. 最小范围与验收（小乔 §9 对齐）

**P1 最小范围**：macOS + Windows 未签名安装包；单窗口加载平台 `/`；登录/落地/切换/登出与 Web 完全一致；外链系统浏览器；窗口尺寸位置记忆；错误页与证书拒绝；安全基线 D-4。

**验收清单（W4 门禁加 1 条桌面验收；W4 末交付可安装包，两平台各跑一遍）**：
1. 打包产物断言：macOS `xingyu-desktop-0.1.0-mac-arm64.dmg`/`-mac-x64.dmg`/`zip` 与 Windows `xingyu-desktop-0.1.0-win-x64.exe` 存在；`asar` 内无 Web 源码/无 `.env`/无密钥（gitleaks + 人工抽查）；Electron 版本精确锁定。
2. 安装/启动：macOS 未签名安装步骤可执行；Windows SmartScreen 路径可点过；单实例（重复启动聚焦原窗口）。
3. 落地：未登录启动显示登录页；登录后 developer/requester/platform_admin → `/dev/`，employee/approver → `/portal/`，兼岗 → `/dev/`；已登录重启应用仍落对应端（Web 判权限）。
4. 切换：双角色同一窗口经 D-C 入口切两端，不二次登录、会话保持；退出登录走 Web `/api/v1/auth/logout`，回 `/login`，重启应用未登录。
5. 业务应用：`/app/trip-request/` 列表/新建/详情/审批弹窗正常；附件上传/下载正常；写操作 CSRF 正常。
6. 外链：站内同源路由壳内导航；外链（非同源 http/https）与 `mailto:`/`tel:` 交系统应用打开，壳内不开新窗口；`file:`/`javascript:`/`data:` 拒绝；非同源导航被拦截。
7. 窗口：初始 1200×800、最小 1024×720、可最大化；移动/缩放后重启恢复；显示器变更后窗口仍在可见区域。
8. 错误态：断网/平台 5xx/超时 → 原生错误页（通用文案 + 重试），不暴露堆栈/URL；重试可恢复。证书错误默认拒绝并提示，无一键绕过。
9. 安全基线：渲染进程无 `require`/`process`/`ipcRenderer`；仅 `window.xingyu.openExternal`；`window.open` 不开新 Electron 窗口；权限请求被拒；CSP 生效（平台响应头）；生产包 devtools 不可用；不走系统代理时仍正常（不引入代理逻辑）。
10. 后端零改动：C6/C7/C2 契约与 `api` 代码无桌面端专属 diff；Cookie/CSRF 同 Web。

## 5. 工作量估算（估算，未验证；采鲁班评估，张良承接实现）

| 项 | 角色 | 人日 |
|---|---|---|
| 壳骨架 + 安全基线 + 交互（main/preload 最小 openExternal + 单实例 + 窗口/尺寸位置记忆 + 导航白名单 + 外链含 mailto/tel + 权限拒绝 + 证书拒绝 + 错误页 + 地址页 + 生产禁 devtools） | 张良 | W2 0.5–1.0 |
| 交互补齐 + 安全基线验收 + CI `desktop-package` job（macos/windows matrix、缓存、artifact） | 张良 | W3 1.5 |
| Mac + Win 打包（electron-builder：mac dmg+zip arm64/x64、win nsis x64）+ 双平台构建调试 + 内部安装说明 | 张良 | W4 1.0–1.5 |
| **桌面端小计（张良增量人力，不占鲁班 FE 预算）** | | **3.0–4.0（鲁班评估；张良承接）** |
| 两平台安装/启动/落地/切换/外链/窗口/错误态/安全基线检查（清单 10 条 × 两平台）+ 回归 | QA（盾山） | 0.75–1.25 → **取 1.0** |
| 后端/网关/接口改动 | BE | **0** |
| **合计** | | **张良 3.0–4.0 + QA 1.0 + BE 0（≈ 4.0–5.0 人日，增量人力）** |

> 鲁班 W1 不排桌面端实现（W1 已满 4.0–4.75 天，回到不含桌面的原口径；只保留 Web 侧 `/` → 302 `/login` 与登录落地，含在 W1-21 2.5 内）；桌面端由张良排 W1 占位 + CI job 骨架（约 0.25）与 W2–W4 实现。曹操在 W1 缓冲内出 ADR-12（0.25，不新增 W1 人日）。

## 6. 预算来源（已定：老板 2026-12-20「新增张良进行桌面端开发」）

**口径**：现状 BE 29.25–29.75 / 30；**鲁班 FE 25.5–26.25 / 30（另加联调/评审约 3 → ≈28.5–29.25；真实余量 0.75–1.5 人日；原「0.75–4.5」有误）**；QA 11.0 / 30。
**老板决定（2026-12-20）**：**新增张良（AI 应用开发张良）承接桌面端开发**。据此：
- **张良增量人力 3.0–4.0 人日**（W2 0.5–1.0 / W3 1.5 / W4 1.0–1.5；另 W1 `apps/desktop` 占位目录 + W1-23 `desktop-package` job 骨架约 0.25）计入张良增量人力，**不动鲁班 FE 预算**（仍 25.5–26.25 + 约 3 ≈28.5–29.25 / 30，余量 0.75–1.5）；BE 29.25–29.75 / 30 不变；QA 原 11.0 + 桌面端验收 1.0 = **12.0 / 30**。
- **不选方案 A、不选方案 B**：不砍 F33 通知、不砍 F39 待办（二者留在 P1）；6 周工期不变；原 A/B 预算场景作废（原估：不砍不延期鲁班 FE 超 1.5–3.25 人日，故需外部人力）。
- 总增量 ≈ **4.0–5.0 人日**（张良 3.0–4.0 + 盾山 1.0；BE 0），全部为增量人力，不挤占现有 6 周产能。

## 7. 排期（6 周不变；**W3 门禁不加桌面项，W4 门禁加 1 条桌面验收**）

| 周 | 内容 | 人日 | 交付/门禁 |
|---|---|---|---|
| W1（本周） | ADR-12 契约 + 安全基线 + W1-10 议程 Q16（曹操 0.25 缓冲内）；W1-23 CI 草稿 `desktop-package` job 骨架 + W1-11 `apps/desktop` 占位目录由**张良**做；鲁班仅保留 Web 侧 `/` → 302 `/login` 与登录落地（含在 W1-21 2.5 内）；不写壳代码（鲁班 W1 4.0–4.75 天不变） | 曹操 0.25（缓冲内）+ 张良约 0.25（增量） | — |
| W2 | D1–D2：`apps/desktop` 独立入口（electron-vite 只编 main + 最小 preload）+ 壳骨架 + 安全基线；W2 内地址页/错误页（preload 最小 openExternal、IPC 仅 `xingyu:openExternal`、导航/外链含 mailto/tel、权限/证书拒绝、单实例、窗口 1200×800/最小 1024×720 记忆） | 张良 0.5–1.0（W2） | — |
| W3 | 交互补齐 + 安全基线自检 + electron-builder 配置 + CI `desktop-package` job（macos/windows）跑通产出未签名 artifact | 张良 1.5（W3） | W3 门禁不加桌面项（现有条目不变）；CI artifact 可下载 |
| W4 | Mac（dmg+zip arm64/x64）+ Win（nsis x64）打包与双平台构建调试、内部安装说明；QA 两平台清单 10 条 + 回归 | 张良 1.0–1.5 + 盾山 1.0（W4） | **W4 门禁加 1 条**：桌面端 mac + win 未签名包可安装启动、按权限落地、两端切换不二次登录、打开出差申请应用、安全基线清单全过 |
| W5–W6 | 回归/缺陷修复与文档收尾（不新增范围） | 缓冲 | — |

**Issue 拆分（新增 3 条，编号 D-1..D-3，避免与 W1-01..27 冲突）**：
- D-1（W1）：ADR-12 桌面端契约 + 安全基线 + CI job 骨架 + `apps/desktop` 占位目录 — 张良（`desktop-package` job 骨架 + 占位目录，约 0.25 增量）+ 曹操（ADR-12 契约 0.25，W1 缓冲内）+ 鲁班 review；产出 ADR-12、C6 路由更新、W1-23 草稿更新、`apps/desktop` 占位目录。
- D-2（W2–W4）：`apps/desktop` Electron 壳 + 安全基线 + 地址页/错误页 + electron-builder 打包 + CI 两平台 artifact — 张良 3.0–4.0（增量人力，不占鲁班 FE 预算）；依赖 W1-11（`apps/desktop` 占位目录）、ADR-12、W1-21（Web 登录/落地/切换）。
- D-3（W4）：桌面端两平台验收（10 条清单）+ 内部安装说明 — 盾山 1.0（0.75–1.25）+ 大乔/曹操 0.25 文档。

## 8. 风险与缓解 / 复审条件

- **未签名安装摩擦**：macOS Gatekeeper / Windows SmartScreen 提示 → 内部安装说明写清步骤；对外分发前必须签名/公证（P1.5/P3）。
- **Secret URL / cookie Secure**：跨机内部测试走 HTTPS（或平台侧内部测试开关）；壳不提供「忽略证书」，自签 CA 进系统信任库。
- **Electron 安全面**：按 D-4 基线逐条验收；精确锁定 Electron 版本，升级视同换包重测；不使用需 Node 能力的远程内容；`electronFuses`（RunAsNode 等）列为 P1.5 加固（P1 内部测试包不做，见 D-7）。
- **地址配置/平台不可达**：地址页 + 错误页重试；无离线模式，不缓存业务数据。
- **包体/内存**：接受（内部测试）；若 P3 对外分发且对体积敏感，再评估 Tauri（重启 ADR 对比）。
- **预算（已定）**：新增张良承接桌面端（增量 3.0–4.0 人日 + QA 1.0；鲁班 FE 预算不动；F33/F39 留 P1；6 周不变）；张良为新加入成员，需按 ADR-12 与 D-4 基线快速对齐（W1 占位 + CI job 骨架、W1-10 Q16 参会）。若 W4 前双平台打包不达标 → 先保 dmg/nsis、砍 zip 或单平台先交（PM/老板决定），不挤占鲁班 FE 预算。
- **复审条件**：对外分发（需签名/公证/自动更新）→ 另出 ADR（签名与更新源、包校验）；需要原生能力（托盘/开机自启/系统通知/深链/本地文件）→ 单独评审并扩 preload/IPC 白名单；需要 Linux 桌面或移动原生端 → 重新评估 Tauri/Flutter。
