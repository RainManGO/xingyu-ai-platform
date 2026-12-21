# C3 · DesignPlan（设计方案）（W1-03）

- owner：曹操（小乔、大乔、后羿 review；W1-10 签字）
- 状态：**W1 已冻结（2026-12-21 W1-10 提前评审签字）**
- 落点：`docs/architecture/contracts/design-plan.md`；Zod：`packages/generator-core/src/schema.ts`
- 本文为 C3 拆分文件之一（原 C3 一体稿）：§1 ModuleSpec、§4 content_hash 规则与测试向量、§5 哈希绑定与冻结语义在 [module-spec.md](module-spec.md)；§2 DesignPlan 在 [design-plan.md](design-plan.md)；§3 权限码与角色种子在 [permissions-roles.md](permissions-roles.md)。章节号沿用原 C3，跨文档引用（C3 §x）不变。
- 线框 DSL 单独见 [wireframe-dsl.md](wireframe-dsl.md)

## 2. DesignPlan（设计方案）

```jsonc
{
  "schemaVersion": 1,
  "er": "erDiagram\n  trip_requests { uuid id\n ... }",          // Mermaid erDiagram 文本
  "stateDiagram": "stateDiagram-v2\n  [*] --> PENDING\n ...",     // Mermaid stateDiagram-v2 文本
  "wireframes": [ /* WireframePage[]，见 W1-04 */ ],
  "apis": [
    { "method": "GET", "path": "/app/trip-request/api/trips", "summary": "我的出差申请列表", "permission": "trip.request.create", "request": {}, "response": {} }
  ],
  "permissions": {
    "matrix": [ { "role": "employee", "permissions": ["trip.request.create", "trip.request.cancel"] } ],
    "dataScope": [ { "permission": "trip.request.approve", "scope": "department | self | all", "note": "本部门待审批" } ]
  },
  "pages": [ /* 页面清单 */ ],
  "missingItems": [ /* 缺失/待澄清项；非空时 G2 禁止确认：API 直调返回 409 conflict（detail 写明缺失项数量）；UI 禁用确认并列出缺项；审计 dev.guard.violation */ ]
}
```

- `er` / `stateDiagram` 必须通过 Mermaid 语法解析：**冻结使用 mermaid 官方 parser（`mermaid` 包的 `parse()`）做语法校验**（2026-12-20 后羿评审定死，不再二选一；轻量正则校验不采用）；解析失败 → 返回 `validation_failed` 并记录。
- `apis` 由 ModuleSpec 的字段 / 状态机 / 权限推导，**只允许**模板约定路径：`GET /app/<appKey>/api/<resource>`、`POST /app/<appKey>/api/<resource>`、`GET /app/<appKey>/api/<resource>/:id`、`POST /app/<appKey>/api/<resource>/:id/<action>`。
- DesignPlan 确认后冻结；`missingItems` 非空禁止 G2（API 直调 409 `conflict`，detail 写明缺失项数量；UI 禁用确认并列出缺项；审计 `dev.guard.violation`）。
