// 生成 dist/runner.js 入口 shim（架构约定：runner 镜像执行 `node dist/runner.js`），
// 不改动 tsc 既有产物 dist/src/main.js、dist/prisma/seed.js、dist/scripts/demo-reset.js。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '..', 'dist', 'runner.js');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, "#!/usr/bin/env node\nrequire('./src/runner.js').runCli();\n", 'utf8');
