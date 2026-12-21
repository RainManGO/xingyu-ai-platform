#!/usr/bin/env node
// Zero-dependency app.asar verifier for @xingyu/desktop builds.
// Usage: node apps/desktop/scripts/check-artifact.mjs [--root <releaseDir|app.asar>]

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REQUIRED = ['out/main/index.js', 'out/preload/index.cjs', 'package.json']
const PRELOAD_FILE = 'out/preload/index.cjs'
const FORBIDDEN_PREFIXES = ['src/', 'tests/', 'docs/', 'scripts/', 'apps/']
const FORBIDDEN_SEGMENTS = ['web-dev', 'web-portal']
const TEXT_FILE = /\.(m?js|cjs|json|html?|css|txt|md|ya?ml)$/
// Coarse secret scan: PEM private keys and AWS access key ids.
const SECRET_PATTERNS = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bAKIA[0-9A-Z]{16}\b/]
// The shell must never bundle web apps; flag any reference to their workspace paths.
const WEB_REF_PATTERNS = [/apps\/web-dev/, /apps\/web-portal/]

/** Parse an asar buffer's header: returns content start, entries and flat file list. */
export function parseAsarHeader(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) throw new Error('not an asar archive: too short')
  const headerSize = buffer.readUInt32LE(4)
  const jsonLen = buffer.readUInt32LE(12)
  if (headerSize < 8 || jsonLen === 0 || 8 + headerSize > buffer.length || 16 + jsonLen > 8 + headerSize) {
    throw new Error('not an asar archive: invalid header')
  }
  const header = JSON.parse(buffer.toString('utf8', 16, 16 + jsonLen))
  const files = []
  const entries = new Map()
  const walk = (node, prefix) => {
    for (const [name, entry] of Object.entries(node.files ?? {})) {
      const p = prefix ? `${prefix}/${name}` : name
      if (entry && entry.files) walk(entry, p)
      else {
        files.push(p)
        entries.set(p, entry)
      }
    }
  }
  walk(header, '')
  return { contentOffset: 8 + headerSize, files, entries }
}

/** Assert an asar buffer's file list and text contents; returns { files, violations }. */
export function checkAsarBuffer(buffer) {
  const { contentOffset, files, entries } = parseAsarHeader(buffer)
  const violations = []
  for (const req of REQUIRED) {
    if (!files.includes(req)) violations.push(`missing required file: ${req}`)
  }
  for (const f of files) {
    const base = f.split('/').pop()
    if (FORBIDDEN_PREFIXES.some((p) => f.startsWith(p)) || f.split('/').some((s) => FORBIDDEN_SEGMENTS.includes(s))) {
      violations.push(`forbidden path: ${f}`)
    }
    if (base.startsWith('.env')) violations.push(`env file: ${f}`)
    if (f.endsWith('.map')) violations.push(`source map: ${f}`)
  }
  const texts = new Map()
  for (const f of files) {
    const entry = entries.get(f)
    if (!entry || entry.unpacked || !TEXT_FILE.test(f)) continue
    const start = contentOffset + Number(entry.offset)
    const end = start + Number(entry.size)
    if (end > buffer.length) {
      violations.push(`truncated content: ${f}`)
      continue
    }
    const text = buffer.toString('utf8', start, end)
    texts.set(f, text)
    for (const re of SECRET_PATTERNS) if (re.test(text)) violations.push(`secret pattern ${re} in ${f}`)
    for (const re of WEB_REF_PATTERNS) if (re.test(text)) violations.push(`web source reference ${re} in ${f}`)
  }
  // Sandboxed preload must be CommonJS (ESM preloads fail to load with sandbox: true).
  for (const f of files) {
    if (f.startsWith('out/preload/') && f.endsWith('.mjs')) violations.push(`ESM preload file: ${f}`)
  }
  if (files.includes(PRELOAD_FILE)) {
    const preload = texts.get(PRELOAD_FILE) ?? ''
    if (/^\s*(import|export)\s/m.test(preload)) {
      violations.push(`preload must be CommonJS but has ESM import/export: ${PRELOAD_FILE}`)
    }
    if (!/require\(|exposeInMainWorld/.test(preload)) {
      violations.push(`preload missing CJS/bridge markers (require/exposeInMainWorld): ${PRELOAD_FILE}`)
    }
  }
  return { files, violations }
}

// Find app.asar under a release dir (mac: *.app/Contents/Resources, win: win-unpacked/resources).
// Prunes bulky framework/signature dirs that never contain app.asar.
function findAsarFiles(root) {
  const found = []
  const skipDirs = new Set(['Frameworks', '_CodeSignature', 'MacOS', 'node_modules'])
  const walk = (dir, depth) => {
    if (depth > 6) return
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      let st
      try {
        st = statSync(p)
      } catch {
        continue
      }
      if (st.isDirectory()) {
        if (skipDirs.has(name) || name.endsWith('.framework') || name.endsWith('.lproj')) continue
        walk(p, depth + 1)
      } else if (name === 'app.asar') {
        found.push(p)
      }
    }
  }
  walk(root, 0)
  return found
}

function main(argv) {
  let root = null
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root') {
      root = argv[++i]
      continue
    }
    if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('usage: check-artifact.mjs [--root <releaseDir|app.asar>]')
      return 0
    }
    if (!argv[i].startsWith('--') && root === null) root = argv[i]
  }
  root = resolve(root ?? fileURLToPath(new URL('../release', import.meta.url)))
  if (!existsSync(root)) {
    console.error(`check-artifact: path not found: ${root}`)
    return 1
  }
  const targets = statSync(root).isFile() ? [root] : findAsarFiles(root)
  if (targets.length === 0) {
    console.error(`check-artifact: no app.asar found under ${root} (pack with electron-builder --dir first)`)
    return 1
  }
  let failed = 0
  for (const asarPath of targets) {
    let result
    try {
      result = checkAsarBuffer(readFileSync(asarPath))
    } catch (err) {
      failed++
      console.error(`FAIL ${asarPath}: ${err.message}`)
      continue
    }
    if (result.violations.length) {
      failed++
      console.error(`FAIL ${asarPath} (${result.files.length} files):`)
      for (const v of result.violations) console.error(`  - ${v}`)
      continue
    }
    console.log(
      `OK ${asarPath}: ${result.files.length} files; required present (${REQUIRED.join(', ')}); preload is CJS; no forbidden paths/env/maps/secrets/web refs`,
    )
  }
  if (failed) return 1
  console.log(`check-artifact: ${targets.length} app.asar verified`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
