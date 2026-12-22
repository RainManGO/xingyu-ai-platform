import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { authOf } from '../common/auth/auth.guard';
import { ModelConfigService } from './model-configs.service';

@Controller('api/v1/admin/model-configs')
export class ModelConfigsController {
  constructor(@Inject(ModelConfigService) private readonly service: ModelConfigService) {}

  @Get()
  list(@Req() req: FastifyRequest, @Query() query: Record<string, unknown>) {
    return this.service.list(authOf(req), query ?? {});
  }

  @Post()
  create(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.service.create(authOf(req), body);
  }

  @Patch(':id')
  update(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.update(authOf(req), id, body);
  }

  @Delete(':id')
  remove(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.service.remove(authOf(req), id);
  }

  @Post(':id/test')
  @HttpCode(200)
  test(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.testConnection(authOf(req), id, body);
  }
}
