export type LocalRoute =
  | { action: 'connect'; origin: string; resetConnected: boolean }
  | { action: 'address'; prefill: string }

export function resolveStartupOrigin(envValue: string | undefined, configValue: unknown): string | null
export function routeAfterLoadFailure(connected: boolean): '/error' | '/address'
export function resolveLocalRoute(
  pathname: string,
  query: URLSearchParams,
  currentOrigin: string | null,
): LocalRoute
