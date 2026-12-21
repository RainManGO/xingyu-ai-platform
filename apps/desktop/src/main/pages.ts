// Local pages are self-contained HTML with a strict CSP. Generic copy only:
// no stack traces and no internal/platform URLs are echoed back to the user.
// Retry uses a plain GET form (no JS): strict `default-src 'self'` blocks inline scripts.

const wrap = (body: string): string => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'">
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
  button { background: #09090b; color: #fafafa; border: 0; border-radius: 6px;
    padding: 10px 20px; font-size: 14px; cursor: pointer; }
</style>
</head>
<body><main>${body}</main></body>
</html>`

const retry = '<form method="get"><button type="submit">重试</button></form>'

export const addressPage = (): string =>
  wrap(`<h1>设置平台地址</h1>
<p>尚未配置星宇 AI 开发平台的地址，或地址不可用。请确认平台已启动并通过环境变量或配置文件设置地址后重试。</p>
${retry}`)

export const errorPage = (): string =>
  wrap(`<h1>无法连接平台</h1>
<p>暂时无法连接到星宇 AI 开发平台，请检查网络或平台地址后重试。</p>
${retry}`)

export const certificateErrorPage = (): string =>
  wrap(`<h1>证书验证失败</h1>
<p>平台的证书未通过验证。请将受信任的证书加入系统信任库后重试；本应用不提供忽略证书的选项。</p>
${retry}`)
