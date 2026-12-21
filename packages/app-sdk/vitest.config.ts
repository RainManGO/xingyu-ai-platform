import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // 本机 /etc/hosts 无 localhost 条目：显式绑定 127.0.0.1 避免 DNS 解析失败。
    api: { host: '127.0.0.1' },
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
