import { describe, expect, it } from 'vitest';
import type {
  AdminApplication, AdminAuditEvent, AdminCapability, AdminDeployment,
  AdminPermission, AdminRole, AdminTodo, AdminUser, DevSession, FileObject, Page,
} from '@xingyu/api-types';

/**
 * 管理页列 ↔ C8 表字段映射的断言样本。
 * 后端只读端点尚未提供，故用编译期字段访问 + 运行期样本校验页面所需字段齐全。
 */
describe('C8 管理页 DTO 字段映射', () => {
  it('users / user_directory → AdminUser 列：displayName / departmentName / status / roles', () => {
    const row: AdminUser = {
      id: 'u1', tenantId: 't1', displayName: '管理员', email: 'a@x.local', username: 'a@x.local',
      departmentId: null, departmentName: '市场部', status: 'active', roles: ['platform_admin'], createdAt: '2026-01-01T00:00:00Z',
    };
    expect([row.displayName, row.departmentName, row.status, row.roles]).toEqual(['管理员', '市场部', 'active', ['platform_admin']]);
  });

  it('roles / permissions → AdminRole / AdminPermission：key + permissions / code', () => {
    const role: AdminRole = { id: 'r1', tenantId: null, key: 'platform_admin', name: '平台管理员', permissions: ['dev.request.create'] };
    const perm: AdminPermission = { id: 'p1', code: 'dev.request.create', name: '发起开发', description: null };
    expect(role.permissions).toContain(perm.code);
  });

  it('capabilities → AdminCapability：key / type / permissionCode / status（C8 §2.7）', () => {
    const cap: AdminCapability = {
      id: 'c1', key: 'trip.request.approve', name: '通过出差申请', type: 'tool', permissionCode: 'trip.request.approve',
      status: 'published', applicationId: 'a1', source: 'deployment', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    };
    expect([cap.type, cap.status, cap.source]).toEqual(['tool', 'published', 'deployment']);
  });

  it('audit_events → AdminAuditEvent：eventType / actorId / params / result', () => {
    const ev: AdminAuditEvent = {
      id: 'e1', tenantId: 't1', eventType: 'action.execute', actorId: 'u1', sessionId: null,
      capabilityKey: 'trip.request.approve', params: { confirmationId: 'x' }, result: 'success', createdAt: '2026-01-01T00:00:00Z',
    };
    expect(ev.eventType).toBe('action.execute');
    expect(ev.result).toBe('success');
  });

  it('applications / app_deployments → 管理列（db_password 不在 DTO 中）', () => {
    const app: AdminApplication = {
      id: 'a1', tenantId: 't1', key: 'trip-request', name: '出差申请', status: 'active',
      activeDeploymentId: 'd1', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    };
    const dep: AdminDeployment = {
      id: 'd1', applicationId: app.id, codeVersionId: 'cv1', mode: 'deploy', status: 'healthy',
      templateVersion: '1.0', imageTag: 'v1', errorCode: null, errorMessage: null, logsRef: null,
      startedAt: null, finishedAt: null, createdBy: 'u1', createdAt: '2026-01-01T00:00:00Z',
    };
    expect(app).not.toHaveProperty('db_password');
    expect(dep.status).toBe('healthy');
  });

  it('todo_tasks → AdminTodo；dev_sessions / file_objects 分页 {items,nextCursor}', () => {
    const todo: AdminTodo = {
      id: 'todo1', tenantId: 't1', userId: 'u1', type: 'dev.test_confirm', refType: 'dev_session', refId: 's1',
      title: '确认测试报告', source: 'gate', status: 'open', createdAt: '2026-01-01T00:00:00Z',
    };
    expect(todo.status).toBe('open');
    const page: Page<DevSession> = { items: [], nextCursor: null };
    const files: Page<FileObject> = { items: [], nextCursor: null };
    expect(page.nextCursor).toBeNull();
    expect(files.nextCursor).toBeNull();
  });
});
