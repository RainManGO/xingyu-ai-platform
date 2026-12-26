import { app, BrowserWindow, ipcMain, protocol, session } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { configureDevBranding, configureUserData } from './branding.mjs'
import { applySecurityBaseline, loadLocalPage, openExternal } from './security.js'
import { getWindowBounds, saveWindowBounds } from './windows.js'
import { DEFAULT_URL, LOCAL_ORIGIN, LOCAL_SCHEME, localPageHtml, localPageUrl } from './pages.mjs'
import { shouldTakeSingleInstanceLock } from './pure.mjs'
import {
  createLocalNavQueue,
  isConnectedResponse,
  resolveFailureNavigation,
  resolveLocalRoute,
  resolveStartupOrigin,
  shouldShowErrorPage,
  type LocalNav,
} from './state.mjs'

// Dev: workspace-root asset; packaged: copied next to the app by extraResources.
const iconPath = app.isPackaged
  ? join(process.resourcesPath, 'assets/brand/desktop-512.png')
  : fileURLToPath(new URL('../../../../assets/brand/desktop-512.png', import.meta.url))

// Must run before app is ready so Chromium uses the legacy userData directory.
configureUserData(app)

let mainWindow: BrowserWindow | null = null

// Must run before app is ready so the local scheme is treated as standard/secure.
protocol.registerSchemesAsPrivileged([
  { scheme: LOCAL_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

function configPath(): string {
  return join(app.getPath('userData'), 'config.json')
}

/**
 * env XINGYU_PLATFORM_URL → userData/config.json. Returns null when neither is
 * configured or valid, so first launch shows the address page instead of guessing.
 */
function resolvePlatformUrl(): string | null {
  let fromConfig: string | null = null
  try {
    const saved = JSON.parse(readFileSync(configPath(), 'utf8')) as { platformUrl?: string }
    fromConfig = saved.platformUrl ?? null
  } catch {
    // Missing or invalid config falls through to the address page.
  }
  return resolveStartupOrigin(process.env.XINGYU_PLATFORM_URL, fromConfig)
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
      // Sandboxed preloads load as CJS; electron-vite emits out/preload/index.cjs.
      preload: fileURLToPath(new URL('../preload/index.cjs', import.meta.url)),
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
  let currentOrigin: string | null = resolvePlatformUrl()
  let connected = false
  applySecurityBaseline(wc, () => currentOrigin ?? '')

  // Local-page loads go through one deferred, single-flight queue: calling
  // loadURL re-entrantly from did-fail-load / loadURL reject /
  // webRequest.onCompleted / will-navigate crashes Electron on macOS (SIGSEGV).
  // A burst of failure callbacks collapses into one navigation; a newer
  // destination replaces a pending one.
  const navQueue = createLocalNavQueue()
  let navScheduled = false
  let lastLocalNavKey: string | null = null

  const navigateLocal = (nav: LocalNav): void => {
    navQueue.schedule(nav)
    if (navScheduled) return
    navScheduled = true
    setImmediate(() => {
      navScheduled = false
      const next = navQueue.drain()
      if (!next || wc.isDestroyed()) return
      const key = localPageUrl(next.pathname, next.prefill, next.failed)
      if (key === lastLocalNavKey || key === wc.getURL()) return
      lastLocalNavKey = key
      loadLocalPage(wc, next.pathname, next.prefill, next.failed)
    })
  }

  const showAddress = (prefill?: string, failed?: boolean): void => {
    navigateLocal({ pathname: '/address', prefill: prefill ?? currentOrigin ?? DEFAULT_URL, failed: failed === true })
  }

  // Startup failure → address page (with a generic failure notice); failure
  // after a successful connect → error page (retry / change address).
  // Also used for HTTP 5xx (startup 5xx lands on the address page too).
  const showLoadFailure = (): void => {
    navigateLocal(resolveFailureNavigation(connected, currentOrigin))
  }

  const connectTo = (origin: string): void => {
    navQueue.drain() // drop any stale pending local navigation
    lastLocalNavKey = null
    currentOrigin = origin
    void wc.loadURL(origin).catch((err: unknown) => {
      // Certificate errors keep the dedicated certificate page.
      if (!/CERT/i.test(String(err))) showLoadFailure()
    })
  }

  // Never start a platform load re-entrantly from within will-navigate.
  const scheduleConnect = (origin: string): void => {
    setImmediate(() => {
      if (!wc.isDestroyed()) connectTo(origin)
    })
  }

  wc.on('did-fail-load', (_event, code, _description, url, isMainFrame) => {
    // Certificate errors (-200..-219) are handled by the certificate-error page.
    const isCertError = code <= -200 && code >= -219
    if (!isMainFrame || code === -3 || isCertError) return
    if (url.startsWith(`${LOCAL_ORIGIN}/`)) return // never loop on local pages
    showLoadFailure()
  })

  // One onCompleted listener per session: the single-window shell registers here
  // (recreating the window replaces the previous listener) and skips closed/other
  // windows via webContentsId. Local page responses fail the origin check.
  // 5xx → deferred failure route (address page before first connect, /error after);
  // 2xx/4xx main-frame response marks the platform as connected (a 5xx page does not).
  session.defaultSession.webRequest.onCompleted((details) => {
    if (details.webContentsId !== wc.id || wc.isDestroyed()) return
    if (shouldShowErrorPage(details.statusCode, details.resourceType, details.url, currentOrigin)) {
      showLoadFailure()
      return
    }
    if (isConnectedResponse(details.statusCode, details.resourceType, details.url, currentOrigin)) {
      connected = true
    }
  })

  // Intercept the JS-free local form routes (xingyu-local://local/connect?...).
  wc.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${LOCAL_ORIGIN}/`)) return
    event.preventDefault()
    const { pathname, searchParams } = new URL(url)
    const route = resolveLocalRoute(pathname, searchParams, currentOrigin)
    if (route.action === 'connect') {
      if (route.resetConnected) {
        savePlatformUrl(route.origin)
        connected = false
      }
      scheduleConnect(route.origin)
      return
    }
    showAddress(route.prefill)
  })

  if (currentOrigin) {
    savePlatformUrl(currentOrigin)
    connectTo(currentOrigin)
  } else {
    showAddress(DEFAULT_URL)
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
    configureDevBranding(app, iconPath)

    // Serve the shell-local pages over the privileged local scheme.
    protocol.handle(LOCAL_SCHEME, (request) => {
      const url = new URL(request.url)
      const value = url.searchParams.get('value') ?? undefined
      const failed = url.searchParams.get('failed') === '1'
      return new Response(localPageHtml(url.pathname, value, failed), {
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
