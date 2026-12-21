import { session, shell, type WebContents } from 'electron'
import { LOCAL_ORIGIN, localPageUrl } from './pages.mjs'
import { isAllowedExternal, isAllowedNavigation, isPermissionAllowed } from './pure.mjs'

/** Load a shell-local page served by the privileged xingyu-local scheme. */
export function loadLocalPage(
  webContents: WebContents,
  pathname: string,
  prefill?: string,
  failed?: boolean,
): void {
  void webContents.loadURL(localPageUrl(pathname, prefill, failed))
}

/** Allow only http/https/mailto/tel to be handed to the OS; reject file/javascript/data. */
export function openExternal(url: string): Promise<void> {
  if (!isAllowedExternal(url)) {
    return Promise.reject(new Error('external scheme not allowed'))
  }
  return shell.openExternal(url)
}

/**
 * True when a URL may be loaded in-app: the platform origin or the privileged
 * local scheme that serves shell pages.
 */
export function isLocalOrPlatformNavigation(url: string, platformOrigin: string): boolean {
  return isAllowedNavigation(url, platformOrigin, LOCAL_ORIGIN)
}

/**
 * Apply the D-4 baseline to a webContents and the default session.
 * `getPlatformOrigin` is re-read on each navigation so a saved address takes effect.
 */
export function applySecurityBaseline(
  webContents: WebContents,
  getPlatformOrigin: () => string,
): void {
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  webContents.on('will-navigate', (event, url) => {
    if (!isLocalOrPlatformNavigation(url, getPlatformOrigin())) event.preventDefault()
  })
  webContents.on('will-redirect', (event, url) => {
    if (!isLocalOrPlatformNavigation(url, getPlatformOrigin())) event.preventDefault()
  })

  const ses = session.defaultSession
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(isPermissionAllowed()))
  ses.setPermissionCheckHandler(() => isPermissionAllowed())

  let certNavScheduled = false
  webContents.on('certificate-error', (event, _url, _error, _certificate, callback) => {
    // Default deny, no bypass. Replace with the local certificate page.
    event.preventDefault()
    callback(false)
    // Never loadURL re-entrantly from inside an Electron callback (crashes on macOS).
    if (certNavScheduled) return
    certNavScheduled = true
    setImmediate(() => {
      certNavScheduled = false
      if (webContents.isDestroyed()) return
      if (webContents.getURL() === localPageUrl('/certificate-error')) return
      loadLocalPage(webContents, '/certificate-error')
    })
  })
}
