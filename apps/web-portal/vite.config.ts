import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/portal/',
  plugins: [react()],
  server: {
    proxy: {
      // /login 在根路径，不在 /portal 前缀下；代理规则同样覆盖同域路径
      '/api': { target: 'http://localhost:3000', changeOrigin: true },
      '/app': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
});
