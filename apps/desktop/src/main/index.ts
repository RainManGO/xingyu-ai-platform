import { app, BrowserWindow, ipcMain, protocol } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applySecurityBaseline, loadLocalPage, openExternal } from './security.js'
import { getWindowBounds, saveWindowBounds } from './windows.js'
import { LOCAL_ORIGIN, LOCAL_SCHEME, localPageHtml } from './pages.js'
import { normalizePlatformOrigin, shouldTakeSingleInstanceLock } from './pure.mjs'

const DEFAULT_URL = 'http://localhost:8080'
// Built main lives at apps/desktop/out/main/ → 4 levels up reaches the workspace root.
const iconPath = fileURLToPath(new URL('../../../../assets/brand/desktop-512.png', import.meta.url))

let mainWindow: BrowserWindow | null = null

// Must run before app is ready so the local scheme is treated as standard/secure.
protocol.registerSchemesAsPrivileged([
  { scheme: LOCAL_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

function configPath(): string {
  return join(app.getPath('userData'), 'config.json')
}

/** env XINGYU_PLATFORM_URL → userData/config.json → default. */
function resolvePlatformUrl(): string | null {
  const fromEnv = process.env.XINGYU_PLATFORM_URL?.trim()
  if (fromEnv) return normalizePlatformOrigin(fromEnv)
  try {
    const saved = JSON.parse(readFileSync(configPath(), 'utf8')) as { platformUrl?: string }
    if (saved.platformUrl) return normalizePlatformOrigin(saved.platformUrl)
  } catch {
    // Missing or invalid config falls through to the default.
  }
  return DEFAULT_URL
}

function savePlatformUrl(url: string): void {
  try {
    writeFileSync(configPath(), JSON.stringify({ platformUrl: url }), 'utf8')
  } catch {
    // Best-effort; the shell keeps working without persisted config.
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    ...getWindowBounds(),
    minWidth: 1024,
    minHeight: 720,
    maximizable: true,
    show: false,
    icon: iconPath,
    webPreferences: {
      preload: fileURLToPath(new URL('../preload/index.mjs', import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  })

  const wc = mainWindow.webContents
  let currentOrigin = resolvePlatformUrl() ?? DEFAULT_URL
  applySecurityBaseline(wc, () => currentOrigin)

  const connectTo = (origin: string): void => {
    currentOrigin = origin
    void wc.loadURL(origin).catch((err: unknown) => {
      // Certificate errors keep the dedicated certificate page.
      if (!/CERT/i.test(String(err))) loadLocalPage(wc, '/address')
    })
  }

  wc.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
    // Certificate errors (-200..-219) are handled by the certificate-error page.
    const isCertError = code <= -200 && code >= -219
    if (isMainFrame && code !== -3 && !isCertError) loadLocalPage(wc, '/address')
  })

  // Intercept the JS-free local form routes (xingyu-local://local/connect?...).
  wc.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${LOCAL_ORIGIN}/`)) return
    event.preventDefault()
    const { pathname, searchParams } = new URL(url)
    if (pathname === '/connect') {
      const candidate = normalizePlatformOrigin(searchParams.get('platformUrl') ?? '')
      if (candidate) {
        savePlatformUrl(candidate)
        connectTo(candidate)
        return
      }
    } else if (pathname === '/retry') {
      const platformUrl = resolvePlatformUrl() ?? DEFAULT_URL
      savePlatformUrl(platformUrl)
      connectTo(platformUrl)
      return
    }
    loadLocalPage(wc, '/address')
  })

  const platformUrl = resolvePlatformUrl()
  if (platformUrl) {
    savePlatformUrl(platformUrl)
    connectTo(platformUrl)
  } else {
    loadLocalPage(wc, '/address')
  }

  mainWindow.on('close', () => {
    if (mainWindow && !mainWindow.isMinimized()) saveWindowBounds(mainWindow.getBounds())
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// Single instance: a second launch focuses the existing window.
if (!shouldTakeSingleInstanceLock(app.requestSingleInstanceLock())) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    // Serve the shell-local pages over the privileged local scheme.
    protocol.handle(LOCAL_SCHEME, (request) => {
      const { pathname } = new URL(request.url)
      return new Response(localPageHtml(pathname), {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    })

    // Only IPC channel: validate scheme in the main process before opening.
    ipcMain.handle('xingyu:openExternal', (_event, url: unknown) => {
      if (typeof url !== 'string') return
      void openExternal(url).catch(() => {
        /* invalid or disallowed external URL: silently ignore */
      })
    })

    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
