# @xingyu/desktop

星宇 AI 开发平台的 Electron 桌面壳（D-1 最小可运行占位）。

## 边界（重要）

- **只做 main + 最小 preload**：`src/main` 是 Electron 主进程，`src/preload` 仅通过 `contextBridge` 暴露 `window.xingyu.openExternal(url)`；不暴露 `require` / `fs` / `process` / `ipcRenderer`。
- **不编 renderer / Web 代码**：`electron.vite.config.ts` 只配 main + preload 入口，**不配 renderer 构建**，不内嵌任何 Web 静态产物。平台 Web 两端（`apps/web-dev`、`apps/web-portal`）由平台服务提供，壳只加载平台同源 URL。
- **不判权限、不深链、不记上次端**：登录落地由 Web 登录页按 D-A 处理，壳零后端改动。
- **运行时依赖 0**：devDependencies 仅 `electron`（精确版本）+ `electron-builder` + `electron-vite` + `typescript`；P1 不引入 `@electron/fuses`（移 P1.5）。
- **W2 D1 填实**：本目录是占位壳，单实例锁、平台地址解析、安全基线 D-4、地址页/错误页/窗口记忆骨架齐备；W2 D1 填实加载与交互细节。

## 开发命令（需先有根 workspace 的 node_modules）

```bash
pnpm --filter @xingyu/desktop build       # electron-vite build → dist/
pnpm --filter @xingyu/desktop dev         # 本地开发，可开 devtools
pnpm --filter @xingyu/desktop typecheck   # tsc --noEmit
pnpm --filter @xingyu/desktop dist:mac    # macOS dmg + zip（arm64/x64）
pnpm --filter @xingyu/desktop dist:win    # Windows nsis（x64）
```

本目录自包含：`tsconfig.json` 与 `electron.vite.config.ts` 不依赖根 workspace 文件即可类型检查/构建。

## 图标来源

图标不复制进本目录，统一从 workspace 根 `assets/brand/` 引用（单一来源）：

- macOS `BrowserWindow({ icon })`：`assets/brand/desktop-512.png`
- Windows `BrowserWindow({ icon })` / electron-builder `win.icon`：`assets/brand/desktop.ico`
- dmg 需要的 `build/icon.icns` 由 `desktop-512.png` 用 macOS 自带 `sips` 生成：

```bash
sips -s format icns assets/brand/desktop-512.png --out apps/desktop/build/icon.icns
```

若 `sips` 不可用，见 `scripts/generate-icon.sh`（如存在）中的等价命令；**禁止伪造假的 icns 文件**。
