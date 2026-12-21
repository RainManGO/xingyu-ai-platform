import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.service';
import { insertAudit } from '../common/audit';
import { ApiError } from '../common/errors/api-error';
import { encodeCursor, parsePageQuery, type PageQuery } from '../common/pagination';
import { DatabaseService } from '../database/database.service';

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

const createSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

const messageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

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

const SESSION_COLUMNS =
  'id, title, state::text AS state, created_by, spec_id, plan_id, code_version_id, test_run_id, deployment_id, created_at, updated_at';

@Injectable()
export class DevSessionsService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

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

  async addMessage(auth: AuthContext, rawId: string, body: unknown): Promise<{
    id: string;
    sessionId: string;
    role: string;
    content: string;
    createdAt: string;
  }> {
    if (!auth.permissions.includes('dev.request.create')) throw new ApiError('forbidden');
    const id = uuid.parse(rawId);
    const input = messageSchema.parse(body ?? {});
    const messageId = randomUUID();
    return this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<{ id: string; state: string; created_by: string }>(
        'SELECT id, state::text AS state, created_by FROM dev_sessions WHERE id = $1',
        [id],
      );
      const session = rows[0];
      if (!session) throw new ApiError('not_found');
      if (session.created_by !== auth.userId) throw new ApiError('forbidden');
      if (session.state !== 'DRAFT') throw new ApiError('invalid_transition', '仅 DRAFT 状态可发送消息');
      const { rows: inserted } = await client.query<{ id: string; session_id: string; role: string; content: string; created_at: Date }>(
        `INSERT INTO dev_messages (id, session_id, tenant_id, role, content, created_at)
         VALUES ($1, $2, $3, 'user', $4, now())
         RETURNING id, session_id, role, content, created_at`,
        [messageId, id, auth.tenantId, input.content],
      );
      await client.query('UPDATE dev_sessions SET updated_at = now() WHERE id = $1', [id]);
      const row = inserted[0];
      return {
        id: row.id,
        sessionId: row.session_id,
        role: row.role,
        content: row.content,
        createdAt: row.created_at.toISOString(),
      };
    });
  }
}
