import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../app.module';
import { createFastifyAdapter } from '../bootstrap';
import { buildOpenApiDocument } from '../openapi';

async function main(): Promise<void> {
  const outArg = process.argv[2] ?? 'packages/api-types/openapi.generated.json';
  const outPath = path.resolve(process.cwd(), outArg);
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, createFastifyAdapter(), {
    logger: false,
  });
  await app.init();
  const document = buildOpenApiDocument(app);
  writeFileSync(outPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
