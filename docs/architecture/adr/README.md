# 架构决策记录（ADR）索引

> 正文落 `docs/architecture/adr/`；编号与架构 §13.2 一致。模板：背景与约束 → 决策 → 备选方案对比 → 代价与风险 → 落地与验收 → 复审条件。

| # | 标题 | 状态 | 正文 |
|---|---|---|---|
| ADR-01 | 平台本体模块化单体 + 业务应用独立容器（网关 `/app/:appKey/*`） | 已定（D1，PM 2026-12-20） | [ADR-01-platform-monolith-and-app-containers.md](ADR-01-platform-monolith-and-app-containers.md) |
| ADR-02 | 一键部署：健康检查通过切活跃指针即自动发布 + 注册能力（同事务） | 已定（D2，PM 2026-12-20） | [ADR-02-one-click-deploy-blue-green.md](ADR-02-one-click-deploy-blue-green.md) |
| ADR-03 | AI 开发全流程编排 / 状态机 / 版本链落库 + 文本 diff | 已定（架构 v1.1） | [ADR-03-version-chain-db-storage.md](ADR-03-version-chain-db-storage.md) |
| ADR-04 | 模板 + 规约驱动代码生成（F20 零 LLM） | 已定（架构 v1.1；老板 2026-12-20） | [ADR-04-template-driven-codegen.md](ADR-04-template-driven-codegen.md) |
| ADR-05 | 同机 `sandbox-runner` 一次性隔离容器组，fail closed | 已定（架构 v1.1；D4 已接受） | [ADR-05-sandbox-once-off-isolated-containers.md](ADR-05-sandbox-once-off-isolated-containers.md) |
| ADR-06 | 文件存储：本地磁盘为 P1 默认，对象存储只留接口 | 已定（D6，PM 2026-12-20） | [ADR-06-file-storage-local-disk.md](ADR-06-file-storage-local-disk.md) |
| ADR-07 | 站内通知 + 通用待办，事务内写入与幂等去重 | 已定（架构 v1.1） | [ADR-07-notifications-and-todos-in-tx.md](ADR-07-notifications-and-todos-in-tx.md) |
| ADR-08 | 门户 P1：别名快路径 + pg_trgm 词法 + LLM 仅在授权候选内选（含 denied） | 已定（架构 v1.1） | [ADR-08-portal-alias-trgm-llm-candidates.md](ADR-08-portal-alias-trgm-llm-candidates.md) |
| ADR-09 | 服务端护栏（G1–G4）与不可变产物 / hash 绑定 | 已定（架构 v1.1） | [ADR-09-guards-state-machine-and-hash-binding.md](ADR-09-guards-state-machine-and-hash-binding.md) |
| ADR-10 | 每应用派生 HMAC 网关密钥 | 已采纳（W1-10 签字 2026-12-21） | [ADR-10-per-app-hmac-key.md](ADR-10-per-app-hmac-key.md) |
| ADR-11 | P1 平台前端拆分为两个应用：开发端 `web-dev` + 运行端 `web-portal` | 已定（老板 / PM 2026-12-20；W1-10 确认） | [ADR-11-frontend-split.md](ADR-11-frontend-split.md) |
| ADR-12 | P1 Electron 桌面端（单壳加载平台 Web 两端） | 已定（老板 2026-12-20；W1-10 Q16 确认） | [ADR-12-desktop-electron.md](ADR-12-desktop-electron.md) |

## 编号说明

- ADR-01..09 编号沿用架构修订 v1.1 / 架构 §13.2。
- **编号漂移**：架构修订 v1.1（旧稿）的旧 ADR-10 为「仓库与开源交付（MIT + pnpm monorepo + CI 扫描 + DCO）」；W1-10 PM 意见 Q1 重排后**现 ADR-10 = 每应用派生 HMAC 网关密钥**。仓库与开源交付主题已落 OS1–OS8 / D5（架构 §12），不另开编号。
- ADR-11 / ADR-12 为 2026-12-20 老板决定新增；正文已落 `docs/architecture/adr/`（草稿见 chat-scratch，不随仓库分发）。
- ADR-01..09 正文 2026-12-21 由曹操按 `adr-01-10-backfill-list.md` 待补清单补齐；2026-12-21 W1-10 提前评审签字确认，ADR-01..09 无变更。
