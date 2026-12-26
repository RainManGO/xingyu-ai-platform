// Launch electron-vite dev with a branded Electron.app on macOS so the menu
// bar shows PRODUCT_NAME instead of "Electron" (CFBundleName comes from the app
// bundle, not from any Electron JS API).
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { electronDistPath, ensureBrandedDevApp } from './dev-app-name.mjs'

const desktopDir = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(join(desktopDir, 'package.json'))
const electronPath = require('electron')
const distPath = electronDistPath(electronPath)
const electronExec = distPath ? ensureBrandedDevApp(distPath) : electronPath

const viteBin = join(dirname(require.resolve('electron-vite/package.json')), 'bin/electron-vite.js')
const child = spawn(process.execPath, [viteBin, 'dev', ...process.argv.slice(2)], {
  cwd: desktopDir,
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_EXEC_PATH: electronExec },
})
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 0)
})
