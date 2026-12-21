import { session, shell, type WebContents } from 'electron'
import { certificateErrorPage } from './pages.js'

const EXTERNAL_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:'])

/** Load a local HTML string (the page carries its own strict CSP meta). */
export function loadLocalPage(webContents: WebContents, html: string): void {
  void webContents.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
}

/** Allow only http/https/mailto/tel to be handed to the OS; reject file/javascript/data. */
export function openExternal(url: string): Promise<void> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return Promise.reject(new Error('invalid external URL'))
  }
  if (!EXTERNAL_SCHEMES.has(parsed.protocol)) {
    return Promise.reject(new Error('external scheme not allowed'))
  }
  return shell.openExternal(url)
}

function isSameOrigin(url: string, platformOrigin: string): boolean {
  try {
    return new URL(url).origin === platformOrigin
  } catch {
    return false
  }
}

/**
 * Apply the D-4 baseline to a webContents and the default session.
 * `platformOrigin` is the only origin permitted for in-app navigation.
 */
export function applySecurityBaseline(webContents: WebContents, platformOrigin: string): void {
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  webContents.on('will-navigate', (event, url) => {
    if (!isSameOrigin(url, platformOrigin)) event.preventDefault()
  })
  webContents.on('will-redirect', (event, url) => {
    if (!isSameOrigin(url, platformOrigin)) event.preventDefault()
  })

  const ses = session.defaultSession
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)

  webContents.on('certificate-error', (event, _url, _error, _certificate, callback) => {
    // Default deny, no bypass. Replace with the local certificate page.
    event.preventDefault()
    callback(false)
    loadLocalPage(webContents, certificateErrorPage())
  })
}
