# W1-26 · §9.2 关键 API 8 条 + 3 护栏 —— 可执行 e2e 草稿（W2 e2e 用例）

- 作者：盾山；日期 2026-12-21；状态：**可执行脚本草稿已落库（K/G 路由未实装 → SKIP；platform 基线 P01–P05 已实跑 PASS，见 §可执行脚本）**；落库：`docs/qa/w2-e2e-cases.md`
- 可执行脚本：`scripts/qa/e2e.sh`（一条命令：临时 PG15 → 迁移 → demo:reset → 起 API → 跑 e2e）+ `scripts/qa/e2e-critical-api.mjs`（K01–K08 + G01–G03 + P01–P05 平台基线）+ `scripts/qa/e2e-w3.mjs`（W3 门户五态/动作确认/管理只读 19 条，见 §W3 e2e；无 Docker，本机/CI 可跑）
- 落点：本文件为设计/实现草稿；W1/W2 第一批均未落 `tests/e2e/`；API 就绪后由后羿/盾山迁入 `tests/e2e/critical-api.spec.ts` 并服从 `docs/acceptance-trip-request.md`（大乔清单）的 K/G 编号
- 依据：development.md §9.2、C7 §2 错误码、C4 §4/§6 RLS、C8 version 乐观锁、PRD §5.3/§5.4
- 技术选型：Vitest + Fastify `app.inject()`（api 内）或 HTTP client（跨进程）；Cookie `xingyu_session` + `X-CSRF-Token`；测试库 + `demo:reset` 前置

## 公共前置 / helper（草稿）

```ts
// tests/e2e/critical-api.spec.ts（草稿；当前不在仓库）
import { beforeEach, describe, expect, it } from 'vitest';

const BASE = process.env.TEST_API_BASE ?? 'http://localhost:8080';
// 会话夹具：demo:reset 后由种子账号登录取得（管理员/employee/approverA/approverB）
function session(role: 'employee' | 'approverA' | 'approverB' | 'admin') {
  // TODO: 登录后返回 { cookie, csrf }；API 就绪后实现
}
async function reset() {
  // TODO: pnpm demo:reset 或调用 Admin 测试钩子（API 就绪后实现）
}
function problem(res: any) { return res.json(); } // RFC7807: { code, status, requestId, errors? }
```

统一 `beforeEach`：`await reset()`；创建 1 条 PENDING 单（tenantA，申请人=employee，审批人=approverA）；终态单 APPROVED/REJECTED/WITHDRAWN 各 1；2 部门(A/B)、2 租户(tenantA/tenantB)。

## K01 未登录 401

```ts
it('K01 无会话写请求 401 + HTML 重定向', async () => {
  const r = await fetch(`${BASE}/app/trip-request/api/trips`, { method: 'POST', body: '{}' });
  expect(r.status).toBe(401);
  const b = await problem(r); expect(b.code).toBe('unauthorized'); expect(b.requestId).toBeTruthy();
  const h = await fetch(`${BASE}/app/trip-request/trips`, { redirect: 'manual', headers: { accept: 'text/html' } });
  expect(h.status).toBe(302);
  expect(h.headers.get('location')).toMatch(/^\/login\?next=/);
  // 断言 DB 无新增：查询 trip_requests count 未变（API 就绪后补）
});
```

## K02 无权限 403

```ts
it('K02 employee 调审批 403；门户 POST /api/v1/portal/route { utterance } denied 通用文案不泄露能力细节', async () => {
  const s = session('employee');
  const r = await fetch(`${BASE}/app/trip-request/internal/tools/trip.request.approve`, {
    method: 'POST', headers: { cookie: s.cookie, 'x-csrf-token': s.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ params: { id: PENDING_ID }, confirmationId: VALID_CONFIRMATION_ID }),
  });
  expect(r.status).toBe(403);
  expect((await problem(r)).code).toBe('forbidden');
  // 门户 route 五态为 navigate / confirm_action / clarify / denied / fallback（架构 §8.4）；denied 返回通用文案，不泄露能力细节（POST /api/v1/portal/route { utterance }）
});
```

## K03 跨部门 0 行 / 404

```ts
it('K03 B 部门审批人看不到 A 部门申请', async () => {
  const s = session('approverB');
  expect((await fetch(`${BASE}/app/trip-request/api/trips/${A_ID}`, { headers: { cookie: s.cookie } })).status).toBe(404);
  const list = await (await fetch(`${BASE}/app/trip-request/api/trips`, { headers: { cookie: s.cookie } })).json();
  expect(list.items.some((x: any) => x.id === A_ID)).toBe(false);
});
```

## K04 跨租户 0 行（RLS 集成，依赖 TEST_DATABASE_URL）

```ts
// 归入 rls.integration.spec.ts（已有骨架），补 3 项：
it('K04 无 app.tenant_id 查询 0 行', async () => { /* withClient: 不 set_config，SELECT tenant_id=$1 期望 0 行 */ });
it('K04 跨租户 INSERT 被 WITH CHECK 拒', async () => { /* set_config tenantA，INSERT tenantB 行 rejects */ });
it('K04 relrowsecurity/relforcerowsecurity 全表为 true', async () => {
  // SELECT relname FROM pg_class WHERE relnamespace=... AND NOT relrowsecurity ... → 空
});
```
> 注：现有 `rls.integration.spec.ts` 已有「跨租户查询 0 行 / audit_events 权限 / schema 隔离」3 项，但 `describe.skip` 除非 `TEST_DATABASE_URL` 设置；补上述 3 项时保留该 skip 机制，并在 CI 中显式设置 `TEST_DATABASE_URL` 才会真正执行（当前未设置 = 未覆盖）。

## K05 非法流转 409 / 422

```ts
it.each([APPROVED_ID, REJECTED_ID, WITHDRAWN_ID])('K05 终态单再审批被拒 %s', async (id) => {
  const s = session('approverA');
  const r = await postAction(id, 'approve', s);
  expect([409, 422]).toContain(r.status);
  expect(['invalid_transition','conflict']).toContain((await problem(r)).code);
  // 无副作用：audit 条数不变
});
it('K05 字段校验：endDate<startDate、负数金额、驳回空意见 → 422', async () => { /* errors[] 含 gte/min 等 code */ });
```

## K06 并发审批仅 1 成功

```ts
it('K06 并发 approve 仅 1 成功', async () => {
  const a = session('approverA'), b = session('approverB'); // 均具 approve 权限（B 需本部门数据范围放开，或改用同部门两审批人）
  const [r1, r2] = await Promise.all([postAction(PENDING_ID,'approve',a), postAction(PENDING_ID,'approve',b)]);
  expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  expect((await problem(r2)).code).toBe('conflict');
  // DB 终态 APPROVED；audit trip.approved 恰好 1 条（version 乐观锁）
});
```

## K07 幂等

```ts
it('K07 同 Idempotency-Key 重放', async () => {
  const s = session('employee');
  const key = 'idem-e2e-0001';
  const first = await postCreate(s, key, BODY);
  const replay = await postCreate(s, key, BODY);
  expect(replay.status).toBe(first.status);
  expect(await replay.json()).toEqual(await first.json()); // 同一首次响应
  const changed = await postCreate(s, key, { ...BODY, title: '改过' });
  expect(changed.status).toBe(409);
  // DB 业务记录仅 1 条
});
```

## K08 字段校验 422

```ts
it.each([
  ['title', 'x'.repeat(201), 'max_length'],
  ['destination', undefined, 'required'],
  ['status', 'BOGUS', 'enum'],
  ['endDate', '2020-01-01', 'gte'], // startDate 2021-01-01
  ['amount', 'abc', 'invalid_type'],
])('K08 非法字段 %s → 422', async (field, value, code) => {
  const r = await postCreate(session('employee'), undefined, { ...BODY, [field]: value });
  expect(r.status).toBe(422);
  const b = await problem(r);
  expect(b.code).toBe('validation_failed');
  expect(b.errors.some((e: any) => e.field === field && e.code === code)).toBe(true);
});
```

## 护栏 G01–G03（直调 API，W4 门禁；W1 先写草稿）

```ts
it('G01 G2 未确认直调 F20 → 409 guard_plan_not_confirmed + 审计', async () => {
  const r = await fetch(`${BASE}/api/v1/dev/.../generate`, { method:'POST', headers: auth('admin') });
  expect(r.status).toBe(409); expect((await problem(r)).code).toBe('guard_plan_not_confirmed');
  // audit_events 有 dev.guard.violation
});
it('G02 G4 未确认直调 F16 → 409 guard_test_not_confirmed', async () => { /* ... */ });
it('G03 G3 驳回版本进测试 → 409 guard_code_not_reviewed；旧报告部署新代码 → 409 stale_report', async () => { /* ... */ });
```

> 未验证声明：以上全部为草稿，**尚未执行**（API 未就绪 / 本机无 PG & Docker）；断言的具体路径与响应字段需在 API 实现后逐条核对 C7 冻结版，不得把「写了用例」当「测试通过」。


## 可执行脚本（2026-12-21 落库，未 commit 前交 PM 统一提交）

- 文件：`scripts/qa/e2e.sh`（运行器，不依赖 Docker，用本机 PG15）与 `scripts/qa/e2e-critical-api.mjs`（用例实现，Node 22 原生 fetch）。
- 本机/CI 运行：`bash scripts/qa/e2e.sh`（`--no-build` 跳过构建；需本机有 PG15 二进制，CI 可用 postgres 服务替代或起临时 PG）。
- 也可对已运行环境单独跑：`E2E_API_BASE=http://127.0.0.1:3100 E2E_DEMO_PASSWORD=<demo 口令> node scripts/qa/e2e-critical-api.mjs`；`E2E_GATEWAY_BASE` 设置后启用 K01 的 HTML 302 重定向子项（需 Caddy/网关）。
- 实跑结果（PR #165 合并后 main 干净 worktree `689c796` + 临时 PG15 + 本机 API，2026-12-21；此前 HEAD `99ad46a` 结果一致）：
  - **PASS（5）**：P01 healthz、P02 readyz（DB）、P03 未登录 `/me` RFC7807 401 + requestId、P04 无效口令 401 + 空 body 422、P05 登录 Cookie 属性 / `/me` / CSRF 退出生效。
  - **SKIP（11）**：K01–K03、K05–K08 `trip-request 应用路由未实装或未部署（POST /app/trip-request/api/trips → 404）`；K04 已由 `rls.integration.spec.ts` 覆盖；G01–G03 `OpenAPI 无 /api/v1/dev/sessions/{id}/code/generate`、`/api/v1/apps/{key}/deployments`、`/api/v1/dev/sessions/{id}/tests`（护栏路由未实装）。
  - 退出码 0（无 FAIL）；**SKIP 不计通过**。脚本对每类用例带前置探测（应用路由 401/404、OpenAPI 路径存在性、夹具环境变量），API 实装后自动转真跑；K03/K06 另需第二部门审批人夹具（`E2E_APPROVERB_USERNAME/PASSWORD`，当前 seed 仅 1 个 approver）。
- 说明：本文件原作中的断言细节为草稿，脚本内 `DEFAULT_CREATE_BODY` 字段（title/destination/startDate/endDate/amount）与具体错误码（`max_length`/`gte`/`invalid_type` 等）需在应用实现后逐条对照 C7 冻结版核对，不得把「脚本已写」当「测试通过」。


## W3 e2e（PR #167 合并后落库，`scripts/qa/e2e-w3.mjs`，19 条）

- 路径口径（§7.11 最终路径）：`POST /api/v1/portal/route` `{ utterance }`（五态 navigate / confirm_action / clarify / denied / fallback）、`GET /api/v1/portal/menu`、`POST /api/v1/portal/actions/prepare`、`POST /api/v1/portal/actions/execute`（+ `Idempotency-Key`）、`POST /api/v1/portal/actions/confirmations/:id/cancel`、`GET /api/v1/admin/audit/events`、`GET /api/v1/admin/dev/sessions`、`GET /api/v1/app-deployments/:id`（旧 `/api/v1/apps/:key/deployments/:id/logs` 兼容别名）。
- 用例：W3-01 route 401/422；W3-02 navigate + menu 权限过滤；W3-03 clarify；W3-04 confirm_action（5min）；W3-05 denied（仅 type/message 无细节）；W3-06 fallback + 路由阶段不写业务表；W3-07 prepare 校验（含 params[commentField] 拒绝）；W3-08 cancel 幂等/已取消 409/他人 404；W3-09 execute 入参/Idempotency-Key 422 不消耗；W3-10 他人确认单 404；W3-11 过期 409 落 expired；W3-12 成功执行 + 重放 + 409 + used（stub tool）；W3-13 commentRequired/comment 映射/501 字；W3-14 幂等 24h 窗口；W3-15 管理端点权限；W3-16 audit/events 分页过滤；W3-17 dev/sessions 分页；W3-18 deployment 日志脱敏 + 旧别名 + 404；W3-19 deployments 分页无 db_password。
- 夹具：`E2E_DB_URL` 存在时（`e2e.sh` 注入临时 PG migrator URL）用 pg 插入 application/deployment（runtime 指向脚本内 127.0.0.1 stub tool）/capability（stateMachine commentField）/dev_session/跨租户夹具，跑完清理；无 `E2E_DB_URL` 时依赖夹具的用例如实 SKIP。
- 限流：`e2e.sh` 起 API 设 `PORTAL_RATE_LIMIT_PER_MIN=120` / `PORTAL_ACTION_RATE_LIMIT_PER_MIN=120`（默认 20/30 的 429 由 `w3.integration`/`portal-unit` 覆盖，e2e 重复 execute 接近 30 次避免误触发）。
- 实跑（PR #167 合并后 main `acc4126` 干净 worktree + 临时 PG15，`bash scripts/qa/e2e.sh --no-build`）：整体 **exit 0**；`e2e-critical-api.mjs` **PASS 5 / FAIL 0 / SKIP 11**（G01–G03 探测已收紧为 OpenAPI 该路径含 POST 操作，仅 GET `/api/v1/apps/{key}/deployments` 不再误触发）；`e2e-w3.mjs` **PASS 19 / FAIL 0 / SKIP 0**。SKIP 项未验证，不计通过。
