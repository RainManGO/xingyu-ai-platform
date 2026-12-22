import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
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

  @Get(':id/messages')
  listMessages(
    @Req() req: FastifyRequest,
    @Param('id') id: string,
    @Query() query: { limit?: unknown; cursor?: unknown },
  ) {
    return this.service.listMessages(authOf(req), id, query ?? {});
  }

  @Post(':id/messages')
  addMessage(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.addMessage(authOf(req), id, body);
  }

  @Get(':id/spec')
  getSpec(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.service.getSpec(authOf(req), id);
  }

  @Patch(':id/spec')
  patchSpec(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.patchSpec(authOf(req), id, body);
  }

  @Post(':id/spec/confirm')
  @HttpCode(200)
  confirmSpec(
    @Req() req: FastifyRequest,
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
  ) {
    return this.service.confirmSpec(authOf(req), id, idempotencyKey, body);
  }
}
