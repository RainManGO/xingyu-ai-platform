import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { UnauthorizedError, verifyGatewayHeaders, type UserContext } from '@xingyu/app-sdk';
import { appKey } from './common/app-path';

export type ContextRequest = FastifyRequest & { userContext?: UserContext };

/** C2：/app/<key>/api/* 必须携带有效网关签名头，否则 401 unauthorized。 */
@Injectable()
export class GatewayGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<ContextRequest>();
    const params = req.params as { key?: string } | undefined;
    if (params?.key !== appKey()) {
      throw new UnauthorizedException({ ok: false, code: 'unauthorized', message: 'unauthorized' });
    }
    try {
      req.userContext = verifyGatewayHeaders(req.headers, process.env.GATEWAY_HMAC_SECRET ?? '');
      return true;
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        // 非验签异常也按 401 处理，避免向外部泄露内部细节。
      }
      throw new UnauthorizedException({ ok: false, code: 'unauthorized', message: 'unauthorized' });
    }
  }
}
