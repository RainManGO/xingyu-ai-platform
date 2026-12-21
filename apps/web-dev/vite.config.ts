import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/dev/',
  plugins: [react()],
  server: {
    proxy: {
      // 与生产同域路径一致；/app 走网关同域转发
      '/api': { target: 'http://localhost:3000', changeOrigin: true },
      '/app': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
});
