import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizePlatformOrigin,
  isPlatformOrigin,
  isAllowedNavigation,
  isAllowedExternal,
  isPermissionAllowed,
  shouldTakeSingleInstanceLock,
} from '../src/main/pure.mjs'

const PLATFORM = 'http://localhost:8080'
const LOCAL = 'xingyu-local://local'

test('normalizePlatformOrigin: accepts http/https, returns single origin', () => {
  assert.equal(normalizePlatformOrigin('http://localhost:8080'), 'http://localhost:8080')
  assert.equal(normalizePlatformOrigin('https://platform.example.com/app?x=1#h'), 'https://platform.example.com')
  assert.equal(normalizePlatformOrigin('https://example.com:8443/path'), 'https://example.com:8443')
})

test('normalizePlatformOrigin: rejects bad input and non-http(s) schemes', () => {
  assert.equal(normalizePlatformOrigin(''), null)
  assert.equal(normalizePlatformOrigin('not a url'), null)
  assert.equal(normalizePlatformOrigin('file:///etc/passwd'), null)
  assert.equal(normalizePlatformOrigin('javascript:alert(1)'), null)
  assert.equal(normalizePlatformOrigin('data:text/html,hi'), null)
  assert.equal(normalizePlatformOrigin('ftp://example.com'), null)
  assert.equal(normalizePlatformOrigin(42), null)
  assert.equal(normalizePlatformOrigin(null), null)
})

test('isPlatformOrigin: same origin allowed, other origins rejected', () => {
  assert.equal(isPlatformOrigin('http://localhost:8080/', PLATFORM), true)
  assert.equal(isPlatformOrigin('http://localhost:8080/dev/abc?x=1#h', PLATFORM), true)
  assert.equal(isPlatformOrigin('http://localhost:8081/', PLATFORM), false)
  assert.equal(isPlatformOrigin('https://localhost:8080/', PLATFORM), false)
  assert.equal(isPlatformOrigin('https://evil.example.com/', PLATFORM), false)
})

test('isPlatformOrigin: invalid URL rejected', () => {
  assert.equal(isPlatformOrigin('not a url', PLATFORM), false)
  assert.equal(isPlatformOrigin('', PLATFORM), false)
  assert.equal(isPlatformOrigin('about:blank', PLATFORM), false)
})

test('isAllowedNavigation: platform origin and local shell pages allowed', () => {
  assert.equal(isAllowedNavigation('http://localhost:8080/', PLATFORM, LOCAL), true)
  assert.equal(isAllowedNavigation('http://localhost:8080/login', PLATFORM, LOCAL), true)
  assert.equal(isAllowedNavigation('xingyu-local://local/address', PLATFORM, LOCAL), true)
  assert.equal(isAllowedNavigation('xingyu-local://local/connect?platformUrl=x', PLATFORM, LOCAL), true)
})

test('isAllowedNavigation: other origins and schemes rejected', () => {
  assert.equal(isAllowedNavigation('https://evil.example.com/', PLATFORM, LOCAL), false)
  assert.equal(isAllowedNavigation('http://localhost:9999/', PLATFORM, LOCAL), false)
  assert.equal(isAllowedNavigation('file:///etc/passwd', PLATFORM, LOCAL), false)
  assert.equal(isAllowedNavigation('xingyu-local://other/address', PLATFORM, LOCAL), false)
  assert.equal(isAllowedNavigation('about:blank', PLATFORM, LOCAL), false)
})

test('isAllowedExternal: http/https/mailto/tel allowed', () => {
  assert.equal(isAllowedExternal('http://example.com'), true)
  assert.equal(isAllowedExternal('https://example.com/a?b=c'), true)
  assert.equal(isAllowedExternal('mailto:a@example.com'), true)
  assert.equal(isAllowedExternal('tel:+8613800138000'), true)
})

test('isAllowedExternal: file/javascript/data and malformed rejected', () => {
  assert.equal(isAllowedExternal('file:///etc/passwd'), false)
  assert.equal(isAllowedExternal('javascript:alert(1)'), false)
  assert.equal(isAllowedExternal('data:text/html,<script>1</script>'), false)
  assert.equal(isAllowedExternal('ftp://example.com'), false)
  assert.equal(isAllowedExternal('not a url'), false)
  assert.equal(isAllowedExternal(''), false)
  assert.equal(isAllowedExternal(123), false)
})

test('isPermissionAllowed: always false by default', () => {
  assert.equal(isPermissionAllowed(), false)
})

test('shouldTakeSingleInstanceLock: only true when lock acquired', () => {
  assert.equal(shouldTakeSingleInstanceLock(true), true)
  assert.equal(shouldTakeSingleInstanceLock(false), false)
  assert.equal(shouldTakeSingleInstanceLock(undefined), false)
})
