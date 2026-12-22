import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.service';
import { insertAudit } from '../common/audit';
import { ApiError } from '../common/errors/api-error';
import { encodeCursor, parsePageQuery } from '../common/pagination';
import { DatabaseService } from '../database/database.service';
import {
  apiKeyLast4,
  decryptApiKey,
  encryptApiKey,
  parseModelConfigSecret,
} from './model-crypto';
import {
  MODEL_CONFIG_SELECT,
  toModelConfigDto,
  requireModelConfigPerm,
  type ModelConfigDto,
  type ModelConfigRow,
} from './model-configs.types';

const uuid = z.string().uuid();

const nameSchema = z.string().trim().min(1).max(100);
const modelSchema = z.string().trim().min(1).max(200);
const baseUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((value) => /^https?:\/\//.test(value), 'baseUrl 须为 http(s) URL')
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0;
    } catch {
      return false;
    }
  }, 'baseUrl 须为合法 http(s) URL')
  .transform((value) => value.replace(/\/+$/, ''));

// apiKey 只写不读：trim 后 1–500 校验，但不 trim 原值（加密原值）。
const apiKeySchema = z.string().superRefine((value, ctx) => {
  const trimmed = value.trim();
  if (trimmed.length < 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'apiKey 须为 trim 后 1–500 字符' });
  } else if (trimmed.length > 500) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'apiKey 须为 trim 后 1–500 字符' });
  }
});
const timeoutSchema = z.number().int().min(1000).max(60000);

const createSchema = z
  .object({
    name: nameSchema,
    baseUrl: baseUrlSchema,
    model: modelSchema,
    apiKey: apiKeySchema.optional(),
    timeoutMs: timeoutSchema.optional(),
    isDefault: z.boolean().optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

const patchSchema = z
  .object({
    name: nameSchema.optional(),
    baseUrl: baseUrlSchema.optional(),
    model: modelSchema.optional(),
    apiKey: apiKeySchema.optional(),
    timeoutMs: timeoutSchema.optional(),
    isDefault: z.boolean().optional(),
    enabled: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, '至少提供一个可修改字段');

const emptyBodySchema = z.object({}).strict();

function isUniqueViolation(err: unknown): boolean {
  return err !== null && typeof err === 'object' && (err as { code?: unknown }).code === '23505';
}

function requireSecretForApiKey(): Buffer {
  const secret = parseModelConfigSecret();
  if (!secret) {
    throw new ApiError('model_unavailable', '模型配置加密密钥未配置或无效，无法保存 API Key');
  }
  return secret;
}

function createAuditParams(row: ModelConfigRow): Record<string, unknown> {
  return {
    modelConfigId: row.id,
    name: row.name,
    baseUrl: row.base_url,
    model: row.model,
    timeoutMs: row.timeout_ms,
    isDefault: row.is_default,
    enabled: row.enabled,
    apiKeyLast4: row.api_key_last4,
  };
}

@Injectable()
export class ModelConfigService {
  /** 测试可注入 fetch；默认运行时取全局 fetch。 */
  fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init);

  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async list(
    auth: AuthContext,
    query: { limit?: unknown; cursor?: unknown },
  ): Promise<{ items: ModelConfigDto[]; nextCursor: string | null }> {
    requireModelConfigPerm(auth);
    const page = parsePageQuery(query ?? {});
    return this.db.withUserContext(auth, async (client) => {
      const params: unknown[] = [auth.tenantId];
      let cursorSql = '';
      if (page.cursor) {
        params.push(page.cursor.createdAt, page.cursor.id);
        cursorSql = 'AND (created_at, id) < ($2::timestamptz, $3::uuid)';
      }
      params.push(page.limit + 1);
      const { rows } = await client.query<ModelConfigRow & { created_at_cursor: string }>(
        `SELECT ${MODEL_CONFIG_SELECT},
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
         FROM model_configs
         WHERE tenant_id = $1 ${cursorSql}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > page.limit;
      const pageRows = hasMore ? rows.slice(0, page.limit) : rows;
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map(toModelConfigDto),
        nextCursor: hasMore && last ? encodeCursor(last.created_at_cursor, last.id) : null,
      };
    });
  }

  async create(auth: AuthContext, body: unknown): Promise<ModelConfigDto> {
    requireModelConfigPerm(auth);
    const input = createSchema.parse(body ?? {});
    let ciphertext: string | null = null;
    let last4: string | null = null;
    if (input.apiKey !== undefined) {
      const secret = requireSecretForApiKey();
      ciphertext = encryptApiKey(input.apiKey, secret);
      last4 = apiKeyLast4(input.apiKey);
    }
    const id = randomUUID();
    try {
      return await this.db.withUserContext(auth, async (client) => {
        if (input.isDefault === true) {
          await client.query(
            'UPDATE model_configs SET is_default = false WHERE tenant_id = $1 AND is_default = true',
            [auth.tenantId],
          );
        }
        const { rows } = await client.query<ModelConfigRow>(
          `INSERT INTO model_configs
             (id, tenant_id, name, base_url, model, api_key_ciphertext, api_key_last4,
              timeout_ms, is_default, enabled, created_by, updated_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, now(), now())
           RETURNING ${MODEL_CONFIG_SELECT}`,
          [
            id,
            auth.tenantId,
            input.name,
            input.baseUrl,
            input.model,
            ciphertext,
            last4,
            input.timeoutMs ?? 30000,
            input.isDefault ?? false,
            input.enabled ?? true,
            auth.userId,
          ],
        );
        const row = rows[0];
        await insertAudit(client, auth.tenantId, 'model_config.create', createAuditParams(row));
        return toModelConfigDto(row);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ApiError('conflict', '配置名称已存在或默认配置并发冲突');
      throw err;
    }
  }

  async update(auth: AuthContext, rawId: string, body: unknown): Promise<ModelConfigDto> {
    requireModelConfigPerm(auth);
    const id = uuid.parse(rawId);
    const input = patchSchema.parse(body ?? {});
    let ciphertext: string | null = null;
    let last4: string | null = null;
    const hasApiKey = input.apiKey !== undefined;
    if (hasApiKey) {
      const secret = requireSecretForApiKey();
      ciphertext = encryptApiKey(input.apiKey as string, secret);
      last4 = apiKeyLast4(input.apiKey as string);
    }
    try {
      return await this.db.withUserContext(auth, async (client) => {
        const { rows: existingRows } = await client.query<ModelConfigRow>(
          `SELECT ${MODEL_CONFIG_SELECT} FROM model_configs WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [id, auth.tenantId],
        );
        const existing = existingRows[0];
        if (!existing) throw new ApiError('not_found');

        const sets: string[] = [];
        const params: unknown[] = [];
        const addSet = (column: string, value: unknown): void => {
          params.push(value);
          sets.push(`${column} = $${params.length}`);
        };
        const changedFields: string[] = [];

        if (input.name !== undefined) {
          addSet('name', input.name);
          if (input.name !== existing.name) changedFields.push('name');
        }
        if (input.baseUrl !== undefined) {
          addSet('base_url', input.baseUrl);
          if (input.baseUrl !== existing.base_url) changedFields.push('baseUrl');
        }
        if (input.model !== undefined) {
          addSet('model', input.model);
          if (input.model !== existing.model) changedFields.push('model');
        }
        if (hasApiKey) {
          addSet('api_key_ciphertext', ciphertext);
          addSet('api_key_last4', last4);
          changedFields.push('apiKey');
        }
        if (input.timeoutMs !== undefined) {
          addSet('timeout_ms', input.timeoutMs);
          if (input.timeoutMs !== existing.timeout_ms) changedFields.push('timeoutMs');
        }
        if (input.isDefault !== undefined) {
          addSet('is_default', input.isDefault);
          if (input.isDefault !== existing.is_default) changedFields.push('isDefault');
        }
        if (input.enabled !== undefined) {
          addSet('enabled', input.enabled);
          if (input.enabled !== existing.enabled) changedFields.push('enabled');
        }

        if (input.isDefault === true) {
          await client.query(
            'UPDATE model_configs SET is_default = false WHERE tenant_id = $1 AND id <> $2 AND is_default = true',
            [auth.tenantId, id],
          );
        }
        addSet('updated_by', auth.userId);
        params.push(id, auth.tenantId);
        const idParam = params.length - 1;
        const tenantParam = params.length;
        const { rows } = await client.query<ModelConfigRow>(
          `UPDATE model_configs SET ${sets.join(', ')}, updated_at = now()
           WHERE id = $${idParam} AND tenant_id = $${tenantParam}
           RETURNING ${MODEL_CONFIG_SELECT}`,
          params,
        );
        const row = rows[0];
        await insertAudit(client, auth.tenantId, 'model_config.update', {
          ...createAuditParams(row),
          changedFields,
        });
        return toModelConfigDto(row);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ApiError('conflict', '配置名称已存在或默认配置并发冲突');
      throw err;
    }
  }

  async remove(auth: AuthContext, rawId: string): Promise<{ ok: true }> {
    requireModelConfigPerm(auth);
    const id = uuid.parse(rawId);
    return this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<ModelConfigRow>(
        `DELETE FROM model_configs WHERE id = $1 AND tenant_id = $2 RETURNING ${MODEL_CONFIG_SELECT}`,
        [id, auth.tenantId],
      );
      const row = rows[0];
      if (!row) throw new ApiError('not_found');
      await insertAudit(client, auth.tenantId, 'model_config.delete', createAuditParams(row));
      return { ok: true as const };
    });
  }

  async testConnection(
    auth: AuthContext,
    rawId: string,
    body: unknown,
  ): Promise<{ ok: true; latencyMs: number; model: string }> {
    requireModelConfigPerm(auth);
    const id = uuid.parse(rawId);
    emptyBodySchema.parse(body ?? {});
    const row = await this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<ModelConfigRow>(
        `SELECT ${MODEL_CONFIG_SELECT} FROM model_configs WHERE id = $1 AND tenant_id = $2`,
        [id, auth.tenantId],
      );
      return rows[0] ?? null;
    });
    if (!row) throw new ApiError('not_found');

    const started = Date.now();
    const auditTest = async (ok: boolean, latencyMs: number): Promise<void> => {
      await this.db.withUserContext(auth, async (client) => {
        await insertAudit(
          client,
          auth.tenantId,
          'model_config.test',
          {
            modelConfigId: row.id,
            name: row.name,
            model: row.model,
            ok,
            latencyMs,
          },
          { result: ok ? 'success' : 'failure' },
        );
      });
    };

    const fail = async (): Promise<never> => {
      const latencyMs = Math.max(0, Date.now() - started);
      await auditTest(false, latencyMs).catch(() => undefined);
      throw new ApiError('model_unavailable', '模型连接测试失败，请检查配置后重试');
    };

    let apiKey: string | null = null;
    if (row.api_key_ciphertext !== null) {
      const secret = parseModelConfigSecret();
      if (!secret) return fail();
      try {
        apiKey = decryptApiKey(row.api_key_ciphertext, secret);
      } catch {
        return fail();
      }
    }

    const controller = new AbortController();
    const timeoutMs = Math.min(row.timeout_ms, 10000);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchImpl(`${row.base_url.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: row.model,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 1,
          temperature: 0,
        }),
        signal: controller.signal,
      });
      if (!response.ok) return fail();
      await response.json();
    } catch {
      return fail();
    } finally {
      clearTimeout(timer);
    }
    const latencyMs = Math.max(0, Date.now() - started);
    await auditTest(true, latencyMs);
    return { ok: true, latencyMs, model: row.model };
  }
}
