import type { PoolClient } from 'pg';
import type { ProblemErrors } from '../common/errors/codes';

export type CapabilityType = 'page' | 'tool';

export interface CapabilityBinding {
  route?: string;
  toolPath?: string;
}

export interface CapabilityRecord {
  id: string;
  key: string;
  type: CapabilityType;
  status: string;
  applicationId: string | null;
  source: string | null;
  createdAt: Date;
  updatedAt: Date;
  spec: Record<string, unknown>;
  codeVersionId: string | null;
  appStatus: string | null;
  name: string;
  description: string | null;
  permissionCode: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  binding: CapabilityBinding;
  aliases: string[];
  examples: string[];
  searchText: string;
  similarity?: number;
}

interface CapabilityRow {
  id: string;
  key: string;
  type: string;
  status: string;
  application_id: string | null;
  source: string | null;
  created_at: Date;
  updated_at: Date;
  spec: unknown;
  code_version_id?: string | null;
  app_status?: string | null;
  search_text?: string | null;
  similarity?: number | string | null;
}

export const CAPABILITY_SELECT = `
  c.id, c.key, c.type::text AS type, c.status::text AS status, c.application_id, c.source,
  c.created_at, c.updated_at, v.spec, v.code_version_id, a.status::text AS app_status,
  concat_ws(' ',
    coalesce(v.spec->>'name', ''),
    coalesce(v.spec->>'description', ''),
    coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'examples', '[]'::jsonb)) value), ''),
    coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'aliases', '[]'::jsonb)) value), '')
  ) AS search_text
`;

export const CAPABILITY_FROM = `
  FROM capabilities c
  LEFT JOIN LATERAL (
    SELECT spec, code_version_id FROM capability_versions cv
    WHERE cv.capability_id = c.id AND cv.status = 'published'
    ORDER BY cv.version DESC LIMIT 1
  ) v ON true
  LEFT JOIN applications a ON a.id = c.application_id AND a.tenant_id = c.tenant_id
`;

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export function toCapabilityRecord(row: CapabilityRow): CapabilityRecord {
  const spec = asRecord(row.spec);
  const binding = asRecord(spec.binding);
  const bindingOut: CapabilityBinding = {};
  if (typeof binding.route === 'string') bindingOut.route = binding.route;
  if (typeof binding.toolPath === 'string') bindingOut.toolPath = binding.toolPath;
  const type: CapabilityType = row.type === 'tool' ? 'tool' : 'page';
  return {
    id: row.id,
    key: row.key,
    type,
    status: row.status,
    applicationId: row.application_id,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    spec,
    codeVersionId: row.code_version_id ?? null,
    appStatus: row.app_status ?? null,
    name: typeof spec.name === 'string' && spec.name.length > 0 ? spec.name : row.key,
    description: typeof spec.description === 'string' ? spec.description : null,
    permissionCode: typeof spec.permissionCode === 'string' ? spec.permissionCode : '',
    inputSchema: asRecord(spec.inputSchema),
    outputSchema: asRecord(spec.outputSchema),
    binding: bindingOut,
    aliases: stringArray(spec.aliases),
    examples: stringArray(spec.examples),
    searchText: row.search_text ?? '',
    similarity: row.similarity === undefined || row.similarity === null ? undefined : Number(row.similarity),
  };
}

/** 能力是否对门户可见：published 且（无应用 = 种子/平台能力，或所属应用 active）。 */
export function isCapabilityActive(cap: Pick<CapabilityRecord, 'status' | 'applicationId' | 'appStatus'>): boolean {
  if (cap.status !== 'published') return false;
  return cap.applicationId === null || cap.appStatus === 'active';
}

export async function loadActiveCapabilities(client: PoolClient, tenantId: string): Promise<CapabilityRecord[]> {
  const { rows } = await client.query<CapabilityRow>(
    `SELECT ${CAPABILITY_SELECT} ${CAPABILITY_FROM}
     WHERE c.tenant_id = $1 AND c.status = 'published'
       AND (c.application_id IS NULL OR a.status = 'active')
     ORDER BY c.key ASC`,
    [tenantId],
  );
  return rows.map(toCapabilityRecord);
}

export async function loadCapabilityByKey(
  client: PoolClient,
  tenantId: string,
  key: string,
): Promise<CapabilityRecord | null> {
  const { rows } = await client.query<CapabilityRow>(
    `SELECT ${CAPABILITY_SELECT} ${CAPABILITY_FROM}
     WHERE c.tenant_id = $1 AND c.key = $2
     LIMIT 1`,
    [tenantId, key],
  );
  return rows[0] ? toCapabilityRecord(rows[0]) : null;
}

export interface CapabilityAliasRow {
  capabilityId: string;
  aliasRaw: string;
  aliasNormalized: string;
}

export async function loadCapabilityAliases(client: PoolClient, tenantId: string): Promise<CapabilityAliasRow[]> {
  const { rows } = await client.query<{ capability_id: string; alias_raw: string; alias_normalized: string }>(
    `SELECT capability_id, alias_raw, alias_normalized FROM capability_aliases WHERE tenant_id = $1`,
    [tenantId],
  );
  return rows.map((r) => ({
    capabilityId: r.capability_id,
    aliasRaw: r.alias_raw,
    aliasNormalized: r.alias_normalized,
  }));
}

/** 门户规范化：trim、NFKC、小写、去标点（Unicode P/S）、压缩空白。 */
export function normalizeUtterance(raw: string): string {
  return raw
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function lexicalRecall(
  client: PoolClient,
  tenantId: string,
  q: string,
  permissions: readonly string[],
  options: { threshold?: number; limit?: number } = {},
): Promise<CapabilityRecord[]> {
  const threshold = options.threshold ?? 0.15;
  const limit = options.limit ?? 10;
  if (!q || permissions.length === 0) return [];
  const { rows } = await client.query<CapabilityRow>(
    `SELECT ${CAPABILITY_SELECT} ${CAPABILITY_FROM}
     WHERE c.tenant_id = $1 AND c.status = 'published'
       AND (c.application_id IS NULL OR a.status = 'active')
       AND coalesce(v.spec->>'permissionCode', '') = ANY($3::text[])
       AND (
         similarity(concat_ws(' ',
           coalesce(v.spec->>'name', ''),
           coalesce(v.spec->>'description', ''),
           coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'examples', '[]'::jsonb)) value), ''),
           coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'aliases', '[]'::jsonb)) value), '')
         ), $2) >= $4
         OR concat_ws(' ',
           coalesce(v.spec->>'name', ''),
           coalesce(v.spec->>'description', ''),
           coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'examples', '[]'::jsonb)) value), ''),
           coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'aliases', '[]'::jsonb)) value), '')
         ) ILIKE '%' || $2 || '%'
       )
     ORDER BY similarity(concat_ws(' ',
           coalesce(v.spec->>'name', ''),
           coalesce(v.spec->>'description', ''),
           coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'examples', '[]'::jsonb)) value), ''),
           coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'aliases', '[]'::jsonb)) value), '')
         ), $2) DESC, c.key ASC
     LIMIT $5`,
    [tenantId, q, [...permissions], threshold, limit],
  );
  return rows.map((row) => {
    const cap = toCapabilityRecord(row);
    // 同一个 similarity 表达式单独取一次精确值，避免 select 中重复拼接。
    return cap;
  });
}

export async function lexicalSimilarity(
  client: PoolClient,
  tenantId: string,
  capabilityId: string,
  q: string,
): Promise<number> {
  const { rows } = await client.query<{ sim: number | string }>(
    `SELECT similarity(concat_ws(' ',
       coalesce(v.spec->>'name', ''),
       coalesce(v.spec->>'description', ''),
       coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'examples', '[]'::jsonb)) value), ''),
       coalesce((SELECT string_agg(value, ' ') FROM jsonb_array_elements_text(coalesce(v.spec->'aliases', '[]'::jsonb)) value), '')
     ), $3) AS sim
     FROM capabilities c
     LEFT JOIN LATERAL (
       SELECT spec FROM capability_versions cv
       WHERE cv.capability_id = c.id AND cv.status = 'published'
       ORDER BY cv.version DESC LIMIT 1
     ) v ON true
     WHERE c.tenant_id = $1 AND c.id = $2`,
    [tenantId, capabilityId, q],
  );
  return Number(rows[0]?.sim ?? 0);
}

// ---------- JSON Schema（inputSchema 子集）校验 ----------

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function schemaProperties(schema: Record<string, unknown>): Record<string, unknown> {
  return asRecord(schema.properties);
}

function schemaRequired(schema: Record<string, unknown>): string[] {
  return stringArray(schema.required);
}

function validateValue(
  schema: Record<string, unknown>,
  value: unknown,
  path: string,
  errors: ProblemErrors[],
): void {
  const types = Array.isArray(schema.type) ? stringArray(schema.type) : typeof schema.type === 'string' ? [schema.type] : [];
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push({ field: path, code: 'enum', message: `${path} 取值不在允许范围` });
    return;
  }
  if (types.length > 0) {
    const matched = types.some((t) => {
      if (t === 'string') return typeof value === 'string';
      if (t === 'number') return typeof value === 'number' && Number.isFinite(value);
      if (t === 'integer') return typeof value === 'number' && Number.isInteger(value);
      if (t === 'boolean') return typeof value === 'boolean';
      if (t === 'array') return Array.isArray(value);
      if (t === 'object') return isPlainObject(value);
      if (t === 'null') return value === null;
      return true;
    });
    if (!matched) {
      errors.push({ field: path, code: 'invalid_type', message: `${path} 类型不合法` });
      return;
    }
  }
  if (typeof value === 'string') {
    if (schema.format === 'uuid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
      errors.push({ field: path, code: 'format', message: `${path} 须为 uuid` });
    }
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      errors.push({ field: path, code: 'min_length', message: `${path} 长度不足` });
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      errors.push({ field: path, code: 'max_length', message: `${path} 超过最大长度 ${schema.maxLength}` });
    }
  }
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      errors.push({ field: path, code: 'gte', message: `${path} 不能小于 ${schema.minimum}` });
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      errors.push({ field: path, code: 'lte', message: `${path} 不能大于 ${schema.maximum}` });
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      errors.push({ field: path, code: 'min_length', message: `${path} 项数不足` });
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      errors.push({ field: path, code: 'max_length', message: `${path} 项数超限` });
    }
    if (isPlainObject(schema.items)) {
      value.forEach((item, idx) => validateValue(schema.items as Record<string, unknown>, item, `${path}.${idx}`, errors));
    }
  }
  if (isPlainObject(value)) {
    const props = schemaProperties(schema);
    for (const [k, propSchema] of Object.entries(props)) {
      if (value[k] !== undefined && isPlainObject(propSchema)) {
        validateValue(propSchema, value[k], path === '(root)' ? k : `${path}.${k}`, errors);
      }
    }
    if (isPlainObject(schema.additionalProperties) || schema.additionalProperties === false) {
      for (const k of Object.keys(value)) {
        if (!(k in props)) {
          if (schema.additionalProperties === false) {
            errors.push({ field: path === '(root)' ? k : `${path}.${k}`, code: 'invalid', message: `不支持的字段 ${k}` });
          } else if (isPlainObject(schema.additionalProperties)) {
            validateValue(schema.additionalProperties, value[k], path === '(root)' ? k : `${path}.${k}`, errors);
          }
        }
      }
    }
  }
}

export function validateParamsAgainstSchema(
  inputSchema: Record<string, unknown>,
  params: unknown,
  options: { skipRequired?: readonly string[] } = {},
): ProblemErrors[] {
  const errors: ProblemErrors[] = [];
  if (!isPlainObject(params)) {
    return [{ field: '(root)', code: 'invalid_type', message: 'params 须为对象' }];
  }
  const skip = new Set(options.skipRequired ?? []);
  const props = schemaProperties(inputSchema);
  for (const required of schemaRequired(inputSchema)) {
    if (skip.has(required)) continue;
    if (params[required] === undefined) {
      errors.push({ field: required, code: 'required', message: `缺少必填参数 ${required}` });
      continue;
    }
    if (params[required] === null) {
      errors.push({ field: required, code: 'invalid_type', message: `参数 ${required} 不能为 null` });
    }
  }
  if (inputSchema.type === 'object' || Object.keys(props).length > 0) {
    validateValue(inputSchema, params, '(root)', errors);
  }
  return errors;
}

export function missingRequiredParams(
  inputSchema: Record<string, unknown>,
  params: Record<string, unknown>,
  skipRequired: readonly string[] = [],
): string[] {
  const skip = new Set(skipRequired);
  return schemaRequired(inputSchema).filter((key) => !skip.has(key) && params[key] === undefined);
}

/** 从话语里做最小确定性参数抽取：UUID → inputSchema 中 format=uuid 的字段（优先 id）。 */
export function extractParamsFromUtterance(
  inputSchema: Record<string, unknown>,
  utterance: string,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const props = schemaProperties(inputSchema);
  const uuidMatch = utterance.match(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i);
  if (uuidMatch) {
    const candidates = Object.entries(props)
      .filter(([, s]) => isPlainObject(s) && (s as Record<string, unknown>).format === 'uuid')
      .map(([k]) => k);
    const target = candidates.includes('id') ? 'id' : candidates[0];
    if (target) params[target] = uuidMatch[0];
  }
  return params;
}

// ---------- R-7 commentField / commentRequired 解析 ----------

export interface TransitionInfo {
  action?: string;
  permission?: string;
  commentField?: string;
  commentRequired?: boolean;
  ownerOnly?: boolean;
}

export interface CommentPolicy {
  commentField?: string;
  commentRequired: boolean;
  source: 'stateMachine' | 'moduleSpec' | 'inputSchemaFallback' | 'none';
}

export function parseTransitions(rawStateMachine: unknown): TransitionInfo[] {
  const sm = asRecord(rawStateMachine);
  const rawTransitions = Array.isArray(sm.transitions) ? sm.transitions : Array.isArray(rawStateMachine) ? rawStateMachine : [];
  const out: TransitionInfo[] = [];
  for (const item of rawTransitions) {
    const t = asRecord(item);
    const info: TransitionInfo = {};
    if (typeof t.action === 'string') info.action = t.action;
    if (typeof t.permission === 'string') info.permission = t.permission;
    if (typeof t.commentField === 'string' && t.commentField.length > 0) info.commentField = t.commentField;
    if (typeof t.commentRequired === 'boolean') info.commentRequired = t.commentRequired;
    if (typeof t.ownerOnly === 'boolean') info.ownerOnly = t.ownerOnly;
    out.push(info);
  }
  return out;
}

/** 转移匹配规则：优先 permission + capability key 末段 action 同时命中；其次 action；再次唯一 permission。 */
export function pickTransition(
  transitions: readonly TransitionInfo[],
  capability: Pick<CapabilityRecord, 'key' | 'permissionCode'>,
): TransitionInfo | undefined {
  const action = capability.key.split('.').pop() ?? '';
  const permission = capability.permissionCode;
  const both = transitions.find(
    (t) => t.action === action && (!t.permission || !permission || t.permission === permission),
  );
  if (both) return both;
  const byAction = transitions.find((t) => t.action === action);
  if (byAction) return byAction;
  const byPermission = transitions.filter((t) => permission && t.permission === permission);
  if (byPermission.length === 1) return byPermission[0];
  return undefined;
}

function inputSchemaCommentFallback(cap: Pick<CapabilityRecord, 'key' | 'inputSchema'>): CommentPolicy {
  const props = Object.keys(schemaProperties(cap.inputSchema));
  if (props.length === 0) return { commentRequired: false, source: 'none' };
  const lower = (s: string) => s.toLowerCase();
  const commentKey =
    props.find((k) => lower(k) === 'approvalcomment') ??
    props.find((k) => lower(k).includes('comment'));
  if (!commentKey) return { commentRequired: false, source: 'none' };
  return {
    commentField: commentKey,
    commentRequired: schemaRequired(cap.inputSchema).includes(commentKey),
    source: 'inputSchemaFallback',
  };
}

function policyFromTransition(transition: TransitionInfo | undefined, source: CommentPolicy['source']): CommentPolicy {
  if (!transition || !transition.commentField) return { commentRequired: false, source: 'none' };
  return {
    commentField: transition.commentField,
    commentRequired: transition.commentRequired === true,
    source,
  };
}

async function loadModuleSpecTransitions(client: PoolClient, cap: CapabilityRecord): Promise<TransitionInfo[] | null> {
  let sessionId: string | null = null;
  if (cap.codeVersionId) {
    const { rows } = await client.query<{ session_id: string }>(
      'SELECT session_id FROM code_versions WHERE id = $1 LIMIT 1',
      [cap.codeVersionId],
    );
    sessionId = rows[0]?.session_id ?? null;
  }
  if (!sessionId && cap.applicationId) {
    const { rows } = await client.query<{ session_id: string }>(
      `SELECT cv.session_id
       FROM applications a
       JOIN app_deployments d ON d.id = a.active_deployment_id
       JOIN code_versions cv ON cv.id = d.code_version_id
       WHERE a.id = $1 LIMIT 1`,
      [cap.applicationId],
    );
    sessionId = rows[0]?.session_id ?? null;
  }
  if (!sessionId) return null;
  const { rows } = await client.query<{ content: unknown }>(
    `SELECT content FROM module_specs
     WHERE session_id = $1 AND status = 'confirmed'
     ORDER BY version DESC LIMIT 1`,
    [sessionId],
  );
  if (!rows[0]) return null;
  const content = asRecord(rows[0].content);
  const transitions = parseTransitions(content.stateMachine);
  return transitions.length > 0 ? transitions : null;
}

/**
 * 解析能力的 comment 策略：
 * 1) capability_versions.spec.stateMachine / spec.transitions（若声明）；
 * 2) 部署应用 active deployment → code_version → session 的最新 confirmed module_specs.content.stateMachine；
 * 3) 无 ModuleSpec 元数据时（种子能力等）回退到 inputSchema 中的 *Comment 字段（必填性取 required）。
 */
export async function resolveCommentPolicy(
  client: PoolClient,
  cap: CapabilityRecord,
): Promise<CommentPolicy> {
  const specSm = cap.spec.stateMachine ?? (Array.isArray(cap.spec.transitions) ? cap.spec.transitions : undefined);
  const specTransitions = parseTransitions(specSm);
  if (specTransitions.length > 0) {
    const picked = pickTransition(specTransitions, cap);
    if (picked) return policyFromTransition(picked, 'stateMachine');
    return { commentRequired: false, source: 'none' };
  }
  const moduleTransitions = await loadModuleSpecTransitions(client, cap);
  if (moduleTransitions && moduleTransitions.length > 0) {
    const picked = pickTransition(moduleTransitions, cap);
    if (picked) return policyFromTransition(picked, 'moduleSpec');
    return { commentRequired: false, source: 'none' };
  }
  return inputSchemaCommentFallback(cap);
}

export function buildActionSummary(cap: Pick<CapabilityRecord, 'name'>, params: Record<string, unknown>): string {
  const keys = Object.keys(params);
  if (keys.length === 0) return cap.name;
  return `${cap.name}：${JSON.stringify(params)}`;
}

export interface ActionToolTarget {
  url: string;
  appKey: string;
  deploymentId: string;
}

export async function resolveActionTarget(
  client: PoolClient,
  tenantId: string,
  cap: CapabilityRecord,
): Promise<ActionToolTarget | null> {
  if (!cap.applicationId) return null;
  const { rows } = await client.query<{
    app_key: string;
    app_status: string;
    manifest: unknown;
    deployment_id: string | null;
    deploy_status: string | null;
    runtime: unknown;
  }>(
    `SELECT a.key AS app_key, a.status::text AS app_status, a.manifest,
            d.id AS deployment_id, d.status::text AS deploy_status, d.runtime
     FROM applications a
     LEFT JOIN app_deployments d ON d.id = a.active_deployment_id AND d.application_id = a.id
     WHERE a.id = $1 AND a.tenant_id = $2
     LIMIT 1`,
    [cap.applicationId, tenantId],
  );
  const row = rows[0];
  if (!row || row.app_status !== 'active' || !row.deployment_id || row.deploy_status !== 'healthy') return null;
  const runtime = asRecord(row.runtime);
  const manifest = asRecord(row.manifest);
  const entry = asRecord(manifest.entry);
  const host =
    (typeof runtime.ip === 'string' && runtime.ip) ||
    (typeof runtime.host === 'string' && runtime.host) ||
    (typeof runtime.containerName === 'string' && runtime.containerName) ||
    (typeof runtime.containerId === 'string' && runtime.containerId) ||
    `xingyu-app-${row.app_key}-${row.deployment_id.slice(0, 8)}`;
  const portRaw = runtime.port ?? entry.port ?? 3000;
  const port = typeof portRaw === 'number' ? portRaw : Number(portRaw);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return {
    url: `http://${host}:${port}/app/${encodeURIComponent(row.app_key)}/internal/tools/${encodeURIComponent(cap.key)}`,
    appKey: row.app_key,
    deploymentId: row.deployment_id,
  };
}
