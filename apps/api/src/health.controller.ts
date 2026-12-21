import { Controller, Get } from '@nestjs/common';

/** Liveness 探针（C6 §1 /healthz）。 */
@Controller()
export class HealthController {
  @Get('healthz')
  healthz(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
