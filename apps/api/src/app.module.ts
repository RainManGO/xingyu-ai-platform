import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { HealthController } from './health.controller';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        // C6 §2：沿用网关签发的 requestId，贯穿日志与 RFC7807（C7 §1）。
        genReqId: (req) => {
          const fromGateway = req.headers['x-xingyu-request-id'] ?? req.headers['x-request-id'];
          return typeof fromGateway === 'string' ? fromGateway : `req-${randomUUID()}`;
        },
        // 不记录 Cookie / Authorization（C6 §2 平台凭据不落日志）。
        redact: ['req.headers.cookie', 'req.headers.authorization'],
      },
    }),
  ],
  controllers: [HealthController],
})
export class AppModule {}
