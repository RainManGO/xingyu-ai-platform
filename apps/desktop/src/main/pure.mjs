// Pure, Electron-free helpers. Kept as .mjs with zero imports so both the
// TypeScript main process (bundled by electron-vite) and node:test can import
// the exact same code without a transpiler.

const EXTERNAL_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:'])
const PLATFORM_SCHEMES = new Set(['http:', 'https:'])

/** Normalize a platform URL to its single origin (scheme + host + port), or null if invalid. */
export function normalizePlatformOrigin(value) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return PLATFORM_SCHEMES.has(url.protocol) ? url.origin : null
  } catch {
    return null
  }
}

/** True only when `url` is a valid URL whose origin equals the platform origin. */
export function isPlatformOrigin(url, platformOrigin) {
  try {
    return new URL(url).origin === platformOrigin
  } catch {
    return false
  }
}

/** True only when `url` may be loaded in-app: platform origin or local shell pages. */
export function isAllowedNavigation(url, platformOrigin, localOrigin) {
  return url.startsWith(`${localOrigin}/`) || isPlatformOrigin(url, platformOrigin)
}

/** True only when `url` uses an allowed external scheme (http/https/mailto/tel). */
export function isAllowedExternal(url) {
  if (typeof url !== 'string') return false
  try {
    return EXTERNAL_SCHEMES.has(new URL(url).protocol)
  } catch {
    return false
  }
}

/** Permission requests are always denied (camera, microphone, location, ...). */
export function isPermissionAllowed() {
  return false
}

/** Single-instance decision: a second instance never takes over; it yields. */
export function shouldTakeSingleInstanceLock(lockAcquired) {
  return lockAcquired === true
}
