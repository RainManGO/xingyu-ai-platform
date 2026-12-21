// 生成 dist/runner.js 与 dist/worker.js 入口 shim（架构约定：镜像执行 `node dist/runner.js` /
// `node dist/worker.js`），不改动 tsc 既有产物 dist/src/main.js、dist/prisma/seed.js、dist/scripts/demo-reset.js。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '..', 'dist');
mkdirSync(dist, { recursive: true });
writeFileSync(
  resolve(dist, 'runner.js'),
  "#!/usr/bin/env node\nrequire('./src/runner.js').runCli();\n",
  'utf8',
);
writeFileSync(
  resolve(dist, 'worker.js'),
  "#!/usr/bin/env node\nrequire('./src/worker.js').runCli();\n",
  'utf8',
);
