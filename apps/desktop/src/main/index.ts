import { app, BrowserWindow, ipcMain } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applySecurityBaseline, loadLocalPage, openExternal } from './security.js'
import { getWindowBounds, saveWindowBounds } from './windows.js'
import { addressPage, errorPage } from './pages.js'

const DEFAULT_URL = 'http://localhost:8080'
// Built main lives at apps/desktop/out/main/ → 4 levels up reaches the workspace root.
const iconPath = fileURLToPath(new URL('../../../../assets/brand/desktop-512.png', import.meta.url))

let mainWindow: BrowserWindow | null = null

function configPath(): string {
  return join(app.getPath('userData'), 'config.json')
}

/** env XINGYU_PLATFORM_URL → userData/config.json → default. */
function resolvePlatformUrl(): string | null {
  const fromEnv = process.env.XINGYU_PLATFORM_URL?.trim()
  if (fromEnv) return normalizeUrl(fromEnv)
  try {
    const saved = JSON.parse(readFileSync(configPath(), 'utf8')) as { platformUrl?: string }
    if (saved.platformUrl) return normalizeUrl(saved.platformUrl)
  } catch {
    // Missing or invalid config falls through to the default.
  }
  return DEFAULT_URL
}

function normalizeUrl(value: string): string | null {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null
  } catch {
    return null
  }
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
  // Nav whitelist origin: resolved from config, or the default when unconfigured.
  const platformUrl = resolvePlatformUrl()
  const origin = platformUrl ?? DEFAULT_URL
  applySecurityBaseline(wc, origin)

  if (!platformUrl) {
    loadLocalPage(wc, addressPage())
  } else {
    savePlatformUrl(platformUrl)
    void wc.loadURL(platformUrl).catch(() => loadLocalPage(wc, errorPage()))
    wc.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
      if (isMainFrame && code !== -3) loadLocalPage(wc, errorPage())
    })
  }

  mainWindow.on('close', () => {
    if (mainWindow && !mainWindow.isMinimized()) saveWindowBounds(mainWindow.getBounds())
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// Single instance lock: a second launch focuses the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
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
