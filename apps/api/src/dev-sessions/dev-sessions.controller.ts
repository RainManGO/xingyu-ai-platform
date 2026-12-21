import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { authOf } from '../common/auth/auth.guard';
import { DevSessionsService } from './dev-sessions.service';

@Controller('api/v1/dev/sessions')
export class DevSessionsController {
  constructor(@Inject(DevSessionsService) private readonly service: DevSessionsService) {}

  @Get()
  list(@Req() req: FastifyRequest, @Query() query: { limit?: unknown; cursor?: unknown }) {
    return this.service.list(authOf(req), query ?? {});
  }

  @Post()
  create(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.service.create(authOf(req), body);
  }

  @Get(':id')
  get(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.service.get(authOf(req), id);
  }

  @Post(':id/messages')
  addMessage(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.addMessage(authOf(req), id, body);
  }
}
