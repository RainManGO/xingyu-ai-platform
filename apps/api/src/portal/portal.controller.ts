import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { authOf } from '../common/auth/auth.guard';
import { ApiError } from '../common/errors/api-error';
import { requestIdOf } from '../common/request-context';
import type { AuthContext } from '../auth/auth.service';
import { ActionsService } from './actions.service';
import { PortalService } from './portal.service';
import { SlidingWindowRateLimiter, rateLimitFromEnv } from './rate-limit';

@Controller('api/v1/portal')
export class PortalController {
  private readonly routeLimiter = new SlidingWindowRateLimiter(() => rateLimitFromEnv('PORTAL_RATE_LIMIT_PER_MIN', 20));
  private readonly actionLimiter = new SlidingWindowRateLimiter(() =>
    rateLimitFromEnv('PORTAL_ACTION_RATE_LIMIT_PER_MIN', 30),
  );

  constructor(
    @Inject(PortalService) private readonly portal: PortalService,
    @Inject(ActionsService) private readonly actions: ActionsService,
  ) {}

  private assertRate(limiter: SlidingWindowRateLimiter, auth: AuthContext): void {
    if (!limiter.allow(`${auth.tenantId}:${auth.userId}`)) {
      throw new ApiError('rate_limited', '操作过于频繁，请稍后再试');
    }
  }

  @Post('route')
  @HttpCode(200)
  route(@Req() req: FastifyRequest, @Body() body: unknown) {
    const auth = authOf(req);
    this.assertRate(this.routeLimiter, auth);
    return this.portal.route(auth, body);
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
    const auth = authOf(req);
    this.assertRate(this.actionLimiter, auth);
    const result = await this.actions.execute(auth, idempotencyKey, body, requestIdOf(req));
    reply.code(result.status);
    return result.body;
  }

  @Post('actions/confirmations/:id/cancel')
  @HttpCode(200)
  cancel(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.actions.cancel(authOf(req), id);
  }
}
