import { ValidationPipe } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter';
import { requestIdMiddleware } from './common/request-context';

export function maxFileSizeBytesFromEnv(): number {
  const mb = Number(process.env.FILE_MAX_SIZE_MB ?? 10);
  const safe = Number.isFinite(mb) && mb > 0 ? mb : 10;
  return Math.floor(safe * 1024 * 1024);
}

/** 应用装配（main 与集成测试共用）：requestId、RFC7807 过滤、multipart Buffer 解析。 */
export function configureApp(app: NestFastifyApplication): void {
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', requestIdMiddleware);
  // multipart 原样交给控制器（自解析）；bodyLimit 留 1MB 余量让超限进入 413 file_too_large 业务校验。
  fastify.addContentTypeParser(
    'multipart/form-data',
    { parseAs: 'buffer', bodyLimit: maxFileSizeBytesFromEnv() + 1024 * 1024 },
    (_req, body, done) => done(null, body),
  );

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
}
