import { defineConfig } from 'vite';

// 应用静态产物输出到 dist/web，入口对应 xingyu.app.json entry.web；
// base './' 使资源相对路径在 /app/<appKey>/ 前缀下可用。
export default defineConfig({
  root: 'web',
  base: './',
  build: {
    outDir: '../dist/web',
    emptyOutDir: true,
  },
});
