import { Controller, Get, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Pool } from 'pg';
import { Public } from './common/auth/public.decorator';

/** Liveness（/healthz）与 Readiness（/readyz：DB 可达；C6 §1 / 架构 §5.5）。 */
@Public()
@Controller()
export class HealthController {
  private pool?: Pool;

  @Get('healthz')
  healthz(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('readyz')
  async readyz(@Res() reply: FastifyReply): Promise<void> {
    const url = process.env.DATABASE_URL;
    if (!url) {
      void reply.code(503).send({ status: 'not_ready', checks: { db: 'not_configured' } });
      return;
    }
    try {
      this.pool ??= new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 2000 });
      await this.pool.query('SELECT 1');
      void reply.code(200).send({ status: 'ready', checks: { db: 'ok' } });
    } catch {
      void reply.code(503).send({ status: 'not_ready', checks: { db: 'down' } });
    }
  }
}
