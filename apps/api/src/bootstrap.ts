import { ValidationPipe } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter';
import { requestIdMiddleware } from './common/request-context';
import { registerOpenApiRoute } from './openapi';

const MB = 1024 * 1024;

export function maxFileSizeBytesFromEnv(): number {
  const mb = Number(process.env.FILE_MAX_SIZE_MB ?? 10);
  const safe = Number.isFinite(mb) && mb > 0 ? mb : 10;
  return Math.floor(safe * MB);
}

/** 网关总请求体限额（C6/C7：默认 20MB，env 可覆盖）。 */
export function gatewayMaxBodyBytesFromEnv(): number {
  const mb = Number(process.env.GATEWAY_MAX_BODY_MB ?? 20);
  const safe = Number.isFinite(mb) && mb > 0 ? mb : 20;
  return Math.floor(safe * MB);
}

/** 构造带全局 bodyLimit（C6/C7 默认 20MB）的 Fastify adapter；main 与集成测试共用。 */
export function createFastifyAdapter(): FastifyAdapter {
  return new FastifyAdapter({ bodyLimit: gatewayMaxBodyBytesFromEnv() });
}

/** 应用装配（main 与集成测试共用）：requestId、RFC7807 过滤、multipart Buffer 解析。 */
export function configureApp(app: NestFastifyApplication): void {
  const fastify = app.getHttpAdapter().getInstance();
  const gatewayBodyLimit = gatewayMaxBodyBytesFromEnv();
  fastify.addHook('onRequest', requestIdMiddleware);

  // multipart 原样交给控制器（自解析）；多留 1MB 余量让单文件超限进入 413 file_too_large 业务校验，
  // 同时不超过网关总限额。JSON 等其它类型走 FastifyAdapter 的全局 bodyLimit（见 createFastifyAdapter）。
  fastify.addContentTypeParser(
    'multipart/form-data',
    { parseAs: 'buffer', bodyLimit: Math.min(maxFileSizeBytesFromEnv() + MB, gatewayBodyLimit) },
    (_req, body, done) => done(null, body),
  );

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  registerOpenApiRoute(app);
}
