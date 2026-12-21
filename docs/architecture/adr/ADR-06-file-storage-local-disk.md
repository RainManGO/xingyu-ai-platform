# ADR-06 · 文件存储：本地磁盘适配器 + DB 元数据 + 鉴权流式下载

- 状态：**已采纳（PM 2026-12-20 D6；默认值：附件 ≤10MB、jpg/png/webp/pdf、单申请 ≤5 个、租户配额 1GB；对象存储只留接口）**
- 主笔：曹操；相关：后羿（files 模块 / storage 适配器）、盾山（鉴权 / 配额验收）、PM
- 落点：`docs/architecture/adr/ADR-06-file-storage-local-disk.md`；契约：C7 `docs/architecture/contracts/errors.md`（附件状态码）、C8 `docs/architecture/contracts/data-model.md`（`file_objects`）；架构 §8.5 / §12.4 / §13.1 D6

## 1. 背景与约束

- PRD F40 / F32 要求：文件上传 / 下载 / 重命名 / 归档 + 关联 + 鉴权流式下载 + 白名单 / 默认 10MB / 配额 env 校验；附件关联到出差申请等业务对象；导出 Markdown / HTML 存 FileObject（导出功能顺延 P1.5，不做 PDF / 图片导出）。
- 单机 Compose（P1）零外部依赖；客户单机可能无对象存储；文件目录不能被静态暴露或绕过鉴权；元数据需可审计、可版本化。
- 约束：租户配额 1GB（按 active 文件大小合计）；P1 只接受 `FILE_STORAGE_DRIVER=local`。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **元数据在 PostgreSQL，二进制经 `FileStorage` 接口落盘** | `file_objects` 表（`storage_key` 服务端生成 uuid、`root_id` / `version`、`name`、`mime`、`size`、`ref_type` / `ref_id`、`status` 等，C8）；`FileStorage { put, get, delete }` 抽象 |
| D-2 | **P1 实现 `LocalDiskStorage`** | 根 `$FILE_DATA_DIR`（`/data/files`，Compose 卷 `xingyu-data`）；路径 `<tenantId>/<rootId>/<version>`；先写临时文件 + `rename` 原子落盘；目录权限 `0700`；`storage_key` 服务端生成 uuid，**永不由文件名 / 用户输入拼接** |
| D-3 | **对象存储只留接口与配置位** | `FILE_STORAGE_DRIVER=local\|s3`（P1 只接受 `local`；`s3` 配置占位，不实现）；S3 / MinIO 兼容适配器列为 P1.5 / P2 退出路径 |
| D-4 | **所有下载走鉴权流式下载** | `GET /api/v1/files/:id/download` → `FileAccessService.assertRead`（`trip_request` → 申请人 / 审批人 / `trip.request.read_all`；dev 对象 → 对应 `dev.*` 权限 + 会话可见；archived / deleted → 410 / 404）→ 流式返回；响应头 `Content-Type`（白名单 mime）、`X-Content-Type-Options: nosniff`、`Content-Disposition: attachment; filename*=UTF-8''<编码>`、`Cache-Control: private, no-store`；审计 `file.downloaded`；**文件目录永不静态暴露** |
| D-5 | **限额与状态码（D6；与 PRD E21 / C7 §2 一致）** | 单文件 ≤10MB（超限 413 `file_too_large`）；`ref_type` 白名单：`trip_request` → `image/jpeg, image/png, image/webp, application/pdf`；`dev_session` / `design_plan` / `test_report` → 上述 + `text/markdown, text/plain`（非法类型 422 `validation_failed`）；单出差申请附件 ≤5 个、租户配额 1GB（超限 422 `quota_exceeded`）；文件名 ≤255 字符、去控制字符、拒绝 `/ \ .. \0`；仅存 DB 展示名 |
| D-6 | **版本与生命周期** | 重传新版本：`rootId` 相同 + `version + 1`（`file_objects` 唯一 `storage_key`；`(root_id, version)` 唯一）；API：`POST /api/v1/files`（multipart：`refType, refId, rootId?, file`）、`GET /api/v1/files?refType=&refId=&includeArchived=&cursor=`、`GET /api/v1/files/:id/download`、`PATCH /api/v1/files/:id { name }`、`POST /api/v1/files/:id/archive`（不可下载、不可再挂接）、`DELETE /api/v1/files/:id`（软删 + 异步清理）；审计 `file.uploaded / downloaded / renamed / archived / deleted / version.created` |
| D-7 | **备份与恢复** | 本地磁盘是单机单点：每日备份 + 随主机恢复；`xingyu-data` 卷纳入备份范围；多节点时落地对象存储适配器（接口已留） |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 / 成本 | 风险 | 结论 |
|---|---|---|---|---|
| **① 本地磁盘适配器 + DB 元数据（P1 默认，采纳）** | 高：单机零外部依赖、元数据可审计 | 低 | 本地盘单点 / 容量受主机限制 | **采纳**（每日备份 + 配额） |
| ② P1 即上对象存储（S3 / MinIO） | 中 | 高：+1 服务 / 凭据 / 运维 / 部署文档 | 单机交付面扩大；客户环境未必要 | 不采纳（只留接口与配置位） |
| ③ 文件直接存 DB（bytea） | 中 | 低 | DB 体积膨胀、备份 / 性能差 | 不采纳 |
| ④ 静态目录 + nginx / Caddy 直接托管 | 低 | 低 | 绕过鉴权（目录暴露 / 直链） | 不采纳（全部走鉴权流式下载） |

## 4. 代价与风险

**代价**：本地磁盘是单机单点（每日备份 + 随主机恢复）；大文件 / 租户多时占本地盘（依赖配额控制）；对象存储 P2 才可用。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 目录被静态暴露 / 绕过鉴权 | 不做静态托管；所有下载经 `assertRead` 鉴权流式；`Cache-Control: private, no-store`；`nosniff` + `attachment` |
| 路径穿越 / 恶意文件名 | `storage_key` 服务端 uuid，永不由文件名拼接；文件名去控制字符、拒绝 `/ \ .. \0`；`<tenantId>/<rootId>/<version>` 服务端生成 |
| 配额 / 大小 / 类型绕过 | 上传前按 active 文件大小校验配额（422 `quota_exceeded`）；大小 413 `file_too_large`；类型白名单 422 `validation_failed`；env 可调 |
| 本地盘损坏 / 单点 | 每日备份 + 随主机恢复；`xingyu-data` 卷纳入备份；多节点即落对象存储适配器 |
| 重名覆盖 / 版本混乱 | `root_id` + `version` 唯一；重传生成新版本；软删 + 异步清理 |
| 越权下载他人附件 | `assertRead` 按对象归属与权限（申请人 / 审批人 / `read_all` 或对应 `dev.*`）；archived / deleted → 410 / 404 |

## 5. 落地与验收

- **契约**：C7（`file_too_large` 413 / `validation_failed` 422 / `quota_exceeded` 422 / `forbidden` 403）、C8（`file_objects` 表与 `ref_type`）；
- **实现 / issue**：W1-08（C7）、W1-09（C8）、W1-13（Prisma 基线）；W2 files 模块 + storage 适配器（F40 / F32）；W4 门禁 ⑤（附件 API 冒烟）。
- **验收**：
  - 上传 → 鉴权下载 → 重命名 → 归档 → 软删全链路；越权下载 403 / 404 / 410；目录不静态暴露；
  - 大小 413、非法类型 422、数量 / 配额超限 422；`ref_type` 白名单生效；
  - 每日备份随主机恢复；`FILE_STORAGE_DRIVER` 仅 `local` 可启动。

## 6. 复审条件

- 多节点 / 多租户 / 外部租户部署 → 落地 S3 / MinIO 适配器（`FileStorage` 接口已留），并另出备份 / 一致性说明；
- 附件事务导出 / PDF 等新格式（P1.5）→ 扩展 mime 白名单与配额口径；
- 租户配额 1GB 不能满足真实使用 → 按 env 调整并评估容量规划。
