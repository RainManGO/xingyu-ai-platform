import { Inject, Injectable } from '@nestjs/common';
import { access } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.service';
import { insertAudit } from '../common/audit';
import { ApiError } from '../common/errors/api-error';
import { encodeCursor, parsePageQuery } from '../common/pagination';
import { DatabaseService } from '../database/database.service';
import { parseMultipart } from './multipart';
import { FILE_STORAGE, type FileStorage } from './storage';

export const REF_TYPES = ['trip_request', 'dev_session', 'design_plan', 'test_report'] as const;
type RefType = (typeof REF_TYPES)[number];

const BASE_ATTACHMENT_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const DEV_EXTRA_MIMES = ['text/markdown', 'text/plain'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function envNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function maxFileSizeBytes(): number {
  return Math.floor(envNumber('FILE_MAX_SIZE_MB', 10) * 1024 * 1024);
}

function maxAttachmentsPerRef(): number {
  return Math.floor(envNumber('ATTACHMENT_MAX_COUNT_PER_REF', 5));
}

function tenantQuotaBytes(): number {
  return Math.floor(envNumber('TENANT_FILE_QUOTA_MB', 1024) * 1024 * 1024);
}

export function allowedMimesFor(refType: RefType): string[] {
  const envList = (process.env.FILE_MIME_ALLOWLIST ?? '')
    .split(',')
    .map((m) => m.trim().toLowerCase())
    .filter((m) => m.length > 0);
  if (envList.length > 0) return envList;
  const base = refType === 'trip_request' ? BASE_ATTACHMENT_MIMES : [...BASE_ATTACHMENT_MIMES, ...DEV_EXTRA_MIMES];
  return base;
}

export function sanitizeFileName(raw: string): string {
  const stripped = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (
    stripped.length === 0 ||
    stripped.length > 255 ||
    stripped.includes('/') ||
    stripped.includes('\\') ||
    stripped.includes('..') ||
    stripped.includes('\0')
  ) {
    throw new ApiError('validation_failed', '文件名不合法', [
      { field: 'file', code: 'format', message: '文件名须 ≤255 字符且不含 / \\ .. 或控制字符' },
    ]);
  }
  return stripped;
}

export interface FileDto {
  id: string;
  rootId: string;
  name: string;
  mime: string;
  mimeType: string;
  size: number;
  version: number;
  parentFileId: string | null;
  refType: string | null;
  refId: string | null;
  uploadedBy: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  downloadUrl: string;
}

interface FileRow {
  id: string;
  tenant_id: string;
  root_id: string;
  storage_key: string;
  storage_backend: string;
  name: string;
  mime: string;
  size: string | number;
  version: number;
  parent_file_id: string | null;
  ref_type: string | null;
  ref_id: string | null;
  uploaded_by: string;
  status: string;
  created_at: Date;
  deleted_at: Date | null;
}

const FILE_COLUMNS =
  'id, tenant_id, root_id, storage_key, storage_backend, name, mime, size, version, parent_file_id, ref_type, ref_id, uploaded_by, status::text AS status, created_at, deleted_at';

function toDto(row: FileRow): FileDto {
  const createdAt = row.created_at.toISOString();
  return {
    id: row.id,
    rootId: row.root_id,
    name: row.name,
    mime: row.mime,
    mimeType: row.mime,
    size: Number(row.size),
    version: row.version,
    parentFileId: row.parent_file_id,
    refType: row.ref_type,
    refId: row.ref_id,
    uploadedBy: row.uploaded_by,
    status: row.status,
    createdAt,
    updatedAt: createdAt,
    downloadUrl: `/api/v1/files/${row.id}/download`,
  };
}

const uploadFieldsSchema = z.object({
  refType: z.enum(REF_TYPES),
  refId: z.string().uuid(),
  rootId: z.string().uuid().optional(),
});

const renameSchema = z.object({ name: z.string().min(1).max(255) });
const listSchema = z.object({
  refType: z.enum(REF_TYPES),
  refId: z.string().uuid(),
  includeArchived: z.enum(['true', 'false']).optional(),
});

function hasAny(auth: AuthContext, perms: readonly string[]): boolean {
  return perms.some((p) => auth.permissions.includes(p));
}

@Injectable()
export class FilesService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  /**
   * 对象访问权（ADR-06 D-4）。W2 骨架：
   * - trip_request：平台角色无法直接读 app schema（Q14），按 trip.* 权限判定；W3 F32 接入应用侧归属校验。
   * - dev_session / design_plan / test_report：会话创建者或平台审计只读（platform.audit.read）。
   */
  private async assertRefAccess(
    client: PoolClient,
    auth: AuthContext,
    refType: RefType,
    refId: string,
    mode: 'read' | 'write',
  ): Promise<void> {
    if (refType === 'trip_request') {
      const needed = mode === 'write'
        ? ['trip.request.create']
        : ['trip.request.create', 'trip.request.approve', 'trip.request.reject', 'trip.request.read_all'];
      if (!hasAny(auth, needed)) throw new ApiError('forbidden');
      return;
    }
    if (!auth.permissions.some((p) => p.startsWith('dev.'))) throw new ApiError('forbidden');
    let ownerId: string | null = null;
    if (refType === 'dev_session') {
      const { rows } = await client.query<{ created_by: string }>(
        'SELECT created_by FROM dev_sessions WHERE id = $1',
        [refId],
      );
      ownerId = rows[0]?.created_by ?? null;
    } else if (refType === 'design_plan') {
      const { rows } = await client.query<{ created_by: string }>(
        'SELECT s.created_by FROM design_plans p JOIN dev_sessions s ON s.id = p.session_id WHERE p.id = $1',
        [refId],
      );
      ownerId = rows[0]?.created_by ?? null;
    } else if (refType === 'test_report') {
      const { rows } = await client.query<{ created_by: string }>(
        `SELECT s.created_by FROM test_reports r
         JOIN test_runs t ON t.id = r.test_run_id
         JOIN dev_sessions s ON s.id = t.session_id
         WHERE r.id = $1`,
        [refId],
      );
      ownerId = rows[0]?.created_by ?? null;
    }
    if (!ownerId) throw new ApiError('not_found');
    if (ownerId !== auth.userId && !auth.permissions.includes('platform.audit.read')) {
      throw new ApiError('forbidden');
    }
  }

  async upload(auth: AuthContext, rawBody: unknown, contentType: string | undefined): Promise<FileDto> {
    if (!contentType || !contentType.toLowerCase().startsWith('multipart/form-data')) {
      throw new ApiError('validation_failed', '需使用 multipart/form-data 上传', [
        { field: 'file', code: 'invalid_type', message: '需使用 multipart/form-data 上传' },
      ]);
    }
    if (!Buffer.isBuffer(rawBody)) throw new ApiError('validation_failed', '请求体为空');
    let parts;
    try {
      parts = parseMultipart(rawBody, contentType);
    } catch (err) {
      throw new ApiError('validation_failed', err instanceof Error ? err.message : 'multipart 解析失败');
    }
    const field = (name: string): string | undefined => {
      const part = parts.find((p) => p.name === name && !p.filename);
      return part ? part.data.toString('utf8') : undefined;
    };
    const fields = uploadFieldsSchema.parse({
      refType: field('refType'),
      refId: field('refId'),
      ...(field('rootId') ? { rootId: field('rootId') } : {}),
    });
    const filePart = parts.find((p) => p.name === 'file' && p.filename !== null);
    if (!filePart) {
      throw new ApiError('validation_failed', '缺少 file 字段', [
        { field: 'file', code: 'required', message: '缺少 file 字段' },
      ]);
    }
    const name = sanitizeFileName(filePart.filename ?? '');
    const mime = (filePart.contentType ?? 'application/octet-stream').split(';')[0].trim().toLowerCase();
    if (!allowedMimesFor(fields.refType).includes(mime)) {
      throw new ApiError('validation_failed', '不支持的文件类型', [
        { field: 'file', code: 'enum', message: `允许的类型：${allowedMimesFor(fields.refType).join(', ')}` },
      ]);
    }
    const data = filePart.data;
    if (data.length === 0) {
      throw new ApiError('validation_failed', '文件内容为空', [
        { field: 'file', code: 'min_length', message: '文件内容为空' },
      ]);
    }
    if (data.length > maxFileSizeBytes()) {
      throw new ApiError('file_too_large', `单文件不得超过 ${Math.floor(maxFileSizeBytes() / (1024 * 1024))}MB`);
    }

    const fileId = randomUUID();
    const maxCount = maxAttachmentsPerRef();
    const quota = tenantQuotaBytes();

    const outcome = await this.db.withUserContext(auth, async (client) => {
      await this.assertRefAccess(client, auth, fields.refType, fields.refId, 'write');
      // 租户级上传串行化：附件数、配额、同 rootId 新版本版本号检查在事务内原子化（C7 并发）。
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`file:upload:${auth.tenantId}`]);

      let rootId: string;
      let version = 1;
      let parentFileId: string | null = null;
      if (fields.rootId) {
        const { rows } = await client.query<FileRow>(
          `SELECT ${FILE_COLUMNS} FROM file_objects WHERE root_id = $1 ORDER BY version DESC LIMIT 1`,
          [fields.rootId],
        );
        const latest = rows[0];
        if (!latest || latest.deleted_at) throw new ApiError('not_found');
        if (latest.ref_type !== fields.refType || latest.ref_id !== fields.refId) {
          throw new ApiError('validation_failed', 'rootId 与 refType/refId 不一致', [
            { field: 'rootId', code: 'invalid', message: 'rootId 与 refType/refId 不一致' },
          ]);
        }
        if (latest.status === 'archived') throw new ApiError('conflict', '已归档文件不可新增版本');
        rootId = latest.root_id;
        version = latest.version + 1;
        parentFileId = latest.id;
      } else {
        rootId = randomUUID();
        const { rows: countRows } = await client.query<{ count: number }>(
          `SELECT count(DISTINCT root_id)::int AS count FROM file_objects
           WHERE ref_type = $1 AND ref_id = $2 AND status = 'active' AND deleted_at IS NULL`,
          [fields.refType, fields.refId],
        );
        if ((countRows[0]?.count ?? 0) >= maxCount) {
          throw new ApiError('quota_exceeded', `单个对象附件不得超过 ${maxCount} 个`);
        }
      }

      const { rows: quotaRows } = await client.query<{ total: string }>(
        `SELECT COALESCE(SUM(size), 0)::bigint AS total FROM file_objects
         WHERE status = 'active' AND deleted_at IS NULL`,
      );
      const used = Number(quotaRows[0]?.total ?? 0);
      if (used + data.length > quota) {
        throw new ApiError('quota_exceeded', '租户文件配额已用尽');
      }

      const storageKey = `${rootId}/${version}`;
      await this.storage.put(auth.tenantId, rootId, version, data);
      try {
        const { rows } = await client.query<FileRow>(
          `INSERT INTO file_objects
             (id, tenant_id, root_id, storage_key, storage_backend, name, mime, size, version,
              parent_file_id, ref_type, ref_id, uploaded_by, status, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'active', now())
           RETURNING ${FILE_COLUMNS}`,
          [
            fileId, auth.tenantId, rootId, storageKey, this.storage.backend, name, mime, data.length, version,
            parentFileId, fields.refType, fields.refId, auth.userId,
          ],
        );
        const row = rows[0];
        await insertAudit(
          client,
          auth.tenantId,
          version > 1 ? 'file.version.created' : 'file.uploaded',
          { fileId: row.id, rootId, name, mime, size: data.length, version, refType: fields.refType, refId: fields.refId },
        );
        return row;
      } catch (err) {
        await this.storage.delete(auth.tenantId, rootId, version).catch(() => undefined);
        if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505') {
          throw new ApiError('conflict', '文件版本冲突，请重试');
        }
        throw err;
      }
    });
    return toDto(outcome);
  }

  async list(
    auth: AuthContext,
    query: { refType?: unknown; refId?: unknown; includeArchived?: unknown; limit?: unknown; cursor?: unknown },
  ): Promise<{ items: FileDto[]; nextCursor: string | null }> {
    const input = listSchema.parse({
      refType: query.refType,
      refId: query.refId,
      ...(query.includeArchived !== undefined ? { includeArchived: query.includeArchived } : {}),
    });
    const page = parsePageQuery(query);
    return this.db.withUserContext(auth, async (client) => {
      await this.assertRefAccess(client, auth, input.refType, input.refId, 'read');
      const params: unknown[] = [input.refType, input.refId, page.limit + 1];
      const conditions: string[] = ['ref_type = $1', 'ref_id = $2', 'deleted_at IS NULL'];
      if (input.includeArchived !== 'true') conditions.push("status = 'active'");
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        conditions.push('(created_at, id) < ($4::timestamptz, $5::uuid)');
      }
      const { rows } = await client.query<FileRow>(
        `SELECT ${FILE_COLUMNS} FROM file_objects
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, id DESC LIMIT $3`,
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

  /** 管理端只读文件列表：复用对象访问规则，仅返回当前用户可访问的非删除文件。 */
  async listAccessible(
    auth: AuthContext,
    query: { limit?: unknown; cursor?: unknown },
  ): Promise<{ items: FileDto[]; nextCursor: string | null }> {
    const page = parsePageQuery(query ?? {});
    return this.db.withUserContext(auth, async (client) => {
      const auditRead = auth.permissions.includes('platform.audit.read');
      const tripRead = hasAny(auth, [
        'trip.request.create',
        'trip.request.approve',
        'trip.request.reject',
        'trip.request.read_all',
      ]);
      const devAny = auth.permissions.some((p) => p.startsWith('dev.'));
      const params: unknown[] = [auth.tenantId, auth.userId, auditRead, tripRead, devAny];
      const conditions = [
        'f.tenant_id = $1',
        'f.deleted_at IS NULL',
        `(
          ((f.ref_type IS NULL OR f.ref_id IS NULL) AND (f.uploaded_by = $2 OR $3::boolean))
          OR (f.ref_type = 'trip_request' AND $4::boolean)
          OR (f.ref_type = 'dev_session' AND $5::boolean AND ($3::boolean OR EXISTS (
                SELECT 1 FROM dev_sessions ds WHERE ds.id = f.ref_id AND ds.created_by = $2)))
          OR (f.ref_type = 'design_plan' AND $5::boolean AND ($3::boolean OR EXISTS (
                SELECT 1 FROM design_plans p JOIN dev_sessions ds ON ds.id = p.session_id
                WHERE p.id = f.ref_id AND ds.created_by = $2)))
          OR (f.ref_type = 'test_report' AND $5::boolean AND ($3::boolean OR EXISTS (
                SELECT 1 FROM test_reports r JOIN test_runs t ON t.id = r.test_run_id
                JOIN dev_sessions ds ON ds.id = t.session_id
                WHERE r.id = f.ref_id AND ds.created_by = $2)))
        )`,
      ];
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        conditions.push(
          `(f.created_at, f.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<FileRow & { created_at_cursor: string }>(
        `SELECT f.id, f.tenant_id, f.root_id, f.storage_key, f.storage_backend, f.name, f.mime, f.size,
                f.version, f.parent_file_id, f.ref_type, f.ref_id, f.uploaded_by, f.status::text AS status,
                f.created_at, f.deleted_at,
                to_char(f.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
         FROM file_objects f
         WHERE ${conditions.join(' AND ')}
         ORDER BY f.created_at DESC, f.id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map(toDto),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async download(auth: AuthContext, rawId: string): Promise<{ file: FileDto; streamPath: string }> {
    if (!UUID_RE.test(rawId)) throw new ApiError('not_found');
    const result = await this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<FileRow>('SELECT ' + FILE_COLUMNS + ' FROM file_objects WHERE id = $1', [rawId]);
      const row = rows[0];
      if (!row || row.deleted_at) throw new ApiError('not_found');
      if (row.status === 'archived') throw new ApiError('not_found', '文件已归档');
      if (row.ref_type && row.ref_id) {
        await this.assertRefAccess(client, auth, row.ref_type as RefType, row.ref_id, 'read');
      } else if (row.uploaded_by !== auth.userId && !auth.permissions.includes('platform.audit.read')) {
        throw new ApiError('forbidden');
      }
      await insertAudit(client, auth.tenantId, 'file.downloaded', {
        fileId: row.id,
        rootId: row.root_id,
        version: row.version,
        refType: row.ref_type,
        refId: row.ref_id,
      });
      return row;
    });
    const filePath = this.storage.pathFor(auth.tenantId, result.root_id, result.version);
    try {
      await access(filePath);
    } catch {
      throw new ApiError('not_found', '文件内容不存在');
    }
    return { file: toDto(result), streamPath: filePath };
  }

  async rename(auth: AuthContext, rawId: string, body: unknown): Promise<FileDto> {
    if (!UUID_RE.test(rawId)) throw new ApiError('not_found');
    const parsed = renameSchema.parse(body ?? {});
    const name = sanitizeFileName(parsed.name);
    return this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<FileRow>('SELECT ' + FILE_COLUMNS + ' FROM file_objects WHERE id = $1', [rawId]);
      const target = rows[0];
      if (!target || target.deleted_at) throw new ApiError('not_found');
      if (target.ref_type && target.ref_id) {
        await this.assertRefAccess(client, auth, target.ref_type as RefType, target.ref_id, 'write');
      } else if (target.uploaded_by !== auth.userId && !auth.permissions.includes('platform.audit.read')) {
        throw new ApiError('forbidden');
      }
      const { rows: latestRows } = await client.query<FileRow>(
        `SELECT ${FILE_COLUMNS} FROM file_objects WHERE root_id = $1 ORDER BY version DESC LIMIT 1`,
        [target.root_id],
      );
      const latest = latestRows[0];
      if (!latest || latest.deleted_at) throw new ApiError('not_found');
      const { rows: updated } = await client.query<FileRow>(
        `UPDATE file_objects SET name = $1 WHERE id = $2 RETURNING ${FILE_COLUMNS}`,
        [name, latest.id],
      );
      await insertAudit(client, auth.tenantId, 'file.renamed', {
        fileId: latest.id,
        rootId: latest.root_id,
        oldName: latest.name,
        newName: name,
        refType: latest.ref_type,
        refId: latest.ref_id,
      });
      return toDto(updated[0]);
    });
  }

  async archive(auth: AuthContext, rawId: string): Promise<FileDto> {
    if (!UUID_RE.test(rawId)) throw new ApiError('not_found');
    return this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<FileRow>('SELECT ' + FILE_COLUMNS + ' FROM file_objects WHERE id = $1', [rawId]);
      const target = rows[0];
      if (!target || target.deleted_at) throw new ApiError('not_found');
      if (target.ref_type && target.ref_id) {
        await this.assertRefAccess(client, auth, target.ref_type as RefType, target.ref_id, 'write');
      } else if (target.uploaded_by !== auth.userId && !auth.permissions.includes('platform.audit.read')) {
        throw new ApiError('forbidden');
      }
      await client.query("UPDATE file_objects SET status = 'archived' WHERE root_id = $1", [target.root_id]);
      const { rows: latestRows } = await client.query<FileRow>(
        `SELECT ${FILE_COLUMNS} FROM file_objects WHERE root_id = $1 ORDER BY version DESC LIMIT 1`,
        [target.root_id],
      );
      await insertAudit(client, auth.tenantId, 'file.archived', {
        fileId: target.id,
        rootId: target.root_id,
        refType: target.ref_type,
        refId: target.ref_id,
      });
      return toDto(latestRows[0]);
    });
  }

  async remove(auth: AuthContext, rawId: string): Promise<void> {
    if (!UUID_RE.test(rawId)) throw new ApiError('not_found');
    const versions = await this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<FileRow>('SELECT ' + FILE_COLUMNS + ' FROM file_objects WHERE id = $1', [rawId]);
      const target = rows[0];
      if (!target || target.deleted_at) throw new ApiError('not_found');
      if (target.ref_type && target.ref_id) {
        await this.assertRefAccess(client, auth, target.ref_type as RefType, target.ref_id, 'write');
      } else if (target.uploaded_by !== auth.userId && !auth.permissions.includes('platform.audit.read')) {
        throw new ApiError('forbidden');
      }
      const { rows: all } = await client.query<{ root_id: string; version: number }>(
        'UPDATE file_objects SET deleted_at = now() WHERE root_id = $1 AND deleted_at IS NULL RETURNING root_id, version',
        [target.root_id],
      );
      await insertAudit(client, auth.tenantId, 'file.deleted', {
        fileId: target.id,
        rootId: target.root_id,
        refType: target.ref_type,
        refId: target.ref_id,
      });
      return all;
    });
    // 软删后异步清理磁盘文件；失败不影响请求（审计已留痕）。
    setImmediate(() => {
      for (const v of versions) {
        void this.storage.delete(auth.tenantId, v.root_id, v.version).catch(() => undefined);
      }
    });
  }
}
