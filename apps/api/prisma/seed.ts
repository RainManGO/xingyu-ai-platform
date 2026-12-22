/**
 * W1-22 种子数据骨架：租户 / 部门 / 演示账号 / 25 权限码 / 5 角色 / 7 能力种子。
 * 依据：docs/architecture/contracts/permissions-roles.md（C3 §3）、docs/demo-data.md §2。
 * 幂等：所有写入按确定性主键或业务唯一键 upsert，重复执行不产生重复行；不打印口令。
 */
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { hashPassword } from '../src/common/auth/password';

export const SEED_TENANT_ID = 'a0000000-0000-4000-8000-000000000001';

export interface SeedDepartment {
  id: string;
  name: string;
}

export interface SeedPermission {
  code: string;
  name: string;
  description: string;
}

export interface SeedRole {
  id: string;
  key: string;
  name: string;
  permissions: readonly string[];
}

export interface SeedUser {
  id: string;
  email: string;
  displayName: string;
  departmentId: string;
  roleKey: string;
  role: string;
  envEmailKey: 'DEMO_ADMIN_EMAIL' | 'DEMO_EMPLOYEE_EMAIL' | 'DEMO_APPROVER_EMAIL';
  envPasswordKey: 'DEMO_ADMIN_PASSWORD' | 'DEMO_EMPLOYEE_PASSWORD' | 'DEMO_APPROVER_PASSWORD';
  defaultEmail: string;
}

export interface SeedCapability {
  key: string;
  type: 'page' | 'tool';
  name: string;
  description: string;
  examples: string[];
  aliases: string[];
  permissionCode: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  binding: { route?: string; toolPath?: string };
}

export const DEPARTMENTS: readonly SeedDepartment[] = [
  { id: 'a0000000-0000-4000-8000-000000000101', name: '产品部' },
  { id: 'a0000000-0000-4000-8000-000000000201', name: '市场部' },
];

export const PERMISSIONS: readonly SeedPermission[] = [
  { code: 'trip.request.create', name: '提交出差申请', description: '创建并提交自己的出差申请' },
  { code: 'trip.request.cancel', name: '撤回出差申请', description: '撤回自己提交且尚未审批的出差申请' },
  { code: 'trip.request.approve', name: '通过出差申请', description: '审批通过本部门或被指派的待审批申请' },
  { code: 'trip.request.reject', name: '驳回出差申请', description: '驳回待审批申请并填写审批意见' },
  { code: 'trip.request.read_all', name: '查看全部出差申请', description: '只读查看本租户全部出差申请' },
  { code: 'dev.request.create', name: '发起开发需求', description: '创建开发会话与需求' },
  { code: 'dev.spec.edit', name: '编辑规约', description: '编辑 ModuleSpec' },
  { code: 'dev.spec.confirm', name: '确认规约', description: 'G1 确认 ModuleSpec' },
  { code: 'dev.plan.edit', name: '编辑方案', description: '编辑 DesignPlan' },
  { code: 'dev.plan.comment', name: '评论方案', description: '评论 DesignPlan' },
  { code: 'dev.plan.confirm', name: '确认方案', description: 'G2 确认 DesignPlan' },
  { code: 'dev.code.generate', name: '生成代码', description: '触发代码生成' },
  { code: 'dev.code.edit', name: '编辑代码', description: '编辑生成代码' },
  { code: 'dev.code.review', name: '评审代码', description: 'G3 代码评审' },
  { code: 'dev.test.run', name: '运行测试', description: '触发沙箱测试' },
  { code: 'dev.test.confirm', name: '确认测试报告', description: 'G4 确认测试报告' },
  { code: 'dev.report.view', name: '查看报告', description: '查看测试报告与开发产物' },
  { code: 'app.deploy', name: '部署应用', description: '触发应用部署' },
  { code: 'app.rollback', name: '回滚应用', description: '回滚到上一个健康部署' },
  { code: 'app.offline', name: '下线应用', description: '下线已发布应用' },
  { code: 'platform.capability.write', name: '管理能力注册表', description: '写入 / 更新能力与别名' },
  { code: 'platform.audit.read', name: '查看审计日志', description: '只读查看审计事件' },
  { code: 'platform.identity.manage', name: '管理身份', description: '管理用户 / 部门 / 角色' },
  { code: 'platform.todo.reassign', name: '转交待办', description: '将待办转交给其他用户' },
  { code: 'platform.model.manage', name: '管理模型配置', description: '管理租户级模型配置与默认配置' },
];

const DEV_ALL = PERMISSIONS.filter((p) => p.code.startsWith('dev.')).map((p) => p.code);
const PLATFORM_ALL = PERMISSIONS.filter((p) => p.code.startsWith('platform.')).map((p) => p.code);
const APP_ALL = PERMISSIONS.filter((p) => p.code.startsWith('app.')).map((p) => p.code);
const TRIP_ALL = PERMISSIONS.filter((p) => p.code.startsWith('trip.')).map((p) => p.code);

export const ROLES: readonly SeedRole[] = [
  {
    id: 'a0000000-0000-4000-8000-000000000401',
    key: 'platform_admin',
    name: '平台管理员',
    permissions: [...PLATFORM_ALL, ...APP_ALL, ...DEV_ALL, ...TRIP_ALL],
  },
  {
    id: 'a0000000-0000-4000-8000-000000000402',
    key: 'developer',
    name: '开发者 / 工程师（使用方）',
    permissions: [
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
    ],
  },
  {
    id: 'a0000000-0000-4000-8000-000000000403',
    key: 'requester',
    name: '需求方 / 业务客户',
    permissions: [
      'dev.request.create',
      'dev.spec.edit',
      'dev.spec.confirm',
      'dev.plan.comment',
      'dev.plan.confirm',
      'dev.report.view',
    ],
  },
  {
    id: 'a0000000-0000-4000-8000-000000000404',
    key: 'employee',
    name: '申请人',
    permissions: ['trip.request.create', 'trip.request.cancel'],
  },
  {
    id: 'a0000000-0000-4000-8000-000000000405',
    key: 'approver',
    name: '审批人',
    permissions: [
      'trip.request.create',
      'trip.request.cancel',
      'trip.request.approve',
      'trip.request.reject',
    ],
  },
];

export const USERS: readonly SeedUser[] = [
  {
    id: 'a0000000-0000-4000-8000-000000000301',
    email: 'admin@example.local',
    displayName: '管理员',
    departmentId: DEPARTMENTS[1].id,
    roleKey: 'platform_admin',
    role: 'platform_admin',
    envEmailKey: 'DEMO_ADMIN_EMAIL',
    envPasswordKey: 'DEMO_ADMIN_PASSWORD',
    defaultEmail: 'admin@example.local',
  },
  {
    id: 'a0000000-0000-4000-8000-000000000302',
    email: 'employee@example.local',
    displayName: '张三（申请人）',
    departmentId: DEPARTMENTS[0].id,
    roleKey: 'employee',
    role: 'employee',
    envEmailKey: 'DEMO_EMPLOYEE_EMAIL',
    envPasswordKey: 'DEMO_EMPLOYEE_PASSWORD',
    defaultEmail: 'employee@example.local',
  },
  {
    id: 'a0000000-0000-4000-8000-000000000303',
    email: 'approver@example.local',
    displayName: '李四（审批人）',
    departmentId: DEPARTMENTS[0].id,
    roleKey: 'approver',
    role: 'approver',
    envEmailKey: 'DEMO_APPROVER_EMAIL',
    envPasswordKey: 'DEMO_APPROVER_PASSWORD',
    defaultEmail: 'approver@example.local',
  },
];

export const CAPABILITIES: readonly SeedCapability[] = [
  {
    key: 'trip.request.list',
    type: 'page',
    name: '我的出差申请',
    description: '查看我提交的出差申请与审批进度',
    examples: ['我想看我的出差申请', '我的出差申请列表'],
    aliases: ['我的出差申请', '出差申请列表'],
    permissionCode: 'trip.request.create',
    inputSchema: {},
    outputSchema: {},
    binding: { route: '/app/trip-request/trips' },
  },
  {
    key: 'trip.request.approve.list',
    type: 'page',
    name: '待我审批',
    description: '查看待我审批的出差申请（本部门 / 被指派给本人）并进入审批',
    examples: ['待我审批的出差申请', '我要审批出差申请'],
    aliases: ['待我审批', '待审批的出差申请'],
    permissionCode: 'trip.request.approve',
    inputSchema: {},
    outputSchema: {},
    binding: { route: '/app/trip-request/trips/pending' },
  },
  {
    key: 'trip.request.create',
    type: 'page',
    name: '新建出差申请',
    description: '填写事由、目的地、日期与预计费用，提交出差申请',
    examples: ['我要申请出差', '帮我新建出差申请'],
    aliases: ['新建出差申请', '申请出差'],
    permissionCode: 'trip.request.create',
    inputSchema: {},
    outputSchema: {},
    binding: { route: '/app/trip-request/trips/new' },
  },
  {
    key: 'trip.request.detail',
    type: 'page',
    name: '出差申请详情',
    description: '查看一张出差申请的详情、附件与审批记录',
    examples: ['打开这张出差申请', '看出差申请详情'],
    aliases: ['出差申请详情'],
    permissionCode: 'trip.request.create',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', format: 'uuid' } },
      required: ['id'],
    },
    outputSchema: {},
    binding: { route: '/app/trip-request/trips/:id' },
  },
  {
    key: 'trip.request.approve',
    type: 'tool',
    name: '通过出差申请',
    description: '审批通过待我审批的出差申请并填写审批意见',
    examples: ['通过一下这张出差申请'],
    aliases: ['通过出差申请', '批准出差申请'],
    permissionCode: 'trip.request.approve',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        approvalComment: { type: 'string', maxLength: 500 },
      },
      required: ['id'],
    },
    outputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, status: { type: 'string' } },
    },
    binding: { toolPath: '/app/trip-request/internal/tools/trip.request.approve' },
  },
  {
    key: 'trip.request.reject',
    type: 'tool',
    name: '驳回出差申请',
    description: '驳回待我审批的出差申请并填写驳回意见',
    examples: ['驳回这张出差申请'],
    aliases: ['驳回出差申请'],
    permissionCode: 'trip.request.reject',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        approvalComment: { type: 'string', maxLength: 500 },
      },
      required: ['id', 'approvalComment'],
    },
    outputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, status: { type: 'string' } },
    },
    binding: { toolPath: '/app/trip-request/internal/tools/trip.request.reject' },
  },
  {
    key: 'trip.request.cancel',
    type: 'tool',
    name: '撤回出差申请',
    description: '撤回我提交且尚未审批的出差申请',
    examples: ['撤回这张出差申请'],
    aliases: ['撤回出差申请'],
    permissionCode: 'trip.request.cancel',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', format: 'uuid' } },
      required: ['id'],
    },
    outputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, status: { type: 'string' } },
    },
    binding: { toolPath: '/app/trip-request/internal/tools/trip.request.cancel' },
  },
];

/**
 * 别名归一化（C1 §2）：trim + NFKC + 小写 + 连续空白压缩为单个空格。
 * 与 packages/generator-core/src/alias.ts 保持同语义（parity 测试对齐；待 PM 批准 lockfile 后改单一 import）。
 */
export function normalizeAlias(raw: string): string {
  return raw.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ').trim();
}

export interface SeedSummary {
  skipped: boolean;
  tenantId: string;
  departments: number;
  users: Array<{ email: string; role: string; department: string }>;
  permissions: number;
  roles: number;
  capabilities: number;
}

/** 本地演示占位口令（仅本地；生产必须 env 覆盖）。 */
export const DEFAULT_DEMO_PASSWORD = 'demo-local-placeholder';

export interface SeedEnv {
  DEMO_SEED?: string;
  DEMO_ADMIN_EMAIL?: string;
  DEMO_EMPLOYEE_EMAIL?: string;
  DEMO_APPROVER_EMAIL?: string;
  DEMO_ADMIN_PASSWORD?: string;
  DEMO_EMPLOYEE_PASSWORD?: string;
  DEMO_APPROVER_PASSWORD?: string;
  [key: string]: string | undefined;
}

/**
 * 写入全部种子（幂等）。DEMO_SEED=false 时跳过并返回 skipped。
 * 口令只经 env 提供（缺省本地占位），哈希后落库；不打印口令明文。
 */
export async function seedDatabase(pool: Pool, env: SeedEnv = process.env): Promise<SeedSummary> {
  const users = USERS.map((u) => ({
    ...u,
    email: env[u.envEmailKey]?.trim() || u.defaultEmail,
    passwordHash: hashPassword(env[u.envPasswordKey]?.trim() || DEFAULT_DEMO_PASSWORD),
  }));
  const summary: SeedSummary = {
    skipped: false,
    tenantId: SEED_TENANT_ID,
    departments: DEPARTMENTS.length,
    users: users.map((u) => ({
      email: u.email,
      role: u.role,
      department: DEPARTMENTS.find((d) => d.id === u.departmentId)!.name,
    })),
    permissions: PERMISSIONS.length,
    roles: ROLES.length,
    capabilities: CAPABILITIES.length,
  };
  if (env.DEMO_SEED === 'false') {
    return { ...summary, skipped: true };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // 种子为系统级写入：事务本地开启 system 上下文以通过 FORCE RLS。
    await client.query("SELECT set_config('app.is_system', 'true', true)");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('xingyu:seed'))");

    await client.query(
      `INSERT INTO tenants (id, name, created_at, updated_at) VALUES ($1, $2, now(), now())
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
      [SEED_TENANT_ID, '星宇演示租户'],
    );

    for (const dept of DEPARTMENTS) {
      await client.query(
        `INSERT INTO departments (id, tenant_id, name, parent_id, updated_at)
         VALUES ($1, $2, $3, NULL, now())
         ON CONFLICT (id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, name = EXCLUDED.name, updated_at = now()`,
        [dept.id, SEED_TENANT_ID, dept.name],
      );
    }

    for (const perm of PERMISSIONS) {
      await client.query(
        `INSERT INTO permissions (id, code, name, description) VALUES ($1, $2, $3, $4)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description`,
        [randomUUID(), perm.code, perm.name, perm.description],
      );
    }

    const permIds = new Map<string, string>();
    const { rows: permRows } = await client.query<{ id: string; code: string }>(
      'SELECT id, code FROM permissions WHERE code = ANY($1::text[])',
      [PERMISSIONS.map((p) => p.code)],
    );
    for (const row of permRows) permIds.set(row.code, row.id);

    const roleIds = new Map<string, string>();
    for (const role of ROLES) {
      await client.query(
        `INSERT INTO roles (id, key, name, tenant_id, updated_at) VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (tenant_id, key) DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
        [role.id, role.key, role.name, SEED_TENANT_ID],
      );
      const { rows } = await client.query<{ id: string }>(
        'SELECT id FROM roles WHERE tenant_id = $1 AND key = $2',
        [SEED_TENANT_ID, role.key],
      );
      const roleId = rows[0].id;
      roleIds.set(role.key, roleId);

      const permissionIds = role.permissions.map((code) => {
        const id = permIds.get(code);
        if (!id) throw new Error(`seed: unknown permission ${code} in role ${role.key}`);
        return id;
      });
      await client.query(
        'DELETE FROM role_permissions WHERE role_id = $1 AND NOT (permission_id = ANY($2::uuid[]))',
        [roleId, permissionIds],
      );
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
        [roleId, permissionIds],
      );
    }

    for (const user of users) {
      await client.query(
        `INSERT INTO users (id, tenant_id, email, display_name, department_id, status, password_hash, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'active', $6, now())
         ON CONFLICT (id) DO UPDATE SET
           tenant_id = EXCLUDED.tenant_id, email = EXCLUDED.email, display_name = EXCLUDED.display_name,
           department_id = EXCLUDED.department_id, status = EXCLUDED.status,
           password_hash = EXCLUDED.password_hash, updated_at = now()`,
        [user.id, SEED_TENANT_ID, user.email, user.displayName, user.departmentId, user.passwordHash],
      );
      const roleId = roleIds.get(user.roleKey)!;
      await client.query('DELETE FROM user_roles WHERE user_id = $1 AND role_id <> $2', [user.id, roleId]);
      await client.query(
        'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [user.id, roleId],
      );
    }

    const capabilityIds = new Map<string, string>();
    for (const cap of CAPABILITIES) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO capabilities (id, tenant_id, key, type, status, source, updated_at)
         VALUES ($1, $2, $3, $4, 'published', 'seed', now())
         ON CONFLICT (tenant_id, key) DO UPDATE SET
           type = EXCLUDED.type, status = 'published', source = 'seed', updated_at = now()
         RETURNING id`,
        [randomUUID(), SEED_TENANT_ID, cap.key, cap.type],
      );
      const capabilityId = rows[0].id;
      capabilityIds.set(cap.key, capabilityId);

      const { aliases, ...spec } = cap;
      await client.query(
        `INSERT INTO capability_versions (id, tenant_id, capability_id, version, status, spec)
         VALUES ($1, $2, $3, 1, 'published', $4::jsonb)
         ON CONFLICT (capability_id, version) DO UPDATE SET status = 'published', spec = EXCLUDED.spec`,
        [randomUUID(), SEED_TENANT_ID, capabilityId, JSON.stringify({ ...spec, aliases })],
      );

      const normalized = aliases.map((alias) => ({ raw: alias, norm: normalizeAlias(alias) }));
      await client.query(
        'DELETE FROM capability_aliases WHERE capability_id = $1 AND NOT (alias_normalized = ANY($2::text[]))',
        [capabilityId, normalized.map((a) => a.norm)],
      );
      for (const alias of normalized) {
        await client.query(
          `INSERT INTO capability_aliases (id, tenant_id, capability_id, alias_normalized, alias_raw)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (tenant_id, alias_normalized) DO UPDATE SET
             capability_id = EXCLUDED.capability_id, alias_raw = EXCLUDED.alias_raw`,
          [randomUUID(), SEED_TENANT_ID, capabilityId, alias.norm, alias.raw],
        );
      }
    }

    await client.query('COMMIT');
    return summary;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export function createSeedPool(env: SeedEnv = process.env): Pool {
  const url = env.DATABASE_URL || env.MIGRATE_DATABASE_URL;
  if (!url) throw new Error('seed: DATABASE_URL (or MIGRATE_DATABASE_URL) is required');
  return new Pool({ connectionString: url });
}

async function main(): Promise<void> {
  const pool = createSeedPool();
  try {
    const summary = await seedDatabase(pool);
    console.log(JSON.stringify({ ok: true, ...summary }));
  } finally {
    await pool.end();
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  void main().catch((err) => {
    console.error('[seed] failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
