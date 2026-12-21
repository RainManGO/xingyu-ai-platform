import { mkdirSync, writeFileSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
writeFileSync('dist/server.js', "console.log('hello from xingyu offline build');\n");
