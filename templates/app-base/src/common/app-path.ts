/** 部署/沙箱注入 APP_BASE_PATH=/app/<appKey>；模板默认占位 appKey = "app"。 */
export function appBasePath(): string {
  const raw = process.env.APP_BASE_PATH?.trim() || '/app/app';
  return raw.length > 1 ? raw.replace(/\/+$/, '') : '';
}

export function appKey(): string {
  const base = appBasePath();
  return base.split('/').filter(Boolean).pop() ?? 'app';
}
