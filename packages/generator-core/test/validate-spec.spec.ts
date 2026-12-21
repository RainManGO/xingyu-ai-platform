import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ModuleSpecValidationError, validateModuleSpec } from '../src/validate-spec';

const TRIP_SPEC_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../docs/architecture/contracts/examples/module-spec-trip.json',
);
const tripSpec = (): Record<string, any> => JSON.parse(readFileSync(TRIP_SPEC_PATH, 'utf8'));

function expectInvalid(mutator: (spec: Record<string, any>) => void, pattern?: RegExp): void {
  const spec = tripSpec();
  mutator(spec);
  try {
    validateModuleSpec(spec);
    throw new Error('expected ModuleSpecValidationError');
  } catch (err) {
    expect(err).toBeInstanceOf(ModuleSpecValidationError);
    const e = err as ModuleSpecValidationError;
    expect(e.code).toBe('validation_failed');
    expect(e.status).toBe(422);
    if (pattern) {
      expect(e.issues.map((i) => `${i.path} ${i.message}`).join('\n')).toMatch(pattern);
    }
  }
}

describe('C3 §1 ModuleSpec Zod + 语义校验', () => {
  it('出差 fixture 通过校验', () => {
    const spec = validateModuleSpec(tripSpec());
    expect(spec.module.appKey).toBe('trip-request');
    expect(spec.permissions.map((p) => p.code)).toContain('trip.request.approve');
    expect(spec.stateMachine.transitions).toHaveLength(3);
  });

  it('跨字段语义：states 必须等于状态字段 enum options', () => {
    expectInvalid((s) => {
      s.stateMachine.states.push('UNKNOWN');
    }, /stateMachine\.states/);
    expectInvalid((s) => {
      const status = s.fields.find((f: any) => f.key === 'status');
      status.options = status.options.filter((o: any) => o.value !== 'WITHDRAWN');
    }, /stateMachine\.states/);
  });

  it('transitions：permission / from / to / commentField 必须合法', () => {
    expectInvalid((s) => {
      s.stateMachine.transitions[0].permission = 'trip.request.unknown';
    }, /permission/);
    expectInvalid((s) => {
      s.stateMachine.transitions[0].from = ['NOT_A_STATE'];
    }, /from/);
    expectInvalid((s) => {
      s.stateMachine.transitions[0].to = 'NOT_A_STATE';
    }, /to/);
    expectInvalid((s) => {
      s.stateMachine.transitions[0].commentField = 'missingComment';
    }, /commentField/);
  });

  it('pages.capabilityKey 必须 ∈ capabilities，permissions code 唯一', () => {
    expectInvalid((s) => {
      s.pages[0].capabilityKey = 'unknown.capability';
    }, /capabilityKey/);
    expectInvalid((s) => {
      s.permissions.push({ ...s.permissions[0] });
    }, /权限码重复/);
  });

  it('字段规则：key 唯一 / system 白名单 / enum 必填 options / fileRef 独立 fileOptions / maxLength 类型限制', () => {
    expectInvalid((s) => {
      s.fields.push({ ...s.fields[1] });
    }, /字段 key 重复/);
    expectInvalid((s) => {
      s.fields[1].system = true;
    }, /system:true/);
    expectInvalid((s) => {
      s.fields.push({ key: 'badEnum', label: '坏枚举', type: 'enum', required: false });
    }, /options/);
    expectInvalid((s) => {
      s.fields.push({
        key: 'badFile',
        label: '坏附件',
        type: 'fileRef',
        required: false,
        options: [{ value: 'x', label: 'x' }],
      });
    }, /fileOptions|enum/);
    expectInvalid((s) => {
      s.fields.push({ key: 'badMax', label: '超长', type: 'string', required: false, maxLength: 6000 });
    }, /maxLength/);
  });

  it('appKey 保留字 / 非法格式被拒', () => {
    expectInvalid((s) => {
      s.module.appKey = 'api';
    }, /保留字|appKey/);
    expectInvalid((s) => {
      s.module.appKey = 'Trip_Request';
    }, /appKey|module/);
    expectInvalid((s) => {
      s.module.key = 'Bad';
    }, /module\.key/);
  });
});
