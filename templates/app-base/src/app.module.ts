import { Module } from '@nestjs/common';
import { ApiController } from './api.controller';
import { GatewayGuard } from './gateway.guard';
import { HealthController } from './health.controller';
import { WebController } from './web.controller';

@Module({
  controllers: [HealthController, WebController, ApiController],
  providers: [GatewayGuard],
})
export class AppModule {}
