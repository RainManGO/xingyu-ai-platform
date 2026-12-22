# 安全策略（SECURITY）

星宇AI 开发平台把安全作为不可妥协项（越权 = 0、错误执行 = 0、生成代码越界 = 0、三条确认护栏 0 违反、审计完整率 100%）。如果你发现安全问题，请按下面的私密渠道报告，**不要公开提 Issue**。

## 报告漏洞

- **渠道（首选）**：GitHub 私密漏洞报告——仓库页 **Security → Report a vulnerability**（`RainManGO/xingyu-ai-platform`）。请在私密报告里写清：影响版本 / commit、复现步骤、影响面、可能的修复建议（如有）。
- **不要**在公开 Issue、PR、讨论区或社交媒体披露漏洞细节。
- 请提供最小复现；如涉及密钥，**不要**把真实密钥贴进报告（用占位符）。发现仓库里误提交了密钥时请同样私密报告。

### 响应时限（P1 初版目标值）

| 阶段 | 时限 |
|---|---|
| 确认收到报告 | 3 个工作日内 |
| 初步评估（是否成立、严重级别、修复计划） | 7 个工作日内 |
| 修复 | 按严重级别：最高级别漏洞优先修复，修复后经私密渠道通知报告者 |
| 公开披露 | 修复发布后与报告者协商（默认协调披露窗口 90 天，可另行约定） |

## 支持版本

| 版本 | 是否接收安全修复 |
|---|---|
| `main`（当前开发主线，P1 尚未发布正式版本） | ✅ 是（仅最新 `main`） |
| 已发布 tag / 历史 commit | ❌ 否（P1 未发布正式版；后续随版本更新本表） |

P1 只做内部自测与开源发布准备，无公开发布版本；所有安全修复进 `main`，并在 [`CHANGELOG.md`](CHANGELOG.md) 的 Security 分类中记录（不含漏洞利用细节）。

## 范围

**在范围内（示例）**

- 平台本体：`apps/api`（认证 / 会话 / CSRF / RBAC / 网关 `/app/:appKey/*` / 内部 tool 调用）、反向代理与路由（Caddy）、`worker`、`deploy-runner`、`sandbox-runner`；
- 数据隔离：PostgreSQL RLS 上下文 GUC、跨租户 / 跨部门 / 跨应用越权、每应用 schema `app_<key>` 与角色 `xingyu_app_<key>`；
- 网关边界：`X-Xingyu-*` 伪造头剥离、每应用派生 HMAC 验签（`appSecret = HMAC_SHA256(GATEWAY_MASTER_SECRET, "xingyu-gateway-v1:" + appKey)`）、`/app/:appKey/internal/*` 外网不可达；
- 生成与部署边界：`artifact-validator`、迁移 DDL 白名单 / 黑名单、沙箱隔离与清理、确认单（5 分钟一次性、`params_hash` 绑定）与三条护栏绕过；
- 门户 / 智能体：无权限能力不泄露、写操作必须确认、提示注入导致越权或错误执行；
- 前端与桌面壳：CSP、XSS、Electron 安全基线 D-4（`contextIsolation`、`sandbox`、禁 `nodeIntegration`、导航 origin 白名单、本地页 CSP 等）；
- 密钥与隐私：密钥不入库 / 不进日志 / 不进前端包、审计与分析数据脱敏（不落原文）、文件下载鉴权与防路径穿越。

**已知接受的风险 / 不在范围（P1，见 `docs/architecture.md` §10 / §14）**

- `sandbox-runner` 与 `deploy-runner` 挂载 `/var/run/docker.sock`（≈ 主机 root）——P1 已接受风险（D4）；沙箱与生产应用容器本身不挂 docker.sock、不注入平台密钥；
- Docker 共享内核不是硬安全边界（更强隔离如 gVisor / 微虚机不在 P1）；
- 单机部署是 P1 已接受单点（多节点高可用不在 P1）；应用间共享 `xingyu-apps` 内部网络（隔离靠每应用派生密钥 + 每应用 DB 角色；per-app 网络隔离为 W2 可选加固）；
- Electron 桌面端 P1 为未签名 / 未公证的内部测试包，不做自动更新；
- 依赖漏洞只做 Trivy 报告不阻断 P1（`workflow_dispatch` / 镜像构建阶段）；
- 第三方 LLM 端点本身的安全与合规由使用者自配（BYO key）；对话原文仅发送至你配置的 LLM 端点。

## 安全设计要点（给报告者参考）

- 认证：本地账号（argon2id）+ 服务端 Cookie 会话（`xingyu_session`：HttpOnly / Secure / SameSite=Lax / Path=/）；写方法校验 `X-CSRF-Token`，失败 403 `csrf_failed`。
- 授权：25 权限码 / 5 角色种子（含 `platform.model.manage` 仅 `platform_admin`）；每请求从 DB 加载权限（即查即用）；RBAC + 数据范围 + PostgreSQL RLS（`ENABLE + FORCE`，事务内 `set_config('app.tenant_id', ..., true)`，无上下文拒绝）；跨租户 / 跨部门资源按 404 语义返回。
- 网关：先剥离客户端传入的 `X-Xingyu-*`、`Cookie`、`Authorization` 再签名转发；`X-Xingyu-Timestamp` ±60s；应用只接受有效签名请求（`/healthz` 除外）。
- 生成代码：F20 基于基座模板 + 规约生成（零 LLM）；`artifact-validator` 校验路径 / 大小 / 依赖 / 禁 `eval` / `child_process`；先过 G3 人工 review 才进沙箱；沙箱 `--internal` 无外网、不映射端口、非 root、只读根 + tmpfs、`--cap-drop=ALL`、`no-new-privileges`、pids 限额、无秘密挂载、不挂 docker.sock，fail closed，跑完 `docker rm -f`。
- 密钥：只经环境变量注入（`.env` 不提交，`.env.example` 只列变量名，gitleaks 扫描）；`GATEWAY_MASTER_SECRET` 仅 `api` 持有，逐应用派生 `appSecret` 注入应用容器；`LLM_API_KEY` 仅 `api` / `worker` 持有，不进沙箱与应用容器。
- 审计：`audit_events` append-only；审计参数脱敏；关键动作绑定 `actor_role` 与 artifact 版本 + `content_hash`。

## 安全研究员须知

- 请仅在你拥有或获授权的环境中测试；不要对生产实例、他人数据或公共基础设施做拒绝服务、批量扫描或社会工程。
- 遵守「不伤害用户数据、不破坏服务」原则；发现数据泄露迹象请立即停止并在报告中说明。
- 按本策略私密报告并给我们合理的修复时间；修复发布后经协商的公开披露我们会致谢（如你愿意）。
