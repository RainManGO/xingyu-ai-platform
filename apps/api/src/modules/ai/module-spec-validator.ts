import { moduleSpecSchema, type ModuleSpec } from './module-spec-schema';

export interface SpecIssue {
  code: 'validation_failed';
  path: string;
  message: string;
}

export class ModuleSpecValidationError extends Error {
  readonly code = 'validation_failed' as const;
  readonly status = 422 as const;
  readonly issues: SpecIssue[];
  constructor(issues: SpecIssue[]) {
    super(`ModuleSpec validation failed: ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
    this.name = 'ModuleSpecValidationError';
    this.issues = issues;
  }
}

/** C3 §1.2：Zod 基础校验 + 跨字段语义校验。 */
export function validateModuleSpec(input: unknown): ModuleSpec {
  const parsed = moduleSpecSchema.safeParse(input);
  const issues: SpecIssue[] = [];
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({ code: 'validation_failed', path: issue.path.join('.'), message: issue.message });
    }
  }
  if (!parsed.success) throw new ModuleSpecValidationError(issues);

  const spec = parsed.data;
  const add = (path: string, message: string): void => {
    issues.push({ code: 'validation_failed', path, message });
  };

  // fields key 唯一
  const fieldKeys = new Set<string>();
  for (const field of spec.fields) {
    if (fieldKeys.has(field.key)) add(`fields.${field.key}`, '字段 key 重复');
    fieldKeys.add(field.key);
  }

  // permissions code 唯一
  const permissionCodes = new Set<string>();
  for (const perm of spec.permissions) {
    if (permissionCodes.has(perm.code)) add(`permissions.${perm.code}`, '权限码重复');
    permissionCodes.add(perm.code);
  }

  // stateMachine 校验
  const sm = spec.stateMachine;
  const stateSet = new Set(sm.states);
  if (stateSet.size !== sm.states.length) add('stateMachine.states', 'states 不得重复');
  if (!stateSet.has(sm.initial)) add('stateMachine.initial', 'initial 必须在 states 中');
  const stateField = spec.fields.find((f) => f.key === sm.field);
  if (!stateField) {
    add('stateMachine.field', `状态字段 ${sm.field} 不在 fields 中`);
  } else if (stateField.type !== 'enum') {
    add('stateMachine.field', `状态字段 ${sm.field} 必须是 enum 类型`);
  } else {
    const optionValues = new Set((stateField.options ?? []).map((o) => o.value));
    const statesMatch =
      optionValues.size === stateSet.size && sm.states.every((state) => optionValues.has(state));
    if (!statesMatch) add('stateMachine.states', 'stateMachine.states 必须严格等于状态字段 options.value 集合');
  }
  const seenActionFrom = new Set<string>();
  sm.transitions.forEach((t, index) => {
    const base = `stateMachine.transitions.${index}`;
    if (!permissionCodes.has(t.permission)) {
      add(`${base}.permission`, `权限码 ${t.permission} 不在 permissions 中`);
    }
    if (!stateSet.has(t.to)) add(`${base}.to`, `to=${t.to} 不在 states 中`);
    for (const from of t.from) {
      if (!stateSet.has(from)) add(`${base}.from`, `from=${from} 不在 states 中`);
      const dupKey = `${t.action}:${from}`;
      if (seenActionFrom.has(dupKey)) add(`${base}.from`, `action=${t.action} 对 from=${from} 重复声明`);
      seenActionFrom.add(dupKey);
    }
    if (t.commentField !== undefined && !fieldKeys.has(t.commentField)) {
      add(`${base}.commentField`, `commentField ${t.commentField} 不在 fields 中`);
    }
  });

  // pages
  const capabilityKeys = new Set<string>();
  for (const cap of spec.capabilities) {
    if (capabilityKeys.has(cap.key)) add(`capabilities.${cap.key}`, '能力 key 重复');
    capabilityKeys.add(cap.key);
    if (!permissionCodes.has(cap.permissionCode)) {
      add(`capabilities.${cap.key}.permissionCode`, `权限码 ${cap.permissionCode} 不在 permissions 中`);
    }
  }
  const pageKeys = new Set<string>();
  for (const page of spec.pages) {
    if (pageKeys.has(page.key)) add(`pages.${page.key}`, '页面 key 重复');
    pageKeys.add(page.key);
    if (!capabilityKeys.has(page.capabilityKey)) {
      add(`pages.${page.key}.capabilityKey`, `capabilityKey ${page.capabilityKey} 不在 capabilities 中`);
    }
  }

  if (issues.length > 0) throw new ModuleSpecValidationError(issues);
  return spec;
}
