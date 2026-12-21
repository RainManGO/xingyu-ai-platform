# D-3 桌面端两平台打包与安装验收（Issue #156）

- 作者：盾山；日期：2026-12-21；状态：**打包部分验证通过（Windows CI 产物已产出并校验；macOS 本机 `dist:mac` 双架构 4 包通过 — 张良回报；CI macos-latest 两次无 runner 保留记录）；两平台真实安装未执行——待 W4/人工复验**；落库：`docs/qa/w3-desktop-acceptance.md`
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
- 本机 `dist:mac`（张良在 macOS 主机实跑回报，盾山未独立复跑）：`CSC_IDENTITY_AUTO_DISCOVERY=false pnpm --filter @xingyu/desktop dist:mac`（`--mac --arm64 --x64`）**exit 0**（164s）；产物 `xingyu-desktop-0.1.0-mac-arm64.dmg` 95,105,364 B、`xingyu-desktop-0.1.0-mac-arm64.zip` 91,869,486 B、`xingyu-desktop-0.1.0-mac-x64.dmg` 101,125,049 B、`xingyu-desktop-0.1.0-mac-x64.zip` 97,924,500 B（命名符合 `electron-builder.yml` `artifactName` 与 `deploy.md` §10；PM 原文写作 -arm64/-mac-x64）；`lipo` 架构 x86_64/arm64、`icon.icns` 就位；`check-artifact.mjs` 对 2 个 `app.asar` 均 OK。`.gitignore` 已由 PM 补 `apps/desktop/release/`。
- 单测：`apps/desktop` 40 pass / 0 skipped（含 `artifact.test.mjs` 6 条，本地 PR #167 合并后 `acc4126` 实跑）；CI desktop-package 的 `pnpm --filter @xingyu/desktop test` 两次均 success。

## 2. D-3 验收清单

| ID | 检查项（对齐 deploy.md §10 / user-guide §3.5） | 判定标准 | 状态 | 证据 / 说明 |
|---|---|---|---|---|
| D3-01 | Windows 未签名 NSIS 安装包由 CI 产出 | `Desktop Package` windows job success；artifact 含 `xingyu-desktop-0.1.0-win-x64.exe`（x64） | **PASS（CI 产出）** | run `50790316168` / `50793663920` windows job 全 success；artifact `xingyu-desktop-windows-latest`，文件 78,343,463 bytes |
| D3-02 | `app.asar` 内容断言 | 仅 `out/**` + `package.json`；无源码/测试/文档/`.env`/`.map`/密钥 | **PASS（CI + 单测）** | 两次 workflow `verify app.asar contents` success；本地 `artifact.test.mjs` 6 条通过 |
| D3-03 | macOS dmg/zip（arm64 + x64） | CI macos job success 且 artifact `xingyu-desktop-macos-latest` 含 dmg/zip；或本机 `dist:mac` 完整产出并通过 `check-artifact.mjs` | **PASS（本机 dist:mac；张良回报，盾山未独立复跑）** | 张良本机 `dist:mac` exit 0（164s）：arm64 dmg 95,105,364 B / arm64 zip 91,869,486 B / x64 dmg 101,125,049 B / x64 zip 97,924,500 B，`lipo` x86_64/arm64，`check-artifact` 2 个 `app.asar` OK；CI macos-latest 两次 cancelled 且 `runner_name` 空（外部 runner 限制，保留记录，不改变本机结论） |
| D3-04 | 安装与放行（未签名包） | Windows：SmartScreen「更多信息→仍要运行」完成安装并启动；macOS：右键打开 / `xattr -dr com.apple.quarantine` 放行后启动 | **未验证** | 本草无 Windows / 干净 macOS 目标机；需人工按 `user-guide.md` §3.5 在目标机执行并回报 |
| D3-05 | 首启地址页与错误页文案 | 默认预填 `http://localhost:8080` 不自动连接；启动失败回地址页提示「连接失败」；运行期 5xx 落「无法连接平台」+「重试」/「修改地址」；证书错误「证书验证失败」且不提供忽略选项 | **PASS（代码/单测）** | `apps/desktop/src/main/pages.mjs` 文案与 `user-guide.md` §3.5 / `deploy.md` §10 一致；桌面单测 40 通过（含 pages 8） |
| D3-06 | 安装说明对齐 | `deploy.md` §10（workflow 触发/矩阵/artifact 命名/本地打包/`ELECTRON_MIRROR`/数据位置/覆盖安装/不做项）与 `user-guide.md` §3.5（放行、地址、错误页、覆盖安装、不自动更新）一致 | **PASS（文档核对）** | 已逐条核对触发条件、artifact/文件命名规则、未签名放行、错误页文案、`userData` 路径 |
| D3-07 | 登录取证 / 覆盖安装保留 userData / 不自动更新 | 登录页可达、覆盖安装后地址与窗口状态保留、无更新请求 | **未验证** | 依赖 D3-04 目标机安装；桌面单测仅覆盖状态与页面逻辑，非真实安装 |

## 3. 结论

- **可判通过**：Windows CI 打包产出（D3-01/D3-02）、macOS 本机 `dist:mac` 双架构 4 包（D3-03，张良回报，盾山未独立复跑）、页面文案与文档口径（D3-05/D3-06）。
- **不能判通过**：两平台真实安装/放行/登录/覆盖安装（D3-04/D3-07）；macOS CI artifact（外部 runner 限制，已由本机 dist:mac 替代证据）。
- #156 建议：两平台打包产物已齐，待至少一台 Windows / 一台 macOS 真实安装回报后关闭（或按 PM 裁定标部分完成）。

## 4. 待回填

- ~~张良本机 `dist:mac`~~：已回填（2026-12-21 PM 转来：exit 0 / 164s，双架构 4 包 + `check-artifact` 2 个 `app.asar` OK，见 §1 与 D3-03）；后续 CI macos-latest 有 runner 时再补 CI artifact 证据。
- Windows artifact 本地复核（`sha256sum`/`unzip -l`）：CI 步骤已断言内容与上传成功；盾山尝试下载 artifact zip 校验 sha256，受本机到 api.github.com 网络超时影响仅下载 18.5/78.3 MB 后中止——**sha256 未在本地复核**（以 CI 日志与 PM 核对为准，不计本地校验通过）。
- 目标机安装记录（Windows 11 / macOS 版本、SmartScreen / Gatekeeper 放行、首屏连接、登录、覆盖安装）。
