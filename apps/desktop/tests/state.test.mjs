import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_URL } from '../src/main/pages.mjs'
import {
  createLocalNavQueue,
  isConnectedResponse,
  resolveFailureNavigation,
  resolveLocalRoute,
  resolveStartupOrigin,
  routeAfterLoadFailure,
  shouldShowErrorPage,
} from '../src/main/state.mjs'

const A = 'http://localhost:8080'
const B = 'https://b.example.com'

test('resolveStartupOrigin: valid env wins and is normalized to a single origin', () => {
  assert.equal(resolveStartupOrigin('https://env.example.com/app?x=1', B), 'https://env.example.com')
  assert.equal(resolveStartupOrigin('  http://localhost:9000  ', B), 'http://localhost:9000')
})

test('resolveStartupOrigin: invalid env yields null (no config fallback)', () => {
  assert.equal(resolveStartupOrigin('javascript:alert(1)', B), null)
  assert.equal(resolveStartupOrigin('not a url', B), null)
  assert.equal(resolveStartupOrigin('file:///etc/passwd', B), null)
})

test('resolveStartupOrigin: empty/absent env falls back to config; invalid config yields null', () => {
  assert.equal(resolveStartupOrigin(undefined, 'https://cfg.example.com/path'), 'https://cfg.example.com')
  assert.equal(resolveStartupOrigin('   ', 'https://cfg.example.com'), 'https://cfg.example.com')
  assert.equal(resolveStartupOrigin('', 'ftp://cfg.example.com'), null)
  assert.equal(resolveStartupOrigin(undefined, 'garbage'), null)
  assert.equal(resolveStartupOrigin(undefined, undefined), null)
  assert.equal(resolveStartupOrigin(undefined, null), null)
  assert.equal(resolveStartupOrigin(undefined, 42), null)
})

test('routeAfterLoadFailure: connected → /error, never connected → /address', () => {
  assert.equal(routeAfterLoadFailure(true), '/error')
  assert.equal(routeAfterLoadFailure(false), '/address')
})

test('/connect valid: connects to normalized candidate and resets connected', () => {
  const route = resolveLocalRoute('/connect', new URLSearchParams({ platformUrl: `${B}/login?x=1` }), A)
  assert.deepEqual(route, { action: 'connect', origin: B, resetConnected: true })
})

test('/connect invalid: back to address page prefilled with attempted value or default', () => {
  assert.deepEqual(
    resolveLocalRoute('/connect', new URLSearchParams({ platformUrl: 'javascript:alert(1)' }), A),
    { action: 'address', prefill: 'javascript:alert(1)' },
  )
  assert.deepEqual(resolveLocalRoute('/connect', new URLSearchParams({ platformUrl: '' }), A), {
    action: 'address',
    prefill: DEFAULT_URL,
  })
  assert.deepEqual(resolveLocalRoute('/connect', new URLSearchParams(), A), {
    action: 'address',
    prefill: DEFAULT_URL,
  })
})

test('review case: switching address to unreachable B lands on address page with B prefilled, not /error', () => {
  let connected = true
  let currentOrigin = A
  const route = resolveLocalRoute('/connect', new URLSearchParams({ platformUrl: B }), currentOrigin)
  assert.equal(route.action, 'connect')
  if (route.resetConnected) connected = false
  currentOrigin = route.origin
  // Load fails after switching: must route to the address page, not /error.
  assert.equal(routeAfterLoadFailure(connected), '/address')
  // Address page (via showAddress undefined → currentOrigin fallback) prefills B.
  const fallback = resolveLocalRoute('/address', new URLSearchParams(), currentOrigin)
  assert.deepEqual(fallback, { action: 'address', prefill: B })
})

test('/retry: reconnects current origin without resetting connected', () => {
  const route = resolveLocalRoute('/retry', new URLSearchParams(), A)
  assert.deepEqual(route, { action: 'connect', origin: A, resetConnected: false })
  // Failure after a retry while connected stays on /error.
  let connected = true
  if (route.resetConnected) connected = false
  assert.equal(routeAfterLoadFailure(connected), '/error')
})

test('/retry without current origin: address page with default prefill', () => {
  assert.deepEqual(resolveLocalRoute('/retry', new URLSearchParams(), null), {
    action: 'address',
    prefill: DEFAULT_URL,
  })
})

test('/address link (and unknown local paths): prefill current origin or default', () => {
  assert.deepEqual(resolveLocalRoute('/address', new URLSearchParams(), B), { action: 'address', prefill: B })
  assert.deepEqual(resolveLocalRoute('/address', new URLSearchParams(), null), {
    action: 'address',
    prefill: DEFAULT_URL,
  })
  assert.deepEqual(resolveLocalRoute('/other', new URLSearchParams(), A), { action: 'address', prefill: A })
})

test('shouldShowErrorPage: main-frame 5xx from the current platform origin → true', () => {
  for (const code of [500, 502, 503, 599]) {
    assert.equal(shouldShowErrorPage(code, 'mainFrame', `${A}/dev/sessions/1`, A), true)
    assert.equal(shouldShowErrorPage(code, 'mainFrame', `${B}/`, B), true)
  }
})

test('shouldShowErrorPage: 2xx/3xx/4xx statuses → false', () => {
  for (const code of [200, 204, 302, 400, 401, 403, 404, 499]) {
    assert.equal(shouldShowErrorPage(code, 'mainFrame', `${A}/`, A), false)
  }
})

test('shouldShowErrorPage: other origin or local page → false', () => {
  assert.equal(shouldShowErrorPage(503, 'mainFrame', 'https://other.example.com/', A), false)
  assert.equal(shouldShowErrorPage(503, 'mainFrame', 'http://localhost:8081/', A), false)
  assert.equal(shouldShowErrorPage(503, 'mainFrame', 'xingyu-local://local/error', A), false)
})

test('shouldShowErrorPage: non-mainFrame resources → false', () => {
  for (const type of ['image', 'script', 'stylesheet', 'xhr', 'fetch', 'subFrame', 'other']) {
    assert.equal(shouldShowErrorPage(500, type, `${A}/app.js`, A), false)
  }
})

test('shouldShowErrorPage: null/empty currentOrigin → false', () => {
  assert.equal(shouldShowErrorPage(500, 'mainFrame', `${A}/`, null), false)
  assert.equal(shouldShowErrorPage(500, 'mainFrame', `${A}/`, ''), false)
  assert.equal(shouldShowErrorPage(500, 'mainFrame', `${A}/`, undefined), false)
})

test('shouldShowErrorPage: invalid URL or status does not throw and returns false', () => {
  assert.equal(shouldShowErrorPage(500, 'mainFrame', 'not a url', A), false)
  assert.equal(shouldShowErrorPage(500, 'mainFrame', '', A), false)
  assert.equal(shouldShowErrorPage(500, 'mainFrame', null, A), false)
  assert.equal(shouldShowErrorPage(0, 'mainFrame', `${A}/`, A), false)
  assert.equal(shouldShowErrorPage(-3, 'mainFrame', `${A}/`, A), false)
  assert.equal(shouldShowErrorPage(undefined, 'mainFrame', `${A}/`, A), false)
})

test('resolveFailureNavigation: never connected → /address with generic failure notice and attempted origin', () => {
  assert.deepEqual(resolveFailureNavigation(false, 'http://127.0.0.1:59999'), {
    pathname: '/address',
    prefill: 'http://127.0.0.1:59999',
    failed: true,
  })
  assert.deepEqual(resolveFailureNavigation(false, null), {
    pathname: '/address',
    prefill: DEFAULT_URL,
    failed: true,
  })
})

test('resolveFailureNavigation: connected → /error (no failed flag)', () => {
  assert.deepEqual(resolveFailureNavigation(true, A), { pathname: '/error' })
})

test('createLocalNavQueue: duplicate failure triggers collapse into one navigation', () => {
  const q = createLocalNavQueue()
  // did-fail-load and loadURL reject both fire for the same failed first connect.
  const nav = resolveFailureNavigation(false, 'http://127.0.0.1:59999')
  q.schedule(nav)
  q.schedule(resolveFailureNavigation(false, 'http://127.0.0.1:59999'))
  assert.deepEqual(q.drain(), { pathname: '/address', prefill: 'http://127.0.0.1:59999', failed: true })
  assert.equal(q.drain(), null)
})

test('createLocalNavQueue: newer destination replaces a pending one', () => {
  const q = createLocalNavQueue()
  q.schedule({ pathname: '/address', prefill: A, failed: true })
  q.schedule({ pathname: '/error' })
  assert.deepEqual(q.drain(), { pathname: '/error' })
})

test('first-connect HTTP 5xx: connected stays false → routes to address page, same as network failure', () => {
  // A 500 main-frame response neither marks connected nor goes to /error.
  assert.equal(isConnectedResponse(500, 'mainFrame', `${A}/`, A), false)
  assert.equal(shouldShowErrorPage(500, 'mainFrame', `${A}/`, A), true)
  assert.deepEqual(resolveFailureNavigation(false, A), { pathname: '/address', prefill: A, failed: true })
})

test('runtime HTTP 5xx after a successful response: connected → /error', () => {
  assert.equal(isConnectedResponse(200, 'mainFrame', `${A}/login`, A), true)
  assert.equal(isConnectedResponse(404, 'mainFrame', `${A}/nope`, A), true)
  assert.deepEqual(resolveFailureNavigation(true, A), { pathname: '/error' })
})

test('isConnectedResponse: only platform main-frame 2xx/4xx counts', () => {
  assert.equal(isConnectedResponse(200, 'mainFrame', `${A}/`, A), true)
  assert.equal(isConnectedResponse(204, 'mainFrame', `${A}/`, A), true)
  assert.equal(isConnectedResponse(403, 'mainFrame', `${B}/`, B), true)
  for (const code of [0, 302, 304, 500, 503]) {
    assert.equal(isConnectedResponse(code, 'mainFrame', `${A}/`, A), false)
  }
  assert.equal(isConnectedResponse(200, 'script', `${A}/a.js`, A), false)
  assert.equal(isConnectedResponse(200, 'mainFrame', 'https://other.example.com/', A), false)
  assert.equal(isConnectedResponse(200, 'mainFrame', 'xingyu-local://local/error', A), false)
  assert.equal(isConnectedResponse(200, 'mainFrame', `${A}/`, null), false)
  assert.equal(isConnectedResponse(200, 'mainFrame', 'not a url', A), false)
})
