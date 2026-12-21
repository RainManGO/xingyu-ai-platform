import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { authOf } from '../common/auth/auth.guard';
import { requestIdOf } from '../common/request-context';
import { ActionsService } from './actions.service';
import { PortalService } from './portal.service';

@Controller('api/v1/portal')
export class PortalController {
  constructor(
    @Inject(PortalService) private readonly portal: PortalService,
    @Inject(ActionsService) private readonly actions: ActionsService,
  ) {}

  @Post('route')
  @HttpCode(200)
  route(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.portal.route(authOf(req), body);
  }

  @Get('menu')
  menu(@Req() req: FastifyRequest) {
    return this.portal.getMenu(authOf(req));
  }

  @Post('actions/prepare')
  @HttpCode(200)
  prepare(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.actions.prepare(authOf(req), body);
  }

  @Post('actions/execute')
  @HttpCode(200)
  async execute(
    @Req() req: FastifyRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<unknown> {
    const result = await this.actions.execute(authOf(req), idempotencyKey, body, requestIdOf(req));
    reply.code(result.status);
    return result.body;
  }

  @Post('actions/confirmations/:id/cancel')
  @HttpCode(200)
  cancel(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.actions.cancel(authOf(req), id);
  }
}
