# 更新日志（CHANGELOG）

本文件记录星宇AI 开发平台的重要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

> 当前状态：开发中（W1 契约冻结 / 脚手架搭建阶段），尚未发布首个可运行版本。首个版本将从 `0.1.0` 起。

## [Unreleased]

### Added

- **文档基线**
  - `docs/prd.md` v1.3（唯一需求基线，含 E1–E21）
  - `docs/architecture.md` v1.0-draft.5（架构决策、数据模型、接口契约、安全架构、6 周计划）
  - `docs/development.md` 最终稿（目录与环境、后端 / 前端 / 桌面端开发详解、测试与验收对照、W1 issue 映射）
- **开源与交付文档（OS1–OS7 初版）**
  - `LICENSE`（MIT）
  - `README.md`（定位、五段闭环、快速开始、技术栈、文档地图、路线图）
  - `CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`CHANGELOG.md`
  - `docs/deploy.md`（部署与运维）、`docs/dev-standard.md`（开发标准）、`docs/capability-guide.md`（能力接入）、`docs/faq.md`（常见问题）
- **品牌资源（Logo A1，2026-12-21 定稿）**
  - `assets/brand/`：图标 / 横向组合 / favicon / 桌面图标（SVG / PNG / ICO）与使用规范 `assets/brand/README.md`

### Changed

- 基线更新：PRD → 974 行 / 189,239 字节 / md5 `6f4bb47e…`（E21 附件超限状态码：非法类型 422 `validation_failed`、单文件超限 413 `file_too_large`、附件数量 / 租户配额超限 422 `quota_exceeded`）；架构 → v1.0-draft.5（D-C 通用业务权限判定、`platform_admin` 全业务权限、需求基线同步）；开发文档 → 最终稿（DG-01..DG-13 全部关闭，Logo A1 图标段）。

### Security

- 文档明确：密钥不入库（`.env` 不提交、`.env.example` 只列变量名）；模型 API 为使用者自配（BYO key）；安全漏洞走 `SECURITY.md` 私密报告渠道。

### 尚未包含（开发中）

- 应用代码、Compose 与 CI（`apps/` 业务代码、`docker-compose.yml`、`scripts/` 脚本、`.github/workflows/ci.yml`、`.github/ISSUE_TEMPLATE/`、`PULL_REQUEST_TEMPLATE.md`）将在 W1–W6 陆续合入；`package.json`、`pnpm-workspace.yaml`、`tsconfig.base.json`、`.env.example` 与目录骨架已随 W1 脚手架落库。
- 首个可运行版本发布时再补 `0.1.0` 条目与日期。
