import { Inject, Injectable } from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.service';
import {
  buildActionSummary,
  isCapabilityActive,
  loadCapabilityByKey,
  resolveActionTarget,
  resolveCommentPolicy,
  validateParamsAgainstSchema,
  type CapabilityRecord,
  type CommentPolicy,
} from '../capability/capability';
import { insertAudit } from '../common/audit';
import { canonicalJson, paramsHash, sha256Hex } from '../common/canonical-json';
import { ApiError } from '../common/errors/api-error';
import { ERROR_CODES, type ErrorCode, type ProblemErrors } from '../common/errors/codes';
import { loadUserPermissions, normalizePermissionHeader } from '../common/permissions';
import { DatabaseService } from '../database/database.service';
import type { ActionToolTarget } from '../capability/capability';

export const ACTION_TOOL_EXECUTOR = 'ACTION_TOOL_EXECUTOR';
export const ACTION_TARGET_RESOLVER = 'ACTION_TARGET_RESOLVER';

export interface ActionToolExecutionRequest {
  target: ActionToolTarget;
  capabilityKey: string;
  capabilityName: string;
  permissionCode: string;
  tenantId: string;
  userId: string;
  roles: string[];
  permissions: string[];
  sessionId: string;
  confirmationId: string;
  requestId: string;
  params: Record<string, unknown>;
}

export interface ActionToolExecutionResult {
  ok?: boolean;
  result?: Record<string, unknown>;
  upstreamAuditId?: string | number;
  auditId?: string | number;
  code?: string;
  message?: string;
}

export interface ActionToolExecutor {
  execute(request: ActionToolExecutionRequest): Promise<ActionToolExecutionResult>;
}

export interface ActionTargetResolver {
  resolve(client: PoolClient, tenantId: string, capability: CapabilityRecord): Promise<ActionToolTarget | null>;
}

export class ActionToolError extends Error {
  readonly code: ErrorCode;
  readonly detail: string;
  readonly errors?: ProblemErrors[];
  constructor(code: ErrorCode, detail?: string, errors?: ProblemErrors[]) {
    super(detail ?? ERROR_CODES[code].title);
    this.name = 'ActionToolError';
    this.code = code;
    this.detail = detail ?? ERROR_CODES[code].title;
    this.errors = errors;
  }
}

export const defaultActionTargetResolver: ActionTargetResolver = {
  resolve: (client, tenantId, capability) => resolveActionTarget(client, tenantId, capability),
};

const INTERNAL_ERROR_MAP: Record<string, ErrorCode> = {
  bad_request: 'validation_failed',
  validation_failed: 'validation_failed',
  forbidden: 'forbidden',
  not_found: 'not_found',
  conflict: 'conflict',
};

export function mapInternalToolError(code: unknown, message?: unknown): ActionToolError {
  const mapped = typeof code === 'string' ? INTERNAL_ERROR_MAP[code] : undefined;
  const errorCode: ErrorCode = mapped ?? 'app_unavailable';
  const detail =
    typeof message === 'string' && message.trim().length > 0
      ? message.trim()
      : errorCode === 'app_unavailable'
        ? '应用暂不可用，请稍后重试'
        : ERROR_CODES[errorCode].title;
  return new ActionToolError(errorCode, detail);
}

/** C2 §1 appSecret 派生：HMAC_SHA256(GATEWAY_MASTER_SECRET, "xingyu-gateway-v1:<appKey>") 小写 hex。 */
export function deriveAppSecret(masterSecret: string, appKey: string): string {
  return createHmac('sha256', Buffer.from(masterSecret, 'utf8'))
    .update(`xingyu-gateway-v1:${appKey}`, 'utf8')
    .digest('hex');
}

export interface SignedGatewayHeaders {
  canonical: string;
  signature: string;
  headers: Record<string, string>;
}

export function buildInternalToolHeaders(input: {
  masterSecret: string;
  appKey: string;
  timestamp?: string;
  requestId: string;
  userId: string;
  tenantId: string;
  roles: readonly string[];
  permissions: readonly string[];
  confirmationId: string;
}): SignedGatewayHeaders {
  const timestamp = input.timestamp ?? String(Date.now());
  const permissionsHeader = normalizePermissionHeader(input.permissions);
  const rolesHeader = normalizePermissionHeader(input.roles);
  const canonical = [
    input.appKey,
    timestamp,
    input.requestId,
    input.userId,
    input.tenantId,
    permissionsHeader,
  ].join('\n');
  const appSecret = deriveAppSecret(input.masterSecret, input.appKey);
  // C2：用 appSecret 的 ASCII 字节作为 HMAC key（不是 hex 解码）。
  const signature = createHmac('sha256', Buffer.from(appSecret, 'utf8'))
    .update(canonical, 'utf8')
    .digest('hex');
  return {
    canonical,
    signature,
    headers: {
      'Content-Type': 'application/json',
      'X-Xingyu-Tenant-Id': input.tenantId,
      'X-Xingyu-User-Id': input.userId,
      'X-Xingyu-Permissions': permissionsHeader,
      'X-Xingyu-Roles': rolesHeader,
      'X-Xingyu-Request-Id': input.requestId,
      'X-Xingyu-Timestamp': timestamp,
      'X-Xingyu-Confirmation-Id': input.confirmationId,
      'X-Xingyu-Signature': signature,
    },
  };
}

/** 默认 HTTP 执行器：POST 内部 tool 端点，5s 超时，不重试。 */
export class HttpActionToolExecutor implements ActionToolExecutor {
  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = 5000,
  ) {}

  async execute(request: ActionToolExecutionRequest): Promise<ActionToolExecutionResult> {
    const master = process.env.GATEWAY_MASTER_SECRET;
    if (!master) throw new ActionToolError('app_unavailable', '网关签名密钥未配置，应用不可用');
    const signed = buildInternalToolHeaders({
      masterSecret: master,
      appKey: request.target.appKey,
      requestId: request.requestId,
      userId: request.userId,
      tenantId: request.tenantId,
      roles: request.roles,
      permissions: request.permissions,
      confirmationId: request.confirmationId,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(request.target.url, {
        method: 'POST',
        headers: signed.headers,
        body: JSON.stringify({ params: request.params, confirmationId: request.confirmationId }),
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
      throw new ActionToolError(
        'app_unavailable',
        aborted ? '应用执行超时，请稍后核对结果后再试' : '应用暂不可用，请稍后重试',
      );
    } finally {
      clearTimeout(timer);
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      payload = undefined;
    }
    const record = payload !== null && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    if (response.ok) {
      if (record.ok === false) {
        throw mapInternalToolError(record.code, record.message);
      }
      const result =
        record.result !== null && typeof record.result === 'object' && !Array.isArray(record.result)
          ? (record.result as Record<string, unknown>)
          : undefined;
      const upstreamAuditId =
        typeof record.upstreamAuditId === 'string' || typeof record.upstreamAuditId === 'number'
          ? record.upstreamAuditId
          : typeof record.auditId === 'string' || typeof record.auditId === 'number'
            ? record.auditId
            : undefined;
      return { ok: true, ...(result !== undefined ? { result } : {}), ...(upstreamAuditId !== undefined ? { upstreamAuditId } : {}) };
    }
    if (response.status >= 400 && response.status < 500) {
      throw mapInternalToolError(record.code, record.message);
    }
    throw new ActionToolError('app_unavailable', '应用暂不可用，请稍后重试');
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

export function parseIdempotencyKey(raw: string | undefined): string {
  if (raw === undefined || raw === '') {
    throw new ApiError('validation_failed', '缺少 Idempotency-Key 请求头', [
      { field: 'Idempotency-Key', code: 'required', message: '缺少 Idempotency-Key 请求头' },
    ]);
  }
  if (!IDEMPOTENCY_KEY_RE.test(raw)) {
    throw new ApiError('validation_failed', 'Idempotency-Key 格式不合法', [
      { field: 'Idempotency-Key', code: 'format', message: 'Idempotency-Key 须为 1–128 位 [A-Za-z0-9_.:-]' },
    ]);
  }
  return raw;
}

export function executeRequestHash(body: unknown): string {
  return sha256Hex(`POST\n/api/v1/portal/actions/execute\n${canonicalJson(body)}`);
}

const executeBodySchema = z
  .object({
    confirmationId: z.string().uuid(),
    comment: z.string().optional(),
  })
  .strict();

export interface PrepareBody {
  capabilityKey: string;
  params: Record<string, unknown>;
}

const prepareBodySchema = z
  .object({
    capabilityKey: z.string().min(1).max(200),
    params: z.record(z.unknown()),
  })
  .strict();

export interface ConfirmationDto {
  confirmationId: string;
  capabilityKey: string;
  params: Record<string, unknown>;
  summary: string;
  expiresAt: string;
  status: 'pending' | 'used' | 'expired';
}

interface ConfirmationRow {
  id: string;
  tenant_id: string;
  user_id: string;
  capability_key: string;
  params_hash: string;
  params: unknown;
  summary: string;
  status: string;
  expires_at: Date;
  created_at: Date;
  used_at: Date | null;
}

interface IdempotencyRow {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  expires_at: Date;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505';
}

@Injectable()
export class ActionsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ACTION_TOOL_EXECUTOR) public executor: ActionToolExecutor,
    @Inject(ACTION_TARGET_RESOLVER) public targetResolver: ActionTargetResolver,
  ) {}

  /** prepare 与 route 共用的确认单创建（必须在调用方 withUserContext 事务内）。 */
  async createConfirmationInTx(
    client: PoolClient,
    auth: AuthContext,
    cap: CapabilityRecord,
    params: Record<string, unknown>,
    policy: CommentPolicy,
  ): Promise<{ confirmation: ConfirmationDto; commentRequired: boolean }> {
    const id = randomUUID();
    const summary = buildActionSummary(cap, params);
    const hash = paramsHash(params);
    const { rows } = await client.query<ConfirmationRow>(
      `INSERT INTO action_confirmations
         (id, tenant_id, user_id, capability_key, params_hash, params, summary, status, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, 'pending', now() + interval '5 minutes', now())
       RETURNING id, tenant_id, user_id, capability_key, params_hash, params, summary, status::text AS status,
                 expires_at, created_at, used_at`,
      [id, auth.tenantId, auth.userId, cap.key, hash, JSON.stringify(params), summary],
    );
    const row = rows[0];
    await insertAudit(
      client,
      auth.tenantId,
      'action.prepare',
      { confirmationId: id, capabilityKey: cap.key, paramsHash: hash },
      { sessionId: auth.sessionId, actorId: auth.userId, capabilityKey: cap.key },
    );
    return {
      confirmation: {
        confirmationId: row.id,
        capabilityKey: row.capability_key,
        params,
        summary: row.summary,
        expiresAt: row.expires_at.toISOString(),
        status: 'pending',
      },
      commentRequired: policy.commentRequired,
    };
  }

  async prepare(auth: AuthContext, body: unknown): Promise<ConfirmationDto> {
    const parsed = prepareBodySchema.parse(body ?? {}) as PrepareBody;
    return this.db.withUserContext(auth, async (client) => {
      const cap = await loadCapabilityByKey(client, auth.tenantId, parsed.capabilityKey);
      if (!cap || !isCapabilityActive(cap) || cap.type !== 'tool') throw new ApiError('not_found');
      const fresh = await loadUserPermissions(client, auth.userId, auth.tenantId);
      if (!fresh.permissions.includes(cap.permissionCode)) throw new ApiError('forbidden');
      const policy = await resolveCommentPolicy(client, cap);
      if (policy.commentField && Object.prototype.hasOwnProperty.call(parsed.params, policy.commentField)) {
        throw new ApiError('validation_failed', '入参校验失败', [
          {
            field: 'commentField',
            code: 'invalid',
            message: `params 不允许包含 ${policy.commentField}，请通过 execute 的 comment 提交`,
          },
        ]);
      }
      const skipRequired = policy.commentField ? [policy.commentField] : [];
      const errors = validateParamsAgainstSchema(cap.inputSchema, parsed.params, { skipRequired });
      if (errors.length > 0) throw new ApiError('validation_failed', '入参校验失败', errors);
      const { confirmation } = await this.createConfirmationInTx(client, auth, cap, parsed.params, policy);
      return confirmation;
    });
  }

  private async lookupIdempotency(
    auth: AuthContext,
    key: string,
    hash: string,
  ): Promise<
    | { kind: 'replay'; status: number; body: unknown }
    | { kind: 'in_progress' }
    | { kind: 'absent' }
  > {
    return this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<IdempotencyRow>(
        `SELECT request_hash, response_status, response_body, expires_at
         FROM idempotency_keys WHERE tenant_id = $1 AND key = $2`,
        [auth.tenantId, key],
      );
      let row: IdempotencyRow | undefined = rows[0];
      if (row && row.expires_at.getTime() <= Date.now()) {
        await client.query('DELETE FROM idempotency_keys WHERE tenant_id = $1 AND key = $2', [auth.tenantId, key]);
        row = undefined;
      }
      if (!row) return { kind: 'absent' as const };
      if (row.request_hash !== hash) throw new ApiError('conflict', 'Idempotency-Key 已用于不同请求');
      if (row.response_status !== null && row.response_body !== null) {
        return { kind: 'replay' as const, status: row.response_status, body: row.response_body };
      }
      throw new ApiError('conflict', '相同 Idempotency-Key 的请求正在处理中，请稍后重试');
    });
  }

  private async reserveIdempotency(
    auth: AuthContext,
    key: string,
    hash: string,
  ): Promise<{ status: number; body: unknown } | null> {
    const lookup = await this.lookupIdempotency(auth, key, hash);
    if (lookup.kind === 'replay') return { status: lookup.status, body: lookup.body };
    if (lookup.kind === 'in_progress') throw new ApiError('conflict', '相同 Idempotency-Key 的请求正在处理中，请稍后重试');
    try {
      await this.db.withUserContext(auth, async (client) => {
        await client.query(
          `INSERT INTO idempotency_keys
             (id, tenant_id, key, request_hash, response_status, response_body, created_at, expires_at)
           VALUES ($1, $2, $3, $4, NULL, NULL, now(), now() + interval '24 hours')`,
          [randomUUID(), auth.tenantId, key, hash],
        );
      });
      return null;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      // 并发同 key：唯一冲突后重查，按已有记录重放 / 409。
      const again = await this.lookupIdempotency(auth, key, hash);
      if (again.kind === 'replay') return { status: again.status, body: again.body };
      throw new ApiError('conflict', '相同 Idempotency-Key 的请求正在处理中，请稍后重试');
    }
  }

  private async releaseReservation(auth: AuthContext, key: string): Promise<void> {
    await this.db
      .withUserContext(auth, async (client) => {
        await client.query(
          'DELETE FROM idempotency_keys WHERE tenant_id = $1 AND key = $2 AND response_status IS NULL',
          [auth.tenantId, key],
        );
      })
      .catch(() => undefined);
  }

  async execute(
    auth: AuthContext,
    rawIdempotencyKey: string | undefined,
    body: unknown,
    requestId: string,
  ): Promise<{ status: number; body: unknown }> {
    const key = parseIdempotencyKey(rawIdempotencyKey);
    const parsed = executeBodySchema.parse(body ?? {});
    const trimmedComment = parsed.comment === undefined ? '' : parsed.comment.trim();
    if (trimmedComment.length > 500) {
      throw new ApiError('validation_failed', '审批意见不得超过 500 字', [
        { field: 'comment', code: 'max_length', message: 'comment 不得超过 500 字' },
      ]);
    }
    const hash = executeRequestHash(body ?? {});

    const replay = await this.reserveIdempotency(auth, key, hash);
    if (replay) return replay;

    try {
      type Checked =
        | { kind: 'expired' }
        | {
            kind: 'ok';
            confirmationId: string;
            cap: CapabilityRecord;
            params: Record<string, unknown>;
            policy: CommentPolicy;
            target: ActionToolTarget;
            freshPermissions: string[];
            freshRoles: string[];
          };
      const checked = await this.db.withUserContext<Checked>(auth, async (client) => {
        const { rows } = await client.query<ConfirmationRow>(
          `SELECT id, tenant_id, user_id, capability_key, params_hash, params, summary, status::text AS status,
                  expires_at, created_at, used_at
           FROM action_confirmations WHERE id = $1`,
          [parsed.confirmationId],
        );
        const row = rows[0];
        if (!row || row.user_id !== auth.userId) throw new ApiError('not_found');
        if (row.status === 'used') throw new ApiError('invalid_transition', '确认单已使用');
        if (row.status === 'expired') throw new ApiError('invalid_transition', '确认单已过期');
        if (row.status !== 'pending') throw new ApiError('invalid_transition', '确认单状态不可用');
        if (row.expires_at.getTime() <= Date.now()) {
          await client.query(
            "UPDATE action_confirmations SET status = 'expired' WHERE id = $1 AND status = 'pending'",
            [row.id],
          );
          return { kind: 'expired' as const };
        }
        const storedParams = isPlainObject(row.params) ? row.params : {};
        if (paramsHash(storedParams) !== row.params_hash) {
          throw new ApiError('hash_mismatch', '确认单参数哈希不一致');
        }
        const fresh = await loadUserPermissions(client, auth.userId, auth.tenantId);
        const cap = await loadCapabilityByKey(client, auth.tenantId, row.capability_key);
        if (!cap || cap.type !== 'tool' || !isCapabilityActive(cap)) throw new ApiError('not_found', '能力不可用');
        if (!fresh.permissions.includes(cap.permissionCode)) throw new ApiError('forbidden');
        const policy = await resolveCommentPolicy(client, cap);
        if (policy.commentField && policy.commentRequired && trimmedComment.length === 0) {
          throw new ApiError('validation_failed', '请填写审批意见', [
            { field: 'comment', code: 'required', message: '该动作必须填写审批意见' },
          ]);
        }
        const toolParams: Record<string, unknown> = { ...storedParams };
        if (policy.commentField && trimmedComment.length > 0) {
          toolParams[policy.commentField] = trimmedComment;
        }
        const target = await this.targetResolver.resolve(client, auth.tenantId, cap);
        if (!target) throw new ApiError('app_unavailable', '应用暂无可用部署');
        return {
          kind: 'ok' as const,
          confirmationId: row.id,
          cap,
          params: toolParams,
          policy,
          target,
          freshPermissions: fresh.permissions,
          freshRoles: fresh.roles,
        };
      });
      if (checked.kind === 'expired') throw new ApiError('invalid_transition', '确认单已过期');

      let execRaw: ActionToolExecutionResult;
      try {
        execRaw = await this.executor.execute({
          target: checked.target,
          capabilityKey: checked.cap.key,
          capabilityName: checked.cap.name,
          permissionCode: checked.cap.permissionCode,
          tenantId: auth.tenantId,
          userId: auth.userId,
          roles: checked.freshRoles,
          permissions: checked.freshPermissions,
          sessionId: auth.sessionId,
          confirmationId: checked.confirmationId,
          requestId,
          params: checked.params,
        });
      } catch (err) {
        if (err instanceof ActionToolError) throw new ApiError(err.code, err.detail, err.errors);
        if (err instanceof ApiError) throw err;
        throw new ApiError('app_unavailable', '应用暂不可用，请稍后重试');
      }
      if (execRaw.ok === false) {
        const mapped = mapInternalToolError(execRaw.code, execRaw.message);
        throw new ApiError(mapped.code, mapped.detail);
      }
      const execResult = isPlainObject(execRaw.result) ? execRaw.result : undefined;
      const upstreamAuditId = execRaw.upstreamAuditId ?? execRaw.auditId;

      const committed = await this.db.withUserContext(auth, async (client) => {
        const updated = await client.query(
          `UPDATE action_confirmations SET status = 'used', used_at = now()
           WHERE id = $1 AND tenant_id = $2 AND user_id = $3 AND status = 'pending' AND expires_at > now()
           RETURNING id`,
          [checked.confirmationId, auth.tenantId, auth.userId],
        );
        if (updated.rowCount === 0) return { kind: 'conflict' as const };
        const auditId = await insertAudit(
          client,
          auth.tenantId,
          'action.execute',
          {
            confirmationId: checked.confirmationId,
            capabilityKey: checked.cap.key,
            commentProvided: trimmedComment.length > 0,
            ...(upstreamAuditId !== undefined ? { upstreamAuditId } : {}),
          },
          { sessionId: auth.sessionId, result: 'success', actorId: auth.userId, capabilityKey: checked.cap.key },
        );
        const responseBody = {
          ok: true as const,
          ...(execResult !== undefined ? { result: execResult } : {}),
          auditId,
        };
        await client.query(
          `UPDATE idempotency_keys
           SET response_status = $1, response_body = $2::jsonb
           WHERE tenant_id = $3 AND key = $4 AND request_hash = $5 AND response_status IS NULL`,
          [200, JSON.stringify(responseBody), auth.tenantId, key, hash],
        );
        return { kind: 'ok' as const, response: { status: 200, body: responseBody } };
      });
      if (committed.kind === 'conflict') {
        throw new ApiError('conflict', '确认单已被使用、取消或过期');
      }
      return committed.response;
    } catch (err) {
      await this.releaseReservation(auth, key);
      throw err;
    }
  }

  async cancel(auth: AuthContext, rawId: string): Promise<{ ok: true }> {
    if (!UUID_RE.test(rawId)) throw new ApiError('not_found');
    const outcome = await this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<{ id: string; user_id: string; status: string }>(
        `SELECT id, user_id, status::text AS status FROM action_confirmations WHERE id = $1`,
        [rawId],
      );
      const row = rows[0];
      if (!row || row.user_id !== auth.userId) throw new ApiError('not_found');
      if (row.status === 'used') return 'used' as const;
      if (row.status === 'pending') {
        await client.query("UPDATE action_confirmations SET status = 'expired' WHERE id = $1 AND status = 'pending'", [
          rawId,
        ]);
        return 'ok' as const;
      }
      return 'ok' as const;
    });
    if (outcome === 'used') throw new ApiError('invalid_transition', '确认单已使用，无法取消');
    return { ok: true };
  }
}

