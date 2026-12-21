import test from 'node:test'
import assert from 'node:assert/strict'
import { checkAsarBuffer, parseAsarHeader } from '../scripts/check-artifact.mjs'

// Build a minimal asar-format buffer: 8-byte size pickle + header pickle + contents.
function fakeAsar(fileMap) {
  const files = {}
  const contents = []
  let offset = 0
  for (const [p, text] of Object.entries(fileMap)) {
    const parts = p.split('/')
    let node = { files }
    for (const dir of parts.slice(0, -1)) {
      node.files[dir] ??= { files: {} }
      node = node.files[dir]
    }
    const buf = Buffer.from(text, 'utf8')
    node.files[parts.at(-1)] = { size: buf.length, offset: String(offset) }
    contents.push(buf)
    offset += buf.length
  }
  const json = Buffer.from(JSON.stringify({ files }), 'utf8')
  const pad = (4 - (json.length % 4)) % 4
  const payloadSize = 4 + json.length + pad
  const headerSize = 4 + payloadSize
  const first = Buffer.alloc(8)
  first.writeUInt32LE(4, 0)
  first.writeUInt32LE(headerSize, 4)
  const second = Buffer.alloc(headerSize)
  second.writeUInt32LE(payloadSize, 0)
  second.writeUInt32LE(json.length, 4)
  json.copy(second, 8)
  return Buffer.concat([first, second, ...contents])
}

const BASE = {
  'out/main/index.js': 'console.log("ok")',
  'out/preload/index.cjs': 'const { contextBridge } = require("electron"); contextBridge.exposeInMainWorld("xingyu", {})',
  'package.json': '{"name":"@xingyu/desktop","main":"./out/main/index.js"}',
}

test('parseAsarHeader: lists nested files with sizes/offsets', () => {
  const parsed = parseAsarHeader(fakeAsar(BASE))
  assert.deepEqual(parsed.files.sort(), Object.keys(BASE).sort())
  assert.equal(parsed.contentOffset, 8 + fakeAsar(BASE).readUInt32LE(4))
  assert.equal(Number(parsed.entries.get('package.json').size), BASE['package.json'].length)
})

test('parseAsarHeader: rejects non-asar buffers', () => {
  assert.throws(() => parseAsarHeader(Buffer.from('short')), /not an asar/)
  assert.throws(() => parseAsarHeader(Buffer.alloc(32)), /not an asar/)
})

test('checkAsarBuffer: minimal clean shell passes', () => {
  const { files, violations } = checkAsarBuffer(fakeAsar(BASE))
  assert.deepEqual(files.sort(), Object.keys(BASE).sort())
  assert.deepEqual(violations, [])
})

test('checkAsarBuffer: missing required entry fails', () => {
  const { violations } = checkAsarBuffer(fakeAsar({ 'out/main/index.js': '', 'package.json': '{}' }))
  assert.ok(violations.some((v) => v.includes('out/preload/index.cjs')))
})

test('checkAsarBuffer: ESM preload is rejected (sandbox needs CJS)', () => {
  const { violations } = checkAsarBuffer(
    fakeAsar({
      ...BASE,
      'out/preload/index.cjs': 'import { contextBridge } from "electron"\nexport const x = 1\n',
    }),
  )
  assert.ok(violations.some((v) => v.includes('preload must be CommonJS')))
  const withMjs = checkAsarBuffer(
    fakeAsar({
      ...BASE,
      'out/preload/index.mjs': 'export {}',
    }),
  )
  assert.ok(withMjs.violations.some((v) => v.includes('ESM preload file')))
})

test('checkAsarBuffer: preload without CJS/bridge markers is rejected', () => {
  const { violations } = checkAsarBuffer(fakeAsar({ ...BASE, 'out/preload/index.cjs': 'const x = 1\n' }))
  assert.ok(violations.some((v) => v.includes('preload missing CJS/bridge markers')))
})

test('checkAsarBuffer: forbidden paths, env files and source maps fail', () => {
  const { violations } = checkAsarBuffer(
    fakeAsar({
      ...BASE,
      'src/main/index.ts': 'x',
      'tests/a.test.mjs': 'x',
      'docs/readme.md': 'x',
      'scripts/check.mjs': 'x',
      '.env': 'SECRET=1',
      '.env.production': 'SECRET=2',
      'out/main/index.js.map': '{}',
      'web-dev/index.html': '<html>',
      'out/web-portal/app.js': 'x',
    }),
  )
  for (const needle of ['src/main/index.ts', 'tests/a.test.mjs', 'docs/readme.md', 'scripts/check.mjs', '.env', '.env.production', 'out/main/index.js.map', 'web-dev/index.html', 'out/web-portal/app.js']) {
    assert.ok(violations.some((v) => v.includes(needle)), `expected violation for ${needle}`)
  }
})

test('checkAsarBuffer: secret patterns and web source references in contents fail', () => {
  // Build the fake AWS key id at runtime so no key-shaped literal lives in this file.
  const fakeKeyId = ['AK', 'IA', '1234567890ABCDEF'].join('')
  const { violations } = checkAsarBuffer(
    fakeAsar({
      ...BASE,
      'out/main/key.js': 'const k = "-----BEGIN RSA PRIVATE KEY-----"',
      'out/main/aws.js': `const id = "${fakeKeyId}"`,
      'out/main/web.js': 'const p = "apps/web-dev/src/main.tsx"',
    }),
  )
  assert.ok(violations.some((v) => v.includes('secret pattern') && v.includes('out/main/key.js')))
  assert.ok(violations.some((v) => v.includes('secret pattern') && v.includes('out/main/aws.js')))
  assert.ok(violations.some((v) => v.includes('web source reference') && v.includes('out/main/web.js')))
})
