import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.service';
import { insertAudit } from '../common/audit';
import { canonicalJson, sha256Hex } from '../common/canonical-json';
import { ApiError } from '../common/errors/api-error';
import type { ProblemErrors } from '../common/errors/codes';
import { encodeCursor, parsePageQuery, type PageQuery } from '../common/pagination';
import { DatabaseService } from '../database/database.service';
import { ModelConfigResolver } from '../model-configs/model-config.resolver';
import {
  callF17Chat,
  F17_MAX_SPEC_BYTES,
  F17_RECENT_MESSAGE_LIMIT,
  isPlainJsonObject,
  serializedByteLength,
} from '../modules/ai/f17-chat';
import {
  ModuleSpecValidationError,
  validateModuleSpec,
} from '../modules/ai/module-spec-validator';
import { parseIdempotencyKey } from '../portal/actions.service';

const uuid = z.string().uuid();

export interface DevSessionDto {
  id: string;
  title: string | null;
  state: string;
  createdBy: string;
  specId: string | null;
  planId: string | null;
  codeVersionId: string | null;
  testRunId: string | null;
  deploymentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DevSessionDetailDto extends DevSessionDto {
  allowedActions: string[];
  canDeploy: boolean;
}

export interface DevMessageDto {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
}

export interface ModuleSpecVersionDto {
  id: string;
  sessionId: string;
  version: number;
  status: 'draft' | 'confirmed';
  content: Record<string, unknown>;
  contentHash: string;
  missingItems: string[];
  createdBy: string;
  createdAt: string;
}

export interface AddMessageResponse {
  id: string;
  sessionId: string;
  role: string;
  content: string;
  createdAt: string;
  assistant: DevMessageDto;
  spec: ModuleSpecVersionDto | null;
  missingItems: string[];
}

export interface ConfirmSpecResponse {
  state: 'SPEC_CONFIRMED';
  spec: ModuleSpecVersionDto;
}

interface DevSessionRow {
  id: string;
  title: string | null;
  state: string;
  created_by: string;
  spec_id: string | null;
  plan_id: string | null;
  code_version_id: string | null;
  test_run_id: string | null;
  deployment_id: string | null;
  created_at: Date;
  updated_at: Date;
}

interface DevMessageRow {
  id: string;
  session_id: string;
  role: string;
  content: string;
  created_at: Date;
}

interface ModuleSpecRow {
  id: string;
  tenant_id: string;
  session_id: string;
  version: number;
  content: unknown;
  status: string;
  content_hash: string;
  missing_items: unknown;
  created_by: string;
  confirmed_by: string | null;
  confirmed_at: Date | null;
  created_at: Date;
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

const messageSchema = z
  .object({
    content: z.string().trim().min(1).max(4000),
  })
  .strict();

const patchSpecSchema = z
  .object({
    content: z
      .record(z.unknown())
      .refine((value) => serializedByteLength(value) <= F17_MAX_SPEC_BYTES, 'content 序列化后不得超过 64KB'),
    missingItems: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  })
  .strict();

const confirmBodySchema = z.object({}).strict();

const ALLOWED_ACTIONS: Record<string, readonly string[]> = {
  DRAFT: ['sendMessage', 'editSpec', 'confirmSpec', 'cancel'],
  SPEC_CONFIRMED: ['generatePlan', 'cancel'],
  PLAN_GENERATED: ['commentPlan', 'confirmPlan', 'reviseSpec', 'cancel'],
  PLAN_CONFIRMED: ['revisePlan', 'generateCode'],
  CODE_GENERATED: ['editCode', 'regenerate', 'reviewPass', 'reviewReject'],
  CODE_REVIEWED: ['editCode', 'regenerate', 'runTest'],
  TESTED: ['editCode', 'regenerate', 'confirmTest'],
  TEST_CONFIRMED: ['deploy'],
  DEPLOYED: ['viewApp', 'rollback', 'offline'],
  PUBLISHED: ['viewApp', 'rollback', 'offline'],
  PORTAL_MATCHABLE: ['viewApp', 'rollback', 'offline'],
  CANCELLED: [],
};

const ACTION_PERMISSION: Record<string, string> = {
  editSpec: 'dev.spec.edit',
  confirmSpec: 'dev.spec.confirm',
  generatePlan: 'dev.plan.edit',
  commentPlan: 'dev.plan.comment',
  confirmPlan: 'dev.plan.confirm',
  revisePlan: 'dev.plan.edit',
  generateCode: 'dev.code.generate',
  editCode: 'dev.code.edit',
  regenerate: 'dev.code.generate',
  reviewPass: 'dev.code.review',
  reviewReject: 'dev.code.review',
  runTest: 'dev.test.run',
  confirmTest: 'dev.test.confirm',
  deploy: 'app.deploy',
  rollback: 'app.rollback',
  offline: 'app.offline',
};

function allowedActionsFor(state: string, permissions: readonly string[]): string[] {
  const base = ALLOWED_ACTIONS[state] ?? [];
  return base.filter((action) => {
    const perm = ACTION_PERMISSION[action];
    return !perm || permissions.includes(perm);
  });
}

function toDto(row: DevSessionRow): DevSessionDto {
  return {
    id: row.id,
    title: row.title,
    state: row.state,
    createdBy: row.created_by,
    specId: row.spec_id,
    planId: row.plan_id,
    codeVersionId: row.code_version_id,
    testRunId: row.test_run_id,
    deploymentId: row.deployment_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toMessageDto(row: DevMessageRow): DevMessageDto {
  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role as DevMessageDto['role'],
    content: row.content,
    createdAt: row.created_at.toISOString(),
  };
}

function normalizeMissingItems(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

function toSpecDto(row: ModuleSpecRow): ModuleSpecVersionDto {
  return {
    id: row.id,
    sessionId: row.session_id,
    version: row.version,
    status: row.status === 'confirmed' ? 'confirmed' : 'draft',
    content: (isPlainJsonObject(row.content) ? row.content : {}) as Record<string, unknown>,
    contentHash: row.content_hash,
    missingItems: normalizeMissingItems(row.missing_items),
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
  };
}

function isUniqueViolation(err: unknown): boolean {
  return err !== null && typeof err === 'object' && (err as { code?: unknown }).code === '23505';
}

const SESSION_COLUMNS =
  'id, title, state::text AS state, created_by, spec_id, plan_id, code_version_id, test_run_id, deployment_id, created_at, updated_at';

const SPEC_COLUMNS =
  'id, tenant_id, session_id, version, content, status::text AS status, content_hash, missing_items, created_by, confirmed_by, confirmed_at, created_at';

interface IdempotencyRow {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  expires_at: Date;
}

const ACTING_ROLE_PRIORITY = ['developer', 'requester', 'platform_admin'] as const;

@Injectable()
export class DevSessionsService {
  /** 测试可注入 fetch；默认运行时取全局 fetch。 */
  fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init);

  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ModelConfigResolver) private readonly resolver: ModelConfigResolver,
  ) {}

  async list(auth: AuthContext, query: { limit?: unknown; cursor?: unknown }): Promise<{ items: DevSessionDto[]; nextCursor: string | null }> {
    if (!auth.permissions.includes('dev.request.create')) throw new ApiError('forbidden');
    const page: PageQuery = parsePageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      const params: unknown[] = [auth.userId, page.limit + 1];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = 'AND (created_at, id) < ($3::timestamptz, $4::uuid)';
      }
      const { rows } = await client.query<DevSessionRow>(
        `SELECT ${SESSION_COLUMNS} FROM dev_sessions
         WHERE created_by = $1 ${cursorSql}
         ORDER BY created_at DESC, id DESC LIMIT $2`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map(toDto),
        nextCursor: hasMore && last ? encodeCursor(last.created_at, last.id) : null,
      };
    });
  }

  async create(auth: AuthContext, body: unknown): Promise<DevSessionDto> {
    if (!auth.permissions.includes('dev.request.create')) throw new ApiError('forbidden');
    const input = createSchema.parse(body ?? {});
    const id = randomUUID();
    return this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<DevSessionRow>(
        `INSERT INTO dev_sessions (id, tenant_id, title, state, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, 'DRAFT', $4, now(), now())
         RETURNING ${SESSION_COLUMNS}`,
        [id, auth.tenantId, input.title ?? null, auth.userId],
      );
      await insertAudit(client, auth.tenantId, 'dev.session.started', { title: input.title ?? null }, { sessionId: id });
      return toDto(rows[0]);
    });
  }

  async get(auth: AuthContext, rawId: string): Promise<DevSessionDetailDto> {
    const id = uuid.parse(rawId);
    const canReadAll = auth.permissions.includes('platform.audit.read');
    return this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<DevSessionRow>(
        `SELECT ${SESSION_COLUMNS} FROM dev_sessions
         WHERE id = $1 AND (created_by = $2 OR $3::boolean)`,
        [id, auth.userId, canReadAll],
      );
      if (rows.length === 0) throw new ApiError('not_found');
      const row = rows[0];
      return {
        ...toDto(row),
        allowedActions: allowedActionsFor(row.state, auth.permissions),
        canDeploy: row.state === 'TEST_CONFIRMED' && auth.permissions.includes('app.deploy'),
      };
    });
  }

  async listMessages(
    auth: AuthContext,
    rawId: string,
    query: { limit?: unknown; cursor?: unknown },
  ): Promise<{ items: DevMessageDto[]; nextCursor: string | null }> {
    const id = uuid.parse(rawId);
    const page = parsePageQuery(query ?? {});
    const canReadAll = auth.permissions.includes('platform.audit.read');
    return this.db.withUserContext(auth, async (client) => {
      const { rows: visible } = await client.query<{ id: string }>(
        `SELECT id FROM dev_sessions WHERE id = $1 AND (created_by = $2 OR $3::boolean)`,
        [id, auth.userId, canReadAll],
      );
      if (!visible[0]) throw new ApiError('not_found');

      const params: unknown[] = [id, page.limit + 1];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = 'AND (created_at, id) > ($3::timestamptz, $4::uuid)';
      }
      const { rows } = await client.query<DevMessageRow & { created_at_cursor: string }>(
        `SELECT id, session_id, role, content, created_at,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
         FROM dev_messages
         WHERE session_id = $1 ${cursorSql}
         ORDER BY created_at ASC, id ASC
         LIMIT $2`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map(toMessageDto),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async getSpec(auth: AuthContext, rawId: string): Promise<ModuleSpecVersionDto> {
    const id = uuid.parse(rawId);
    const canReadAll = auth.permissions.includes('platform.audit.read');
    return this.db.withUserContext(auth, async (client) => {
      const { rows: sessions } = await client.query<{ id: string; spec_id: string | null }>(
        `SELECT id, spec_id FROM dev_sessions WHERE id = $1 AND (created_by = $2 OR $3::boolean)`,
        [id, auth.userId, canReadAll],
      );
      const session = sessions[0];
      if (!session) throw new ApiError('not_found');
      let specRow: ModuleSpecRow | undefined;
      if (session.spec_id) {
        const { rows } = await client.query<ModuleSpecRow>(
          `SELECT ${SPEC_COLUMNS} FROM module_specs WHERE id = $1 AND session_id = $2`,
          [session.spec_id, id],
        );
        specRow = rows[0];
      }
      if (!specRow) {
        const { rows } = await client.query<ModuleSpecRow>(
          `SELECT ${SPEC_COLUMNS} FROM module_specs WHERE session_id = $1 ORDER BY version DESC LIMIT 1`,
          [id],
        );
        specRow = rows[0];
      }
      if (!specRow) throw new ApiError('not_found');
      return toSpecDto(specRow);
    });
  }

  async addMessage(auth: AuthContext, rawId: string, body: unknown): Promise<AddMessageResponse> {
    if (!auth.permissions.includes('dev.request.create')) throw new ApiError('forbidden');
    const id = uuid.parse(rawId);
    const input = messageSchema.parse(body ?? {});

    const context = await this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<{ id: string; state: string; created_by: string }>(
        'SELECT id, state::text AS state, created_by FROM dev_sessions WHERE id = $1',
        [id],
      );
      const session = rows[0];
      if (!session) throw new ApiError('not_found');
      if (session.created_by !== auth.userId) throw new ApiError('forbidden');
      if (session.state !== 'DRAFT') throw new ApiError('invalid_transition', '仅 DRAFT 状态可发送消息');

      const { rows: specRows } = await client.query<{ content: unknown }>(
        `SELECT content FROM module_specs
         WHERE session_id = $1 AND status = 'draft'
         ORDER BY version DESC LIMIT 1`,
        [id],
      );
      const { rows: msgRows } = await client.query<{ role: string; content: string }>(
        `SELECT role, content FROM (
           SELECT id, role, content, created_at FROM dev_messages
           WHERE session_id = $1
           ORDER BY created_at DESC, id DESC
           LIMIT $2
         ) recent
         ORDER BY created_at ASC, id ASC`,
        [id, F17_RECENT_MESSAGE_LIMIT],
      );
      return { currentSpec: specRows[0]?.content ?? null, recentMessages: msgRows };
    });

    let config;
    try {
      config = await this.resolver.resolve(auth);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'model_unavailable') throw err;
      throw new ApiError('model_unavailable', '模型未配置或暂不可用，请稍后重试或改用手工填写规约');
    }
    if (!config) {
      throw new ApiError('model_unavailable', '模型未配置或暂不可用，请稍后重试或改用手工填写规约');
    }

    let llm;
    try {
      llm = await callF17Chat(
        config,
        { currentSpec: context.currentSpec, recentMessages: context.recentMessages, input: input.content },
        this.fetchImpl,
      );
    } catch {
      throw new ApiError('model_unavailable', '模型调用失败或输出不合规，请稍后重试或改用手工填写规约');
    }

    const userMessageId = randomUUID();
    const assistantMessageId = randomUUID();
    try {
      return await this.db.withUserContext(auth, async (client) => {
        const { rows: sessionRows } = await client.query<{ id: string; state: string; created_by: string }>(
          'SELECT id, state::text AS state, created_by FROM dev_sessions WHERE id = $1',
          [id],
        );
        const session = sessionRows[0];
        if (!session) throw new ApiError('not_found');
        if (session.created_by !== auth.userId) throw new ApiError('forbidden');
        if (session.state !== 'DRAFT') throw new ApiError('invalid_transition', '仅 DRAFT 状态可发送消息');

        const { rows: userRows } = await client.query<DevMessageRow>(
          `INSERT INTO dev_messages (id, session_id, tenant_id, role, content, created_at)
           VALUES ($1, $2, $3, 'user', $4, clock_timestamp())
           RETURNING id, session_id, role, content, created_at`,
          [userMessageId, id, auth.tenantId, input.content],
        );
        const { rows: assistantRows } = await client.query<DevMessageRow>(
          `INSERT INTO dev_messages (id, session_id, tenant_id, role, content, created_at)
           VALUES ($1, $2, $3, 'assistant', $4,
                   GREATEST(clock_timestamp(), (SELECT created_at + interval '1 microsecond' FROM dev_messages WHERE id = $5)))
           RETURNING id, session_id, role, content, created_at`,
          [assistantMessageId, id, auth.tenantId, llm.reply, userMessageId],
        );

        let specDto: ModuleSpecVersionDto | null = null;
        if (llm.spec !== null) {
          const contentHash = sha256Hex(canonicalJson(llm.spec));
          const { rows: versionRows } = await client.query<{ max_version: number }>(
            'SELECT COALESCE(MAX(version), 0)::int AS max_version FROM module_specs WHERE session_id = $1',
            [id],
          );
          const nextVersion = versionRows[0].max_version + 1;
          const specId = randomUUID();
          await client.query(
            "UPDATE module_specs SET status = 'superseded' WHERE session_id = $1 AND status = 'draft'",
            [id],
          );
          const { rows: specRows } = await client.query<ModuleSpecRow>(
            `INSERT INTO module_specs
               (id, tenant_id, session_id, version, content, status, content_hash, missing_items, created_by, created_at)
             VALUES ($1, $2, $3, $4, $5::jsonb, 'draft', $6, $7::jsonb, $8, now())
             RETURNING ${SPEC_COLUMNS}`,
            [
              specId,
              auth.tenantId,
              id,
              nextVersion,
              JSON.stringify(llm.spec),
              contentHash,
              JSON.stringify(llm.missingItems),
              auth.userId,
            ],
          );
          await client.query(
            'UPDATE dev_sessions SET spec_id = $1, updated_at = now() WHERE id = $2',
            [specId, id],
          );
          await insertAudit(
            client,
            auth.tenantId,
            'dev.spec.updated',
            {
              specVersion: nextVersion,
              specId,
              contentHash,
              missingCount: llm.missingItems.length,
              source: 'llm',
              promptVersion: llm.promptVersion,
            },
            { sessionId: id },
          );
          specDto = toSpecDto(specRows[0]);
        } else {
          await client.query('UPDATE dev_sessions SET updated_at = now() WHERE id = $1', [id]);
        }

        const userDto = toMessageDto(userRows[0]);
        const assistantDto = toMessageDto(assistantRows[0]);
        return {
          id: userDto.id,
          sessionId: userDto.sessionId,
          role: userDto.role,
          content: userDto.content,
          createdAt: userDto.createdAt,
          assistant: assistantDto,
          spec: specDto,
          missingItems: specDto ? specDto.missingItems : [],
        };
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (isUniqueViolation(err)) throw new ApiError('conflict', '规约版本并发冲突，请重试');
      throw err;
    }
  }

  async patchSpec(auth: AuthContext, rawId: string, body: unknown): Promise<ModuleSpecVersionDto> {
    if (!auth.permissions.includes('dev.spec.edit')) throw new ApiError('forbidden');
    const id = uuid.parse(rawId);
    const input = patchSpecSchema.parse(body ?? {});
    const missingItems = input.missingItems ?? [];
    const contentHash = sha256Hex(canonicalJson(input.content));
    try {
      return await this.db.withUserContext(auth, async (client) => {
        const { rows: sessionRows } = await client.query<{ id: string; state: string; created_by: string }>(
          'SELECT id, state::text AS state, created_by FROM dev_sessions WHERE id = $1',
          [id],
        );
        const session = sessionRows[0];
        if (!session) throw new ApiError('not_found');
        if (session.created_by !== auth.userId) throw new ApiError('forbidden');
        if (session.state !== 'DRAFT') throw new ApiError('invalid_transition', '仅 DRAFT 状态可编辑规约草稿');

        const { rows: versionRows } = await client.query<{ max_version: number }>(
          'SELECT COALESCE(MAX(version), 0)::int AS max_version FROM module_specs WHERE session_id = $1',
          [id],
        );
        const nextVersion = versionRows[0].max_version + 1;
        const specId = randomUUID();
        await client.query(
          "UPDATE module_specs SET status = 'superseded' WHERE session_id = $1 AND status = 'draft'",
          [id],
        );
        const { rows: specRows } = await client.query<ModuleSpecRow>(
          `INSERT INTO module_specs
             (id, tenant_id, session_id, version, content, status, content_hash, missing_items, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, 'draft', $6, $7::jsonb, $8, now())
           RETURNING ${SPEC_COLUMNS}`,
          [
            specId,
            auth.tenantId,
            id,
            nextVersion,
            JSON.stringify(input.content),
            contentHash,
            JSON.stringify(missingItems),
            auth.userId,
          ],
        );
        await client.query(
          'UPDATE dev_sessions SET spec_id = $1, updated_at = now() WHERE id = $2',
          [specId, id],
        );
        await insertAudit(
          client,
          auth.tenantId,
          'dev.spec.updated',
          {
            specVersion: nextVersion,
            specId,
            contentHash,
            missingCount: missingItems.length,
            source: 'manual',
          },
          { sessionId: id },
        );
        return toSpecDto(specRows[0]);
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (isUniqueViolation(err)) throw new ApiError('conflict', '规约版本并发冲突，请重试');
      throw err;
    }
  }

  private async lookupIdempotency(
    auth: AuthContext,
    key: string,
    hash: string,
  ):
    Promise<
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
      return { kind: 'in_progress' as const };
    });
  }

  private async reserveIdempotency(
    auth: AuthContext,
    key: string,
    hash: string,
  ): Promise<{ status: number; body: unknown } | null> {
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

  async confirmSpec(
    auth: AuthContext,
    rawId: string,
    rawIdempotencyKey: string | undefined,
    body: unknown,
  ): Promise<ConfirmSpecResponse> {
    if (!auth.permissions.includes('dev.spec.confirm')) throw new ApiError('forbidden');
    const id = uuid.parse(rawId);
    const key = parseIdempotencyKey(rawIdempotencyKey);
    const bodyForHash = body ?? {};
    const hash = sha256Hex(`POST\n/api/v1/dev/sessions/${id}/spec/confirm\n${canonicalJson(bodyForHash)}`);

    const existing = await this.lookupIdempotency(auth, key, hash);
    if (existing.kind === 'replay') return existing.body as ConfirmSpecResponse;
    if (existing.kind === 'in_progress') {
      throw new ApiError('conflict', '相同 Idempotency-Key 的请求正在处理中，请稍后重试');
    }

    confirmBodySchema.parse(bodyForHash);
    const replay = await this.reserveIdempotency(auth, key, hash);
    if (replay) return replay.body as ConfirmSpecResponse;

    try {
      const result = await this.db.withUserContext(auth, async (client) => {
        const { rows: sessionRows } = await client.query<{
          id: string;
          state: string;
          created_by: string;
          spec_id: string | null;
        }>(
          'SELECT id, state::text AS state, created_by, spec_id FROM dev_sessions WHERE id = $1 FOR UPDATE',
          [id],
        );
        const session = sessionRows[0];
        if (!session) throw new ApiError('not_found');
        if (session.created_by !== auth.userId) throw new ApiError('forbidden');
        if (session.state === 'SPEC_CONFIRMED') throw new ApiError('artifact_immutable', '规约已确认冻结，不可重复确认');
        if (session.state !== 'DRAFT') throw new ApiError('invalid_transition', '仅 DRAFT 状态可确认规约');

        let target: ModuleSpecRow | undefined;
        if (session.spec_id) {
          const { rows } = await client.query<ModuleSpecRow>(
            `SELECT ${SPEC_COLUMNS} FROM module_specs WHERE id = $1 AND session_id = $2`,
            [session.spec_id, id],
          );
          target = rows[0];
        }
        if (!target) {
          const { rows } = await client.query<ModuleSpecRow>(
            `SELECT ${SPEC_COLUMNS} FROM module_specs
             WHERE session_id = $1 AND status = 'draft'
             ORDER BY version DESC LIMIT 1`,
            [id],
          );
          target = rows[0];
        }
        if (target?.status === 'confirmed') {
          throw new ApiError('artifact_immutable', '规约已确认冻结，不可重复确认');
        }
        if (!target || target.status !== 'draft') {
          await insertAudit(
            client,
            auth.tenantId,
            'dev.guard.violation',
            { gate: 'G1', reason: 'no_draft_spec' },
            { sessionId: id },
          );
          return { kind: 'guard' as const, error: new ApiError('conflict', '尚无可确认的规约草稿') };
        }

        const missingItems = normalizeMissingItems(target.missing_items);
        if (missingItems.length > 0) {
          await insertAudit(
            client,
            auth.tenantId,
            'dev.guard.violation',
            { gate: 'G1', reason: 'missing_items', missingCount: missingItems.length },
            { sessionId: id },
          );
          return {
            kind: 'guard' as const,
            error: new ApiError('conflict', `规约仍有 ${missingItems.length} 项缺项，不能确认`),
          };
        }

        try {
          validateModuleSpec(target.content);
        } catch (err) {
          const issues = err instanceof ModuleSpecValidationError ? err.issues : [];
          const problemErrors: ProblemErrors[] = issues.map((issue) => ({
            field: issue.path || '(root)',
            code: 'invalid',
            message: issue.message,
          }));
          await insertAudit(
            client,
            auth.tenantId,
            'dev.guard.violation',
            { gate: 'G1', reason: 'validation_failed', errorCount: issues.length },
            { sessionId: id },
          );
          return {
            kind: 'guard' as const,
            error: new ApiError('validation_failed', '规约校验失败，请修正后重试', problemErrors),
          };
        }

        const actingRole =
          ACTING_ROLE_PRIORITY.find((roleKey) => auth.roles.includes(roleKey)) ?? auth.roles[0] ?? 'developer';

        const { rows: updatedSpecs } = await client.query<ModuleSpecRow>(
          `UPDATE module_specs
           SET status = 'confirmed', confirmed_by = $1, confirmed_at = now()
           WHERE id = $2 AND session_id = $3
           RETURNING ${SPEC_COLUMNS}`,
          [auth.userId, target.id, id],
        );
        const confirmedSpec = updatedSpecs[0];
        await client.query(
          `INSERT INTO dev_confirmations
             (id, tenant_id, session_id, gate, artifact_type, artifact_id, artifact_version, content_hash,
              confirmed_by, acting_role, confirmed_at)
           VALUES ($1, $2, $3, 'G1', 'ModuleSpec', $4, $5, $6, $7, $8, now())`,
          [
            randomUUID(),
            auth.tenantId,
            id,
            confirmedSpec.id,
            confirmedSpec.version,
            confirmedSpec.content_hash,
            auth.userId,
            actingRole,
          ],
        );
        await client.query(
          `UPDATE dev_sessions SET state = 'SPEC_CONFIRMED', spec_id = $1, updated_at = now() WHERE id = $2`,
          [confirmedSpec.id, id],
        );
        await insertAudit(
          client,
          auth.tenantId,
          'dev.spec.confirmed',
          {
            specVersion: confirmedSpec.version,
            contentHash: confirmedSpec.content_hash,
            actingRole,
          },
          { sessionId: id },
        );

        const responseBody: ConfirmSpecResponse = {
          state: 'SPEC_CONFIRMED',
          spec: toSpecDto(confirmedSpec),
        };
        await client.query(
          `UPDATE idempotency_keys
           SET response_status = 200, response_body = $1::jsonb
           WHERE tenant_id = $2 AND key = $3 AND request_hash = $4 AND response_status IS NULL`,
          [JSON.stringify(responseBody), auth.tenantId, key, hash],
        );
        return { kind: 'ok' as const, response: responseBody };
      });
      if (result.kind === 'guard') throw result.error;
      return result.response;
    } catch (err) {
      await this.releaseReservation(auth, key);
      throw err;
    }
  }
}
