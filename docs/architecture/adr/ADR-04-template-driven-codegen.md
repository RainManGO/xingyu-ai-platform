# ADR-04 · 模板 + 规约驱动代码生成（F20 零 LLM）

- 状态：**已采纳（架构 v1.1；老板 2026-12-20 确认 F20 只走确定性渲染器、LLM 不参与代码生成）**
- 主笔：曹操；相关：后羿（`packages/generator-core` / `templates/app-base`）、鲁班（模板 web 部分）、小乔（线框 DSL）、盾山（越界用例验收）、PM
- 落点：`docs/architecture/adr/ADR-04-template-driven-codegen.md`；契约：C1 `docs/architecture/contracts/app-manifest.md`、C3 `module-spec.md` / `design-plan.md`、W1-04 `wireframe-dsl.md`；架构 §4.3 / §10.5

## 1. 背景与约束

- PRD 要求 F0 / F20 生成「可读、可审查、可手改、可导出」的页面 / 接口 / Prisma + RLS / manifest；同时要求生成代码越界 = 0、首次 review 通过率可控、沙箱与生产环境一致（离线、预烧镜像）。
- 不能允许 AI 自由写代码：不可审查、不可复现、易越界（任意依赖 / 脚本 / 路径）；也无法在无外网的构建镜像里 `npm install`。
- 约束：P1 固定 1 个主实体 + 可选 1 个事件表（`<module>_events`），不支持多实体关联；字段类型固定 12 种；页面 4 类；状态机单层枚举 + `from→to` + 权限 / `ownerOnly` 守卫。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **F20 只走确定性渲染器** | `packages/generator-core`（F0 CLI `xingyu-gen` 与 F20 共用同一库）；输入 = 冻结的 `ModuleSpec` + `DesignPlan` + `templateVersion`；**LLM 不参与代码生成** |
| D-2 | **LLM 边界** | 仅三处调用 LLM：F17 需求抽取（输出经 Zod 校验为 ModuleSpec，60s）、F18 方案说明文本（结构化部分由模板确定性生成，60s，可选）、F4 门户在授权候选内选（2s）；输出一律 Zod 严格校验；提示注入：用户话语作不可信数据区，输出只允许从授权候选中选 |
| D-3 | **模板 = `templates/app-base`** | Nest 入口、通用模块、React 页面模板（`PageRenderer` + 固定 shadcn 组件，base `/app/<appKey>/`）、Prisma 占位、迁移占位（`migrations/0001_init.sql` 模板）、关键用例模板（`tests/critical`，基座维护、断言来自规约）、`xingyu.app.json.tpl`、`capability-manifest.json.tpl`；版本号即 `templateVersion` 的 semver 部分；依赖锁定预装进镜像 |
| D-4 | **生成产物映射** | `prisma/schema.prisma`（字段表 → model，snake_case `@map`）；`migrations/NNNN_*.sql`（字段 DDL + RLS 策略 + GRANT，每应用 schema `app_<key>`，只许加法 DDL）；`src/modules/<module>/*.ts`（状态迁移 → service，条件更新 + 乐观锁，同事务审计 / 通知 / 待办）；`web/src/pages/*.tsx`（4 类页面）；`tests/critical/*`；`capability-manifest.json`；`xingyu.app.json` |
| D-5 | **`artifact-validator`（越界校验）** | F20、手改（F21）、重生成统一调用：路径白名单且无 `..` / 绝对路径；扩展名白名单；禁二进制；单文件 ≤512KB、总 ≤5MB、≤200 文件；`package.json` 依赖必须 ⊆ 模板锁定依赖集（**P1 不允许新增依赖**）；禁 `child_process`、动态 `eval` / `new Function`、`npm` 生命周期脚本；manifest 与 capability schema Zod 校验；权限码 ⊆ 规约；失败 → 拒绝纳入 CodeVersion（422 `artifact_out_of_scope`）+ 审计 |
| D-6 | **固定生成边界（P1）** | 字段类型固定集合：`string \| text \| date \| datetime \| money \| integer \| boolean \| enum \| userRef \| departmentRef \| fileRef`；状态机支持单层枚举 + `from→to` 迁移 + 权限 / `ownerOnly` 守卫；页面 4 类（list / form / detail / action-dialog，W1-04 线框 DSL）；模板只覆盖固定页面类型 / 固定状态机模式 |
| D-7 | **产物不进平台仓库** | 生成物存 DB（CodeVersion 文件表，ADR-03）；F0 本地开发可输出到任意目录；`templateVersion` 或模板变更 → 升级版本并重建镜像；已生成 CodeVersion 的 `template_version` 冻结（不匹配 → `template_version_mismatch`） |
| D-8 | **冻结口径（内容）** | 冻结的 ModuleSpec / DesignPlan 才能进入 F20（G1 / G2，ADR-09）；session spec 字段（key 正则 `^[a-z][a-zA-Z0-9_]{1,40}$`、`fileOptions` 独立、`commentRequired` 等）以 C3 为准 |

## 3. 备选方案对比

| 方案 | 业务契合 | 复杂度 / 风险 | 成本 | 结论 |
|---|---|---|---|---|
| ① LLM 直接生成代码 | 表面高 | 不可审查 / 不可复现；越界难控；与离线镜像 / 无新增依赖冲突 | 低（初始） | **不采纳**（违背「越界 0」与可手改要求） |
| ② LLM 生成 + 模板后处理 / 校验 | 中 | 仍需容忍生成不确定性；review 通过率不可控 | 中 | 不采纳 |
| **③ 模板 + 规约驱动确定性渲染（采纳）** | 高：可审查、可手改、越界 0 可控、与离线镜像一致 | 模板覆盖范围有限（仅固定页面 / 状态机模式） | **W1-19 / W1-20 骨架各 1.5 人日**；第二模块若超模板需补模板（P2 验证） | **采纳** |
| ④ 纯手写脚手架（F0 只用一次） | 低：F20 无法自动生成 | 低 | — | 不采纳（F20 是核心能力） |

## 4. 代价与风险

**代价**：模板覆盖范围有限（固定页面类型 / 固定状态机模式，不支持任意业务 UI / 多实体关联）；第二模块若超出模板模式需补模板（P2 验证，升 `templateVersion` 并重建镜像）；生成器 / 模板 / validator 需持续维护并与 C3 同步。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 生成物越界（路径 / 依赖 / 脚本 / eval / 权限码超规约） | `artifact-validator` 统一校验 + 单测反样例；失败不纳入 CodeVersion（422 `artifact_out_of_scope`）+ 审计 `dev.code.rejected` |
| 模板与规约 schema 漂移 | 生成器 schema 与 C3 同源；W1-20 骨架单测 + 实跑出差 spec；`templateVersion` 绑定（`template_version_mismatch`） |
| LLM 误用于代码生成 | 代码路径不调用 LLM；评审 / 实现约束：generator-core 不依赖任何 LLM client；审计记录提示词版本仅限 F17 / F18 / F4 |
| 离线构建失败（缺依赖） | 依赖锁定预装进 `app-builder` / `app-runtime` / `sandbox-test` 镜像；P1 不允许新增依赖 |
| 提示注入（F17 / F18） | 用户话语不可信区 + 输出 Zod 校验 + F4 仅授权候选内选（`capabilityKey ∈ candidates`） |

## 5. 落地与验收

- **契约**：C1（manifest / capability 清单）、C3（ModuleSpec / DesignPlan / `content_hash`）、W1-04（线框 DSL）。
- **实现 / issue**：W1-03（C3）、W1-04（线框 DSL）、W1-19（`templates/app-base` 骨架）、W1-20（`packages/generator-core` 骨架 + `artifact-validator` + CLI `xingyu-gen`）；W2 模板镜像 W1-17。
- **验收**：
  - 出差 spec（`examples/module-spec-trip.json`）生成目录骨架；validator 拒绝越界路径 / 依赖 / 脚本 / eval 样例；
  - 生成物离线 build 成功（`--network none`）；`templateVersion` 计算与 C5 一致；
  - F20 对出差规约产出 CodeVersion（W3 门禁 ③）；权限码 ⊆ 规约、manifest schema 校验通过。

## 6. 复审条件

- 第二模块超出固定模板模式（多实体关联 / 非固定页面）→ 评估扩展模板（升 `templateVersion`、重建镜像）或另出 ADR；
- P2 F38「预览中对话调整」→ 仍受同一 `artifact-validator` 与确认门约束，不放开 LLM 直接写代码；
- 若产品明确允许第三方依赖 → 重新评估依赖白名单与镜像预烧机制。
