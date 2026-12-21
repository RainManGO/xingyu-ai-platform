import { describe, expect, it } from 'vitest';
import { ADMIN_ENDPOINTS } from './AdminPages';

/** 契约 §7.11 / 曹操 R-8 路径核对（后羿旧口径已作废）。 */
describe('管理只读端点路径（契约 §7.11）', () => {
  it('管理端点逐项对齐契约', () => {
    expect(ADMIN_ENDPOINTS).toEqual({
      users: '/api/v1/admin/users',
      roles: '/api/v1/admin/roles',
      permissions: '/api/v1/admin/permissions',
      capabilities: '/api/v1/admin/capabilities',
      auditEvents: '/api/v1/admin/audit/events',
      todos: '/api/v1/admin/todos',
      files: '/api/v1/admin/files',
      apps: '/api/v1/apps',
      adminDevSessions: '/api/v1/admin/dev/sessions',
      deploymentDetail: '/api/v1/app-deployments',
    });
  });

  it('审计为 /admin/audit/events，不是旧口径 /admin/audit-events', () => {
    expect(ADMIN_ENDPOINTS.auditEvents).toBe('/api/v1/admin/audit/events');
    expect(ADMIN_ENDPOINTS.auditEvents).not.toContain('audit-events');
  });

  it('管理会话独立路径；开发者会话 /dev/sessions 语义不混用', () => {
    expect(ADMIN_ENDPOINTS.adminDevSessions).toBe('/api/v1/admin/dev/sessions');
    expect(Object.values(ADMIN_ENDPOINTS)).not.toContain('/api/v1/dev/sessions');
  });

  it('部署详情/日志为 /app-deployments/:id，不是 /apps/:key/deployments/:id/logs', () => {
    expect(ADMIN_ENDPOINTS.deploymentDetail).toBe('/api/v1/app-deployments');
    expect(Object.values(ADMIN_ENDPOINTS)).not.toContain('/api/v1/apps/:key/deployments/:id/logs');
  });
});
