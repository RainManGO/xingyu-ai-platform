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

import { HttpException } from '@nestjs/common';
import { z, ZodError } from 'zod';
import {
  AllExceptionsFilter,
  fieldErrorCodeForZod,
  isPayloadTooLarge,
  zodErrorsToProblemErrors,
} from '../src/common/errors/all-exceptions.filter';
import { ModelUnavailableHttpException } from '../src/common/errors/api-error';
import { requestIdMiddleware } from '../src/common/request-context';

function runFilter(exception: unknown): { status: number; body: Record<string, unknown>; headers: Record<string, string> } {
  const headers: Record<string, string> = {};
  const req: { headers: Record<string, string | undefined> } = { headers: { 'x-request-id': 'req-test-1' } };
  const reply = {
    header(key: string, value: string) {
      headers[key.toLowerCase()] = value;
      return reply;
    },
    code(status: number) {
      headers.__status = String(status);
      return reply;
    },
    type(t: string) {
      headers.__type = t;
      return reply;
    },
    send(body: Record<string, unknown>) {
      headers.__body = JSON.stringify(body);
      return reply;
    },
  };
  requestIdMiddleware(req, reply, () => undefined);
  const host = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => reply,
    }),
  };
  new AllExceptionsFilter().catch(exception, host as never);
  return {
    status: Number(headers.__status),
    body: JSON.parse(headers.__body),
    headers,
  };
}

describe('C7 §1 全局异常过滤器对齐', () => {
  it('Zod 数字区间 → gte/lte；字符串长度 → min_length/max_length；缺省 → required', () => {
    const schema = z.object({
      age: z.number().min(18).max(60),
      name: z.string().min(2).max(5),
      tags: z.array(z.string()).max(2),
      kind: z.enum(['a', 'b']),
      title: z.string(),
    });
    const parsed = schema.safeParse({ age: 10, name: 'a', tags: ['1', '2', '3'], kind: 'c' });
    expect(parsed.success).toBe(false);
    const zerr = (parsed as { error: ZodError }).error;
    const errors = zodErrorsToProblemErrors(zerr.issues);
    const byField = Object.fromEntries(errors.map((e) => [e.field, e.code]));
    expect(byField).toMatchObject({
      age: 'gte',
      name: 'min_length',
      tags: 'max_length',
      kind: 'enum',
      title: 'required',
    });

    const parsed2 = schema.safeParse({ age: 99, name: 'toolongname', tags: [], kind: 'a', title: 'ok' });
    const errors2 = zodErrorsToProblemErrors((parsed2 as { error: ZodError }).error.issues);
    const byField2 = Object.fromEntries(errors2.map((e) => [e.field, e.code]));
    expect(byField2).toMatchObject({ age: 'lte', name: 'max_length' });

    const filterRes = runFilter((parsed2 as { error: ZodError }).error);
    expect(filterRes.status).toBe(422);
    expect(filterRes.body).toMatchObject({
      type: 'about:blank',
      status: 422,
      code: 'validation_failed',
      requestId: 'req-test-1',
    });
    expect(filterRes.headers['content-type'] ?? filterRes.headers.__type).toBe('application/problem+json');
    expect(Array.isArray(filterRes.body.errors)).toBe(true);
  });

  it('fieldErrorCodeForZod：invalid_type（非 undefined）→ invalid_type；format → format', () => {
    expect(fieldErrorCodeForZod({ code: 'invalid_type', expected: 'string', received: 'number', path: ['a'] } as never)).toBe('invalid_type');
    expect(fieldErrorCodeForZod({ code: 'invalid_string', validation: 'email', path: ['a'] } as never)).toBe('format');
    expect(fieldErrorCodeForZod({ code: 'custom', path: ['a'], message: 'x' } as never)).toBe('invalid');
  });

  it('HttpException 400 → 422 validation_failed + errors[]', () => {
    const res = runFilter(new HttpException({ message: ['name must be longer'] }, 400));
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ status: 422, code: 'validation_failed' });
    expect(res.body.errors).toEqual([{ field: 'name', code: 'invalid', message: 'name must be longer' }]);
  });

  it('503 区分 model_unavailable 与 app_unavailable', () => {
    const model = runFilter(new ModelUnavailableHttpException('LLM 超时'));
    expect(model.status).toBe(503);
    expect(model.body).toMatchObject({ status: 503, code: 'model_unavailable', title: '模型不可用' });
    const app = runFilter(new HttpException('Service Unavailable', 503));
    expect(app.status).toBe(503);
    expect(app.body).toMatchObject({ status: 503, code: 'app_unavailable', title: '应用不可用' });
  });

  it('Fastify bodyLimit 413（非 HttpException）→ 413 file_too_large，不落 500', () => {
    const fastifyTooLarge = { statusCode: 413, code: 'FST_ERR_CTP_BODY_TOO_LARGE', message: 'Request body is too large' };
    expect(isPayloadTooLarge(fastifyTooLarge)).toBe(true);
    expect(isPayloadTooLarge({ code: 'FST_ERR_CTP_BODY_TOO_LARGE' })).toBe(true);
    expect(isPayloadTooLarge({ statusCode: 400, code: 'FST_ERR_CTP_INVALID_JSON_BODY' })).toBe(false);
    const res = runFilter(fastifyTooLarge);
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ type: 'about:blank', status: 413, code: 'file_too_large', title: '文件过大' });
  });

  it('未知异常 → 500 internal_error 不泄露细节；ApiError 用单一来源', () => {
    const unknown = runFilter(new Error('secret sql detail'));
    expect(unknown.status).toBe(500);
    expect(unknown.body).toMatchObject({ status: 500, code: 'internal_error', title: '内部错误' });
    expect(JSON.stringify(unknown.body)).not.toContain('secret sql');
    const api = runFilter(new ApiError('guard_plan_not_confirmed', 'G2 未通过'));
    expect(api.status).toBe(409);
    expect(api.body).toMatchObject({ code: 'guard_plan_not_confirmed', detail: 'G2 未通过' });
  });
});
