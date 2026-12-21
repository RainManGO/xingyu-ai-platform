export type LocalRoute =
  | { action: 'connect'; origin: string; resetConnected: boolean }
  | { action: 'address'; prefill: string }

export interface LocalNav {
  pathname: string
  prefill?: string
  failed?: boolean
}

export interface LocalNavQueue {
  schedule(nav: LocalNav): void
  drain(): LocalNav | null
}

export function resolveStartupOrigin(envValue: string | undefined, configValue: unknown): string | null
export function routeAfterLoadFailure(connected: boolean): '/error' | '/address'
export function resolveFailureNavigation(connected: boolean, currentOrigin: string | null): LocalNav
export function createLocalNavQueue(): LocalNavQueue
export function isConnectedResponse(
  statusCode: number,
  resourceType: string,
  url: string,
  currentOrigin: string | null,
): boolean
export function shouldShowErrorPage(
  statusCode: number,
  resourceType: string,
  url: string,
  currentOrigin: string | null,
): boolean
export function resolveLocalRoute(
  pathname: string,
  query: URLSearchParams,
  currentOrigin: string | null,
): LocalRoute
