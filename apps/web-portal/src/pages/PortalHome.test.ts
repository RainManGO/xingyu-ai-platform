import { describe, expect, it } from 'vitest';
import { ApiError, ERROR_MESSAGES } from '../api/client';
import { executeErrorOf, routeErrorOf, validateComment } from './PortalHome';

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

describe('ConfirmDialog 审批意见校验（execute body 不误放字段）', () => {
  it('reject 必填：空 / 空白意见拦截，普通意见放行', () => {
    expect(validateComment('', true)).toBe('请填写审批意见');
    expect(validateComment('   ', true)).toBe('请填写审批意见');
    expect(validateComment('不同意', true)).toBeNull();
  });

  it('approve 可选：空意见放行', () => {
    expect(validateComment('', false)).toBeNull();
  });

  it('超 500 字拦截（trim 后计算），边界 500 放行', () => {
    expect(validateComment('x'.repeat(501), false)).toBe('审批意见最多 500 字');
    expect(validateComment('x'.repeat(500), false)).toBeNull();
  });
});

describe('execute 失败文案：409 / 429 / 其它', () => {
  it('409 conflict → 已被审批，可重试不关弹窗', () => {
    expect(executeErrorOf(new ApiError('conflict', 'raw', undefined, undefined, 409))).toBe('已被审批，请刷新后查看最新状态');
  });

  it('429 rate_limited → 对应文案，按钮不长时间锁死', () => {
    expect(executeErrorOf(new ApiError('rate_limited', 'raw', undefined, undefined, 429))).toBe(ERROR_MESSAGES.rate_limited);
  });

  it('其它 ApiError 用其 message，非 ApiError 用通用核对提示', () => {
    expect(executeErrorOf(new ApiError('invalid_transition', '状态不允许'))).toBe('状态不允许');
    expect(executeErrorOf(new Error('boom'))).toBe('执行结果未确认，请到出差申请详情核对后再试');
  });
});
