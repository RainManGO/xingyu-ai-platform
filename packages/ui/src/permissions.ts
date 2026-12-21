/** 权限判定与登录落地（D-A / D-C）。规则集中在 packages/ui，两端共用避免漂移。 */

export function isDevPermission(permission: string): boolean {
  return permission.startsWith('dev.');
}

/** 业务权限 = 非 dev.* / app.* / platform.* 前缀的权限码（前缀排除法，不写死示例码）。 */
export function isBusinessPermission(permission: string): boolean {
  return !isDevPermission(permission) && !permission.startsWith('app.') && !permission.startsWith('platform.');
}

export function hasDevPermission(permissions: readonly string[]): boolean {
  return permissions.some(isDevPermission);
}

export function hasBusinessPermission(permissions: readonly string[]): boolean {
  return permissions.some(isBusinessPermission);
}

/** 防开放重定向：只接受以 / 开头、非 // 且不含反斜杠的相对路径（可含查询串与 hash）。 */
export function isValidNext(next?: string): boolean {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\');
}

/**
 * 合法 next 优先；否则有任一 dev.* → /dev/（兼岗默认开发端），否则 /portal/。
 * 返回值为 string 而非字面量联合：合法 next 可是任意站内相对路径（如 /dev/sessions/1）。
 */
export function resolveLanding(permissions: readonly string[], next?: string): string {
  if (isValidNext(next)) return next as string;
  return hasDevPermission(permissions) ? '/dev/' : '/portal/';
}
