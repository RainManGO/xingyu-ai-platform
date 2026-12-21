import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { authOf } from '../common/auth/auth.guard';
import { AdminService } from './admin.service';

@Controller('api/v1/admin')
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get('users')
  users(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listUsers(authOf(req), query);
  }

  @Get('roles')
  roles(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listRoles(authOf(req), query);
  }

  @Get('permissions')
  permissions(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listPermissions(authOf(req), query);
  }

  @Get('capabilities')
  capabilities(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listCapabilities(authOf(req), query);
  }

  @Get('audit/events')
  auditEvents(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listAuditEvents(authOf(req), query);
  }

  @Get('dev/sessions')
  devSessions(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listDevSessions(authOf(req), query);
  }

  @Get('todos')
  todos(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listTodos(authOf(req), query);
  }

  @Get('files')
  files(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.admin.listFiles(authOf(req), query);
  }
}
