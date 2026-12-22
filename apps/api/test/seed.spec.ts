import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CAPABILITIES,
  DEPARTMENTS,
  PERMISSIONS,
  ROLES,
  SEED_TENANT_ID,
  USERS,
  normalizeAlias,
} from '../prisma/seed';
import { RESET_TABLES, isResetAllowed } from '../scripts/demo-reset';

const REPO_ROOT = resolve(__dirname, '../../..');
const manifest = JSON.parse(
  readFileSync(join(REPO_ROOT, 'docs/architecture/contracts/examples/capability-manifest.json'), 'utf8'),
);

describe('W1-22 种子目录与 C3 §3 / demo-data §2 对齐', () => {
  it('25 权限码（业务 5 + 开发 12 + 应用 3 + 平台 5）且 code 唯一', () => {
    expect(PERMISSIONS).toHaveLength(25);
    const codes = PERMISSIONS.map((p) => p.code);
    expect(new Set(codes).size).toBe(25);
    const count = (prefix: string) => codes.filter((c) => c.startsWith(prefix)).length;
    expect(count('trip.request.')).toBe(5);
    expect(count('dev.')).toBe(12);
    expect(count('app.')).toBe(3);
    expect(count('platform.')).toBe(5);
    expect(codes).toEqual(
      expect.arrayContaining([
        'trip.request.create',
        'trip.request.cancel',
        'trip.request.approve',
        'trip.request.reject',
        'trip.request.read_all',
        'dev.request.create',
        'dev.spec.edit',
        'dev.spec.confirm',
        'dev.plan.edit',
        'dev.plan.comment',
        'dev.plan.confirm',
        'dev.code.generate',
        'dev.code.edit',
        'dev.code.review',
        'dev.test.run',
        'dev.test.confirm',
        'dev.report.view',
        'app.deploy',
        'app.rollback',
        'app.offline',
        'platform.capability.write',
        'platform.audit.read',
        'platform.identity.manage',
        'platform.todo.reassign',
        'platform.model.manage',
      ]),
    );
  });

  it('5 角色矩阵逐项等于 C3 §3', () => {
    expect(ROLES).toHaveLength(5);
    const byKey = new Map(ROLES.map((r) => [r.key, [...r.permissions].sort()]));
    expect([...byKey.keys()]).toEqual(['platform_admin', 'developer', 'requester', 'employee', 'approver']);
    const allCodes = PERMISSIONS.map((p) => p.code);
    expect(byKey.get('platform_admin')).toEqual([...allCodes].sort());
    expect(byKey.get('developer')).toEqual(
      [
        'dev.request.create',
        'dev.spec.edit',
        'dev.spec.confirm',
        'dev.plan.edit',
        'dev.plan.comment',
        'dev.plan.confirm',
        'dev.code.generate',
        'dev.code.edit',
        'dev.code.review',
        'dev.test.run',
        'dev.test.confirm',
        'dev.report.view',
        'app.deploy',
        'app.rollback',
      ].sort(),
    );
    expect(byKey.get('requester')).toEqual(
      [
        'dev.request.create',
        'dev.spec.edit',
        'dev.spec.confirm',
        'dev.plan.comment',
        'dev.plan.confirm',
        'dev.report.view',
      ].sort(),
    );
    expect(byKey.get('employee')).toEqual(['trip.request.create', 'trip.request.cancel'].sort());
    expect(byKey.get('approver')).toEqual(
      ['trip.request.create', 'trip.request.cancel', 'trip.request.approve', 'trip.request.reject'].sort(),
    );
    for (const role of ROLES) {
      for (const code of role.permissions) expect(allCodes).toContain(code);
    }
    const holders = (code: string) => ROLES.filter((r) => r.permissions.includes(code)).map((r) => r.key);
    expect(holders('trip.request.read_all')).toEqual(['platform_admin']);
    expect(holders('platform.todo.reassign')).toEqual(['platform_admin']);
    expect(holders('platform.model.manage')).toEqual(['platform_admin']);
  });

  it('2 部门、3 演示账号，角色与部门归属正确', () => {
    expect(DEPARTMENTS.map((d) => d.name)).toEqual(['产品部', '市场部']);
    expect(USERS).toHaveLength(3);
    const [admin, employee, approver] = USERS;
    expect(admin).toMatchObject({ email: 'admin@example.local', roleKey: 'platform_admin' });
    expect(admin.departmentId).toBe(DEPARTMENTS[1].id);
    expect(employee).toMatchObject({ email: 'employee@example.local', roleKey: 'employee' });
    expect(employee.departmentId).toBe(DEPARTMENTS[0].id);
    expect(approver).toMatchObject({ email: 'approver@example.local', roleKey: 'approver' });
    expect(approver.departmentId).toBe(DEPARTMENTS[0].id);
    expect(SEED_TENANT_ID).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('7 能力种子与 capability-manifest.json 一致，别名归一化后租户内唯一', () => {
    expect(CAPABILITIES).toEqual(manifest.capabilities);
    const normalized = CAPABILITIES.flatMap((c) => c.aliases.map(normalizeAlias));
    expect(new Set(normalized).size).toBe(normalized.length);
    expect(normalizeAlias('  待我审批 ')).toBe('待我审批');
    expect(normalizeAlias('ABC  def')).toBe('abc def');
    expect(normalizeAlias('  ＡＢＣ　　Def  ')).toBe('abc def');
    expect(normalizeAlias('  待我审批  ')).toBe('待我审批');
    for (const cap of CAPABILITIES) {
      const perm = PERMISSIONS.find((p) => p.code === cap.permissionCode);
      expect(perm, cap.key).toBeTruthy();
    }
  });

  it('demo:reset 守卫：生产未显式开启或 DEMO_SEED=false 时拒绝', () => {
    expect(isResetAllowed({})).toEqual({ allowed: true });
    expect(isResetAllowed({ NODE_ENV: 'production', DEMO_SEED: 'true' })).toEqual({ allowed: true });
    expect(isResetAllowed({ NODE_ENV: 'production' }).allowed).toBe(false);
    expect(isResetAllowed({ NODE_ENV: 'production', DEMO_SEED: 'false' }).allowed).toBe(false);
    expect(isResetAllowed({ DEMO_SEED: 'false' }).allowed).toBe(false);
    expect(RESET_TABLES).toContain('tenants');
    expect(RESET_TABLES).toContain('capabilities');
  });
});
