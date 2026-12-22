import type { AuthContext } from '../auth/auth.service';
import { ApiError } from '../common/errors/api-error';

export const MODEL_CONFIG_PERMISSION = 'platform.model.manage';

export interface ModelConfigRow {
  id: string;
  tenant_id: string;
  name: string;
  base_url: string;
  model: string;
  api_key_ciphertext: string | null;
  api_key_last4: string | null;
  timeout_ms: number;
  is_default: boolean;
  enabled: boolean;
  created_by: string;
  updated_by: string;
  created_at: Date;
  updated_at: Date;
}

export interface ModelConfigDto {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyLast4: string | null;
  timeoutMs: number;
  isDefault: boolean;
  enabled: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export function toModelConfigDto(row: ModelConfigRow): ModelConfigDto {
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.base_url,
    model: row.model,
    hasApiKey: row.api_key_ciphertext !== null,
    apiKeyLast4: row.api_key_last4,
    timeoutMs: row.timeout_ms,
    isDefault: row.is_default,
    enabled: row.enabled,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function requireModelConfigPerm(auth: AuthContext): void {
  if (!auth.permissions.includes(MODEL_CONFIG_PERMISSION)) throw new ApiError('forbidden');
}

export const MODEL_CONFIG_SELECT =
  'id, tenant_id, name, base_url, model, api_key_ciphertext, api_key_last4, timeout_ms, is_default, enabled, created_by, updated_by, created_at, updated_at';
