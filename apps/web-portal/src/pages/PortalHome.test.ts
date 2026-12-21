import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { routeErrorOf } from './PortalHome';

describe('PortalHome 路由失败文案', () => {
  it('429 走 warning 且文案为「操作太快，请稍后再试」', () => {
    expect(routeErrorOf(new ApiError('rate_limited', 'raw', undefined, undefined, 429))).toEqual({
      text: '操作太快，请稍后再试',
      tone: 'warning',
    });
  });

  it('其余失败 danger 且只用通用文案，不暴露后端 message', () => {
    expect(routeErrorOf(new ApiError('internal_error', 'stack trace detail'))).toEqual({
      text: '服务暂不可用，请稍后重试',
      tone: 'danger',
    });
    expect(routeErrorOf(new Error('boom'))).toEqual({ text: '服务暂不可用，请稍后重试', tone: 'danger' });
  });
});
