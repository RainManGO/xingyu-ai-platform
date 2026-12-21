import { z } from 'zod';

export const FIELD_TYPES = [
  'string',
  'text',
  'date',
  'datetime',
  'money',
  'integer',
  'boolean',
  'enum',
  'userRef',
  'departmentRef',
  'fileRef',
] as const;

export const SYSTEM_FIELD_KEYS = ['id', 'status', 'version', 'createdAt', 'updatedAt'] as const;
export const RESERVED_APP_KEYS = ['api', 'admin', 'portal', 'login', 'app', 'internal'] as const;

export const APP_KEY_RE = /^[a-z][a-z0-9-]{1,40}$/;
export const FIELD_KEY_RE = /^[a-z][a-zA-Z0-9_]{1,40}$/;
export const CAPABILITY_KEY_RE = /^[a-z][a-z0-9.]{2,63}$/;
export const TEMPLATE_VERSION_RE = /^\d+\.\d+\.\d+\+sha256\.[0-9a-f]{12}$/;
export const MIGRATION_PATH_RE = /^migrations\/\d{4}_[a-z0-9_]+\.sql$/;

const fieldKey = z.string().regex(FIELD_KEY_RE, 'FieldDef.key 须匹配 ^[a-z][a-zA-Z0-9_]{1,40}$');
const capabilityKey = z.string().regex(CAPABILITY_KEY_RE, 'capability key 须匹配 ^[a-z][a-z0-9.]{2,63}$');

export const enumOptionSchema = z.object({
  value: z.string().min(1),
  label: z.string().min(1).max(40),
});

export const fileOptionsSchema = z.object({
  multiple: z.boolean().optional(),
  maxCount: z.number().int().min(1).max(5).optional(),
});

export const fieldDefSchema = z
  .object({
    key: fieldKey,
    label: z.string().min(1).max(40),
    type: z.enum(FIELD_TYPES),
    required: z.boolean(),
    maxLength: z.number().int().positive().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    options: z.array(enumOptionSchema).min(1).max(50).optional(),
    fileOptions: fileOptionsSchema.optional(),
    default: z.unknown().optional(),
    readonly: z.boolean().optional(),
    system: z.boolean().optional(),
  })
  .superRefine((field, ctx) => {
    const issue = (message: string, path: string[] = []): void => {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message, path });
    };
    if (field.maxLength !== undefined) {
      if (field.type !== 'string' && field.type !== 'text') issue('maxLength 仅适用于 string/text');
      const cap = field.type === 'string' ? 5000 : 5000;
      if (field.maxLength > cap) issue(`maxLength 上限 ${cap}`);
      if (field.type === 'string' && field.maxLength > 5000) issue('maxLength 上限 5000');
    }
    if (field.min !== undefined || field.max !== undefined) {
      if (field.type !== 'money' && field.type !== 'integer') issue('min/max 仅适用于 money/integer');
    }
    if (field.min !== undefined && field.max !== undefined && field.min > field.max) {
      issue('min 不得大于 max');
    }
    if (field.type === 'enum') {
      if (!field.options || field.options.length === 0) issue('enum 字段必须提供 options');
    } else if (field.options !== undefined) {
      issue('options 仅适用于 enum');
    }
    if (field.options) {
      const values = field.options.map((o) => o.value);
      if (new Set(values).size !== values.length) issue('options.value 不得重复');
    }
    if (field.type === 'fileRef') {
      if (field.options !== undefined) issue('fileRef 使用 fileOptions，不复用 options');
    } else if (field.fileOptions !== undefined) {
      issue('fileOptions 仅适用于 fileRef');
    }
    if (field.system === true) {
      if (!(SYSTEM_FIELD_KEYS as readonly string[]).includes(field.key)) {
        issue(`system:true 字段仅允许 ${SYSTEM_FIELD_KEYS.join(', ')}`);
      }
    }
    if (field.default !== undefined) {
      const valid = validateDefault(field.type, field.default, field.options, field.maxLength);
      if (valid !== true) issue(valid);
    }
  });

function validateDefault(
  type: (typeof FIELD_TYPES)[number],
  value: unknown,
  options: Array<{ value: string }> | undefined,
  maxLength: number | undefined,
): true | string {
  switch (type) {
    case 'string':
    case 'text': {
      if (typeof value !== 'string') return 'default 须为字符串';
      const limit = maxLength ?? (type === 'string' ? 200 : 2000);
      if (value.length > limit) return `default 超过 maxLength ${limit}`;
      return true;
    }
    case 'date':
    case 'datetime':
      if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return 'default 须为日期字符串';
      return true;
    case 'money':
    case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'default 须为数字';
      if (type === 'integer' && !Number.isInteger(value)) return 'default 须为整数';
      return true;
    case 'boolean':
      return typeof value === 'boolean' ? true : 'default 须为布尔值';
    case 'enum':
      if (typeof value !== 'string') return 'default 须为枚举字符串';
      if (!options?.some((o) => o.value === value)) return 'default 不在 options 中';
      return true;
    case 'userRef':
    case 'departmentRef':
    case 'fileRef':
      if (typeof value !== 'string') return 'default 须为字符串';
      return true;
  }
}

export const permissionDefSchema = z.object({
  code: z.string().min(1).max(100),
  name: z.string().min(1).max(60),
  description: z.string().max(200).optional(),
});

export const transitionSchema = z.object({
  action: z.string().min(1).max(60),
  from: z.array(z.string().min(1)).min(1),
  to: z.string().min(1),
  permission: z.string().min(1),
  commentField: z.string().min(1).optional(),
  commentRequired: z.boolean().optional(),
  ownerOnly: z.boolean().optional(),
});

export const stateMachineSchema = z.object({
  field: z.string().min(1),
  initial: z.string().min(1),
  states: z.array(z.string().min(1)).min(1),
  transitions: z.array(transitionSchema),
});

export const pageSchema = z.object({
  key: z.string().min(1).max(60),
  type: z.enum(['list', 'form', 'detail', 'action-dialog']),
  title: z.string().min(1).max(60),
  capabilityKey,
});

export const capabilityDeclSchema = z.object({
  key: capabilityKey,
  type: z.enum(['page', 'tool']),
  permissionCode: z.string().min(1),
});

export const moduleSpecSchema = z.object({
  schemaVersion: z.literal(1),
  module: z.object({
    key: z.string().regex(APP_KEY_RE),
    name: z.string().min(1).max(60),
    appKey: z
      .string()
      .regex(APP_KEY_RE)
      .refine((key) => !(RESERVED_APP_KEYS as readonly string[]).includes(key), 'appKey 不得为保留字'),
  }),
  fields: z.array(fieldDefSchema).min(1),
  permissions: z.array(permissionDefSchema).min(1),
  stateMachine: stateMachineSchema,
  pages: z.array(pageSchema).min(1),
  capabilities: z.array(capabilityDeclSchema).min(1),
});

export type FieldDef = z.infer<typeof fieldDefSchema>;
export type PermissionDef = z.infer<typeof permissionDefSchema>;
export type TransitionDef = z.infer<typeof transitionSchema>;
export type StateMachineDef = z.infer<typeof stateMachineSchema>;
export type PageDef = z.infer<typeof pageSchema>;
export type CapabilityDecl = z.infer<typeof capabilityDeclSchema>;
export type ModuleSpec = z.infer<typeof moduleSpecSchema>;

/** C1 §1 xingyu.app.json（strict：scripts/startCommand/postDeploy 等禁止字段直接拒）。 */
export const xingyuAppManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    key: z
      .string()
      .regex(APP_KEY_RE)
      .refine((key) => !(RESERVED_APP_KEYS as readonly string[]).includes(key), 'key 不得为保留字'),
    name: z.string().trim().min(1).max(60),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    templateVersion: z.string().regex(TEMPLATE_VERSION_RE),
    entry: z.object({
      api: z.string().min(1),
      web: z.string().min(1),
      port: z.number().int().min(1024).max(65535),
    }),
    migrations: z.array(z.string().regex(MIGRATION_PATH_RE)),
    healthcheck: z.object({
      path: z.literal('/healthz'),
      timeoutSeconds: z.number().int().min(1).max(120),
      intervalMs: z.number().int().min(200).max(5000),
    }),
    capabilities: z.string().min(1),
    permissions: z.array(z.string().min(1)),
  })
  .strict();

export type XingyuAppManifest = z.infer<typeof xingyuAppManifestSchema>;

const jsonSchemaLike = z.record(z.unknown());

export const capabilityEntrySchema = z
  .object({
    key: capabilityKey,
    type: z.enum(['page', 'tool']),
    name: z.string().min(1).max(60),
    description: z.string().min(1).max(200),
    examples: z.array(z.string().min(1).max(100)).min(1).max(8),
    aliases: z.array(z.string().min(1).max(100)).max(8),
    permissionCode: z.string().min(1),
    inputSchema: jsonSchemaLike,
    outputSchema: jsonSchemaLike,
    binding: z.union([
      z.object({ route: z.string().min(1) }).strict(),
      z.object({ toolPath: z.string().min(1) }).strict(),
    ]),
  })
  .superRefine((entry, ctx) => {
    if (entry.type === 'tool' && !('toolPath' in entry.binding)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'tool 能力 binding 须为 { toolPath }' });
    }
    if (entry.type === 'page' && !('route' in entry.binding)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'page 能力 binding 须为 { route }' });
    }
  });

export const capabilityManifestSchema = z.object({
  schemaVersion: z.literal(1),
  capabilities: z.array(capabilityEntrySchema).min(1),
});

export type CapabilityManifest = z.infer<typeof capabilityManifestSchema>;
