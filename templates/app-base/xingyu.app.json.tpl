{
  "schemaVersion": 1,
  "key": "{{APP_KEY}}",
  "name": "{{APP_NAME}}",
  "version": "1.0.0",
  "templateVersion": "{{TEMPLATE_VERSION}}",
  "entry": {
    "api": "dist/server.js",
    "web": "dist/web/index.html",
    "port": 3000
  },
  "migrations": [],
  "healthcheck": {
    "path": "/healthz",
    "timeoutSeconds": 30,
    "intervalMs": 500
  },
  "capabilities": "capability-manifest.json",
  "permissions": []
}
