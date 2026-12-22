# 参与贡献（CONTRIBUTING）

感谢你愿意参与 **星宇AI 开发平台**。本项目是面向中小企业的开源 AI 开发底座 + 超级门户智能体，采用 **MIT** 许可；参与即表示你同意遵守 [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)，并同意你的贡献以 MIT 许可发布。

> 状态：开发中（W1 契约冻结 / 脚手架搭建阶段）。部分脚手架与 CI 正在合入，下面的命令是目标口径（对齐 `docs/development.md` §1 / §2 / §10 与 `docs/architecture.md` §12），已落地的以仓库实际脚本为准。

## 1. 开发环境

| 项 | 要求 |
|---|---|
| Node.js | 22 |
| 包管理 | pnpm 9（`corepack enable`）；pnpm monorepo |
| 容器 | Docker + Docker Compose v2（`docker compose version` ≥ 2.20） |
| 主机 | 最低 4C / 8GB / 40GB SSD（沙箱峰值 ≈4–4.5GB，需实测）；Linux + Docker Compose v2 为参考环境 |
| 数据库 | PostgreSQL 17 + `pg_trgm`（Compose 自带，不单独安装） |
| 浏览器 | Chrome / Edge 最新两个版本；桌面 Web ≥1280px；中文 |

## 2. 本地启动与常用命令

```bash
git clone https://github.com/RainManGO/xingyu-ai-platform.git && cd xingyu-ai-platform
cp .env.example .env            # 只列变量名；按需填 LLM（本地 DeepSeek 可留空走降级）
docker compose up -d            # migrate 一次性 + 种子数据；打开 http://localhost:8080
```

```bash
pnpm install --frozen-lockfile
pnpm -r lint | typecheck | test | build   # 覆盖两应用与共享包（含 apps/desktop 占位）
pnpm gen:types                            # 生成 packages/api-types/openapi.d.ts
pnpm demo:reset                           # 重置 demo 数据（= docker compose run --rm api node dist/scripts/demo-reset.js）
scripts/quickstart.sh                     # 检查 Docker / 内存 / 磁盘 / 端口
scripts/offline-images.sh save|load       # 模板镜像离线导入导出
```

- 环境变量完整表见 `docs/development.md` §2；**绝不提交 `.env` 与任何密钥**（CI 有 gitleaks 扫描）。
- 模型 API 由使用者自配（BYO key），`LLM_API_KEY` 仅 `api` / `worker` 持有；`GATEWAY_HMAC_SECRET` 由 deploy-runner 按应用派生注入，不写在平台 `.env`。

## 3. 分支与提交规范

- **分支**：从 `main` 切出短期分支，合入走 PR；建议命名 `feat/<主题>`、`fix/<主题>`、`docs/<主题>`、`chore/<主题>`。
- **DCO**：每个 commit 必须带 `Signed-off-by: 姓名 <邮箱>`——用 `git commit -s` 生成；CI `dco` job 校验。不要求 CLA。
- **提交信息**：一句说清改了什么、为什么（建议 Conventional Commits 风格，如 `feat(api): ...`、`fix(web-portal): ...`）；一个 commit 只做一件事。
- **评审**：1–2 名 maintainer 通过后合入；评审只讨论分歧点，结论写进 PR。
- 不要提交生成物（`dist/`、`node_modules/`、构建缓存）与密钥、token、真实用户数据。

## 4. PR 检查（CI 必须全绿）

`.github/workflows/ci.yml`（公开仓库 GitHub Actions）在 push `main` / PR / `workflow_dispatch` 触发：

| Job | 检查内容 |
|---|---|
| `dco` | 每个 commit 含 `Signed-off-by`（`git commit -s`） |
| `secrets` | `gitleaks` 全量密钥扫描 |
| `licenses` | 依赖许可证白名单：MIT / Apache-2.0 / BSD-2 / BSD-3 / ISC / 0BSD / Unlicense 等；**拒绝 GPL / AGPL 进入运行依赖** |
| `quality` | `pnpm -r lint/typecheck/test/build`；`prisma validate`；`pnpm gen:types` 无 diff；RLS 断言以 `xingyu_app` 角色跑；前端 vitest + Playwright 关键 e2e |
| `desktop-package` | 仅 `workflow_dispatch` + tag `desktop-v*`；`macos-latest` / `windows-latest`；未签名内部测试包 |

PR 请按 `.github/PULL_REQUEST_TEMPLATE.md` 填写：改了什么、为什么、怎么验证、影响面、是否更新文档 / CHANGELOG。**涉及安全漏洞的改动不要在公开 PR 描述细节**，先走 [`SECURITY.md`](SECURITY.md) 的私密渠道。

## 5. 必须遵守的代码约束（摘要）

详细规范见 [`docs/dev-standard.md`](docs/dev-standard.md)。

- **目录边界**：跨模块只允许通过导出的 service 接口调用，禁止直接引用对方 repository / Prisma model。
- **平台零业务硬编码**：平台模块（`apps/api`、`apps/worker`、两个 runner、`packages/generator-core`、`packages/app-sdk`、`packages/ui`、`packages/api-types`）**不得硬编码 `trip.request` / 出差申请逻辑**（权限码判断、状态值、表名、路由、文案、字段）。出差申请代码只允许存在于：`templates/app-base` 生成物、示例应用种子 / `examples/`、demo 数据、测试用例。新增第二个业务模块必须零改平台代码。
- **错误格式**：统一 RFC 7807（`application/problem+json`），22 个错误码见 `docs/architecture/contracts/errors.md`（C7 §2）；不泄露堆栈 / SQL / 内部路径 / 外部模型原始返回。
- **数据库迁移**：只许加法 + DDL 白名单（`CREATE TABLE [IF NOT EXISTS]`、`CREATE INDEX [IF NOT EXISTS]`（禁 `CONCURRENTLY`）、`ALTER TABLE ... ADD COLUMN`、`ENABLE/FORCE RLS`、`CREATE POLICY`、`GRANT`（仅本应用角色）、`COMMENT ON`）；DML / DROP / 外键 / FUNCTION / TRIGGER / VIEW 等一律拒绝。
- **权限**：25 个权限码 + 5 个角色种子（C3 §3；C3-2026-12-22-01 增 `platform.model.manage`，仅 `platform_admin`）；业务权限判定只用通用规则（非 `dev.*` / `app.*` / `platform.*` 前缀），不写死示例权限码。
- **前端**：React 默认转义，禁 `dangerouslySetInnerHTML`；`PageRenderer` 只消费线框 DSL；CSP 基线由 Caddy 单点下发。
- **依赖**：P1 不允许生成代码临时加新依赖；模板依赖预烧进镜像；新增运行依赖须过许可证白名单。

## 6. 模块规约与能力接入贡献

- **能力接入**（新增 page / tool 能力）：见 [`docs/capability-guide.md`](docs/capability-guide.md)——`xingyu.app.json`、`capability-manifest.json`、`@xingyu/app-sdk` 与内部 tool 协议、7 个示例能力。
- **模块规约（ModuleSpec）**：字段 / 状态机 / 权限 / 页面 / 能力由规约注入，生成器 `packages/generator-core` 与 `templates/app-base` 统一消费；契约见 `docs/architecture/contracts/`（C1–C8 + wireframe-dsl）。
- **新增模板 / 示例业务**：放到 `templates/` 或 `examples/`，不得改动平台模块为某个业务开特例；配套关键用例（`tests/critical/`：权限 / 安全 / 并发 / 幂等）与文档。
- **测试**：单测 / 集成 / 关键 API 用例 / 沙箱端到端 / golden set 分层见 `docs/development.md` §9.1；关键 API 用例 100% 通过是门禁。

## 7. 文档与变更记录

- 改行为或对外接口时，同步更新对应文档（`docs/`）与 [`CHANGELOG.md`](CHANGELOG.md)（Keep a Changelog 风格，`Unreleased` 起）。
- 文档基线：`docs/prd.md` v1.3（唯一需求基线）、`docs/architecture.md` v1.0-draft.5、`docs/development.md`。三份主文档的修订由 maintainer 汇总落库，PR 里请写清建议与依据。
- 文档互相对不上时，以已冻结的契约为准，并在 PR 里指出冲突点。

## 8. 报漏洞 / 行为问题

- 漏洞：**不要开公开 Issue**，按 [`SECURITY.md`](SECURITY.md) 私密报告。
- 行为准则问题：见 [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) 的举报渠道。
