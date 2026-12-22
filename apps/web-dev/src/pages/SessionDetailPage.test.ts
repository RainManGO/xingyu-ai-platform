import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import {
  confirmErrorOf, normalizeSendResult, parseSpecText, sendErrorOf,
  sessionLoadErrorOf, stageView, validateSpecInput,
} from './SessionDetailPage';

describe('会话详情 G1→G5 阶段条可点性', () => {
  it('当前阶段为 G3（index 2）：G1/G2 已完成可点，G3 当前不可点，G4/G5 未开始不可点', () => {
    expect(stageView(2, 0)).toEqual({ done: true, current: false, clickable: true });
    expect(stageView(2, 1)).toEqual({ done: true, current: false, clickable: true });
    expect(stageView(2, 2)).toEqual({ done: false, current: true, clickable: false });
    expect(stageView(2, 3)).toEqual({ done: false, current: false, clickable: false });
    expect(stageView(2, 4)).toEqual({ done: false, current: false, clickable: false });
  });

  it('G1 阶段（index 0）：无已完成，当前不可点', () => {
    expect(stageView(0, 0)).toEqual({ done: false, current: true, clickable: false });
    expect(stageView(0, 1).clickable).toBe(false);
  });

  it('全部完成（currentStage = 5）：五步全部已完成可点', () => {
    for (let i = 0; i < 5; i++) {
      expect(stageView(5, i).clickable).toBe(true);
      expect(stageView(5, i).done).toBe(true);
    }
  });
});

describe('会话详情加载错误分类', () => {
  it('404 not_found → 会话不存在（不回退 MOCK）', () => {
    expect(sessionLoadErrorOf(new ApiError('not_found', 'raw', undefined, undefined, 404))).toEqual({
      notFound: true,
      message: '会话不存在',
    });
  });

  it('其它 ApiError / 网络错误 → 错误态文案', () => {
    expect(sessionLoadErrorOf(new ApiError('forbidden', '无权访问'))).toEqual({
      notFound: false,
      message: '无权访问',
    });
    expect(sessionLoadErrorOf(new Error('boom'))).toEqual({
      notFound: false,
      message: '会话详情加载失败，请稍后重试',
    });
  });
});

const user = { id: 'm1', sessionId: 's1', role: 'user' as const, content: 'hi', createdAt: 'x' };
const assistant = { id: 'm2', sessionId: 's1', role: 'assistant' as const, content: 'reply', createdAt: 'y' };
const spec = {
  id: 'sp1', sessionId: 's1', version: 1, status: 'draft' as const,
  content: { module: 'demo' }, contentHash: 'hash', missingItems: [], createdBy: 'u', createdAt: 'z',
};

describe('发送消息响应归一化（顶层 legacy 用户消息 + assistant + spec + missingItems）', () => {
  it('权威形状：顶层即用户消息，assistant 必返，spec 非空时带出', () => {
    const result = normalizeSendResult({ ...user, assistant, spec, missingItems: [] });
    expect(result?.id).toBe('m1');
    expect(result?.content).toBe('hi');
    expect(result?.assistant.id).toBe('m2');
    expect(result?.spec?.version).toBe(1);
    expect(result?.missingItems).toEqual([]);
  });

  it('追问未改规约：spec=null，missingItems=[]', () => {
    const result = normalizeSendResult({ ...user, assistant, spec: null, missingItems: [] });
    expect(result?.spec).toBeNull();
    expect(result?.missingItems).toEqual([]);
  });

  it('兼容旧后端单条用户消息（无 assistant）', () => {
    const result = normalizeSendResult({ ...user });
    expect(result?.content).toBe('hi');
    expect(result?.assistant.id).toBe('');
  });

  it('非法形状 → null', () => {
    expect(normalizeSendResult(null)).toBeNull();
    expect(normalizeSendResult({ foo: 1 })).toBeNull();
  });
});

describe('发送消息失败文案', () => {
  it('503 model_unavailable → 降级提示（不丢输入）', () => {
    expect(sendErrorOf(new ApiError('model_unavailable', 'raw', undefined, undefined, 503))).toContain('手工填写规约');
    expect(sendErrorOf(new ApiError('model_unavailable', 'raw'))).toContain('可重试');
  });

  it('409 invalid_transition / 403 / 网络错误按 C7 文案', () => {
    expect(sendErrorOf(new ApiError('invalid_transition', 'raw'))).toContain('当前状态不允许');
    expect(sendErrorOf(new ApiError('forbidden', 'raw'))).toContain('无权限');
    expect(sendErrorOf(new Error('boom'))).toBe('发送失败，请稍后重试');
  });
});

describe('规约草稿 JSON 编辑校验', () => {
  it('只接受 JSON 对象，数组/原始值/非法 JSON 本地拦截', () => {
    expect(parseSpecText('{"a":1}').content).toEqual({ a: 1 });
    expect(parseSpecText('[1,2]').error).toContain('JSON 对象');
    expect(parseSpecText('5').error).toContain('JSON 对象');
    expect(parseSpecText('not json').error).toContain('合法 JSON');
  });

  it('content 对象 ≤64KB；missingItems ≤20 条、每条 1–200 字', () => {
    expect(validateSpecInput({ a: 1 }, [])).toBeNull();
    expect(validateSpecInput('x', [])).toContain('JSON 对象');
    expect(validateSpecInput([1], [])).toContain('JSON 对象');
    expect(validateSpecInput({ a: 'x'.repeat(64 * 1024) }, [])).toContain('64KB');
    expect(validateSpecInput({ a: 1 }, ['x'.repeat(201)])).toContain('1–200');
    expect(validateSpecInput({ a: 1 }, [''])).toContain('1–200');
    expect(validateSpecInput({ a: 1 }, Array.from({ length: 21 }, () => 'x'))).toContain('20 条');
  });
});

describe('G1 确认错误文案', () => {
  it('422 errors[] 逐字段展示', () => {
    const err = new ApiError('validation_failed', 'raw', undefined, [
      { field: 'content.startDate', code: 'required', message: '必填' },
    ], 422);
    expect(confirmErrorOf(err)).toContain('content.startDate: 必填');
  });

  it('409 冲突提示补全缺失项，artifact_immutable 按 C7 文案', () => {
    expect(confirmErrorOf(new ApiError('conflict', 'raw', undefined, undefined, 409))).toContain('缺失项');
    expect(confirmErrorOf(new ApiError('artifact_immutable', 'raw'))).toContain('冻结');
  });
});
