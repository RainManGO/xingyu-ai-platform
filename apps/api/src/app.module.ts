import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { AuthController, MeController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { AuthGuard } from './common/auth/auth.guard';
import { DatabaseService } from './database/database.service';
import { DevSessionsController } from './dev-sessions/dev-sessions.controller';
import { DevSessionsService } from './dev-sessions/dev-sessions.service';
import { FilesController } from './files/files.controller';
import { FilesService } from './files/files.service';
import { FILE_STORAGE, LocalDiskStorage } from './files/storage';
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
  controllers: [
    HealthController,
    AuthController,
    MeController,
    DevSessionsController,
    FilesController,
  ],
  providers: [
    DatabaseService,
    AuthService,
    DevSessionsService,
    FilesService,
    { provide: FILE_STORAGE, useFactory: () => new LocalDiskStorage() },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
