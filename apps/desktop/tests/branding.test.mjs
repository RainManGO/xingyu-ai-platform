import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PRODUCT_NAME, LEGACY_USERDATA_DIR, configureDevBranding, configureUserData } from '../src/main/branding.mjs'
import { electronDistPath, ensureBrandedDevApp } from '../scripts/dev-app-name.mjs'

function fakeApp(appData, isPackaged = false) {
  const paths = new Map()
  const calls = { about: null, dockIcon: null, name: null }
  return {
    paths,
    calls,
    isPackaged,
    getPath: (name) => (name === 'appData' ? appData : ''),
    setPath: (name, value) => paths.set(name, value),
    setName: (name) => { calls.name = name },
    setAboutPanelOptions: (options) => { calls.about = options },
    dock: { setIcon: (icon) => { calls.dockIcon = icon } },
  }
}

test('PRODUCT_NAME: unified display name without space after 星宇', () => {
  assert.equal(PRODUCT_NAME, '星宇AI 开发平台')
})

test('configureUserData: uses legacy xingyu-desktop directory under appData (before ready)', () => {
  const appData = fileURLToPath(new URL('../.tmp-brand-test-appdata', import.meta.url))
  const app = fakeApp(appData)
  const path = configureUserData(app)
  assert.equal(path, `${appData}/${LEGACY_USERDATA_DIR}`)
  assert.equal(app.paths.get('userData'), path)
  assert.ok(existsSync(path))
})

test('configureDevBranding: dev sets app name, About name and Dock icon; packaged skips all', () => {
  const icon = '/tmp/desktop-512.png'
  const dev = fakeApp('/tmp')
  configureDevBranding(dev, icon)
  assert.equal(dev.calls.name, PRODUCT_NAME)
  assert.deepEqual(dev.calls.about, { applicationName: PRODUCT_NAME })
  assert.equal(dev.calls.dockIcon, process.platform === 'darwin' ? icon : null)

  const packed = fakeApp('/tmp', true)
  configureDevBranding(packed, icon)
  assert.equal(packed.calls.name, null)
  assert.equal(packed.calls.about, null)
  assert.equal(packed.calls.dockIcon, null)
})

test('electronDistPath: resolves Electron.app from path.txt or executable fallback', () => {
  const root = join(tmpdir(), `xingyu-brand-path-${process.pid}`)
  const moduleDir = join(root, 'electron')
  mkdirSync(moduleDir, { recursive: true })
  writeFileSync(join(moduleDir, 'path.txt'), 'Electron.app/Contents/MacOS/Electron')
  assert.equal(electronDistPath(join(moduleDir, 'index.js'), moduleDir), join(moduleDir, 'dist/Electron.app'))
  const executable = join(moduleDir, 'dist/Electron.app/Contents/MacOS/Electron')
  assert.equal(electronDistPath(executable, join(root, 'missing')), join(moduleDir, 'dist/Electron.app'))
  rmSync(root, { recursive: true, force: true })
})

test('ensureBrandedDevApp: rewrites CFBundleName of a dev Electron.app copy', { skip: process.platform !== 'darwin' }, () => {
  const root = join(tmpdir(), `xingyu-brand-app-${process.pid}`)
  const moduleDir = join(root, 'electron')
  const srcApp = join(moduleDir, 'dist/Electron.app')
  mkdirSync(join(srcApp, 'Contents/MacOS'), { recursive: true })
  writeFileSync(join(srcApp, 'Contents/MacOS/Electron'), '#!/bin/sh\n')
  writeFileSync(join(srcApp, 'Contents/Info.plist'), '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>CFBundleName</key><string>Electron</string><key>CFBundleDisplayName</key><string>Electron</string></dict></plist>\n')
  writeFileSync(join(moduleDir, 'path.txt'), 'Electron.app/Contents/MacOS/Electron')

  const distPath = electronDistPath(join(moduleDir, 'index.js'), moduleDir)
  const targetDir = join(root, 'branded')
  const executable = ensureBrandedDevApp(distPath, targetDir)
  assert.equal(executable, join(targetDir, 'Electron.app/Contents/MacOS/Electron'))
  assert.ok(existsSync(executable))
  const plist = readFileSync(join(targetDir, 'Electron.app/Contents/Info.plist'), 'utf8')
  assert.ok(plist.includes(PRODUCT_NAME))
  assert.ok(!plist.includes('<string>Electron</string>'))
  assert.equal(ensureBrandedDevApp(distPath, targetDir), executable)
  rmSync(root, { recursive: true, force: true })
})
