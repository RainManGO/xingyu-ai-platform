import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { sessionLoadErrorOf, stageView } from './SessionDetailPage';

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
