/** 应用 GET /healthz 直接返回。 */
export function healthHandler(): { status: 'ok' } {
  return { status: 'ok' };
}
