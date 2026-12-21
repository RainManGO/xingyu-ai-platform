import { describe, expect, it } from 'vitest';
import { ERROR_CODES, FIELD_ERROR_CODES } from '../src/common/errors/codes';
import { ApiError } from '../src/common/errors/api-error';

describe('C7 错误码表', () => {
  it('恰好 22 项，每项有 HTTP 状态与中文 title', () => {
    expect(Object.keys(ERROR_CODES)).toHaveLength(22);
    for (const [code, meta] of Object.entries(ERROR_CODES)) {
      expect(meta.status, code).toBeGreaterThanOrEqual(400);
      expect(meta.status, code).toBeLessThan(600);
      expect(meta.title.length, code).toBeGreaterThan(0);
      expect(/[一-龥]/.test(meta.title), code).toBe(true);
    }
  });

  it('ApiError 用单一来源的 status/title', () => {
    const err = new ApiError('guard_plan_not_confirmed', 'G2 未通过');
    expect(err.status).toBe(409);
    expect(err.message).toBe('方案尚未确认');
    expect(err.detail).toBe('G2 未通过');
  });

  it('字段级错误码集合对齐 C7 §1', () => {
    expect([...FIELD_ERROR_CODES]).toEqual([
      'required',
      'invalid_type',
      'gte',
      'lte',
      'min_length',
      'max_length',
      'format',
      'enum',
      'invalid',
    ]);
  });
});
