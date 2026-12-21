// Pure shell state transitions (address / connect / retry / load failure).
// Electron-free so node:test can drive the exact logic used by index.ts.

import { isPlatformOrigin, normalizePlatformOrigin } from './pure.mjs'
import { DEFAULT_URL } from './pages.mjs'

/**
 * Startup origin: env wins when non-empty (invalid env yields null, no config
 * fallback); otherwise the saved config value. Null → show the address page.
 */
export function resolveStartupOrigin(envValue, configValue) {
  const fromEnv = typeof envValue === 'string' ? envValue.trim() : ''
  if (fromEnv) return normalizePlatformOrigin(fromEnv)
  return normalizePlatformOrigin(configValue)
}

/** Main-frame load failure destination: error page once connected, else address page. */
export function routeAfterLoadFailure(connected) {
  return connected ? '/error' : '/address'
}

/**
 * Failure navigation destination: connected → /error; never connected → address
 * page with the generic failure notice, prefilled with the attempted origin or default.
 */
export function resolveFailureNavigation(connected, currentOrigin) {
  if (routeAfterLoadFailure(connected) === '/error') return { pathname: '/error' }
  return { pathname: '/address', prefill: currentOrigin ?? DEFAULT_URL, failed: true }
}

/**
 * Single-flight queue for local-page navigations: scheduling overwrites any
 * pending destination (bursts of failure callbacks collapse into one load);
 * drain returns the pending destination once.
 */
export function createLocalNavQueue() {
  let pending = null
  return {
    schedule(nav) {
      pending = nav
    },
    drain() {
      const nav = pending
      pending = null
      return nav
    },
  }
}

/**
 * True when a main-frame response status from the platform origin proves the
 * platform is reachable (2xx/4xx). 3xx redirects and 5xx errors do not.
 */
export function isConnectedResponse(statusCode, resourceType, url, currentOrigin) {
  return (
    typeof statusCode === 'number' &&
    resourceType === 'mainFrame' &&
    Boolean(currentOrigin) &&
    isPlatformOrigin(url, currentOrigin) &&
    ((statusCode >= 200 && statusCode < 300) || (statusCode >= 400 && statusCode < 500))
  )
}

/**
 * True when a main-frame HTTP response is 5xx from the current platform origin.
 * Sub-resources, other origins, local pages, 2xx/3xx/4xx and invalid URLs are ignored.
 */
export function shouldShowErrorPage(statusCode, resourceType, url, currentOrigin) {
  return (
    typeof statusCode === 'number' &&
    statusCode >= 500 &&
    resourceType === 'mainFrame' &&
    Boolean(currentOrigin) &&
    isPlatformOrigin(url, currentOrigin)
  )
}

/**
 * Route a local-scheme form/link.
 * - /connect: valid origin → connect (resets connected: a failed switch lands on
 *   the address page, prefilled with the attempted origin); invalid → address page.
 * - /retry: reconnect current origin (connected untouched: a failed retry after a
 *   successful connect stays on the error page); no origin → address page.
 * - anything else (/address link): address page prefilled with current origin or default.
 */
export function resolveLocalRoute(pathname, query, currentOrigin) {
  if (pathname === '/connect') {
    const raw = query.get('platformUrl') ?? ''
    const candidate = normalizePlatformOrigin(raw)
    if (candidate) return { action: 'connect', origin: candidate, resetConnected: true }
    return { action: 'address', prefill: raw || DEFAULT_URL }
  }
  if (pathname === '/retry') {
    if (currentOrigin) return { action: 'connect', origin: currentOrigin, resetConnected: false }
    return { action: 'address', prefill: DEFAULT_URL }
  }
  return { action: 'address', prefill: currentOrigin ?? DEFAULT_URL }
}
