import { Controller, Get, Param, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { appKey } from './common/app-path';

const WEB_DIR = resolve(__dirname, 'web');

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function resolveStatic(rel: string): string | null {
  const cleaned = normalize(rel);
  if (
    cleaned.length === 0 ||
    cleaned === '.' ||
    cleaned.startsWith('..') ||
    cleaned.startsWith(sep) ||
    /^[a-zA-Z]:/.test(cleaned)
  ) {
    return null;
  }
  const full = resolve(WEB_DIR, cleaned);
  if (full !== WEB_DIR && !full.startsWith(`${WEB_DIR}${sep}`)) return null;
  return full;
}

/** 静态前端：/app/:key/* → dist/web，SPA 路由回退 index.html。 */
@Controller('app/:key')
export class WebController {
  @Get()
  async index(@Param('key') key: string, @Res() reply: FastifyReply): Promise<void> {
    await this.serve(key, '', reply);
  }

  @Get('*')
  async asset(
    @Param('key') key: string,
    @Param('*') wildcard: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    await this.serve(key, wildcard ?? '', reply);
  }

  private async serve(key: string, wildcard: string, reply: FastifyReply): Promise<void> {
    if (key !== appKey()) {
      reply.code(404).send({ ok: false, code: 'not_found' });
      return;
    }
    const rel = wildcard.replace(/^\/+/, '');
    if (rel === 'api' || rel.startsWith('api/') || rel === 'internal' || rel.startsWith('internal/')) {
      reply.code(404).send({ ok: false, code: 'not_found' });
      return;
    }
    const candidate = rel ? resolveStatic(rel) : null;
    if (candidate) {
      try {
        const data = await readFile(candidate);
        reply.type(CONTENT_TYPES[extname(candidate).toLowerCase()] ?? 'application/octet-stream').send(data);
        return;
      } catch {
        // 文件不存在 → 走 SPA 回退。
      }
    }
    try {
      const html = await readFile(join(WEB_DIR, 'index.html'));
      reply.type('text/html; charset=utf-8').send(html);
    } catch {
      reply.code(404).send({ ok: false, code: 'not_found' });
    }
  }
}
