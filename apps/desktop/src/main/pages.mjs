// Local pages are self-contained HTML with a strict CSP. Generic copy only:
// no stack traces and no internal/platform URLs are echoed back to the user.
// Retry/submit actions are JS-free native GET forms targeting the local
// `xingyu-local` scheme, which the main process serves and intercepts.
// Kept Electron-free (.mjs) so node:test can import it directly.

export const LOCAL_SCHEME = 'xingyu-local'

/** Origin of the privileged, non-browsable local scheme used for shell pages. */
export const LOCAL_ORIGIN = `${LOCAL_SCHEME}://local`

/** Default platform address, used only to prefill the address page. */
export const DEFAULT_URL = 'http://localhost:8080'

// default-src 'self' is the baseline. form-action does not inherit from
// default-src per CSP, so JS-free forms are allowed to target the local scheme.
const CSP = "default-src 'self'"

const wrap = (body) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>星宇 AI 开发平台</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; height: 100vh; display: grid; place-items: center;
    font-family: system-ui, -apple-system, "PingFang SC", sans-serif;
    background: #fafafa; color: #09090b; }
  main { max-width: 520px; padding: 32px; text-align: center; }
  h1 { font-size: 20px; font-weight: 600; margin: 0 0 12px; }
  p { color: #71717a; line-height: 1.6; margin: 0 0 24px; }
  p.err { color: #b91c1c; margin: 0 0 16px; }
  input { width: 100%; box-sizing: border-box; padding: 10px; margin-bottom: 16px;
    border: 1px solid #e4e4e7; border-radius: 6px; font-size: 14px; }
  button { background: #09090b; color: #fafafa; border: 0; border-radius: 6px;
    padding: 10px 20px; font-size: 14px; cursor: pointer; }
  form { display: inline-block; margin: 0 6px; }
</style>
</head>
<body><main>${body}</main></body>
</html>`

const retryForm = `<form method="get" action="${LOCAL_ORIGIN}/retry"><button type="submit">重试</button></form>`
const changeAddressForm = `<form method="get" action="${LOCAL_ORIGIN}/address"><button type="submit">修改地址</button></form>`

export function escapeAttr(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&#39;')
}

/** Address page: a JS-free native GET form submits platformUrl to a local route. */
export const addressPage = (current, failed) =>
  wrap(`<h1>设置平台地址</h1>
<p>请输入星宇 AI 开发平台的地址（仅支持 http / https），保存后会自动连接。</p>
${failed ? '<p class="err">连接失败，请检查地址或网络后重试。</p>' : ''}
<form method="get" action="${LOCAL_ORIGIN}/connect">
  <input id="platformUrl" name="platformUrl" type="url" value="${escapeAttr(current ?? DEFAULT_URL)}" placeholder="https://your-platform.example.com" required>
  <button type="submit">保存并连接</button>
</form>`)

export const errorPage = () =>
  wrap(`<h1>无法连接平台</h1>
<p>暂时无法连接到星宇 AI 开发平台，请检查网络或平台地址后重试。</p>
${retryForm}${changeAddressForm}`)

export const certificateErrorPage = () =>
  wrap(`<h1>证书验证失败</h1>
<p>平台的证书未通过验证。请将受信任的证书加入系统信任库后重试；本应用不提供忽略证书的选项。</p>
${retryForm}${changeAddressForm}`)

/** Build the xingyu-local URL for a local page (query carries prefill + failed flag). */
export function localPageUrl(pathname, prefill, failed) {
  const path = pathname.startsWith('/') ? pathname : `/${pathname}`
  const params = new URLSearchParams()
  if (prefill !== undefined) params.set('value', prefill)
  if (failed) params.set('failed', '1')
  const qs = params.toString()
  return `${LOCAL_ORIGIN}${path}${qs ? `?${qs}` : ''}`
}

/** Map a local pathname to its HTML (used by the protocol handler). */
export function localPageHtml(pathname, value, failed) {
  if (pathname === '/address') return addressPage(value, failed)
  if (pathname === '/error') return errorPage()
  if (pathname === '/certificate-error') return certificateErrorPage()
  return errorPage()
}
