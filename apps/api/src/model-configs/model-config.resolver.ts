import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth.service';
import { ApiError } from '../common/errors/api-error';
import { DatabaseService } from '../database/database.service';
import { decryptApiKey, parseModelConfigSecret } from './model-crypto';
import { llmConfigFromEnv, normalizeBaseUrl, type LlmConfig } from '../portal/llm';

export interface ResolvedLlmConfig extends LlmConfig {
  source: 'db' | 'env';
}

interface ModelConfigRow {
  base_url: string;
  model: string;
  api_key_ciphertext: string | null;
  timeout_ms: number;
}

/**
 * C8 §2.9.2 共享模型配置 resolver：
 * 1) 租户 DB 默认配置（enabled=true AND is_default=true）→ 2) env LLM_* → 3) null。
 * 每次调用实时解析；明文 key 只在内存中，不缓存。
 */
@Injectable()
export class ModelConfigResolver {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async resolve(auth: Pick<AuthContext, 'tenantId' | 'userId' | 'permissions'>): Promise<ResolvedLlmConfig | null> {
    const row = await this.db.withUserContext(auth, async (client) => {
      const { rows } = await client.query<ModelConfigRow>(
        `SELECT base_url, model, api_key_ciphertext, timeout_ms
         FROM model_configs
         WHERE tenant_id = $1 AND enabled = true AND is_default = true
         LIMIT 1`,
        [auth.tenantId],
      );
      return rows[0] ?? null;
    });

    if (row) {
      let apiKey: string | null = null;
      if (row.api_key_ciphertext !== null) {
        const secret = parseModelConfigSecret();
        if (!secret) {
          throw new ApiError('model_unavailable', '模型配置密钥未配置或无效，请联系平台管理员');
        }
        try {
          apiKey = decryptApiKey(row.api_key_ciphertext, secret);
        } catch {
          throw new ApiError('model_unavailable', '模型配置密钥无法解密，请联系平台管理员');
        }
      }
      return {
        source: 'db',
        baseUrl: normalizeBaseUrl(row.base_url),
        model: row.model,
        apiKey,
        timeoutMs: row.timeout_ms,
      };
    }

    const envConfig = llmConfigFromEnv();
    return envConfig ? { ...envConfig, source: 'env' } : null;
  }
}
