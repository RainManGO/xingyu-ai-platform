import { Controller, Get, Inject, Param, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { authOf } from '../common/auth/auth.guard';
import { AdminService } from './admin.service';

@Controller('api/v1/apps')
export class AppsController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get()
  list(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listApps(authOf(req), query);
  }

  @Get(':key')
  get(@Req() req: FastifyRequest, @Param('key') key: string) {
    return this.admin.getApp(authOf(req), key);
  }

  @Get(':key/deployments')
  deployments(
    @Req() req: FastifyRequest,
    @Param('key') key: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.admin.listDeployments(authOf(req), key, query);
  }

  // 兼容别名（R-8 冻结契约 §7.11 路径为 GET /api/v1/app-deployments/:id）
  @Get(':key/deployments/:id/logs')
  logs(@Req() req: FastifyRequest, @Param('key') key: string, @Param('id') id: string) {
    return this.admin.getDeploymentLogs(authOf(req), key, id);
  }
}


@Controller('api/v1/app-deployments')
export class AppDeploymentsController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  /** 冻结契约 §7.11：部署详情含日志；租户内按 app.deploy 权限，不存在/跨租户 404 not_found。 */
  @Get(':id')
  get(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.admin.getDeploymentLogsById(authOf(req), id);
  }
}
