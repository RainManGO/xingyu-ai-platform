import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PRODUCT_NAME, LEGACY_USERDATA_DIR, configureDevBranding, configureUserData } from '../src/main/branding.mjs'

function fakeApp(appData, isPackaged = false) {
  const paths = new Map()
  const calls = { about: null, dockIcon: null }
  return {
    paths,
    calls,
    isPackaged,
    getPath: (name) => (name === 'appData' ? appData : ''),
    setPath: (name, value) => paths.set(name, value),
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

test('configureDevBranding: dev sets About name and Dock icon; packaged skips both', () => {
  const icon = '/tmp/desktop-512.png'
  const dev = fakeApp('/tmp')
  configureDevBranding(dev, icon)
  assert.deepEqual(dev.calls.about, { applicationName: PRODUCT_NAME })
  assert.equal(dev.calls.dockIcon, process.platform === 'darwin' ? icon : null)

  const packed = fakeApp('/tmp', true)
  configureDevBranding(packed, icon)
  assert.equal(packed.calls.about, null)
  assert.equal(packed.calls.dockIcon, null)
})
