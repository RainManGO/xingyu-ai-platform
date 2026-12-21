# D-3 桌面端两平台打包与安装验收（Issue #156）

- 作者：盾山；日期：2026-12-21；状态：**打包与运行冒烟验证通过（PR #169 修复 DEF-1/DEF-2 后复验：CI `Desktop Package` 两平台 job success 并产出 artifact；盾山 `dist:mac` 独立复跑 + 打包 x64 包 10 项冒烟全 PASS，含首连失败/500、运行期 5xx、自签 TLS 证书错误、`window.xingyu.openExternal`）；两平台真实安装/放行/登录/覆盖安装仍未执行——待目标机人工复验后关闭 #156**；落库：`docs/qa/w3-desktop-acceptance.md`
- 对象：`apps/desktop`（Electron 内部测试包，ADR-12）；workflow `.github/workflows/desktop-package.yml`（#155 新增）；说明口径 `docs/deploy.md` §10、`docs/user-guide.md` §3.5。
- 口径：只记有证据的结论；CI 成功 ≠ 安装可用；未在目标机安装的项如实记「未验证」，不计通过。

## 1. 证据（GitHub Actions，gh 独立复核）

| 项 | run `50790316168`（push `3a2bddd`） | run `50793663920`（workflow_dispatch 重跑） |
|---|---|---|
| Windows `package (windows-latest)` | **success**：checkout / pnpm install --frozen-lockfile / desktop test / typecheck / build / `dist:win` / verify icons present / **verify app.asar contents** / list artifacts / upload-artifact 全部 success | **success**（同步骤全部 success） |
| macOS `package (macos-latest)` | **cancelled**（排队约 15 分钟未分配 runner，`runner_name` 空；非脚本失败） | **cancelled**（同样未获 runner） |
| artifact | `xingyu-desktop-windows-latest`（NSIS 安装器 `xingyu-desktop-0.1.0-win-x64.exe`，**78,343,463 bytes**，保留 30 天；PM 核对；盾山本地下载 artifact zip 因网络到 api.github.com 超时未完成，sha256 未在本地复核，见 §4） | 同上（Windows 产物重新上传） |

- workflow 步骤与 `deploy.md` §10 一致：`CSC_IDENTITY_AUTO_DISCOVERY=false`；矩阵 `macos-latest`→`dist:mac`、`windows-latest`→`dist:win`；`check-artifact.mjs` 断言 `app.asar` 仅含 `out/**` + `package.json`（无 `src/tests/docs/.env/*.map`/密钥/web 源码）；`upload-artifact` 保留 30 天。
- 命名核对：`apps/desktop/electron-builder.yml` `artifactName: xingyu-desktop-${version}-${os}-${arch}.${ext}` + `version 0.1.0` → Windows `xingyu-desktop-0.1.0-win-x64.exe`、macOS `xingyu-desktop-0.1.0-mac-{arm64,x64}.{dmg,zip}`，与 `deploy.md` §10 一致。
- 本机 `dist:mac`（张良在 macOS 主机实跑回报，盾山已于 §1.1.1 独立复跑并复现同集合产物）：`CSC_IDENTITY_AUTO_DISCOVERY=false pnpm --filter @xingyu/desktop dist:mac`（`--mac --arm64 --x64`）**exit 0**（164s）；产物 `xingyu-desktop-0.1.0-mac-arm64.dmg` 95,105,364 B、`xingyu-desktop-0.1.0-mac-arm64.zip` 91,869,486 B、`xingyu-desktop-0.1.0-mac-x64.dmg` 101,125,049 B、`xingyu-desktop-0.1.0-mac-x64.zip` 97,924,500 B（命名符合 `electron-builder.yml` `artifactName` 与 `deploy.md` §10；PM 原文写作 -arm64/-mac-x64）；`lipo` 架构 x86_64/arm64、`icon.icns` 就位；`check-artifact.mjs` 对 2 个 `app.asar` 均 OK。`.gitignore` 已由 PM 补 `apps/desktop/release/`。
- 单测：`apps/desktop` 40 pass / 0 skipped（含 `artifact.test.mjs` 6 条，本地 PR #167 合并后 `acc4126` 实跑）；CI desktop-package 的 `pnpm --filter @xingyu/desktop test` 两次均 success。
- **PR #169 修复后（merge `7b2e840`）**：CI run `50808554413`（push `7b2e840`）**success**；`Desktop Package` run `50808554260`（push `7b2e840`）**两平台 job 均 success**（`package (macos-latest)`、`package (windows-latest)`，各步骤无失败）；artifact：`xingyu-desktop-macos-latest`（385,490,017 B）与刷新后的 `xingyu-desktop-windows-latest`（78,345,181 B）（均为 GitHub artifact zip 体积，未过期；未在本地下载校验内容/sha256，以 CI `verify app.asar contents` 步骤通过 + 盾山本机复跑为准）。

## 1.1 盾山本机独立复跑与打包实测（2026-12-21）

环境：Intel Mac（`Intel(R) Core(TM) i5-8279U`，`uname -m` = x86_64，macOS 15.7.9 / Darwin 24.6.0，Node v22.16.0）；仓库 main `9b7e34a`（PR #168 合并后）。**仅 x64 包可本机运行；arm64 包只做静态/结构检查（Intel 主机不能执行 arm64 二进制）。**

### 1.1.1 本机 `dist:mac` 独立复跑（取代「张良回报，盾山未独立复跑」限制）

- 命令：`CSC_IDENTITY_AUTO_DISCOVERY=false pnpm --filter @xingyu/desktop dist:mac` → **exit 0**（`electron-vite build` + `electron-builder --mac --arm64 --x64`；产物在 gitignored `apps/desktop/release/`，未入库；构建日志 `/tmp/desktop-dist-mac-shield.log`）。
- 产物与 sha256（本机新构建）：

| 文件 | 字节数 | sha256 |
|---|---|---|
| `xingyu-desktop-0.1.0-mac-arm64.dmg` | 95,105,246 | `9d1debfc8b9c88e5bd544fc18644bb97a84e7b63d0a3aa614494da84fa1dc59a` |
| `xingyu-desktop-0.1.0-mac-arm64.zip` | 91,869,486 | `f9f9d685b7581d45ce19ce38bd08ae1bac72779da1649f1b51ae47c6d476a66d` |
| `xingyu-desktop-0.1.0-mac-x64.dmg` | 101,124,311 | `e851ea2dc18404316a69d42e5b0b555febdeddcd445d3b8483d275c17ce410e2` |
| `xingyu-desktop-0.1.0-mac-x64.zip` | 97,924,500 | `bed693a61af21044bfcade50509ec2985ca37be1fd3301d8fac4eca6413f1148` |

- 与张良回报对比：两个 zip 字节数完全一致（91,869,486 / 97,924,500）；两个 dmg 字节数差 118 B（arm64）与 738 B（x64）——dmg 容器元数据/时间戳差异属正常，**命名与产物集合一致，复跑通过**。
- 包体校验：`node apps/desktop/scripts/check-artifact.mjs --root release` → `2 app.asar verified`（各 3 文件：`out/main/index.js`、`out/preload/index.mjs`、`package.json`；无禁用路径/环境文件/source map/密钥/web 源码引用）；`lipo -archs` = `x86_64`（x64 包）/ `arm64`（arm64 包）；`Info.plist`：`CFBundleIdentifier=com.xingyu.platform.desktop`、`CFBundleShortVersionString=0.1.0`、`CFBundleIconFile=icon.icns`、`LSMinimumSystemVersion=10.15`；`Contents/Resources/icon.icns`（32,954 B）与 `Contents/Resources/assets/brand/desktop-512.png`（29,784 B）就位。
- 挂载检查：`xingyu-desktop-0.1.0-mac-x64.dmg` 以只读方式挂载成功，含 `xingyu-desktop.app`、`Applications -> /Applications` 链接、`.background`；挂载卷内 `app.asar` 经 `check-artifact.mjs` 校验 OK；随后已卸载。x64 zip 列表含 `xingyu-desktop.app/Contents/{Info.plist,MacOS/xingyu-desktop,Resources/app.asar,Resources/icon.icns}`。
- 未签名核对（符合 PRD「未签名 / 不公证」）：`codesign -dv` x64 包 = `code object is not signed at all`；arm64 包为链接器 ad-hoc（`Signature=adhoc`、`TeamIdentifier=not set`、`Identifier=Electron`）；`spctl -a -vv` 两个包均 rejected（x64 `source=no usable signature`；arm64 `notarization indicates this code has been revoked`）。因此下载态（带 quarantine）必须按 `user-guide.md` §3.5 右键打开 / `xattr -dr com.apple.quarantine` 放行，真实放行流程未实测。
- 二进制可执行性：`ELECTRON_RUN_AS_NODE=1 release/mac/xingyu-desktop.app/Contents/MacOS/xingyu-desktop -e ...` → `electron 31.7.7 node 20.18.0 arch x64`，exit 0。

### 1.1.2 打包 x64 包运行实测（临时 `--user-data-dir`，未写入真实用户目录；未安装到 /Applications）

方法：从 `release/mac/xingyu-desktop.app`（非安装、直接启动）及 `/tmp` 下的应用副本（模拟复制安装）启动，用临时 `--user-data-dir` + `--remote-debugging-port` 通过 CDP 读取实际加载 URL / `document` / 进程存活；无残留进程。结果：

| 场景 | 操作 | 预期（user-guide §3.5 / PRD） | 实测 |
|---|---|---|---|
| S1 首启地址页 | 无 `XINGYU_PLATFORM_URL`、无 `config.json` | 显示地址页，预填 `http://localhost:8080`，不自动连接 | **PASS**：加载 `xingyu-local://local/address?value=http%3A%2F%2Flocalhost%3A8080`，未生成 `config.json` |
| S2 env 注入 + 可达平台 | `XINGYU_PLATFORM_URL=http://127.0.0.1:<stub 200>` | 连接平台并保存 `config.json` | **PASS**：加载 stub 页；`config.json` 写入 `{"platformUrl":"..."}` |
| S3 已存配置（模拟保留 userData） | 预置 `config.json` 指向 stub 200，无 env | 读取已存地址并连接，配置保留 | **PASS**：加载已存地址，`config.json` 保留。注：用临时 `--user-data-dir` 模拟，**真实覆盖安装未做**（见 D3-07） |
| S4 运行期 5xx / 断连 | 已连接后导航到同源 500 页 / 不可达地址 | 落「无法连接平台」错误页（重试 / 修改地址） | **PASS**：落到 `xingyu-local://local/error`，主进程存活；连接失败路径同落错误页 |
| S5 首次连接失败（地址不可达） | 首启地址页表单填 `http://127.0.0.1:59999`（未监听）提交 | 回到地址页并提示「连接失败，请检查地址或网络后重试。」 | **FAIL（崩溃）**：`config.json` 已写入，主进程 **SIGSEGV** 退出（崩溃报告 `xingyu-desktop-2026-12-21-205119.ips`）；见 DEF-1 |
| S5b 首次连接失败（env 指向不可达） | `XINGYU_PLATFORM_URL=http://127.0.0.1:59999` | 同上 | **FAIL（崩溃）**：SIGSEGV，崩溃报告 `205018`（另 `204907`/`204954`/`205229` 为同类；直接启动 5/5 复现；`open -n` 启动副本也出现 `205229` SIGSEGV，另一次进程存活但未作为通过证据） |
| S5c 首次连接 HTTP 500 | `XINGYU_PLATFORM_URL` 指向返回 500 的 stub | 回地址页提示连接失败 | **FAIL（崩溃）**：SIGSEGV（崩溃报告 `204907`/`204954`） |
| S6 Preload / 外链桥 | 连接 stub 200 后在页面执行 `typeof window.xingyu` | `window.xingyu.openExternal` 可用（仅此一个桥） | **FAIL**：主进程日志 `Unable to load preload script: .../app.asar/out/preload/index.mjs` + `SyntaxError: Cannot use import statement outside a module`；渲染进程 `typeof window.xingyu === "undefined"`（`require`/`process` 也为 undefined，隔离/沙箱本身生效）；见 DEF-2 |
| S7 不自动更新（静态） | 检索 `apps/desktop/src`、`package.json`、`electron-builder.yml` | 无自动更新逻辑/依赖 | 未发现 `autoUpdater`/`electron-updater` 引用；**未做真实网络请求抓包验证** |

- 崩溃报告堆栈（S5）：`EXC_BAD_ACCESS (SIGSEGV)`，`KERN_INVALID_ADDRESS at 0x400` / `0x24`，主进程 `xingyu-desktop` Electron Framework；与页面渲染无关（同包 S1–S4 正常）。现象：首次导航失败（`did-fail-load`）或首次加载 HTTP 5xx（`webRequest.onCompleted`）时，在回调内立即 `loadLocalPage('/address', ..., failed=true)` 导致主进程崩溃；已连接后再失败落 `/error` 不崩溃（S4）。根因待开发定位（疑似 Electron 31 在首次导航失败回调内重入 `loadURL` 触发），盾山未改代码。
- 未实测（保留未验证）：证书错误页真实 TLS 场景（仅单测）、quarantine + Gatekeeper 放行对话框、SmartScreen/Windows 安装、真实登录（需可达平台 + GUI 交互）、覆盖安装保留 userData、自动更新网络验证、arm64 运行（Intel 主机不可执行）。

## 1.2 PR #169（DEF-1/DEF-2 修复）复验（2026-12-21，merge `7b2e840`）

在合并后 main 干净 worktree `/tmp/xingyu-pr169`（detached `7b2e840`，与本地 `7ff6147` 仅 8 个非桌面脚本文件 mode 差异）复跑；Intel Mac（x86_64，macOS 15.7.9，Node v22.16.0），临时 `--user-data-dir`，未安装到 `/Applications`、未写真实用户目录。

- 构建：`CSC_IDENTITY_AUTO_DISCOVERY=false pnpm --filter @xingyu/desktop dist:mac` → **exit 0**；`out/preload/index.cjs` 产出（CJS：`require("electron")` + `contextBridge.exposeInMainWorld("xingyu", { openExternal })`）。
- 修复后产物（4 包）与 sha256：

| 文件 | 字节数 | sha256 |
|---|---|---|
| `xingyu-desktop-0.1.0-mac-arm64.dmg` | 95,105,718 | `8fddcc87cec7c22e5a43757f20627d8327269033f6fe0ee289d3928f3db046e1` |
| `xingyu-desktop-0.1.0-mac-arm64.zip` | 91,869,887 | `a1ea381cd4c42e6fee4337c2b3f93c8b816438fd523eac5cde9e398022273626` |
| `xingyu-desktop-0.1.0-mac-x64.dmg` | 101,125,255 | `0d3ab722cf11dfedd411d942d222dd65023c63a4f478d60d55d5c0a240bb3f50` |
| `xingyu-desktop-0.1.0-mac-x64.zip` | 97,924,901 | `8a6684432e2a85f1c7515a5ca461a9ccf1703f7019006ede899cd5976479eee0` |

- 包体校验：`check-artifact` `2 app.asar verified`（3 文件含 `out/preload/index.cjs`，`preload is CJS`，无禁用项）；x64 dmg 只读挂载后卷内 `app.asar` 校验 OK，`Info.plist` `com.xingyu.platform.desktop` / `0.1.0`；`lipo` x86_64/arm64；`codesign`/`spctl` 同前（x64 未签名、arm64 linker adhoc，均被 Gatekeeper 拒绝，属未签名包预期）；桌面单测 **50 pass / 0 fail / 0 skipped**（`pnpm --filter @xingyu/desktop test`）。
- 打包 x64 包运行冒烟（CDP 实测加载 URL / 页面文本 / 进程存活；结果原始记录存 scratch `pr169-smoke-results.json` / `pr169-repeat-results.json`）：

| 场景 | 实测（`7b2e840`） | 判定 |
|---|---|---|
| S1 首启无配置 | `xingyu-local://local/address?value=http%3A%2F%2Flocalhost%3A8080`，正文「设置平台地址…保存并连接」，无 `config.json`，不自动连接 | **PASS** |
| S2 env 200 连接 + preload | 加载 stub 页，写 `config.json`；`typeof window.xingyu === "object"`，keys `["openExternal"]`，`typeof openExternal === "function"`；`require`/`process` 仍 undefined；调用 `openExternal("javascript:void 0")` / `"file:///etc/passwd"` 均 resolve `undefined`（主进程拒绝且未拉起外部程序）；无 `Unable to load preload script` 日志 | **PASS** |
| S3 预置 `config.json` | 读取并连接已存地址，配置保留 | **PASS** |
| S4a 已连接 + 运行期 5xx | 落 `xingyu-local://local/error`，正文「无法连接平台…重试 修改地址」，存活 | **PASS** |
| S4b 已连接 + 服务下线后同源导航 | 落 `xingyu-local://local/error`，存活（3/3 复跑） | **PASS** |
| S5 首启表单提交不可达地址 | 写 `config.json`（`http://127.0.0.1:59999`），落 `xingyu-local://local/address?value=…&failed=1`，正文含「连接失败，请检查地址或网络后重试。」，存活（4/4 复跑） | **PASS（DEF-1 修复）** |
| S5b env 指向不可达地址 | 落 `address?value=http%3A%2F%2F127.0.0.1%3A59999&failed=1` + 失败提示，存活（启动 4/4 复跑） | **PASS（DEF-1 修复）** |
| S5c env 指向首连 HTTP 500 | 落 `address?value=…&failed=1`（`http://127.0.0.1:<500 port>`）+ 失败提示，存活（6/6 复跑） | **PASS（DEF-1 修复）** |
| S5d 首启表单提交 HTTP 500 | 落 `address?value=…&failed=1` + 失败提示，存活（4/4 复跑） | **PASS（DEF-1 修复）** |
| S7 自签 TLS 证书错误 | `XINGYU_PLATFORM_URL=https://127.0.0.1:<self-signed>` → 落 `xingyu-local://local/certificate-error`，正文「证书验证失败…本应用不提供忽略证书的选项。重试 修改地址」，存活 | **PASS（真实 TLS 实测）** |
| 进程稳定性 | 全套 10/10 PASS；复跑 20 场景 18 PASS + 2 个由测试未等待连接完成导致的误判（加 1.2s 等待后 3/3 PASS）；修复后 `~/Library/Logs/DiagnosticReports/` 无新增 `xingyu-desktop` 崩溃报告（最新仍为修复前 20:52 的 205257/205229/205205） | **PASS** |

- 复验结论：DEF-1（首连失败/首连 5xx 主进程 SIGSEGV）**已修复**（单飞队列 + `setImmediate` 延迟本地页导航；suspected 重入 `loadURL` 已消除）；DEF-2（preload 未加载）**已修复**（preload 输出 CJS `out/preload/index.cjs`，`sandbox: true` 保持，`window.xingyu.openExternal` 可用，`check-artifact` 已断言 preload 为 CJS）。注：仅 x64 包实跑；arm64 包静态校验通过（Intel 主机不能执行）；修复前证据保留在 §1.1 与 §2.1 供追溯。

## 2. D-3 验收清单

| ID | 检查项（对齐 deploy.md §10 / user-guide §3.5） | 判定标准 | 状态 | 证据 / 说明 |
|---|---|---|---|---|
| D3-01 | Windows 未签名 NSIS 安装包由 CI 产出 | `Desktop Package` windows job success；artifact 含 `xingyu-desktop-0.1.0-win-x64.exe`（x64） | **PASS（CI 产出）** | run `50790316168` / `50793663920` / 修复后 `50808554260` windows job 全 success；artifact `xingyu-desktop-windows-latest` 已刷新（78,345,181 B，修复前 78,343,463 B）；本地 `sha256` 未复核（见 §4） |
| D3-02 | `app.asar` 内容断言 | 仅 `out/**` + `package.json`；无源码/测试/文档/`.env`/`.map`/密钥；preload 为 CJS | **PASS（CI + 单测 + 本机复验）** | CI `verify app.asar contents` 步骤（含修复后 `50808554260` 两平台）success；本地 `artifact.test.mjs`（含 preload CJS 断言）随桌面单测 50 pass；本机 `check-artifact` 2 个 `app.asar` OK（含 `out/preload/index.cjs`） |
| D3-03 | macOS dmg/zip（arm64 + x64） | CI macos job success 且 artifact `xingyu-desktop-macos-latest` 含 dmg/zip；或本机 `dist:mac` 完整产出并通过 `check-artifact.mjs` | **PASS（CI artifact + 张良回报 + 盾山本机独立复跑）** | 修复后 CI run `50808554260` `package (macos-latest)` success，artifact `xingyu-desktop-macos-latest`（385,490,017 B，未在本地下载核对内容）；盾山 `9b7e34a` 与修复后 `7b2e840` 两次本机 `dist:mac` exit 0：4 包（`7b2e840` 尺寸/sha256 见 §1.2），`lipo` x86_64/arm64、`Info.plist`/`icon.icns`/dmg 挂载校验、`check-artifact` OK；修复前 CI 两次 cancelled（外部 runner 限制，保留记录） |
| D3-04 | 安装与放行（未签名包） | Windows：SmartScreen「更多信息→仍要运行」完成安装并启动；macOS：右键打开 / `xattr -dr com.apple.quarantine` 放行后启动 | **未验证（本机仅非安装态启动）** | Windows 无目标机；macOS 未安装到 `/Applications`、未走 quarantine/Gatekeeper 放行对话框；仅在 `/tmp` 副本与构建目录直接启动（未签名核对 `spctl` 拒绝、x64 二进制可运行见 §1.1.1）。需人工按 `user-guide.md` §3.5 在目标机执行并回报（负责人：张良 / 人工） |
| D3-05 | 首启地址页与错误页文案 | 默认预填 `http://localhost:8080` 不自动连接；启动失败回地址页提示「连接失败」；运行期 5xx 落「无法连接平台」+「重试」/「修改地址」；证书错误「证书验证失败」且不提供忽略选项 | **PASS（PR #169 修复后打包实测）** | 修复前 DEF-1 致首连失败 SIGSEGV（D3-05 曾判 FAIL，证据保留 §1.1/§2.1）；`7b2e840` 打包 x64 实测 10/10 PASS：S1 首启地址页、S4a/S4b 运行期 5xx/断连落 `xingyu-local://local/error`（「无法连接平台」+重试/修改地址）、S5/S5b/S5c/S5d 首连不可达或首连 500 回地址页「连接失败…」且不崩（复跑 18/18 稳定）、S7 自签 TLS 落「证书验证失败」且无忽略选项（真实 TLS）；详见 §1.2。另 DEF-2 preload 已修复，`window.xingyu.openExternal` 可用 |
| D3-06 | 安装说明对齐 | `deploy.md` §10（workflow 触发/矩阵/artifact 命名/本地打包/`ELECTRON_MIRROR`/数据位置/覆盖安装/不做项）与 `user-guide.md` §3.5（放行、地址、错误页、覆盖安装、不自动更新）一致 | **PASS（文档核对）** | 已逐条核对触发条件、artifact/文件命名规则、未签名放行、错误页文案、`userData` 路径 |
| D3-07 | 登录取证 / 覆盖安装保留 userData / 不自动更新 | 登录页可达、覆盖安装后地址与窗口状态保留、无更新请求 | **未验证（仅部分支撑证据）** | 真实登录未做（需可达平台 + GUI 交互；仅 stub 200 证明壳会加载平台页并写入 `config.json`，S2/S3）；覆盖安装未做（S3 仅预置 `config.json` 验证读取/保留）；不自动更新仅静态检查无 `autoUpdater`/`electron-updater` 引用，未抓包；外部链接经 `window.xingyu.openExternal` 桥可用（函数存在，非法 scheme 被拒 resolve，未实际拉起系统浏览器/邮件避免弹窗）；依赖 D3-04 目标机安装 |

## 2.1 本机实测缺陷（2026-12-21；已在 PR #169 修复并复验；以下为修复前历史记录）

### DEF-1（阻断，对应 D3-05）首次连接失败导致主进程崩溃（SIGSEGV）

- 严重级：高（用户首启填错地址 / 平台未启动 / 首连 5xx 即闪退；PRD/user-guide 要求回地址页提示「连接失败」）。
- 环境：本机构建的 `xingyu-desktop-0.1.0-mac-x64`（Intel Mac，macOS 15.7.9）；main `9b7e34a`；`apps/desktop/src/main/index.ts`（`showLoadFailure` → `showAddress(undefined, true)`）、`security.ts`（`loadLocalPage`）。
- 复现步骤（用户路径，无 env）：
  1. 启动打包后的应用（无 `config.json`）→ 显示地址页，预填 `http://localhost:8080`（正常，S1）。
  2. 将地址改为不可达地址（如 `http://127.0.0.1:59999`）点「保存并连接」。
  3. 应用主进程崩溃退出（SIGSEGV）；`config.json` 已写入该地址；再次启动读取已存地址连接失败仍崩溃。
- 等价复现（免 GUI）：`XINGYU_PLATFORM_URL=http://127.0.0.1:59999`（未监听）或指向返回 HTTP 500 的地址启动 → 主进程 SIGSEGV。直接启动二进制 5/5 复现；用 `open -n` 启动 `/tmp` 下应用副本也出现 1 次 SIGSEGV 崩溃报告（另 1 次存活，时序相关）。
- 预期：停留在地址页（或错误页），展示「连接失败，请检查地址或网络后重试。」，应用不退出。
- 实际：退出码信号 SIGSEGV；崩溃报告 `~/Library/Logs/DiagnosticReports/xingyu-desktop-2026-12-21-{204907,204954,205018,205119,205229}.ips`，栈在 Electron Framework（主进程），`KERN_INVALID_ADDRESS at 0x400 / 0x24`。
- 对比：已连接后的运行期 5xx（同源 500 页）或后续导航失败会正常落 `xingyu-local://local/error` 且主进程存活（S4）——问题集中在「首次导航失败/首连 5xx 回调内立即 `loadLocalPage`」路径。根因（是否 Electron 31 重入 `loadURL`）未定位，需开发排查修复；修复后需补打包态冒烟用例（首连不可达 + 首连 500 + 运行期 500）。
- 建议负责人：张良（桌面端）/ 后羿（如涉及主进程事件时序）。
- **修复状态（2026-12-21）**：**已修复并复验通过**（PR #169 merge `7b2e840`，commit `a542d7e`：本地页导航单飞队列 `createLocalNavQueue` + `setImmediate` 延迟/去重，证书错误与 5xx 统一走延迟导航）。`7b2e840` 打包 x64 实测 S5/S5b/S5c/S5d 全部回地址页失败提示且不崩、无新增崩溃报告（详见 §1.2）。

### DEF-2（安全基线/契约，对应 D3-05/D3-07 安全基线）打包态 preload 未加载，`window.xingyu.openExternal` 缺失

- 严重级：中（PRD D-4 明确要求 preload 仅暴露 `window.xingyu.openExternal(url)`、外链交系统打开；当前打包态桥不可用）。
- 现象：连接任意可达页（stub 200）后主进程日志报 `Unable to load preload script: .../app.asar/out/preload/index.mjs`、`SyntaxError: Cannot use import statement outside a module`；CDP 实测渲染进程 `typeof window.xingyu === "undefined"`（`window.require`/`window.process` 均 undefined，隔离与 sandbox 生效）。
- 直接原因：`webPreferences.sandbox: true` 下 Electron 31 的 preload 以 CommonJS 加载，而当前构建输出 ESM `out/preload/index.mjs`（`package.json` `"type":"module"` + electron-vite 默认 `.mjs`），且 `contextBridge` 代码只在 ESM 模块内。主进程 `ipcMain.handle('xingyu:openExternal')` 存在但渲染进程无法调用。
- 影响：平台 Web 若调用 `window.xingyu.openExternal` 将失败；主进程 `setWindowOpenHandler` 一律 deny、`will-navigate`/`will-redirect` 拦截非本域，因此当前页面内外部链接（http/https/mailto/tel）无可用打开通道（仓库检索 `apps/web-portal`、`apps/web-dev` 目前无 `window.xingyu`/`openExternal` 调用，即时业务影响有限，但安全基线验收项不满足）。
- 修复方向（供参考）：sandbox 下将 preload 输出为 CJS（如 `index.cjs` 或关闭 sandbox? 不建议——PRD 要求 sandbox:true，宜改 preload 构建格式/文件名并同步 `artifact` 断言与 `check-artifact.mjs` REQUIRED），并增加打包态断言 `typeof window.xingyu.openExternal === 'function'`。修复后需重新打包两平台并更新本清单。
- 建议负责人：张良（桌面端）。
- **修复状态（2026-12-21）**：**已修复并复验通过**（PR #169 `a542d7e`：preload 产物改 CJS `out/preload/index.cjs`，`sandbox: true` 保持，`index.ts` preload 路径同步，`check-artifact.mjs` 断言 preload 为 CJS，artifact 单测补断言）。`7b2e840` 打包 x64 实测：加载 stub 页无 preload 报错，`window.xingyu` 存在且仅 `openExternal` 函数，`require`/`process` 仍 undefined；非法 scheme 调用安全 resolve（详见 §1.2）。

## 3. 结论

- **可判通过**：Windows CI 打包产出与 asar 断言（D3-01/D3-02）、macOS CI artifact + 本机 `dist:mac` 双架构 4 包（D3-03）、首启地址页/错误页/首连失败/运行期 5xx/证书错误与 DEF-2 外链桥（D3-05，PR #169 修复后打包实测 10/10 PASS）、文档口径（D3-06）。
- **不通过**：无（修复前 DEF-1/DEF-2 已关闭并复验）。
- **未验证**：两平台真实安装/放行（D3-04）、登录/覆盖安装/不自动更新（D3-07）、arm64 运行（Intel 主机）——需目标机与可访问平台地址人工执行。
- #156 建议：打包与冒烟验证已通过，**待 D3-04/D3-07 目标机人工安装/登录验收完成后关闭**（剩余仅人工环境项）。

## 4. 待回填

- ~~张良本机 `dist:mac`~~：已回填；**盾山已于 2026-12-21 在 Intel Mac `9b7e34a` 与修复后 `7b2e840` 独立复跑 `dist:mac` 通过**（§1.1.1 / §1.2，含 sha256）。
- ~~DEF-1 / DEF-2 修复与重打包装验证~~：已回填（PR #169 `7b2e840`，§1.2；修复前证据保留 §1.1/§2.1）。
- ~~macOS CI artifact~~：PR #169 合并后 `Desktop Package` run `50808554260` macos-latest success 并产出 `xingyu-desktop-macos-latest`（385,490,017 B）；**未在本地下载（约 385 MB，本机到 GitHub 网络不稳定）**，以 CI `verify app.asar contents` 步骤通过 + 本机复跑为证据。
- Windows artifact 本地复核（`sha256sum`/`unzip -l`）：CI 步骤已断言内容与上传成功（修复后 artifact 刷新为 78,345,181 B）；盾山尝试下载 artifact zip 校验 sha256，受本机到 api.github.com 网络超时影响仅下载 18.5/78.3 MB 后中止——**sha256 未在本地复核**（以 CI 日志与 PM 核对为准，不计本地校验通过）。本机 Windows 安装/启动仍需 Windows 目标机。
- 目标机安装记录（Windows 11 / macOS 版本、SmartScreen / Gatekeeper 放行、首屏连接、真实登录、覆盖安装、不自动更新网络抓包）——负责人：张良 / 人工，需可访问的平台地址。
- 本机测试残留（修复前构建在 main `apps/desktop/release/`，修复后构建在临时 worktree `/tmp/xingyu-pr169`，均已清理/可删，gitignored）；临时脚本/临时 user-data 已清理；无残留桌面进程；修复前崩溃报告保留在用户 `~/Library/Logs/DiagnosticReports/`（未删）。
