import type { PoolClient } from 'pg';

/** 每请求实时重查 DB 权限（不做长缓存：撤权即时生效，架构 §2.4）。 */
export async function loadUserPermissions(
  client: PoolClient,
  userId: string,
  tenantId: string,
): Promise<{ permissions: string[]; roles: string[] }> {
  const { rows } = await client.query<{ roles: string[]; permissions: string[] }>(
    `SELECT
       COALESCE(array_agg(DISTINCT r.key) FILTER (WHERE r.key IS NOT NULL), '{}') AS roles,
       COALESCE(array_agg(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id AND (r.tenant_id = $2 OR r.tenant_id IS NULL)
     LEFT JOIN role_permissions rp ON rp.role_id = r.id
     LEFT JOIN permissions p ON p.id = rp.permission_id
     WHERE ur.user_id = $1`,
    [userId, tenantId],
  );
  const roles = [...new Set(rows[0]?.roles ?? [])].sort();
  const permissions = [...new Set(rows[0]?.permissions ?? [])].sort();
  return { permissions, roles };
}

export function normalizePermissionHeader(permissions: readonly string[]): string {
  return [...new Set(permissions.filter((p) => p.length > 0))].sort().join(',');
}
