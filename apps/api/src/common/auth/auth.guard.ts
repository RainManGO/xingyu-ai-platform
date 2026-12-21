import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { ApiError } from '../errors/api-error';
import { AuthService, type AuthContext } from '../../auth/auth.service';
import { CSRF_HEADER, SESSION_COOKIE, parseCookieHeader, safeEqual } from './cookies';
import { IS_PUBLIC_KEY } from './public.decorator';

export type AuthedRequest = FastifyRequest & { auth?: AuthContext };

export function authOf(req: unknown): AuthContext {
  const auth = (req as AuthedRequest).auth;
  if (!auth) throw new ApiError('unauthorized');
  return auth;
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** 全局守卫：Cookie 会话认证 + 写方法 CSRF 校验（C6/C7）。 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthService) private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const cookies = parseCookieHeader(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE];
    if (!rawToken) throw new ApiError('unauthorized');

    const auth = await this.authService.loadSession(rawToken);
    if (!auth) throw new ApiError('unauthorized');
    req.auth = auth;

    const method = req.method.toUpperCase();
    if (WRITE_METHODS.has(method)) {
      const header = req.headers[CSRF_HEADER];
      const supplied = Array.isArray(header) ? header[0] : header;
      if (!supplied || !safeEqual(supplied, auth.csrfToken)) {
        throw new ApiError('csrf_failed');
      }
    }
    return true;
  }
}
