import { Inject, Injectable } from '@nestjs/common';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { PoolClient } from 'pg';
import type { AuthContext } from '../auth/auth.service';
import {
  CAPABILITY_FROM,
  CAPABILITY_SELECT,
  toCapabilityRecord,
} from '../capability/capability';
import { ApiError } from '../common/errors/api-error';
import { encodeCursor, parsePageQuery, type PageQuery } from '../common/pagination';
import { FilesService, type FileDto } from '../files/files.service';
import type { DevSessionDto } from '../dev-sessions/dev-sessions.service';
import { DatabaseService } from '../database/database.service';
import { redactValue, scrubLogText } from './redact';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOG_MAX_BYTES = 1024 * 1024;

function pageQuery(query: { limit?: unknown; cursor?: unknown }): PageQuery {
  return parsePageQuery(query ?? {});
}

function requirePerm(auth: AuthContext, permission: string): void {
  if (!auth.permissions.includes(permission)) throw new ApiError('forbidden');
}

export interface AdminUserDto {
  id: string;
  tenantId: string;
  displayName: string | null;
  email: string | null;
  username: string | null;
  departmentId: string | null;
  departmentName: string | null;
  status: string;
  roles: string[];
  createdAt: string;
}

export interface AdminRoleDto {
  id: string;
  tenantId: string | null;
  key: string;
  name: string;
  permissions: string[];
}

export interface AdminPermissionDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export interface AdminCapabilityDto {
  id: string;
  key: string;
  name: string;
  type: 'page' | 'tool';
  permissionCode: string;
  status: string;
  applicationId: string | null;
  source: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuditEventDto {
  id: string;
  tenantId: string;
  eventType: string;
  actorId: string | null;
  sessionId: string | null;
  capabilityKey: string | null;
  params: unknown;
  result: string | null;
  createdAt: string;
}

export interface AdminTodoDto {
  id: string;
  tenantId: string;
  userId: string;
  type: string;
  refType: string;
  refId: string;
  title: string;
  source: string;
  status: string;
  dueHint: string | null;
  doneAt: string | null;
  reassignedFrom: string | null;
  createdAt: string;
}

export interface AdminApplicationDto {
  id: string;
  tenantId: string;
  key: string;
  name: string;
  status: string;
  activeDeploymentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminDeploymentDto {
  id: string;
  applicationId: string;
  codeVersionId: string;
  mode: string;
  status: string;
  templateVersion: string;
  imageTag: string;
  errorCode: string | null;
  errorMessage: string | null;
  logsRef: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface DeploymentLogsDto {
  deploymentId: string;
  items: string[];
  truncated: boolean;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

@Injectable()
export class AdminService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(FilesService) private readonly files: FilesService,
  ) {}

  async listUsers(auth: AuthContext, query: { limit?: unknown; cursor?: unknown }): Promise<Page<AdminUserDto>> {
    requirePerm(auth, 'platform.identity.manage');
    const page = pageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      const params: unknown[] = [auth.tenantId];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = `AND (u.created_at, u.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<{
        id: string;
        tenant_id: string;
        display_name: string | null;
        email: string | null;
        department_id: string | null;
        department_name: string | null;
        status: string | null;
        created_at: Date;
        created_at_cursor: string;
        roles: string[];
      }>(
        `SELECT u.id, u.tenant_id, u.display_name, u.email, u.department_id,
                d.name AS department_name, u.status, u.created_at,
                to_char(u.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor,
                COALESCE((
                  SELECT array_agg(r.key ORDER BY r.key)
                  FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                  WHERE ur.user_id = u.id
                ), '{}') AS roles
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id AND d.tenant_id = u.tenant_id
         WHERE u.tenant_id = $1 ${cursorSql}
         ORDER BY u.created_at DESC, u.id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => ({
          id: row.id,
          tenantId: row.tenant_id,
          displayName: row.display_name,
          email: row.email,
          username: row.email,
          departmentId: row.department_id,
          departmentName: row.department_name,
          status: row.status ?? 'active',
          roles: row.roles ?? [],
          createdAt: row.created_at.toISOString(),
        })),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async listRoles(auth: AuthContext, query: { limit?: unknown; cursor?: unknown }): Promise<Page<AdminRoleDto>> {
    requirePerm(auth, 'platform.identity.manage');
    const page = pageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      const params: unknown[] = [auth.tenantId];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = `AND (r.created_at, r.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<{
        id: string;
        tenant_id: string | null;
        key: string;
        name: string;
        created_at: Date;
        created_at_cursor: string;
        permissions: string[];
      }>(
        `SELECT r.id, r.tenant_id, r.key, r.name, r.created_at,
                to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor,
                COALESCE((
                  SELECT array_agg(p.code ORDER BY p.code)
                  FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
                  WHERE rp.role_id = r.id
                ), '{}') AS permissions
         FROM roles r
         WHERE r.tenant_id = $1 ${cursorSql}
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => ({
          id: row.id,
          tenantId: row.tenant_id,
          key: row.key,
          name: row.name,
          permissions: row.permissions ?? [],
        })),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async listPermissions(auth: AuthContext, query: { limit?: unknown; cursor?: unknown }): Promise<Page<AdminPermissionDto>> {
    requirePerm(auth, 'platform.identity.manage');
    const page = pageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      const params: unknown[] = [];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = `WHERE (created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<{
        id: string;
        code: string;
        name: string;
        description: string | null;
        created_at: Date;
        created_at_cursor: string;
      }>(
        `SELECT id, code, name, description, created_at,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor FROM permissions
         ${cursorSql}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          description: row.description,
        })),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async listCapabilities(auth: AuthContext, query: { limit?: unknown; cursor?: unknown }): Promise<Page<AdminCapabilityDto>> {
    requirePerm(auth, 'platform.capability.write');
    const page = pageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      type CapRow = Parameters<typeof toCapabilityRecord>[0] & { created_at_cursor: string };
      const params: unknown[] = [auth.tenantId];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = `AND (c.created_at, c.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<CapRow>(
        `SELECT ${CAPABILITY_SELECT}, to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor ${CAPABILITY_FROM}
         WHERE c.tenant_id = $1 ${cursorSql}
         ORDER BY c.created_at DESC, c.id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => {
          const cap = toCapabilityRecord(row);
          const dto: AdminCapabilityDto = {
            id: cap.id,
            key: cap.key,
            name: cap.name,
            type: cap.type,
            permissionCode: cap.permissionCode,
            status: cap.status,
            applicationId: cap.applicationId,
            source: cap.source ?? 'seed',
            createdAt: cap.createdAt.toISOString(),
            updatedAt: cap.updatedAt.toISOString(),
          };
          if (cap.description !== null) dto.description = cap.description;
          return dto;
        }),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async listAuditEvents(
    auth: AuthContext,
    query: { actorId?: unknown; eventType?: unknown; limit?: unknown; cursor?: unknown },
  ): Promise<Page<AdminAuditEventDto>> {
    requirePerm(auth, 'platform.audit.read');
    const page = pageQuery(query);
    const actorId = typeof query.actorId === 'string' && query.actorId.length > 0 ? query.actorId : undefined;
    const eventType = typeof query.eventType === 'string' && query.eventType.length > 0 ? query.eventType : undefined;
    return this.db.withUserContext(auth, async (client) => {
      const params: unknown[] = [auth.tenantId];
      const conditions = ['tenant_id = $1'];
      if (actorId !== undefined) {
        params.push(actorId);
        conditions.push(`COALESCE(params->>'actorId', params->>'userId') = $${params.length}`);
      }
      if (eventType !== undefined) {
        params.push(eventType);
        conditions.push(`event_type = $${params.length}`);
      }
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        conditions.push(
          `(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<{
        id: string;
        tenant_id: string;
        event_type: string;
        capability_key: string | null;
        session_id: string | null;
        result: string | null;
        params: unknown;
        created_at: Date;
        created_at_cursor: string;
        actor_id: string | null;
      }>(
        `SELECT id, tenant_id, event_type, capability_key, session_id, result::text AS result, params, created_at,
                COALESCE(params->>'actorId', params->>'userId') AS actor_id,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
         FROM audit_events
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => ({
          id: row.id,
          tenantId: row.tenant_id,
          eventType: row.event_type,
          actorId: row.actor_id,
          sessionId: row.session_id,
          capabilityKey: row.capability_key,
          params: row.params === null ? undefined : redactValue(row.params),
          result: row.result,
          createdAt: row.created_at.toISOString(),
        })),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async listTodos(
    auth: AuthContext,
    query: { status?: unknown; limit?: unknown; cursor?: unknown },
  ): Promise<Page<AdminTodoDto>> {
    const page = pageQuery(query);
    const status = typeof query.status === 'string' && query.status.length > 0 ? query.status : undefined;
    return this.db.withUserContext(auth, async (client) => {
      const perms = auth.permissions;
      const params: unknown[] = [
        auth.tenantId,
        auth.userId,
        perms.includes('trip.request.approve'),
        perms.includes('dev.spec.confirm'),
        perms.includes('dev.plan.confirm'),
        perms.includes('dev.code.review'),
        perms.includes('dev.test.confirm'),
        perms.includes('app.deploy'),
      ];
      const conditions = [
        'tenant_id = $1',
        'user_id = $2',
        `CASE type
           WHEN 'trip_approval' THEN $3::boolean
           WHEN 'trip.approval' THEN $3::boolean
           WHEN 'dev.spec_confirm' THEN $4::boolean
           WHEN 'dev.plan_confirm' THEN $5::boolean
           WHEN 'dev.code_review' THEN $6::boolean
           WHEN 'dev.test_confirm' THEN $7::boolean
           WHEN 'deploy_failure' THEN $8::boolean
           ELSE true
         END`,
      ];
      if (status !== undefined) {
        params.push(status);
        conditions.push(`status::text = $${params.length}`);
      }
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        conditions.push(
          `(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<{
        id: string;
        tenant_id: string;
        user_id: string;
        type: string;
        ref_type: string;
        ref_id: string;
        title: string;
        source: string;
        status: string;
        due_hint: string | null;
        done_at: Date | null;
        reassigned_from: string | null;
        created_at: Date;
        created_at_cursor: string;
      }>(
        `SELECT id, tenant_id, user_id, type, ref_type, ref_id, title, source, status::text AS status,
                due_hint, done_at, reassigned_from, created_at,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
         FROM todo_tasks
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => ({
          id: row.id,
          tenantId: row.tenant_id,
          userId: row.user_id,
          type: row.type,
          refType: row.ref_type,
          refId: row.ref_id,
          title: row.title,
          source: row.source,
          status: row.status,
          dueHint: row.due_hint,
          doneAt: row.done_at ? row.done_at.toISOString() : null,
          reassignedFrom: row.reassigned_from,
          createdAt: row.created_at.toISOString(),
        })),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async listDevSessions(
    auth: AuthContext,
    query: { limit?: unknown; cursor?: unknown },
  ): Promise<Page<DevSessionDto>> {
    requirePerm(auth, 'platform.audit.read');
    const page = pageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      const params: unknown[] = [auth.tenantId];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = `AND (created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<{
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
        created_at_cursor: string;
      }>(
        `SELECT id, title, state::text AS state, created_by, spec_id, plan_id, code_version_id,
                test_run_id, deployment_id, created_at, updated_at,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
         FROM dev_sessions
         WHERE tenant_id = $1 ${cursorSql}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => ({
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
        })),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async listFiles(auth: AuthContext, query: { limit?: unknown; cursor?: unknown }): Promise<Page<FileDto>> {
    return this.files.listAccessible(auth, query);
  }

  async listApps(auth: AuthContext, query: { limit?: unknown; cursor?: unknown }): Promise<Page<AdminApplicationDto>> {
    requirePerm(auth, 'app.deploy');
    const page = pageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      const params: unknown[] = [auth.tenantId];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = `AND (created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<{
        id: string;
        tenant_id: string;
        key: string;
        name: string;
        status: string;
        active_deployment_id: string | null;
        created_at: Date;
        updated_at: Date;
        created_at_cursor: string;
      }>(
        `SELECT id, tenant_id, key, name, status::text AS status, active_deployment_id, created_at, updated_at,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
         FROM applications
         WHERE tenant_id = $1 ${cursorSql}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => ({
          id: row.id,
          tenantId: row.tenant_id,
          key: row.key,
          name: row.name,
          status: row.status,
          activeDeploymentId: row.active_deployment_id,
          createdAt: row.created_at.toISOString(),
          updatedAt: row.updated_at.toISOString(),
        })),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async getApp(auth: AuthContext, key: string): Promise<AdminApplicationDto> {
    requirePerm(auth, 'app.deploy');
    return this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<{
        id: string;
        tenant_id: string;
        key: string;
        name: string;
        status: string;
        active_deployment_id: string | null;
        created_at: Date;
        updated_at: Date;
      }>(
        `SELECT id, tenant_id, key, name, status::text AS status, active_deployment_id, created_at, updated_at
         FROM applications WHERE key = $1 AND tenant_id = $2 LIMIT 1`,
        [key, auth.tenantId],
      );
      const row = rows[0];
      if (!row) throw new ApiError('not_found');
      return {
        id: row.id,
        tenantId: row.tenant_id,
        key: row.key,
        name: row.name,
        status: row.status,
        activeDeploymentId: row.active_deployment_id,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      };
    });
  }

  private async findAppRow(
    client: PoolClient,
    auth: AuthContext,
    key: string,
  ): Promise<{ id: string; db_password: string | null } | null> {
    const { rows } = await client.query<{ id: string; db_password: string | null }>(
      'SELECT id, db_password FROM applications WHERE key = $1 AND tenant_id = $2 LIMIT 1',
      [key, auth.tenantId],
    );
    return rows[0] ?? null;
  }

  async listDeployments(
    auth: AuthContext,
    key: string,
    query: { limit?: unknown; cursor?: unknown },
  ): Promise<Page<AdminDeploymentDto>> {
    requirePerm(auth, 'app.deploy');
    const page = pageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      const app = await this.findAppRow(client, auth, key);
      if (!app) throw new ApiError('not_found');
      const params: unknown[] = [app.id];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = `AND (created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<{
        id: string;
        application_id: string;
        code_version_id: string;
        mode: string;
        status: string;
        template_version: string;
        image_tag: string;
        error_code: string | null;
        error_message: string | null;
        logs_ref: string | null;
        started_at: Date | null;
        finished_at: Date | null;
        created_by: string;
        created_at: Date;
        created_at_cursor: string;
      }>(
        `SELECT id, application_id, code_version_id, mode::text AS mode, status::text AS status,
                template_version, image_tag, error_code, error_message, logs_ref,
                started_at, finished_at, created_by, created_at,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
         FROM app_deployments
         WHERE application_id = $1 ${cursorSql}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => ({
          id: row.id,
          applicationId: row.application_id,
          codeVersionId: row.code_version_id,
          mode: row.mode,
          status: row.status,
          templateVersion: row.template_version,
          imageTag: row.image_tag,
          errorCode: row.error_code,
          errorMessage: row.error_message,
          logsRef: row.logs_ref,
          startedAt: row.started_at ? row.started_at.toISOString() : null,
          finishedAt: row.finished_at ? row.finished_at.toISOString() : null,
          createdBy: row.created_by,
          createdAt: row.created_at.toISOString(),
        })),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  /** 兼容别名实现：GET /api/v1/apps/:key/deployments/:id/logs；契约路径为 GET /api/v1/app-deployments/:id。 */
  async getDeploymentLogs(auth: AuthContext, key: string, deploymentId: string): Promise<DeploymentLogsDto> {
    requirePerm(auth, 'app.deploy');
    if (!UUID_RE.test(deploymentId)) throw new ApiError('not_found');
    const info = await this.db.withUserContext(auth, async (client) => {
      const app = await this.findAppRow(client, auth, key);
      if (!app) throw new ApiError('not_found');
      const { rows } = await client.query<{ id: string; logs_ref: string | null }>(
        'SELECT id, logs_ref FROM app_deployments WHERE id = $1 AND application_id = $2 LIMIT 1',
        [deploymentId, app.id],
      );
      const dep = rows[0];
      if (!dep) throw new ApiError('not_found');
      return { deploymentId: dep.id, logsRef: dep.logs_ref, dbPassword: app.db_password };
    });
    return readDeploymentLogs(info.deploymentId, info.logsRef, info.dbPassword);
  }

  async getDeploymentLogsById(auth: AuthContext, deploymentId: string): Promise<DeploymentLogsDto> {
    requirePerm(auth, 'app.deploy');
    if (!UUID_RE.test(deploymentId)) throw new ApiError('not_found');
    const info = await this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<{ id: string; logs_ref: string | null; db_password: string | null }>(
        `SELECT d.id, d.logs_ref, a.db_password
         FROM app_deployments d
         JOIN applications a ON a.id = d.application_id
         WHERE d.id = $1 AND a.tenant_id = $2
         LIMIT 1`,
        [deploymentId, auth.tenantId],
      );
      const dep = rows[0];
      if (!dep) throw new ApiError('not_found');
      return { deploymentId: dep.id, logsRef: dep.logs_ref, dbPassword: dep.db_password };
    });
    return readDeploymentLogs(info.deploymentId, info.logsRef, info.dbPassword);
  }
}

async function readDeploymentLogs(
  deploymentId: string,
  logsRef: string | null,
  dbPassword: string | null,
): Promise<DeploymentLogsDto> {
  if (!logsRef) return { deploymentId, items: [], truncated: false };
  const candidates = resolveLogsCandidates(logsRef);
  let raw: Buffer | null = null;
  for (const filePath of candidates) {
    try {
      const infoStat = await stat(filePath);
      if (!infoStat.isFile()) continue;
      raw = await readFile(filePath);
      break;
    } catch {
      continue;
    }
  }
  if (raw === null) return { deploymentId, items: [], truncated: false };
  const truncated = raw.length > LOG_MAX_BYTES;
  const text = (truncated ? raw.subarray(0, LOG_MAX_BYTES) : raw).toString('utf8');
  const lines = text.length === 0 ? [] : text.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return {
    deploymentId,
    items: lines.map((line) => scrubLogText(line, dbPassword)),
    truncated,
  };
}

function resolveLogsCandidates(logsRef: string): string[] {
  const trimmed = logsRef.trim();
  if (!trimmed) return [];
  if (path.isAbsolute(trimmed)) {
    const candidates = [trimmed];
    const dataDir = process.env.XINGYU_DATA_DIR || process.env.FILE_DATA_DIR;
    if (dataDir && trimmed.startsWith('/data/')) {
      candidates.push(path.join(dataDir, trimmed.slice('/data/'.length)));
    }
    return candidates;
  }
  const base = process.env.XINGYU_DATA_DIR || process.env.FILE_DATA_DIR || process.cwd();
  return [path.resolve(base, trimmed)];
}
