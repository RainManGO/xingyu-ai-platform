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
