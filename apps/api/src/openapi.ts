import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AuthService } from './auth/auth.service';
import { SESSION_COOKIE, parseCookieHeader } from './common/auth/cookies';
import { ERROR_CODES, type ErrorCode, type ProblemDocument } from './common/errors/codes';
import { requestIdOf } from './common/request-context';

type OpenApiDoc = Record<string, unknown> & {
  components?: { schemas?: Record<string, unknown> };
};

/** 构造 OpenAPI 文档并补齐 RFC7807 Problem schema（packages/api-types 依赖）。 */
export function buildOpenApiDocument(app: NestFastifyApplication): OpenApiDoc {
  const config = new DocumentBuilder()
    .setTitle('星宇 AI 开发平台 API')
    .setDescription('P1 API（C7 §3）；生产环境需平台管理员会话方可读取。')
    .setVersion('1.0')
    .addCookieAuth('xingyu_session')
    .build();
  const document = SwaggerModule.createDocument(app, config) as unknown as OpenApiDoc;
  if (!document.components) document.components = {};
  if (!document.components.schemas) document.components.schemas = {};
  if (!document.components.schemas.Problem) {
    document.components.schemas.Problem = {
      type: 'object',
      required: ['type', 'title', 'status', 'detail', 'code', 'requestId'],
      properties: {
        type: { type: 'string' },
        title: { type: 'string' },
        status: { type: 'integer' },
        detail: { type: 'string' },
        code: { type: 'string' },
        requestId: { type: 'string' },
        errors: {
          type: 'array',
          items: {
            type: 'object',
            required: ['field', 'code', 'message'],
            properties: {
              field: { type: 'string' },
              code: { type: 'string' },
              message: { type: 'string' },
            },
          },
        },
      },
    };
  }
  return document;
}

type ReplyLike = {
  code: (status: number) => ReplyLike;
  type: (contentType: string) => ReplyLike;
  send: (body: unknown) => unknown;
};

type ReqLike = { headers: Record<string, string | string[] | undefined> };

function sendProblem(reply: ReplyLike, req: object, code: ErrorCode): void {
  const meta = ERROR_CODES[code];
  const body: ProblemDocument = {
    type: 'about:blank',
    title: meta.title,
    status: meta.status,
    detail: meta.title,
    code,
    requestId: requestIdOf(req),
  };
  void reply.code(meta.status).type('application/problem+json').send(body);
}

/**
 * /api/openapi.json 共享注册（main 与集成测试共用）：
 * - 非 production：公开 200；
 * - production：必须有平台管理员会话（roles 含 platform_admin 或任一 platform.* 权限），
 *   缺失/无效会话 401 unauthorized，非管理员 403 forbidden；OPENAPI_ENABLED 不再绕过。
 * 文档懒生成，避免在 app.init 前触发 Swagger 元数据扫描。
 */
export function registerOpenApiRoute(app: NestFastifyApplication): void {
  let cached: OpenApiDoc | null = null;
  const fastify = app.getHttpAdapter().getInstance();
  fastify.get('/api/openapi.json', async (req, reply) => {
    if (process.env.NODE_ENV === 'production') {
      const headers = (req as unknown as ReqLike).headers;
      const cookies = parseCookieHeader(typeof headers.cookie === 'string' ? headers.cookie : undefined);
      const rawToken = cookies[SESSION_COOKIE];
      const authService = app.get(AuthService, { strict: false });
      const auth = rawToken ? await authService.loadSession(rawToken) : null;
      if (!auth) {
        sendProblem(reply as unknown as ReplyLike, req as unknown as object, 'unauthorized');
        return;
      }
      const isAdmin =
        auth.roles.includes('platform_admin') || auth.permissions.some((p) => p.startsWith('platform.'));
      if (!isAdmin) {
        sendProblem(reply as unknown as ReplyLike, req as unknown as object, 'forbidden');
        return;
      }
    }
    cached ??= buildOpenApiDocument(app);
    void reply.type('application/json').send(cached);
  });
}
