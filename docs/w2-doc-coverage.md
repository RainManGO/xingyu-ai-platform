# W2 功能 → 文档对照与缺口清单（草稿）

> 状态：**W2 草案（v0.1，2026-12-21，大乔）**。用途：W2 开发推进时，一眼看清每个 W2 功能对应「已有哪些文档 / 验收用例 / 文案 / demo 数据」，以及**还缺什么、谁来补、何时补**。不新增需求口径；口径以 `prd.md` v1.3、`architecture.md` v1.0-draft.5、契约为准。
> 覆盖状态：✅ 已覆盖（可直接用） · 🟡 部分覆盖（有骨架，待 W2 落库后回填） · ⬜ 缺口（待补）

## 1. 功能 → 文档对照

| W2 功能 / issue（参考 `development.md` §11） | 用户 / 操作说明 | 验收用例 | 文案 | demo 数据 | 架构 / 契约 | 覆盖 | 缺口与下一步 |
|---|---|---|---|---|---|---|---|
| F1 身份 / 登录 / 会话 / CSRF（`/login`、D-A 落地） | `user-guide.md` §1.2–1.3 | `acceptance` UI-01、UI-03；K01 | `copy-guide.md` §5 登录 / 过期 | `demo-data.md` §2.1 3 账号 | C6 §2、C7 §3、ADR-11 | 🟡 | `/login` 截图与错误提示实测文案随 W2 落库回填 `user-guide` §1.2 |
| F6 RBAC / 25 权限码 / 5 角色种子 | `user-guide.md` §4 | `acceptance` SEED-01/03、TRIP-03、UI-03 | — | `demo-data.md` §2.2 | C3 §3 `permissions-roles.md` | ✅ | — |
| F3 能力注册表 + 别名（种子 7 能力 + 部署自动注册） | `user-guide.md` §2.3；`capability-guide.md` | `acceptance` SEED-02、PORTAL-01..11 | `copy-guide.md` §4 五态 | `demo-data.md` §2.3 | C1、C8 §2.7、ADR-08 | 🟡 | 能力管理只读页字段（`/dev/admin/*`）待 F7 落库后校 `user-guide` §3.4 |
| F17 对话 → ModuleSpec（G1） | `user-guide.md` §3.2 DRAFT 行 | `acceptance` DEV-01..03、E2E-01 | `copy-guide.md` §6 状态徽标 | — | C3 `module-spec.md`、ADR-03 | 🟡 | G1 失败 / 缺项提示文案待实测补 `copy-guide` §3 |
| F18 DesignPlan（G2，含模板降级） | `user-guide.md` §3.2 PLAN_GENERATED 行 | `acceptance` DEV-04..05、E2E-03 | — | — | C3 `design-plan.md`、W1-04 | 🟡 | 方案页各产物展示（ER / 状态机 / 接口 / 权限矩阵 / 线框）与 `missingItems` 列表的界面文案待补 |
| F20 代码生成（零 LLM）+ 版本链 | `user-guide.md` §3.2 CODE_GENERATED 行；`contributor-guide.md` §5 | `acceptance` GEN-01..05 | — | — | C3 §4、C5 §4、ADR-03/04 | ✅ | — |
| F21 文件级 review / 手改（G3） | `user-guide.md` §3.2 CODE_GENERATED / REVIEWED 行 | `acceptance` DEV-06..09 | `copy-guide.md` §6 状态徽标 | — | C8 `code_reviews`、ADR-03 | 🟡 | 驳回意见必填提示、diff 视图空态文案待实测补 `copy-guide` |
| F22 / F23 沙箱测试与报告（G4） | `user-guide.md` §3.2 TESTED 行 | `acceptance` SBX-01..09、DEV-10 | `copy-guide.md` §6 | — | C5 `report.json` / 9 失败枚举、ADR-05 | 🟡 | 9 种失败原因的用户可见中文解释表待补（`copy-guide` / `user-guide` §3.2 失败列） |
| F16 一键部署 / 回滚 / 下线 | `user-guide.md` §3.2 TEST_CONFIRMED 行、§3.3 | `acceptance` DEP-01..08、E2E-02 | `copy-guide.md` §6 | — | C5 §5、C8 §2.5、ADR-02 | 🟡 | 部署进度各步骤（构建 / 迁移 / 启动 / 健康 / 切流 / 发布）中文名与失败摘要文案待统一 |
| F32 附件（`fileRef`，5 个 / 10MB / 1GB） | `user-guide.md` §2.3 附件 | `acceptance` TRIP-05、NFR-03 | `copy-guide.md` §2 `file_too_large` / `quota_exceeded` | — | C4 §4、ADR-06 | ✅ | — |
| F33 通知 + F39 待办 + F40 文件最小集 | `user-guide.md` §2.4 | `acceptance` UI-05、NFR-03、R01–R03 | `copy-guide.md` §5 空态 | — | C8 §2.6、ADR-06/07 | 🟡 | 通知 / 待办的 `type` 中文名映射表（`todo_tasks.type` 7 类、`notifications.type` 9 类）待补到 `copy-guide` §6 |
| F4 / F5 超级门户（⌘K、五态、确认单） | `user-guide.md` §2.1–2.2 | `acceptance` PORTAL-01..11、E2E-03 | `copy-guide.md` §4 五态全量 | — | C2 / C3 / C6 / C7、ADR-08 | ✅ | — |
| F7 管理后台只读最小页（应用 / 部署日志 / 能力 / 审计 / 会话 / 文件管理） | `user-guide.md` §3.3–3.4 | `acceptance` UI-06、NFR-04 | `copy-guide.md` §5 空态 | `demo-data.md` §2.4 | ADR-01 / 09 | 🟡 | 各只读页的筛选项 / 列名（审计事件中文名映射）待补 |
| 桌面端 D-1 / D-2（Electron 壳、地址页、错误页） | `user-guide.md` §3.5；`deploy.md` §10 | `acceptance` DESK-01..10 | `copy-guide.md` §5 桌面端错误 | — | ADR-12、C6 | ✅ | —（G-7 安装说明已并入 `deploy.md` §10 / `user-guide.md` §3.5，2026-12-21；`copy-guide.md` 桌面端文案已对齐 `pages.mjs` 实测） |
| OS1–OS8 公开文档（README / user-guide / architecture-overview / contributor-guide / deploy / faq / demo-data） | 全部 | — | — | `demo-data.md` §7 | — | ✅ | `demo-data.md` §7 核对清单 8 项待 W1-22 落库后回填 |
| 示例业务出差申请单（F2） | `user-guide.md` §2.3 | `acceptance` TRIP-01..07（含 L-02 审批授权 TRIP-07） | `copy-guide.md` §3 字段级 | `demo-data.md` §2.4 | C3 `examples/module-spec-trip.json`、W1-04 | ✅ | — |

## 2. 缺口汇总（按优先级）

| # | 缺口 | 类型 | 建议 owner | 何时补 |
|---|---|---|---|---|
| G-1 | 9 种沙箱失败原因的用户可见中文解释（含下一步） | 文案 | 大乔 | W2–W3（SBX 落库时） |
| G-2 | 通知 9 类 / 待办 7 类 `type` 的中文名与跳转说明 | 文案 | 大乔 | W2–W3（F33/F39 落库时） |
| G-3 | 部署进度 6 步 + 部署失败摘要的用户可见中文名 | 文案 | 大乔 | W2–W3（F16 落库时） |
| G-4 | 管理只读页列名 / 审计事件中文名映射 | 文案 / 用户指南 | 大乔 + 鲁班 | W3（F7 落库时） |
| G-5 | `demo-data.md` §7 核对清单 8 项回填 | demo 数据 | 大乔（核对）+ 后羿（W1-22 已落库） | W1-22 已落库（2026-12-21），待逐项实跑回填 |
| G-6 | `user-guide.md` 截图位（登录 / 门户 / 会话详情 / 部署日志） | 用户指南 | 大乔 + 小乔 | W3–W6 随界面落库 |
| G-7 | ~~桌面端未签名安装说明（macOS Gatekeeper / Windows SmartScreen 步骤）~~ **已补（2026-12-21）**：`deploy.md` §10 + `user-guide.md` §3.5（底稿 `desktop-install-notes-draft.md`） | 部署文档 | 张良 + 大乔 | 已完成 |
| G-8 | `/login`、G1 缺项、review 驳回必填等错误提示实测文案回填 `copy-guide` §3 | 文案 | 大乔 | 随对应功能落库 |

## 3. 维护约定

- 功能落库（合入 main）后 24 小时内：对应行的 🟡 → ✅，并在本表 §2 关闭相应缺口；
- 新增 W2 功能 / issue：在本表 §1 补一行（无文档也要写 ⬜）；
- 本文不替代 `acceptance-trip-request.md`（验收）与 `copy-guide.md`（文案）；口径冲突以 PRD v1.3 为准。

## 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-12-21 | W2 初版 v0.1 | 首版 W2 功能 → 文档对照与缺口清单（15 项功能 + 8 个缺口） |
| 2026-12-21 | G-7 关闭 | 桌面端安装说明并入 `deploy.md` §10 / `user-guide.md` §3.5；桌面端行 🟡 → ✅ |

> 2026-12-22：权限码 24 → 25（`platform.model.manage`，C3-2026-12-22-01）；覆盖表历史条目其余计数以 PRD v1.4 / 当前文档为准。
