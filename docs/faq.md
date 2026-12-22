# 常见问题（FAQ）

> 状态：**W1 初版**（2026-12-21，开源交付文档 OS7）。当前仓库处于开发中（W1 契约冻结 / 脚手架搭建阶段），**还没有可运行版本**；涉及运行效果、性能数字的条目以 W3–W6 实测为准。口径依据 `docs/prd.md` v1.3、`docs/architecture.md` v1.0-draft.5、`docs/development.md` 最终稿。

## 产品定位

**Q：星宇AI 开发平台是什么？**
面向中小企业的开源 AI 开发底座 + 超级门户智能体：在平台上按标准快速开发业务应用，一键部署；发布后由智能体用自然语言精准定位功能，写操作经确认后执行。一句话：**平台本体**（AI 开发底座、生成器、网关、能力注册表、门户智能体、部署与沙箱、权限与审计）是产品主体。

**Q：那「出差申请单」是产品重点吗？**
不是。出差申请单只是 P1 的**验收示例 / 测试夹具**，用来整体验收平台：生成 → 测试 → 部署 → 门户匹配 → 确认执行。平台代码不为它写任何特例（零业务硬编码）；新增第二个业务模块要求**零改平台**即可走通，这是 P1 之后的通用性验收方向。

**Q：现在能用吗？**
还不能。仓库目前处于 W1 脚手架阶段：文档基线（`docs/`）、品牌资源（`assets/brand/`）、`.env.example` 与目录骨架已落库，应用代码、Compose 与脚本在 W1–W6 陆续合入。首个可运行版本目标为 P1 W6（6 周最小闭环），路线图见 [README](../README.md#路线图)。

## 使用与部署

**Q：部署需要什么机器？**
最低 4C / 8GB / 40GB SSD 的 Linux 主机 + Docker + Docker Compose v2（≥2.20）。沙箱测试并发 = 1，峰值估算约 4–4.5GB 内存（需实测）。默认入口 `http://localhost:8080`，HTTPS 可选。详见 [`deploy.md`](deploy.md)。

**Q：一定要有 LLM 吗？**
不一定，模型是 **BYO key**（OpenAI 兼容端点，`LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY`）。`LLM_API_KEY` 留空时门户走降级：别名 / 词法匹配 / 菜单兜底；F20 代码生成**零 LLM**（模板 + 规约确定性生成）。本地 DeepSeek 等自部署模型的 GPU 主机单独核算，不占平台主机。

**Q：支持哪些模型？**
任何 OpenAI 兼容的 Chat Completions 端点；具体推荐模型与超时参数（`LLM_TIMEOUT_MS`）以发布时配置说明为准（尚未实测调优）。

**Q：一条命令能起来吗？**
目标形态是 3 步：`git clone` → `cp .env.example .env` → `docker compose up -d`，≤10 分钟（OS2 验收）；`scripts/quickstart.sh` 做环境检查，`pnpm demo:reset` 重置演示数据。`.env.example` 已落库（只列变量名）；`docker/`、`scripts/` 骨架已建，`docker-compose.yml` 与脚本在 W1–W2 补全。

**Q：启动后登录不上 / 打不开？**
先看 `docker compose ps`、`curl http://localhost:8080/healthz` 与 `/readyz`、`docker compose logs migrate`；端口占用与内存用 `scripts/quickstart.sh` 检查。完整排查表见 [`deploy.md`](deploy.md) §12。写操作 403 `csrf_failed` 多半是 Cookie / `X-CSRF-Token` 不同源，跨机测试请走 HTTPS（`Secure` Cookie 在非 localhost HTTP 下不生效）。

**Q：演示数据怎么重置？**
`docker compose run --rm api node dist/scripts/demo-reset.js`（或 `pnpm demo:reset`）：清业务与开发链表、重建种子、重新登记已部署的示例应用。

## 能力、权限与安全

**Q：什么是「能力」？怎么接入？**
能力是业务应用暴露给门户的 `page` 或 `tool`：发布后自动注册到能力注册表，门户按 `permissionCode` 做权限先于召回，写操作经 5 分钟一次性确认单确认。清单字段、网关签名、`@xingyu/app-sdk`、内部 tool 协议见 [`capability-guide.md`](capability-guide.md)。

**Q：权限体系是什么样？**
25 个权限码 + 5 个角色种子（可编辑）：业务权限 5（示例 `trip.request.*`）、开发链路 `dev.*` 12、应用 `app.*` 3、平台 `platform.*` 5（2026-12-22 增 `platform.model.manage`，仅 `platform_admin`）。权限每请求从 DB 加载（撤权立即生效）；数据隔离靠 RBAC + 数据范围 + PostgreSQL RLS（`ENABLE + FORCE`，每事务设租户上下文，无上下文拒绝）；跨租户 / 跨部门按 404 语义。**业务权限通用判定**：非 `dev.*` / `app.*` / `platform.*` 前缀即业务权限，不写死示例权限码。

**Q：智能体会不会越权或误执行？**
三条硬护栏：G1 规约确认 / G2 方案确认 / G3 代码 review / G4 测试报告确认由服务端强制（绕过返回 409 并记审计）；写操作必须确认单（5 分钟、一次性、绑定用户 + 动作 + 参数 hash，成功即核销、失败不核销可重试、平台不自动重试）；生成代码受 `artifact-validator` 与迁移 DDL 白名单约束，先进沙箱（`--internal` 无外网、非 root、只读根、`--cap-drop=ALL`、`no-new-privileges`、无密钥、不挂 docker.sock），fail closed。P1 验收口径：越权 = 0、错误执行 = 0、生成代码越界 = 0、护栏违反 = 0、审计完整率 100%。

**Q：生成的代码可靠吗？**
F20 不给 LLM 自由写代码：由基座模板 + ModuleSpec 规约确定性生成（零 LLM），生成物经 `artifact-validator`（路径 / 扩展名 / 单文件 ≤512KB / 总 ≤5MB / ≤200 文件 / 禁 `child_process` / `eval` / `new Function` / 权限 ⊆ 规约）校验；关键用例（权限 / 安全 / 并发 / 幂等）固定维护、不由 AI 生成；测试在一次性沙箱里跑，`report.json` 判定 fail closed；部署失败旧版继续服务。

**Q：数据隐私怎么保证？**
对话原文只发送至你配置的 LLM 端点；门户输入原文 / 事由原文不落分析表（只存哈希 / 长度）；`dev_messages` 脱敏、保留期 `DEV_MESSAGE_RETENTION_DAYS` 可配；审计 append-only 且参数脱敏；密钥只经环境变量注入，不入库 / 不进日志 / 不进前端包。

**Q：可以用在多个业务应用上吗？**
P1 只做出差申请单这一个示例应用，但架构按多应用设计：每应用独立 schema `app_<key>` + 独立 DB 角色 `xingyu_app_<key>` + 派生网关密钥；能力 `key` 租户内全局唯一、不与 appKey 绑定。第二个业务模块零改平台走通是 P1.5 / P2 的验收方向。

## 客户端与平台范围

**Q：支持哪些浏览器？**
桌面 Web：Chrome / Edge 最新两个大版本，分辨率 ≥1280，界面中文。两个 Web 端（开发端 `/dev/*`、运行端 `/portal/*`）同源不同路径。

**Q：有桌面客户端吗？**
有 Electron 壳（`apps/desktop`，P1 为**内部测试包**）：macOS（arm64 / x64）dmg / zip、Windows（x64）NSIS，未签名 / 未公证、无自动更新、不做 Linux 包与深链；不进 Compose、不改后端，只加载平台根 URL。获取方式见 [`deploy.md`](deploy.md) §10。

**Q：P1 不做什么？**
多节点 / 高可用 / K8s、对象存储实现（只留接口，P1 本地磁盘）、跨部门兼职、K8s 式弹性伸缩、移动端、对外分发签名桌面包、多模型路由、非 OpenAI 兼容的私有协议、自动更新等均不在 P1；清单见 PRD 与 README 路线图。

**Q：开源协议是什么？**
[MIT](../LICENSE)。第三方依赖许可证走白名单（MIT / Apache-2.0 / BSD / ISC 等），拒绝 GPL / AGPL 进入运行依赖。

## 参与与反馈

**Q：怎么贡献？**
见 [`CONTRIBUTING.md`](../CONTRIBUTING.md)：DCO 签名提交（`git commit -s`）、1–2 名 maintainer review、CI 全绿（lint / typecheck / test / build + 许可证扫描 + `gitleaks`）；行为准则见 [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md)。

**Q：发现安全漏洞怎么报？**
不要公开提 Issue；用 GitHub 私密漏洞报告（Security → Report a vulnerability），响应时限与范围见 [`SECURITY.md`](../SECURITY.md)。

**Q：文档在哪？**
[`README.md`](../README.md) 有文档地图；需求基线 `docs/prd.md`、架构 `docs/architecture.md`、开发详解 `docs/development.md`、契约 `docs/architecture/contracts/`（W1 冻结）。

## 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-12-21 | W1 初版 | 首版 FAQ（OS7）；随代码落库与实测同步更新 |
