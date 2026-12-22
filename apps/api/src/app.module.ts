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
import { ModelConfigsController } from './model-configs/model-configs.controller';
import { ModelConfigService } from './model-configs/model-configs.service';
import { ModelConfigResolver } from './model-configs/model-config.resolver';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { AppDeploymentsController, AppsController } from './admin/apps.controller';
import {
  ACTION_TARGET_RESOLVER,
  ACTION_TOOL_EXECUTOR,
  ActionsService,
  HttpActionToolExecutor,
  defaultActionTargetResolver,
} from './portal/actions.service';
import { PortalController } from './portal/portal.controller';
import { PortalService } from './portal/portal.service';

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
    PortalController,
    AdminController,
    AppsController,
    AppDeploymentsController,
    ModelConfigsController,
  ],
  providers: [
    DatabaseService,
    ModelConfigResolver,
    ModelConfigService,
    AuthService,
    DevSessionsService,
    FilesService,
    ActionsService,
    PortalService,
    AdminService,
    { provide: FILE_STORAGE, useFactory: () => new LocalDiskStorage() },
    { provide: ACTION_TOOL_EXECUTOR, useFactory: () => new HttpActionToolExecutor() },
    { provide: ACTION_TARGET_RESOLVER, useValue: defaultActionTargetResolver },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
