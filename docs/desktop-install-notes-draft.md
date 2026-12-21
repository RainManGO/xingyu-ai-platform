# 桌面端内部安装说明（D-3 / G-7 草稿，待合入 deploy.md §10 与 user-guide §3.5）

- 状态：草稿（已入库，待并入 deploy.md §10 / user-guide §3.5，G-7）；W2 提前起草（张良，2026-12-21）。D-3 owner：盾山 / 大乔（文档），本文件为技术底稿；合入时分别并入 `docs/deploy.md` §10「桌面端（Electron，内部测试包）」与 `docs/user-guide.md` §3.5「桌面端（Electron，P1 内部测试包）」，不要整篇照搬。
- 适用范围：P1 内部测试包，macOS（arm64 + x64）与 Windows（x64），**未签名、不公证**；Linux 不做。

## 1. 安装包产物与获取

- 命名规则（`electron-builder.yml` 的 `artifactName`）：`xingyu-desktop-${version}-${os}-${arch}.${ext}`，当前版本 `0.1.0`：
  - macOS：`xingyu-desktop-0.1.0-mac-arm64.dmg` / `xingyu-desktop-0.1.0-mac-x64.dmg`，以及对应的 `.zip`。
  - Windows：`xingyu-desktop-0.1.0-win-x64.exe`（NSIS 安装器，x64）。
- 获取方式：
  - CI 产物：Actions 的 `Desktop Package` 工作流（草稿见 `apps/desktop/docs/desktop-package-ci.draft.yml`，合入后可用 `workflow_dispatch` 或 `desktop-v*` tag 触发），下载 `xingyu-desktop-macos-latest` / `xingyu-desktop-windows-latest` artifact（保留 30 天）。tag 自动挂 Release 属 W3 后期项。
  - 本地构建（仓库根目录已装依赖）：`pnpm --filter @xingyu/desktop dist:mac`（macOS，需 macOS 主机与 `apps/desktop/build/icon.icns`）或 `pnpm --filter @xingyu/desktop dist:win`（Windows）。产物在 `apps/desktop/release/`。若 Electron 二进制下载不通，设 `ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/` 与 `ELECTRON_CUSTOM_DIR=31.7.7`；未签名构建设 `CSC_IDENTITY_AUTO_DISCOVERY=false`。

## 2. macOS 安装（未签名，需手动放行）

1. 打开 `.dmg`，把 `xingyu-desktop.app` 拖入「应用程序」；或解压 `.zip` 后把 `xingyu-desktop.app` 移入「应用程序」。
2. 首次启动：在「应用程序」中**右键 → 打开**，弹窗再点「打开」。
3. 若提示「无法验证开发者」或「已损坏，无法打开」：打开 系统设置 → 隐私与安全性，在底部点「仍要打开」；或终端执行
   `xattr -dr com.apple.quarantine /Applications/xingyu-desktop.app` 后重新打开。
4. 说明：P1 内部测试包不签名 / 不公证，上述步骤仅限内部测试；对外分发前必须补 Developer ID 签名 + notarize。

## 3. Windows 安装（未签名）

1. 运行 `xingyu-desktop-0.1.0-win-x64.exe`。
2. SmartScreen 提示「Windows 已保护你的电脑」时，点「更多信息」→「仍要运行」，再按向导完成安装。
3. 说明：P1 内部测试包未做代码签名；SmartScreen 放行仅限内部测试。

## 4. 平台地址配置

- 启动时地址解析顺序：环境变量 `XINGYU_PLATFORM_URL` → `userData/config.json` 的 `platformUrl`。
  - 两者都**没有**合法地址时：首屏直接显示本地「设置平台地址」页，输入框默认预填 `http://localhost:8080`（仅预填/占位，不会自动连接）。
  - 只有 env 或 config 提供合法的 http/https 地址时才会自动连接（地址会归一为单一 origin，路径/查询/片段被丢弃）。
  - `XINGYU_PLATFORM_URL` 非空但非法（非 http/https、无法解析等）时不会回退到 config，直接进地址页；此时地址页输入框预填已尝试的原始值，可修改后保存。
- 地址页操作：输入 http/https 地址 →「保存并连接」。合法则写入 `userData/config.json` 并连接；非法则留在地址页并预填刚才输入的内容。
- 本地本机联调默认地址 `http://localhost:8080`（需平台已用 `docker compose up -d` 启动）；跨机内部测试请走 HTTPS。
- 证书错误：壳默认拒绝证书校验失败并显示「证书验证失败」页，**不提供忽略证书/继续访问的选项**。自签或内网 CA 需先把受信任证书加入操作系统信任库（macOS 钥匙串 / Windows 受信任根证书），再点「重试」。

## 5. 本地页面与失败提示（用户会看到什么）

- **地址页**：标题「设置平台地址」，含输入框与「保存并连接」按钮；启动阶段首次连接失败（还没成功连上过）或改地址后连不上时，会回到地址页并显示通用提示「连接失败，请检查地址或网络后重试。」（不展示堆栈或内部 URL），输入框预填已尝试的地址（来自 env/config 的地址或默认 `http://localhost:8080`）。
- **错误页**：成功连上过之后，运行期主框架加载失败（断网、平台不可达等）时显示「无法连接平台」，提供两个入口：
  - 「重试」：重连当前 origin；若仍失败，停留错误页。
  - 「修改地址」：回到地址页，输入框预填当前 origin（没有则默认 `http://localhost:8080`）；提交新地址后若连不上，回到地址页并显示「连接失败」提示、预填新地址。
- **证书错误页**：「证书验证失败」，说明不提供忽略证书选项，同样提供「重试」与「修改地址」。
- 已知限制（W3 处理）：平台返回 HTTP 5xx 时，当前壳会直接显示平台返回的响应页，尚未落到本地错误页。

## 6. 窗口、登录与退出

- 窗口默认尺寸 1200×800，最小 1024×720；关闭时保存位置与尺寸到 `userData/window.json`，下次启动恢复并自动夹回当前屏幕可用区域（不会开在屏幕外）。支持最大化。
- 登录/退出登录完全在平台 Web 内完成（退出登录走 Web 的 `POST /api/v1/auth/logout` 回到 `/login`）；壳不保存密码、不判断权限、不记「上次端」。
- 关闭窗口即退出应用（macOS 关窗后点 Dock 图标可重新打开窗口；非 macOS 关窗即退出）。重复启动不会开第二个实例，会聚焦已有窗口。
- 壳内不开新窗口；页面里的外链仅 http/https/mailto/tel 交给系统浏览器/邮件/电话打开。摄像头、麦克风、定位等权限请求一律默认拒绝。

## 7. 升级、卸载与数据位置

- 升级/覆盖安装：同 `appId`（`com.xingyu.platform.desktop`），直接安装新包覆盖即可；`userData` 保留（地址配置、窗口尺寸位置、Chromium 会话/登录态）。
- 不做自动更新；不写遥测；不在桌面端本地写 Cookie/Token 到自定义文件（会话数据由 Chromium 管理在 `userData` 内）。
- `userData` 目录（由 `productName: xingyu-desktop` 决定）：
  - macOS：`~/Library/Application Support/xingyu-desktop/`（含 `config.json`、`window.json` 及 Chromium 会话数据）。
  - Windows：`%APPDATA%\xingyu-desktop\`（同上）。
- 卸载：macOS 删除 `/Applications/xingyu-desktop.app`（如需彻底清理再删上述 `userData` 目录）；Windows 通过「设置 → 应用」或安装目录卸载器卸载（`userData` 默认保留，手动删除同上路径）。

## 8. 常见问题

- 启动后看到「设置平台地址」：首次使用或地址无效，输入平台地址（本机默认 `http://localhost:8080`）点「保存并连接」即可；确认平台已启动且该地址可达。
- 连接失败：检查本机网络 / 平台服务是否启动；在错误页点「重试」，或点「修改地址」换一个地址。
- 证书错误：确认地址是否写错（如 https 配了自签证书）；把受信任 CA 加入系统信任库后点「重试」；壳不提供忽略证书选项。
- 安装时被系统拦截：见第 2、3 节放行步骤（仅限内部测试包）。
- 外链打不开：仅 http/https/mailto/tel 会交给系统打开，其他 scheme 会被忽略。
