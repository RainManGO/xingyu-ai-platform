import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // 测试走 @xingyu/ui 源码：CI 在 build 之前跑 test，fresh checkout 无 packages/ui/dist。
    alias: { '@xingyu/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)) },
  },
  test: {
    // 本机 /etc/hosts 无 localhost 条目：显式绑定 127.0.0.1 避免 DNS 解析失败。
    api: { host: '127.0.0.1' },
  },
});
