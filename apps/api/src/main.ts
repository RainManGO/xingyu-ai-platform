import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import {
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp, createFastifyAdapter } from './bootstrap';

const isProduction = process.env.NODE_ENV === 'production';
// 内网开关：显式 OPENAPI_ENABLED=true 时即使在 production 也开放（C7 §3）。
const openapiEnabled = !isProduction || process.env.OPENAPI_ENABLED === 'true';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, createFastifyAdapter());
  configureApp(app);

  if (openapiEnabled) {
    const config = new DocumentBuilder()
      .setTitle('星宇 AI 开发平台 API')
      .setDescription('P1 API（C7 §3）；生产环境默认关闭，需 OPENAPI_ENABLED=true 内网开关。')
      .setVersion('1.0')
      .addCookieAuth('xingyu_session')
      .build();
    // C7 §3 只需 JSON spec（供 openapi-typescript 生成 packages/api-types/openapi.d.ts），
    // 不挂 Swagger UI；显式注册路由避免 jsonDocumentUrl 路径歧义。
    const document = SwaggerModule.createDocument(app, config);
    app
      .getHttpAdapter()
      .getInstance()
      .get('/api/openapi.json', (_req, reply) => {
        void reply.send(document);
      });
  } else {
    // 生产环境关闭：/api/openapi.json 返回 403（不暴露 spec）。
    app
      .getHttpAdapter()
      .getInstance()
      .get('/api/openapi.json', (_req, reply) => {
        void reply.code(403).send({ statusCode: 403, message: 'Forbidden' });
      });
  }

  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
}

void bootstrap();
