# 星宇AI 开发平台 · 品牌资源（A1 星群实心版）

状态：**定稿（老板 2026-12-21 选定 A1）**。shadcn 黑色简约风；寓意「星宇」= 宇宙里的繁星，代表探索与未来（一颗主四角星 + 三颗伴随星 + 两颗星点 + 一条细星轨）。无渐变、无彩色。

## 文件清单

| 文件 | 尺寸 | 用途 |
|---|---|---|
| `icon-light.svg` | 64×64 矢量 | 图标 · 浅底版（浅灰圆角方块 + 黑星群） |
| `icon-dark.svg` | 64×64 矢量 | 图标 · 深底版（黑圆角方块 + 白星群） |
| `lockup-cn-light.svg` | 300×64 矢量 | 中文横向组合「星宇AI / 开发平台」· 浅底 |
| `lockup-cn-dark.svg` | 300×64 矢量 | 中文横向组合 · 深底（白字） |
| `lockup-en-light.svg` | 340×64 矢量 | 英文横向组合「Xingyu AI / DEVELOPMENT PLATFORM」· 浅底 |
| `lockup-en-dark.svg` | 340×64 矢量 | 英文横向组合 · 深底（白字） |
| `favicon.ico` | 16 / 32 / 48 多尺寸 ICO | 浏览器 favicon |
| `favicon.svg` | 64×64 矢量 | SVG favicon（支持 SVG 的浏览器优先用；与 `icon-light.svg` 同源） |
| `favicon-16.png` / `favicon-32.png` / `favicon-48.png` / `favicon-64.png` | 16 / 32 / 48 / 64 | PNG favicon / PWA / 应用内图标（透明背景） |
| `desktop-512.png` | 512×512 透明背景 | Electron macOS 应用图标源（浅底版） |
| `desktop.ico` | 16 / 24 / 32 / 48 / 64 / 128 / 256 多尺寸 ICO | Electron Windows 应用图标 |

## 使用规范

- **底深浅**：浅底用 `*-light`，深底用 `*-dark`；不要混用。
- **最小尺寸**：图标 favicon ≥16px，侧边栏 24–32px；中文组合宽度 ≥120px、英文 ≥140px，再小改用纯图标。
- **安全留白**：图标四周留 ≥ 图标高度 1/4；组合中图标与文字间距 ≥ 图标宽度 1/4。
- **Web 接入**：`<link rel="icon" href="/favicon.ico" sizes="any">` + `<link rel="icon" type="image/svg+xml" href="/favicon.svg">`。
- **Electron 接入**：`new BrowserWindow({ icon })`，macOS 传 `desktop-512.png`，Windows 传 `desktop.ico`；深色标题栏用 `lockup-*-dark.svg`。
- **配色**：shadcn 黑 `#09090B` / 白 `#FAFAFA`；副标题 `#71717A`（浅底）/ `#A1A1AA`（深底）。

## 备注

- 资源来自设计师小乔的 A1 定稿（原 `_star-cluster-v2` 目录），由 PM 于 2026-12-21 迁入本目录；未 commit / push，由老板提交。
- 每版 PNG/ICO 均由 SVG 光栅化生成；若后续调整图形，请同步重新生成全部位图。
