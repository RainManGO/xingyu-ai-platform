import type { NotifyInput, Tx } from './types';

/**
 * 写 public.notifications（同事务）。
 * - dedupe_key 幂等：唯一 (tenant_id, user_id, dedupe_key)，重复调用 DO NOTHING。
 * - 收件人过滤：通知偏好 enabled=false 跳过（缺省行 = 默认开启）；
 *   requiredPermissions 非空时，收件人须经 user_roles→role_permissions→permissions 持有任一权限。
 */
export async function notify(tx: Tx, n: NotifyInput): Promise<void> {
  const required = n.requiredPermissions ?? [];
  await tx.$executeRawUnsafe(
    `WITH candidates AS (
       SELECT DISTINCT uid AS user_id
       FROM unnest($2::uuid[]) AS uid
       WHERE NOT EXISTS (
         SELECT 1 FROM public.notification_preferences p
         WHERE p.user_id = uid AND p.type = $3 AND p.enabled = false
       )
       AND (
         cardinality($10::text[]) = 0
         OR EXISTS (
           SELECT 1
           FROM public.user_roles ur
           JOIN public.role_permissions rp ON rp.role_id = ur.role_id
           JOIN public.permissions pm ON pm.id = rp.permission_id
           WHERE ur.user_id = uid AND pm.code = ANY($10::text[])
         )
       )
     )
     INSERT INTO public.notifications
       (id, tenant_id, user_id, type, title, body, link, ref_type, ref_id, dedupe_key)
     SELECT gen_random_uuid(), $1::uuid, c.user_id, $3, $4, $5, $6, $7, $8::uuid, $9
     FROM candidates c
     ON CONFLICT (tenant_id, user_id, dedupe_key) DO NOTHING`,
    n.tenantId,
    n.userIds,
    n.type,
    n.title,
    n.body,
    n.link ?? null,
    n.refType,
    n.refId,
    n.dedupeKey,
    required,
  );
}
