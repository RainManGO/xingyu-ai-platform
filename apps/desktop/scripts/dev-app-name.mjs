// macOS takes the menu bar app name from the .app bundle's CFBundleName, which
// stays "Electron" in dev even when app.setName is called. Launch dev through a
// branded copy of Electron.app so the default menu and its shortcuts stay intact.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { PRODUCT_NAME } from '../src/main/branding.mjs'

const BUNDLE_NAME = 'Electron.app'
const APP_DIR = 'xingyu-dev-electron'

export function electronDistPath(electronPath, moduleDir = dirname(electronPath)) {
  const pathFile = join(moduleDir, 'path.txt')
  if (!existsSync(pathFile)) {
    // Electron's index.js already resolves path.txt to the executable; walk up
    // from .../dist/Electron.app/Contents/MacOS/Electron to the .app bundle.
    const dist = join(electronPath, '..', '..', '..', '..')
    return dist.endsWith(join('dist')) ? join(dist, BUNDLE_NAME) : null
  }
  // path.txt is relative to electron/dist/: "Electron.app/Contents/MacOS/Electron"
  const parts = readFileSync(pathFile, 'utf8').trim().split(/[\\/]/)
  const appIndex = parts.indexOf(BUNDLE_NAME)
  return appIndex === -1 ? null : join(moduleDir, 'dist', ...parts.slice(0, appIndex + 1))
}

/** Return the executable of a branded Electron.app for dev; never used in packaged builds. */
export function ensureBrandedDevApp(distPath, appDir = join(distPath, '..', APP_DIR)) {
  const srcApp = distPath.endsWith(BUNDLE_NAME) ? distPath : join(distPath, BUNDLE_NAME)
  const destApp = join(appDir, BUNDLE_NAME)
  const plist = join(destApp, 'Contents/Info.plist')
  const executable = join(destApp, 'Contents/MacOS/Electron')

  if (!existsSync(plist)) {
    mkdirSync(appDir, { recursive: true })
    rmSync(destApp, { recursive: true, force: true })
    // cp -R (not fs.cpSync, which nests .app helper bundles on macOS).
    execFileSync('cp', ['-R', srcApp, destApp], { stdio: 'pipe' })
    for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
      execFileSync('plutil', ['-replace', key, '-string', PRODUCT_NAME, plist], { stdio: 'pipe' })
    }
  }
  return executable
}
