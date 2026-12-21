import { shell, session, screen, app, ipcMain, BrowserWindow } from "electron";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const wrap = (body) => `<!doctype html>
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
</html>`;
const retry = '<form method="get"><button type="submit">重试</button></form>';
const addressPage = () => wrap(`<h1>设置平台地址</h1>
<p>尚未配置星宇 AI 开发平台的地址，或地址不可用。请确认平台已启动并通过环境变量或配置文件设置地址后重试。</p>
${retry}`);
const errorPage = () => wrap(`<h1>无法连接平台</h1>
<p>暂时无法连接到星宇 AI 开发平台，请检查网络或平台地址后重试。</p>
${retry}`);
const certificateErrorPage = () => wrap(`<h1>证书验证失败</h1>
<p>平台的证书未通过验证。请将受信任的证书加入系统信任库后重试；本应用不提供忽略证书的选项。</p>
${retry}`);
const EXTERNAL_SCHEMES = /* @__PURE__ */ new Set(["http:", "https:", "mailto:", "tel:"]);
function loadLocalPage(webContents, html) {
  void webContents.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
}
function openExternal(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return Promise.reject(new Error("invalid external URL"));
  }
  if (!EXTERNAL_SCHEMES.has(parsed.protocol)) {
    return Promise.reject(new Error("external scheme not allowed"));
  }
  return shell.openExternal(url);
}
function isSameOrigin(url, platformOrigin) {
  try {
    return new URL(url).origin === platformOrigin;
  } catch {
    return false;
  }
}
function applySecurityBaseline(webContents, platformOrigin) {
  webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  webContents.on("will-navigate", (event, url) => {
    if (!isSameOrigin(url, platformOrigin)) event.preventDefault();
  });
  webContents.on("will-redirect", (event, url) => {
    if (!isSameOrigin(url, platformOrigin)) event.preventDefault();
  });
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  webContents.on("certificate-error", (event, _url, _error, _certificate, callback) => {
    event.preventDefault();
    callback(false);
    loadLocalPage(webContents, certificateErrorPage());
  });
}
const DEFAULT_WIDTH = 1200;
const DEFAULT_HEIGHT = 800;
const MIN_WIDTH = 1024;
const MIN_HEIGHT = 720;
function statePath() {
  return join(app.getPath("userData"), "window.json");
}
function readBounds() {
  try {
    return JSON.parse(readFileSync(statePath(), "utf8"));
  } catch {
    return {};
  }
}
function getWindowBounds() {
  const saved = readBounds();
  const width = Math.max(MIN_WIDTH, saved.width ?? DEFAULT_WIDTH);
  const height = Math.max(MIN_HEIGHT, saved.height ?? DEFAULT_HEIGHT);
  const display = screen.getDisplayMatching({
    x: saved.x ?? 0,
    y: saved.y ?? 0,
    width,
    height
  }).workArea;
  const x = Math.min(
    Math.max(saved.x ?? display.x + (display.width - width) / 2, display.x),
    display.x + display.width - width
  );
  const y = Math.min(
    Math.max(saved.y ?? display.y + (display.height - height) / 2, display.y),
    display.y + display.height - height
  );
  return { x, y, width, height };
}
function saveWindowBounds(bounds) {
  try {
    writeFileSync(statePath(), JSON.stringify(bounds), "utf8");
  } catch {
  }
}
const DEFAULT_URL = "http://localhost:8080";
const iconPath = fileURLToPath(new URL("../../../../assets/brand/desktop-512.png", import.meta.url));
let mainWindow = null;
function configPath() {
  return join(app.getPath("userData"), "config.json");
}
function resolvePlatformUrl() {
  const fromEnv = process.env.XINGYU_PLATFORM_URL?.trim();
  if (fromEnv) return normalizeUrl(fromEnv);
  try {
    const saved = JSON.parse(readFileSync(configPath(), "utf8"));
    if (saved.platformUrl) return normalizeUrl(saved.platformUrl);
  } catch {
  }
  return DEFAULT_URL;
}
function normalizeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}
function savePlatformUrl(url) {
  try {
    writeFileSync(configPath(), JSON.stringify({ platformUrl: url }), "utf8");
  } catch {
  }
}
function createWindow() {
  mainWindow = new BrowserWindow({
    ...getWindowBounds(),
    minWidth: 1024,
    minHeight: 720,
    maximizable: true,
    show: false,
    icon: iconPath,
    webPreferences: {
      preload: fileURLToPath(new URL("../preload/index.mjs", import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      devTools: !app.isPackaged
    }
  });
  const wc = mainWindow.webContents;
  const platformUrl = resolvePlatformUrl();
  const origin = platformUrl ?? DEFAULT_URL;
  applySecurityBaseline(wc, origin);
  if (!platformUrl) {
    loadLocalPage(wc, addressPage());
  } else {
    savePlatformUrl(platformUrl);
    void wc.loadURL(platformUrl).catch(() => loadLocalPage(wc, errorPage()));
    wc.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
      if (isMainFrame && code !== -3) loadLocalPage(wc, errorPage());
    });
  }
  mainWindow.on("close", () => {
    if (mainWindow && !mainWindow.isMinimized()) saveWindowBounds(mainWindow.getBounds());
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() => {
    ipcMain.handle("xingyu:openExternal", (_event, url) => {
      if (typeof url !== "string") return;
      void openExternal(url).catch(() => {
      });
    });
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
