# ADR-10 · 每应用派生 HMAC 网关密钥

- 状态：**已采纳（2026-12-21 W1-10 提前评审通过）**；原共享 `GATEWAY_HMAC_SECRET` 方案已废弃（W1-10 PM 意见 Q1）
- 主笔：曹操；相关：后羿（复核可行：网关按 appKey 派生、`deploy-runner` 注入派生 env）、盾山（安全评审）、PM
- 签字：W1-10 提前评审 2026-12-21 通过（后羿、盾山、曹操；大乔建议采纳）；契约 C2 §1 / C6 §2 同步冻结
- 落点：`docs/architecture/adr/ADR-10-per-app-hmac-key.md`；契约：C2 §1 `docs/architecture/contracts/gateway-app-sdk.md`；C6 §2 `gateway.md`；架构 §7.3 / §10.4 / §13.1 Q1
- 编号说明：架构修订 v1.1（旧稿）的旧 ADR-10 为「仓库与开源交付（MIT + pnpm monorepo + CI 扫描 + DCO）」；W1-10 Q1 重排后**现 ADR-10 = 每应用派生 HMAC 网关密钥**，仓库与开源交付主题已落 OS1–OS8 / D5，不另开编号。

## 1. 背景与约束

- 平台网关（`api` 内置 gateway 模块）代理 `/app/:appKey/*` 到业务应用容器；应用需要知道「谁、哪个租户、持有哪些权限」才能执行业务与 RLS，这些上下文由网关以 `X-Xingyu-*` 头 + HMAC 签名传给应用（C2 §1）。
- 原方案：所有应用共享同一个 `GATEWAY_HMAC_SECRET`，应用用它验签。
- **问题**：业务应用容器同在 `xingyu-apps` 内部网络，Docker bridge 默认允许容器互访。共享密钥意味着任一应用（或被攻破的任一应用容器）都能为**其他应用**签出合法上下文头，冒充任意用户 / 租户 / 权限 → 横向越权，违背 NFR1「越权 = 0」与 PM「P1 要堵住跨应用访问」的要求（同期采纳 Q14 每应用 DB schema + 每应用运行角色，堵住跨应用表访问）。
- 约束：
  - P1 单机 Docker Compose，不引入 KMS / 外部密钥管理服务；
  - 应用容器由 `deploy-runner` 物化并启动；应用间网络隔离（`xingyu-app-<appKey>` 每应用内部网）列为 W2 可选加固，**不作 P1 依赖**；
  - `GATEWAY_MASTER_SECRET` 仅平台 `api` 持有；沙箱永不注入真实密钥；
  - 签名头是网关 → 应用的上下文传递，不是应用权限约束（真实权限来源是网关侧会话）。

## 2. 决策

| # | 决策 | 说明 |
|---|---|---|
| D-1 | **主密钥**：`GATEWAY_MASTER_SECRET`（≥32 字节随机）**仅平台 `api` 持有** | 不进应用容器、不下发 `deploy-runner`、不入库、不进日志、不写入应用产物；env 注入（`.env` 不入库，gitleaks 扫描）；沙箱不注入真实值（固定 fixture） |
| D-2 | **每应用派生密钥**：`appSecret = lower_hex(HMAC_SHA256(key = GATEWAY_MASTER_SECRET, msg = "xingyu-gateway-v1:" + appKey))` | 64 字符小写 hex；网关按 `appKey` 计算；`deploy-runner` 部署时把**该应用**的派生 `appSecret` 注入该应用容器 env `GATEWAY_HMAC_SECRET`（值 = 派生值，不是 master）；应用只知道自己派生密钥，**无法为其他应用签出有效头** |
| D-3 | **签名规范**：`canonical = "<appKey>\n<timestamp>\n<requestId>\n<userId>\n<tenantId>\n<permissions>"`；`signature = lower_hex(HMAC_SHA256(key = appSecret, msg = UTF-8(canonical)))` | canonical 首行加 `appKey`；应用验签**必须校验 canonical 首行 == 自身 `appKey`**（防跨应用重放同一签名格式）；`X-Xingyu-Timestamp` ±60s 窗口，超窗 401 `unauthorized`；头集合见 C2 §1（`X-Xingyu-Tenant-Id` / `User-Id` / `Permissions` / `Roles` / `Request-Id` / `Timestamp` / `Confirmation-Id`（不参与签名）/ `Signature`） |
| D-4 | **密钥编码**：`appSecret` 作为 HMAC key 时**直接使用其 64 字符 ASCII 字节**（`Buffer.from(appSecret, "utf8")` / `TextEncoder`），**禁止**先 `Buffer.from(appSecret, "hex")` 解码 | 与测试向量一致；C2 §1 固定 fixture（master / appKey / 派生 appSecret / canonical / signature），反例「把 appSecret 按 hex 解码当 key」应 401 |
| D-5 | **客户端伪造防护**：网关先删除客户端传入的所有 `X-Xingyu-*`（大小写不敏感），再附加签名头；并剥离 `Cookie` / `Authorization` | 客户端伪造任何上下文头无效；应用不接触平台会话；CSRF 由网关（平台 `api`）校验，应用不重复做；应用拒绝除 `/healthz` 外无有效签名头的请求 → 401 `{ ok: false, code: "unauthorized" }` |
| D-6 | **密钥边界与轮换**：master 仅 `api`；`deploy-runner` 只注入派生 `appSecret`；轮换 master 后所有已部署应用的派生密钥全部变化，**必须全量重新部署**（P1 不做双密钥平滑轮换）；轮换规程写入部署文档 / C5 | 派生算法无状态，master 可随时重算派生值；轮换窗口无兼容期（P1 简化，已接受） |
| D-7 | **签名头语义**：上下文传递，不是应用权限约束 | 权限真实来源是网关侧会话（`api` 校验 Cookie 会话后签发）；应用不得把签名头当作提权依据，也不得信任任何未经验签的头；应用侧二次权限校验（`ctx.permissions` 含 `capability.permissionCode`）仍必须做（C2 §3 tool 协议） |
| D-8 | **配套与残余风险** | 跨应用表访问：每应用 schema `app_<key>` + 每应用运行角色 `xingyu_app_<key>`（C4 §0，Q14）堵住；应用间网络互访：每应用派生密钥堵伪造头，per-app 网络隔离（`xingyu-app-<appKey>`）W2 可选加固（R6）；沙箱不注入真实密钥、W2 加容器 env 断言；RLS GUC 可被应用 `set_config` 伪造（R5，P1 单租户自托管，P2 每租户库 / 角色） |

## 3. 备选方案对比

| 方案 | 安全（防跨应用伪造） | 复杂度 / 成本 | 运维 / 演进 | 结论 |
|---|---|---|---|---|
| ① 共享密钥（原） | **低**：任一应用可为其他应用签出合法上下文头 | 低 | 轮换同样需全量重部署 | **不采纳**（横向越权风险不可接受） |
| **② 每应用派生 HMAC 密钥（采纳）** | **高**：网关按 appKey 派生；应用只能验自身 appKey 的签名；他应用派生密钥签的头 401 | **低**：1 行 HMAC 派生 + `deploy-runner` 注入 env（后羿复核可行） | 无新增组件；master 轮换 = 全量重部署（P1 接受） | **采纳** |
| ③ 每应用独立随机密钥（入库 / 配置下发） | 高 | 中：需密钥表 / KMS 或生成脚本 + 轮换流程 + 备份；新增单点与运维面 | 需密钥管理 / 轮换 / 备份 | 不采纳（P1 过度；派生值可由 master 重算，无状态） |
| ④ 非对称签名（网关私钥签、应用持公钥验） | 高（应用只能验不能签） | 中：密钥对生成 / 分发 / 轮换；配置面变大 | 需托管私钥与公钥分发 | 不采纳（P1 简单胜于复杂；跨应用伪造已由派生密钥堵住；P2 若应用间需互调再评估） |
| ⑤ 每应用内部网隔离作为主防线 | 依赖 Docker 网络配置，误配即失效 | 中：动态网络创建 / 接入 / 清理 + 排障 | 运维复杂 | 列为 W2 可选加固，不作 P1 依赖 |

## 4. 代价与风险

**代价**（接受）：
- `GATEWAY_MASTER_SECRET` 轮换需全量重新部署所有应用（无平滑轮换、无双密钥窗口）；
- `deploy-runner` 需实现「按 appKey 派生 + 注入 `GATEWAY_HMAC_SECRET`」；
- 每应用容器 env 多一项派生密钥（仅自身）；C2 / SDK 实现对派生与编码约定强耦合。

**风险与缓解**：

| 风险 | 缓解 |
|---|---|
| 应用容器 env 泄露（`docker inspect` / 日志 / 错误页） | 只泄露该应用自己的派生密钥，不影响其他应用与 master；master 只在 `api`；沙箱不注入真实值；W2 env 断言（`docker inspect` 校验无 master / DB 凭据）；错误响应不露细节 |
| 网关与应用实现不一致（hex 解码 vs ASCII key） | C2 §1 固定测试向量 + SDK 单测正 / 反例；文档写明禁止 hex 解码 |
| 跨应用重放同一签名格式 | canonical 首行 `appKey` + 应用校验首行 == 自身 appKey + ±60s 窗口 |
| 应用间网络互访（P1 共享 `xingyu-apps`） | 每应用派生密钥堵伪造头 + 每应用 DB schema / 角色堵表访问；per-app 网络隔离 W2 可选加固（R6）；盾山残余风险已记录 |
| master 轮换窗口内有应用未重部署 | 轮换 = 全量重新部署运维规程（部署文档 / C5）；旧容器验签失败 401，不静默放行 |
| RLS GUC 可被应用代码 `set_config` 伪造 | P1 依赖单租户自托管；P2 每租户库 / 角色硬隔离（R5，如实记录） |

## 5. 落地与验收

- **契约**：C2 §1（头 / 派生公式 / canonical / 编码约定 / 测试向量 / 反例）；C6 §2（网关剥离头）；C5（`deploy-runner` 注入派生 env）；架构 §7.3 / §10.4 / §13.1 Q1 / §14 D1。
- **实现 / issue**：W1-02（C2 文档 + 向量）；W1-07（C6 路由）；W1-16 / W1-17（runner 骨架与镜像）；W1-18（`@xingyu/app-sdk` `verifyGatewayHeaders` 单测）；W2 deploy-runner 真实部署注入。
- **验收**：
  - 正向量：C2 §1 fixture 的 canonical / signature 通过（网关签发与应用验签一致）；
  - 反例全部 401：篡改任一字段 / 超窗（`nowMs - timestamp > 60000`）/ 缺头 / 大小写 hex 混用 / 用他应用派生密钥签的头 / canonical 首行非自身 `appKey` / 把 `appSecret` 按 hex 解码当 key；
  - `deploy-runner` 注入的 `GATEWAY_HMAC_SECRET` == 网关按 appKey 派生值；应用容器 env 中无 `GATEWAY_MASTER_SECRET`。

## 6. 复审条件

- 引入多租户强隔离、跨主机部署、应用间需要互调或对外暴露 → 重评 ③ / ④ 与每应用网络隔离；
- 需要平滑轮换 master（不能全量重部署）→ 引入双 master 或每应用独立密钥表（另出 ADR）；
- P2 落地每租户库 / 角色或应用间 API 调用 → 另出 ADR 定义租户级 / 服务间认证（本 ADR 不覆盖）；
- 安全复盘发现派生 / 验签实现偏差或密钥泄露事件 → 复审本 ADR 并更新测试向量。
