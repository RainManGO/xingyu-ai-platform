# @xingyu/desktop

星宇AI 开发平台的 Electron 桌面壳（P1 内部测试包）。

## 边界（重要）

- **只做 main + 最小 preload**：`src/main` 是 Electron 主进程，`src/preload` 仅通过 `contextBridge` 暴露 `window.xingyu.openExternal(url)`；不暴露 `require` / `fs` / `process` / `ipcRenderer`。sandbox 模式下 preload 必须是 CommonJS，`electron.vite.config.ts` 将 preload 输出为 `out/preload/index.cjs`（主进程仍为 ESM `out/main/index.js`）。
- **不编 renderer / Web 代码**：`electron.vite.config.ts` 只配 main + preload 入口，**不配 renderer 构建**，不内嵌任何 Web 静态产物。平台 Web 两端（`apps/web-dev`、`apps/web-portal`）由平台服务提供，壳只加载平台同源 URL。
- **不判权限、不深链、不记上次端**：登录落地由 Web 登录页按 D-A 处理，壳零后端改动。
- **运行时依赖 0**：devDependencies 仅 `electron`（精确版本）+ `electron-builder` + `electron-vite` + `typescript`；P1 不引入 `@electron/fuses`（移 P1.5）。
- **当前状态（W2 已落地，W3 补 5xx）**：单实例锁、平台地址解析、安全基线 D-4、地址页/错误页/证书错误页、窗口记忆均已实现；HTTP 5xx 主框架响应已落本地 `/error` 错误页（W3 已实现）；W3 剩余待办见下。
- **地址配置（D-2）**：地址页用无 JS 的原生 GET 表单提交到 `xingyu-local://local/connect?platformUrl=...`，主进程在 `will-navigate` 拦截并校验（仅 http/https、归一为单一 origin），保存到 `userData/config.json` 后连接。env `XINGYU_PLATFORM_URL` 优先于 `config.json`；两者都无合法地址时首屏直接显示地址页（默认预填 `http://localhost:8080` 但不自动连接）。启动阶段尚未连上时的失败回地址页并给出通用「连接失败」提示；成功连上后的运行期主框架失败（及重试失败）进错误页，错误页提供「重试」（重连当前 origin）与「修改地址」两个无 JS 入口；重试时若从未连上过则回地址页。证书错误仍走 `/certificate-error`；平台主框架返回 HTTP 5xx 时经 `webRequest.onCompleted` 落本地 `/error`（仅主框架、仅当前平台 origin、仅当前窗口；4xx 与子资源不改；证书错误不受影响）。
- **测试**：`tests/` 用 Node 内置 `node:test`，覆盖安全白名单（`security.test.mjs`）、本地页面（`pages.test.mjs`）与地址/连接/重试/失败分流/5xx 分流状态机（`state.test.mjs`）；纯逻辑在 `src/main/pure.mjs`、`pages.mjs`、`state.mjs`（均无 Electron 依赖，node:test 直接 import）。

## W3 待办 / 未实现

- **两平台未签名打包 CI**：已落盘独立 workflow `.github/workflows/desktop-package.yml`（`workflow_dispatch` / tag `desktop-v*` / `main` 上 `apps/desktop/**` 等路径触发；macos-latest `dist:mac` dmg+zip arm64/x64、windows-latest `dist:win` nsis x64；`CSC_IDENTITY_AUTO_DISCOVERY=false`；图标校验 + `node apps/desktop/scripts/check-artifact.mjs --root apps/desktop/release` 校验 app.asar + upload-artifact 30 天），**不改** `ci.yml`（现有 quality / desktop-package 骨架 job 不受影响）。草稿 `docs/desktop-package-ci.draft.yml` 保留作历史参考。W3 后期待办：tag 挂 GitHub Release（需 `contents: write` + release job）；Windows 包首次 CI 跑完核对 exe 名与 ico 图标。

## 开发命令（需先有根 workspace 的 node_modules）

```bash
pnpm --filter @xingyu/desktop build       # electron-vite build → out/（打包产物在 release/）
pnpm --filter @xingyu/desktop dev         # 本地开发，可开 devtools（macOS 通过 scripts/launch-dev.mjs 使用品牌化 Electron.app，顶部菜单栏显示「星宇AI 开发平台」）
pnpm --filter @xingyu/desktop typecheck   # tsc --noEmit
pnpm --filter @xingyu/desktop test        # node --test（无需 Electron）
pnpm --filter @xingyu/desktop dist:mac    # macOS dmg + zip（arm64/x64）
pnpm --filter @xingyu/desktop dist:win    # Windows nsis（x64）
pnpm --filter @xingyu/desktop verify:artifact  # 校验 apps/desktop/release 下 app.asar 内容（需先 --dir 打包）
```

本目录自包含：`tsconfig.json` 与 `electron.vite.config.ts` 不依赖根 workspace 文件即可类型检查/构建。

## 图标来源

图标不复制进本目录，统一从 workspace 根 `assets/brand/` 引用（单一来源）：

- macOS `BrowserWindow({ icon })`：`assets/brand/desktop-512.png`（打包后由 `extraResources` 拷到 `Contents/Resources/assets/brand/desktop-512.png`，`src/main/index.ts` 在 `app.isPackaged` 时用 `process.resourcesPath` 解析）
- Windows `BrowserWindow({ icon })` / electron-builder `win.icon`：`assets/brand/desktop.ico`
- dmg 需要的 `build/icon.icns` 由 `desktop-512.png` 用 macOS 自带 `sips` 生成：

```bash
sips -s format icns assets/brand/desktop-512.png --out apps/desktop/build/icon.icns
```

若 `sips` 不可用，见 `scripts/generate-icon.sh`（如存在）中的等价命令；**禁止伪造假的 icns 文件**。
