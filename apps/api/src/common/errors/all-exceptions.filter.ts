import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodError, type ZodIssue } from 'zod';
import { ERROR_CODES, type ErrorCode, type FieldErrorCode, type ProblemDocument } from './codes';
import { ApiError } from './api-error';
import { requestIdOf } from '../request-context';

const logger = new Logger('ExceptionFilter');

/** 将 ValidationPipe/class-validator 的错误映射为 errors[]（C7 §1 字段级 code）。 */
function fieldErrorsFromValidation(response: unknown): ProblemDocument['errors'] {
  const messages = Array.isArray(response)
    ? response
    : response && typeof response === 'object' && 'message' in response
      ? (response as { message: unknown }).message
      : [];
  if (!Array.isArray(messages)) return undefined;
  return messages
    .filter((m): m is string => typeof m === 'string')
    .map((message) => ({
      field: message.split(' ')[0] ?? '',
      code: 'invalid' as FieldErrorCode,
      message,
    }));
}

/** Zod issue → C7 §1 字段级错误码（数字区间 gte/lte；字符串长度 min_length/max_length）。 */
export function fieldErrorCodeForZod(issue: ZodIssue): FieldErrorCode {
  switch (issue.code) {
    case 'invalid_type':
      return issue.received === 'undefined' ? 'required' : 'invalid_type';
    case 'too_small':
      return ['number', 'bigint', 'date'].includes(issue.type) ? 'gte' : 'min_length';
    case 'too_big':
      return ['number', 'bigint', 'date'].includes(issue.type) ? 'lte' : 'max_length';
    case 'invalid_string':
      return 'format';
    case 'invalid_enum_value':
      return 'enum';
    default:
      return 'invalid';
  }
}

export function zodErrorsToProblemErrors(issues: readonly ZodIssue[]): NonNullable<ProblemDocument['errors']> {
  return issues.map((issue) => ({
    field: issue.path.join('.') || '(root)',
    code: fieldErrorCodeForZod(issue),
    message: issue.message,
  }));
}

/** Fastify bodyLimit / ContentTypeParser 超限错误（非 HttpException）识别。 */
export function isPayloadTooLarge(exception: unknown): boolean {
  if (exception === null || typeof exception !== 'object') return false;
  const err = exception as { statusCode?: unknown; status?: unknown; code?: unknown };
  return (
    err.statusCode === 413 ||
    err.status === 413 ||
    err.code === 'FST_ERR_CTP_BODY_TOO_LARGE'
  );
}

/** 全局异常过滤器（C7 §1）：描述见 catch。 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<FastifyRequest>();
    const reply = ctx.getResponse<FastifyReply>();
    const requestId = requestIdOf(req);

    let status: number;
    let code: ErrorCode;
    let detail: string;
    let errors: ProblemDocument['errors'];

    if (exception instanceof ApiError) {
      ({ status, code, detail, errors } = {
        status: exception.status,
        code: exception.code,
        detail: exception.detail,
        errors: exception.errors,
      });
    } else if (exception instanceof ZodError) {
      status = ERROR_CODES.validation_failed.status;
      code = 'validation_failed';
      detail = ERROR_CODES.validation_failed.title;
      errors = zodErrorsToProblemErrors(exception.issues);
    } else if (isPayloadTooLarge(exception)) {
      status = ERROR_CODES.file_too_large.status;
      code = 'file_too_large';
      detail = ERROR_CODES.file_too_large.title;
    } else if (exception instanceof HttpException) {
      const rawStatus = exception.getStatus();
      // C7：入参校验失败统一 422 validation_failed（HttpException 400 / 422 同口径）。
      if (rawStatus === 400 || rawStatus === 422) {
        status = ERROR_CODES.validation_failed.status;
        code = 'validation_failed';
        detail = ERROR_CODES.validation_failed.title;
        errors = fieldErrorsFromValidation(exception.getResponse());
      } else if (rawStatus === 503) {
        const response = exception.getResponse();
        const isModel =
          response !== null &&
          typeof response === 'object' &&
          (response as { code?: unknown }).code === 'model_unavailable';
        code = isModel ? 'model_unavailable' : 'app_unavailable';
        status = ERROR_CODES[code].status;
        detail = ERROR_CODES[code].title;
      } else {
        status = rawStatus;
        code = this.codeForStatus(rawStatus);
        detail = ERROR_CODES[code].title;
      }
    } else {
      logger.error({ requestId, err: exception }, 'Unhandled exception');
      status = ERROR_CODES.internal_error.status;
      code = 'internal_error';
      detail = ERROR_CODES.internal_error.title;
    }

    const body: ProblemDocument = {
      type: 'about:blank',
      title: ERROR_CODES[code].title,
      status,
      detail,
      code,
      requestId,
      ...(errors ? { errors } : {}),
    };
    void reply.header('X-Request-Id', requestId).code(status).type('application/problem+json').send(body);
  }

  private codeForStatus(status: number): ErrorCode {
    const byStatus: Partial<Record<number, ErrorCode>> = {
      401: 'unauthorized',
      403: 'forbidden',
      404: 'not_found',
      410: 'not_found',
      409: 'conflict',
      413: 'file_too_large',
      429: 'rate_limited',
      500: 'internal_error',
    };
    return byStatus[status] ?? 'internal_error';
  }
}

export { requestIdOf };
