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
      },
    },
  },
})
