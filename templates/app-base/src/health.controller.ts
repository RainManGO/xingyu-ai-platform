import { Controller, Get } from '@nestjs/common';
import { healthHandler } from '@xingyu/app-sdk';

@Controller()
export class HealthController {
  /** 探活：不验签（C2：应用拒绝除 /healthz 外无有效签名头的请求）。 */
  @Get('healthz')
  health(): { status: 'ok' } {
    return healthHandler();
  }
}
