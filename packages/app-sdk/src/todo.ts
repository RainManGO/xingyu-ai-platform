import type { TodoCompleteInput, TodoInput, Tx } from './types';

/**
 * 打开待办（同事务）。
 * 部分唯一索引 (tenant_id, type, ref_type, ref_id, user_id) WHERE status='open'
 * 保证同一 ref+type 同一处理人至多一条 open；重复调用 DO NOTHING。
 * requiredPermissions 非空时仅当处理人持有任一权限才创建（否则静默跳过）。
 */
export async function todoOpen(tx: Tx, t: TodoInput): Promise<void> {
  const required = t.requiredPermissions ?? [];
  await tx.$executeRawUnsafe(
    `INSERT INTO public.todo_tasks
       (id, tenant_id, user_id, type, ref_type, ref_id, title, source, due_hint)
     SELECT gen_random_uuid(), $1::uuid, $2::uuid, $3, $4, $5::uuid, $6, $7, $8
     WHERE cardinality($9::text[]) = 0
        OR EXISTS (
          SELECT 1
          FROM public.user_roles ur
          JOIN public.role_permissions rp ON rp.role_id = ur.role_id
          JOIN public.permissions pm ON pm.id = rp.permission_id
          WHERE ur.user_id = $2::uuid AND pm.code = ANY($9::text[])
        )
     ON CONFLICT DO NOTHING`,
    t.tenantId,
    t.userId,
    t.type,
    t.refType,
    t.refId,
    t.title,
    t.source,
    t.dueHint ?? null,
    required,
  );
}

/** 自动完成待办（同事务）：匹配 open → done，写 done_at；无匹配则 0 行。 */
export async function todoComplete(tx: Tx, c: TodoCompleteInput): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE public.todo_tasks
     SET status = 'done', done_at = now()
     WHERE status = 'open'
       AND ref_type = $1
       AND ref_id = $2::uuid
       AND ($3::text IS NULL OR type = $3::text)
       AND ($4::uuid[] IS NULL OR user_id = ANY($4::uuid[]))`,
    c.refType,
    c.refId,
    c.type ?? null,
    c.userIds ?? null,
  );
}
