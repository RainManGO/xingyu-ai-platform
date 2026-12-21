import { defineConfig } from 'electron-vite'
import { fileURLToPath } from 'node:url'

// Hard boundary: only main + preload are compiled here. No renderer build is
// configured — web-dev/web-portal are served by the platform, never bundled into this shell.
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: fileURLToPath(new URL('src/main/index.ts', import.meta.url)),
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        input: fileURLToPath(new URL('src/preload/index.ts', import.meta.url)),
        // Sandboxed preloads must be CommonJS: Electron 31 cannot load ESM preloads
        // with sandbox: true, even though package.json sets "type": "module".
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
        },
      },
    },
  },
})
