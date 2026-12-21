import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { authOf } from '../common/auth/auth.guard';
import { FilesService } from './files.service';

@Controller('api/v1/files')
export class FilesController {
  constructor(@Inject(FilesService) private readonly service: FilesService) {}

  @Post()
  upload(
    @Req() req: FastifyRequest,
    @Body() body: unknown,
    @Headers('content-type') contentType: string | undefined,
  ) {
    return this.service.upload(authOf(req), body, contentType);
  }

  @Get()
  list(
    @Req() req: FastifyRequest,
    @Query() query: { refType?: unknown; refId?: unknown; includeArchived?: unknown; limit?: unknown; cursor?: unknown },
  ) {
    return this.service.list(authOf(req), query ?? {});
  }

  @Get(':id/download')
  async download(
    @Req() req: FastifyRequest,
    @Param('id') id: string,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const { file, streamPath } = await this.service.download(authOf(req), id);
    reply
      .header('Content-Type', file.mime)
      .header('Content-Length', String(file.size))
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`)
      .header('Cache-Control', 'private, no-store')
      .send(createReadStream(streamPath));
  }

  @Patch(':id')
  rename(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.rename(authOf(req), id, body);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.service.archive(authOf(req), id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() req: FastifyRequest, @Param('id') id: string): Promise<void> {
    await this.service.remove(authOf(req), id);
  }
}
