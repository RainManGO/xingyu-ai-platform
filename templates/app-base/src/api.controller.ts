import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { GatewayGuard, type ContextRequest } from './gateway.guard';

/** API 前缀 /app/:key/api/*；业务模块由 generator-core 追加 controller。 */
@Controller('app/:key/api')
@UseGuards(GatewayGuard)
export class ApiController {
  @Get('ping')
  ping(@Param('key') key: string, @Req() req: ContextRequest): {
    ok: true;
    appKey: string;
    requestId: string | null;
    userId: string | null;
    tenantId: string | null;
  } {
    return {
      ok: true,
      appKey: key,
      requestId: req.userContext?.requestId ?? null,
      userId: req.userContext?.userId ?? null,
      tenantId: req.userContext?.tenantId ?? null,
    };
  }
}
