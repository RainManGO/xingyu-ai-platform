# CI 负向门禁用例清单（GPL / 假密钥 / 缺 DCO）

- 作者：盾山；日期：2026-12-21；状态：**未执行（清单 + 可复现步骤草稿，交 W2 后续 / W3 验收执行）**；落库：`docs/qa/ci-negative-gates.md`
- 目的：W2 只验证了 `.github/workflows/ci.yml` 正向通过（run `50764753264` 全绿）；本清单定义「故意注入违规内容 → 对应 job 必须失败」的负向门禁，防止门禁空转。
- 铁律：负向用例只在**临时分支 + Draft PR**（或本地临时目录/副本）执行，**不合并、不推 main**；执行后关闭 Draft PR 并删分支。
- 依据：`.github/workflows/ci.yml`（jobs：`dco` / `secrets` / `licenses` / `quality` / `desktop-package`）。

## 0. 执行方式

- **本地可模拟**（不推远端）：DCO 逻辑（shell grep 同一正则）、license-checker 命令、`git` 临时仓库。
- **必须 Draft PR**（远端 GitHub Actions）：gitleaks-action 与 PR 触发类 job；`dco` job 仅在 `pull_request` 事件运行（push main 显式 SKIPED，不是通过）。
- 每个用例记录：PR/commit、job 名称、失败日志关键行、结论（PASS=按预期拦截 / FAIL=放行=门禁缺口）。

## 1. 用例清单

| ID | 门禁 | 注入内容 | 预期结果（必须失败） | 执行方式 | 状态 |
|---|---|---|---|---|---|
| NG-01 | License allowlist（GPL 依赖） | 在任一 workspace `package.json` 的 `dependencies` 加入 GPL-3.0-only 包并更新 `pnpm-lock.yaml` | `licenses` job FAILURE；日志出现 `gpl-probe` 与 `GPL-3.0-only` 不在 allowlist | Draft PR | **未执行** |
| NG-02 | License allowlist（非白名单宽松许可） | 同上但 license 为 `WTFPL`（如 `left-pad`） | `licenses` job FAILURE；提示许可不在 `--onlyAllow` 集合 | Draft PR | **未执行** |
| NG-03 | gitleaks（假密钥：AWS Access Key） | 新增文件写入 `aws_access_key_id = "AKIA` + 16 位大写字母数字（示意图，执行时用随机串拼出，勿把真实密钥入库） | `secrets`（gitleaks）job FAILURE，命中 `aws-access-token` 规则 | Draft PR | **未执行** |
| NG-04 | gitleaks（假密钥：GitHub PAT / 私钥） | 新增文件写入 `ghp_` + 36 位随机串（或 `-----BEGIN PRIVATE KEY-----` 块） | `secrets` job FAILURE，命中 `github-pat` / `private-key` 规则 | Draft PR | **未执行** |
| NG-05 | DCO sign-off（单提交缺签） | 临时分支 1 个 commit，`git commit -m 'test: unsigned'`（不带 `-s`） | `dco` job FAILURE；日志 `::error::commit <sha> is missing Signed-off-by` | Draft PR；本地逻辑已验证 | **未执行（PR 段）** |
| NG-06 | DCO sign-off（多提交部分缺签） | 2 个 commit：第 1 个带 `-s`，第 2 个不带 | `dco` job FAILURE 且只报第 2 个 sha | Draft PR | **未执行** |
| NG-07 | 门禁正向对照 | 无违规的 Draft PR（正常 `-s` commit、白名单依赖、无密钥） | 5 个 job 全 SUCCESS（`desktop-package`/`quality`/`licenses`/`secrets`/`dco`） | Draft PR（即现有 PR 流程） | 已由 PR #164 间接验证（正向），负向对照 **未单独执行** |

## 2. 前置准备（NG-01/02 本地 GPL 夹具，不依赖外网）

```
mkdir -p vendor/gpl-probe && cat > vendor/gpl-probe/package.json <<'JSON'
{ "name": "gpl-probe", "version": "1.0.0", "license": "GPL-3.0-only", "main": "index.js" }
JSON
echo "module.exports = 1;" > vendor/gpl-probe/index.js
(cd vendor/gpl-probe && npm pack)   # 生成 gpl-probe-1.0.0.tgz
# 在临时分支把 "gpl-probe": "file:./vendor/gpl-probe-1.0.0.tgz" 加入任一 workspace dependencies
# pnpm install 更新 lockfile 后提交（pnpm-lock.yaml 须随提交，CI 用 --frozen-lockfile）
```

本地可先自检（需联网下载 license-checker；与 CI 同一命令）：

```
pnpm dlx license-checker-rseidelsohn --production \
  --onlyAllow "MIT;Apache-2.0;BSD-2-Clause;BSD-3-Clause;ISC;0BSD;BlueOak-1.0.0;CC0-1.0;Unlicense;Python-2.0;Apache-2.0 WITH LLVM-exception" \
  --excludePackages "xingyu-ai-platform@0.0.0"
```

> 预期本地非 0 退出并在输出中含 `gpl-probe@1.0.0` / `GPL-3.0-only`。未实际运行时不得记为通过。

## 3. DCO 本地模拟（已执行验证逻辑）

与 `ci.yml` `dco` job 完全相同的判定正则，在 `/tmp` 临时 git 仓库执行：

```
# 1) 无 -s 提交
git commit -m "test: unsigned"
SHA=$(git rev-parse HEAD)
git log -1 --format=%B "$SHA" | grep -qE '^Signed-off-by: .+ <.+>$'   # 返回 1 → job 会 FAIL（已验证）
# 2) 带 -s 提交
git commit -sm "test: signed"
git log -1 --format=%B "$(git rev-parse HEAD)" | grep -qE '^Signed-off-by: .+ <.+>$'  # 返回 0 → 通过（已验证）
```

注意：
- `dco` job `if: github.event_name == 'pull_request'`，**push main 时 SKIPPED**（W1 run `50746564836` 即如此）；因此 NG-05/06 必须用 Draft PR 验证。
- 合并方式若使用 squash，以 PR 内每个 commit 逐一检查（`git rev-list BASE..HEAD`），squash 后的提交不是判定对象。

## 4. gitleaks 注入细节（NG-03/04）

- 仓库当前无 `.gitleaks.toml`（使用 gitleaks-action 默认规则集）；`{{SECRET_...}}` / `{{PASSWORD_...}}` 模板占位符在 main 已通过（run `50764753264` `secrets` SUCCESS），说明这些占位符未命中默认规则——**不要**把占位符改名成接近真实密钥格式的样式。
- Draft PR 中新增文件示例（临时，不合并）：

```bash
# 在 Draft PR 的临时分支生成注入文件（随机串，勿手写真实密钥格式以外的固定样例）；
# 下面用占位拼接说明格式：AWS=AKIA+16 位 [0-9A-Z]；GitHub=ghp_+36 位 [A-Za-z0-9]
mkdir -p scripts/__negative_gitleaks__
{
  printf 'AWS_ACCESS_KEY_ID=AKIA%s\n' "$(LC_ALL=C tr -dc 'A-Z0-9' </dev/urandom | head -c 16)"
  printf 'GITHUB_TOKEN=ghp_%s\n' "$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 36)"
} > scripts/__negative_gitleaks__/probe.env
```

- 若 GitHub 推送端（push protection / secret scanning）先拦截推送，记录为「被上游拦截，gitleaks 未验证」，改在本地安装 gitleaks 用 `gitleaks detect --no-git --source .` 验证规则命中；不得把推送被拦当作 gitleaks 门禁通过。

## 5. 已知门禁缺口（记录在案，不阻塞本清单）

1. **License allowlist 只查 production 依赖**：`license-checker-rseidelsohn --production` 跳过 `devDependencies`；GPL 放进 devDependencies 不会被拦截（NG-01 仅覆盖 dependencies）。是否收紧由 PM/架构裁定。
2. **License 白名单含 `Python-2.0` / `CC0-1.0` 等**：以 ci.yml 当前列表为准，本清单不评审列表合理性。
3. **gitleaks 扫描范围**：`fetch-depth: 0` 全历史；若误报，需要 `.gitleaks.toml` allowlist（当前无）。
4. **DCO 不覆盖 push main**：直接推 main 的提交不经 DCO（分支保护若要求 PR 可缓解）。
5. 原始检出模式：gitleaks 默认规则随 action 版本更新，NG-03/04 的假密钥模式如因规则版本变化不再命中，需按 job 日志调整注入样例并记录。

## 6. 执行记录（待填）

| ID | 执行日期 | PR/commit | job | 结果（PASS/FAIL） | 日志关键行 |
|---|---|---|---|---|---|
| NG-01..NG-07 | — | — | — | 未执行 | — |
