import { describe, expect, it } from 'vitest';
import {
  isBusinessPermission,
  isDevPermission,
  isValidNext,
  resolveLanding,
} from './permissions';

const DEVELOPER = ['dev.session.create', 'dev.spec.confirm'];
const REQUESTER = ['trip.request.create', 'trip.request.cancel'];
const EMPLOYEE = ['trip.request.create'];
const APPROVER = ['trip.request.approve', 'trip.request.reject'];
const ADMIN = ['dev.spec.confirm', 'app.deploy', 'platform.user.read', 'trip.request.approve'];

describe('isBusinessPermission', () => {
  it('非 dev./app./platform. 前缀即业务权限（前缀排除法）', () => {
    expect(isBusinessPermission('trip.request.create')).toBe(true);
    expect(isBusinessPermission('sales.order.read')).toBe(true);
    expect(isBusinessPermission('dev.session.create')).toBe(false);
    expect(isBusinessPermission('app.deploy')).toBe(false);
    expect(isBusinessPermission('platform.user.read')).toBe(false);
    expect(isBusinessPermission('developer')).toBe(true); // 无点号前缀 → 业务权限
  });

  it('isDevPermission 仅匹配 dev. 前缀', () => {
    expect(isDevPermission('dev.x')).toBe(true);
    expect(isDevPermission('app.x')).toBe(false);
  });
});

describe('isValidNext', () => {
  it('接受站内相对路径', () => {
    expect(isValidNext('/')).toBe(true);
    expect(isValidNext('/portal/')).toBe(true);
    expect(isValidNext('/dev/any/deep?x=1#h')).toBe(true);
    expect(isValidNext('/app/trip-request/trips')).toBe(true);
  });

  it('拒绝外域 / 协议 / 反斜杠 / 空值', () => {
    expect(isValidNext(undefined)).toBe(false);
    expect(isValidNext('')).toBe(false);
    expect(isValidNext('https://evil.example')).toBe(false);
    expect(isValidNext('http://evil.example')).toBe(false);
    expect(isValidNext('//evil.example')).toBe(false);
    expect(isValidNext('javascript:alert(1)')).toBe(false);
    expect(isValidNext('/\\evil.example')).toBe(false);
    expect(isValidNext('/a\\b')).toBe(false);
    expect(isValidNext('portal/relative')).toBe(false);
  });
});

describe('resolveLanding（4 类账号 × 合法/非法 next）', () => {
  const accounts: Array<[string, string[]]> = [
    ['developer（仅 dev.*）', DEVELOPER],
    ['requester（业务权限）', REQUESTER],
    ['employee（业务权限）', EMPLOYEE],
    ['approver（业务权限）', APPROVER],
    ['admin（兼岗）', ADMIN],
  ];
  const validNext = '/app/trip-request/trips?tab=mine#top';
  const invalidNexts = ['https://evil.example', '//evil.example', '/\\evil', 'javascript:alert(1)', 'relative/path', ''];

  it.each(accounts)('%s：合法 next 优先回跳', (_name, perms) => {
    expect(resolveLanding(perms, validNext)).toBe(validNext);
  });

  it.each(accounts)('%s：非法 next 丢弃走默认落地', (_name, perms) => {
    const expected = perms.some((p) => p.startsWith('dev.')) ? '/dev/' : '/portal/';
    for (const next of invalidNexts) {
      expect(resolveLanding(perms, next)).toBe(expected);
    }
    expect(resolveLanding(perms)).toBe(expected);
  });

  it('默认落地：dev.* → /dev/；仅业务权限 → /portal/；兼岗默认 /dev/', () => {
    expect(resolveLanding(DEVELOPER)).toBe('/dev/');
    expect(resolveLanding(REQUESTER)).toBe('/portal/');
    expect(resolveLanding(EMPLOYEE)).toBe('/portal/');
    expect(resolveLanding(APPROVER)).toBe('/portal/');
    expect(resolveLanding(ADMIN)).toBe('/dev/');
    expect(resolveLanding([])).toBe('/portal/');
  });
});
