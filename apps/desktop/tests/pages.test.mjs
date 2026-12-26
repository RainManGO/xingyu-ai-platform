import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_URL,
  LOCAL_ORIGIN,
  LOCAL_SCHEME,
  addressPage,
  certificateErrorPage,
  errorPage,
  escapeAttr,
  localPageHtml,
  localPageUrl,
} from '../src/main/pages.mjs'

test('pages constants: local scheme and default prefill address', () => {
  assert.equal(LOCAL_SCHEME, 'xingyu-local')
  assert.equal(LOCAL_ORIGIN, 'xingyu-local://local')
  assert.equal(DEFAULT_URL, 'http://localhost:8080')
})

test('addressPage: default prefill, url input and GET form to /connect', () => {
  const html = addressPage()
  assert.match(html, /<form method="get" action="xingyu-local:\/\/local\/connect">/)
  assert.match(html, /<input id="platformUrl" name="platformUrl" type="url" value="http:\/\/localhost:8080"/)
  assert.match(html, /\srequired>/)
  assert.match(html, /保存并连接/)
  // CSP baseline, no inline script.
  assert.match(html, /Content-Security-Policy" content="default-src 'self'"/)
  assert.ok(!html.includes('<script'))
  // No failure notice by default.
  assert.ok(!html.includes('class="err"'))
})

test('addressPage: prefills attempted address and HTML-attribute-escapes it', () => {
  const html = addressPage('https://b.example.com/" onfocus="alert(1)')
  assert.ok(html.includes('value="https://b.example.com/&quot; onfocus=&quot;alert(1)"'))
  assert.ok(!html.includes('" onfocus="alert(1)"'))
})

test('escapeAttr: escapes & " < > \'', () => {
  assert.equal(escapeAttr(`&"<>'`), '&amp;&quot;&lt;&gt;&#39;')
  assert.equal(escapeAttr('plain'), 'plain')
})

test('addressPage: failed shows generic failure copy without stack or attempted URL', () => {
  const html = addressPage('https://down.example.com', true)
  assert.match(html, /<p class="err">连接失败，请检查地址或网络后重试。<\/p>/)
  assert.ok(html.includes('value="https://down.example.com"'))
  assert.ok(!/Error:|at .+:\d+/.test(html))
  // Failed copy itself must not embed the attempted URL.
  const copy = html.split('<p class="err">')[1].split('</p>')[0]
  assert.ok(!copy.includes('down.example.com'))
})

test('errorPage: offers both retry (/retry) and change address (/address) JS-free forms', () => {
  const html = errorPage()
  assert.match(html, /<form method="get" action="xingyu-local:\/\/local\/retry"><button type="submit">重试<\/button><\/form>/)
  assert.match(html, /<form method="get" action="xingyu-local:\/\/local\/address"><button type="submit">修改地址<\/button><\/form>/)
  assert.match(html, /无法连接平台/)
  assert.ok(!html.includes('<script'))
})

test('certificateErrorPage: no bypass, still offers retry and change address', () => {
  const html = certificateErrorPage()
  assert.match(html, /证书验证失败/)
  assert.match(html, /不提供忽略证书的选项/)
  assert.match(html, /action="xingyu-local:\/\/local\/retry"/)
  assert.match(html, /action="xingyu-local:\/\/local\/address"/)
})

test('localPageUrl: builds local page URLs with optional prefill/failed query', () => {
  assert.equal(localPageUrl('/error'), 'xingyu-local://local/error')
  assert.equal(localPageUrl('address'), 'xingyu-local://local/address')
  assert.equal(localPageUrl('/address', 'http://127.0.0.1:59999', true), 'xingyu-local://local/address?value=http%3A%2F%2F127.0.0.1%3A59999&failed=1')
})

test('localPageHtml: maps pathnames to pages and ignores value/failed on non-address pages', () => {
  assert.equal(localPageHtml('/address'), addressPage())
  assert.equal(localPageHtml('/address', 'https://x.example.com', true), addressPage('https://x.example.com', true))
  assert.equal(localPageHtml('/error'), errorPage())
  assert.equal(localPageHtml('/error', 'ignored', true), errorPage())
  assert.equal(localPageHtml('/certificate-error'), certificateErrorPage())
  assert.equal(localPageHtml('/unknown'), errorPage())
})

test('local pages: unified product name 星宇AI 开发平台', () => {
  for (const html of [addressPage(), errorPage(), certificateErrorPage()]) {
    assert.match(html, /<title>星宇AI 开发平台<\/title>/)
    assert.ok(!html.includes('星宇 AI'))
  }
  assert.match(addressPage(), /请输入星宇AI 开发平台的地址/)
  assert.match(errorPage(), /暂时无法连接到星宇AI 开发平台/)
})
