/**
 * 开发端增量端点常量（C3/C7/C8-2026-12-22-01 权威契约，docs/architecture.md v1.0.2 §7.11）。
 * 集中在此便于一处微调；除标注「现有」的路径外，后端实现由后羿落盘。
 */

/** 模型配置：租户级、仅 platform_admin；权限码见 §7.11 / §16.5。 */
export const MODEL_CONFIG_PERMISSION = 'platform.model.manage';

export const ENDPOINTS = {
  // 现有（apps/api 已落盘）
  sessions: '/api/v1/dev/sessions',
  sessionDetail: (id: string) => `/api/v1/dev/sessions/${encodeURIComponent(id)}`,
  createSession: '/api/v1/dev/sessions',
  sendMessage: (id: string) => `/api/v1/dev/sessions/${encodeURIComponent(id)}/messages`,
  listMessages: (id: string, limit?: number, cursor?: string) => {
    const qs = new URLSearchParams();
    if (limit !== undefined) qs.set('limit', String(limit));
    if (cursor) qs.set('cursor', cursor);
    const suffix = qs.toString();
    return `/api/v1/dev/sessions/${encodeURIComponent(id)}/messages${suffix ? `?${suffix}` : ''}`;
  },
  getSpec: (id: string) => `/api/v1/dev/sessions/${encodeURIComponent(id)}/spec`,
  patchSpec: (id: string) => `/api/v1/dev/sessions/${encodeURIComponent(id)}/spec`,
  confirmSpec: (id: string) => `/api/v1/dev/sessions/${encodeURIComponent(id)}/spec/confirm`,
  modelConfigs: '/api/v1/admin/model-configs',
  modelConfig: (id: string) => `/api/v1/admin/model-configs/${encodeURIComponent(id)}`,
  testModelConfig: (id: string) => `/api/v1/admin/model-configs/${encodeURIComponent(id)}/test`,
} as const;
