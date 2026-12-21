import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../common/errors/api-error';
import { Public } from '../common/auth/public.decorator';
import { authOf } from '../common/auth/auth.guard';
import { clearAuthCookies, csrfCookie, sessionCookie } from '../common/auth/cookies';
import { AuthService } from './auth.service';

const loginSchema = z.object({
  username: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(200),
});

@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Record<string, unknown>> {
    const input = loginSchema.parse(body ?? {});
    const result = await this.auth.login(input.username, input.password, req.ip ?? 'unknown');
    reply.header('Set-Cookie', [
      sessionCookie(result.token, result.ttlSeconds),
      csrfCookie(result.csrfToken, result.ttlSeconds),
    ]);
    return { ...result.me, csrfToken: result.csrfToken, expiresAt: result.expiresAt.toISOString() };
  }

  @Post('logout')
  async logout(@Req() req: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const auth = authOf(req);
    await this.auth.logout(auth);
    reply.header('Set-Cookie', clearAuthCookies()).code(204).send();
  }

  @Get('csrf')
  csrf(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): { csrfToken: string } {
    const auth = authOf(req);
    const remaining = Math.max(0, Math.floor((auth.expiresAt.getTime() - Date.now()) / 1000));
    reply.header('Set-Cookie', [csrfCookie(auth.csrfToken, remaining)]);
    return { csrfToken: auth.csrfToken };
  }
}

@Controller('api/v1')
export class MeController {
  @Get('me')
  me(@Req() req: FastifyRequest): {
    userId: string;
    id: string;
    email: string | null;
    username: string | null;
    displayName: string | null;
    tenantId: string;
    roles: string[];
    permissions: string[];
  } {
    const auth = authOf(req);
    if (!auth.userId) throw new ApiError('unauthorized');
    return {
      userId: auth.userId,
      id: auth.userId,
      email: auth.email,
      username: auth.email,
      displayName: auth.displayName,
      tenantId: auth.tenantId,
      roles: auth.roles,
      permissions: auth.permissions,
    };
  }
}
