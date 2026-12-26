// Electron-free branding helpers so node:test can drive them with a fake app.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export const PRODUCT_NAME = '星宇AI 开发平台'
export const LEGACY_USERDATA_DIR = 'xingyu-desktop'

/** Keep the pre-rename userData directory so config.json / window.json / sessions survive. */
export function configureUserData(app) {
  const path = join(app.getPath('appData'), LEGACY_USERDATA_DIR)
  mkdirSync(path, { recursive: true })
  app.setPath('userData', path)
  return path
}

/** Dev-only Dock icon and About panel branding; packaged apps use bundle metadata. */
export function configureDevBranding(app, iconPath) {
  if (app.isPackaged) return
  // Must run before ready: Electron 31 builds the macOS default app menu at ready
  // from app.name and does not rebuild it when setName is called later.
  app.setName(PRODUCT_NAME)
  app.setAboutPanelOptions({ applicationName: PRODUCT_NAME })
  if (process.platform === 'darwin') app.dock.setIcon(iconPath)
}
