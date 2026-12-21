import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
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

/**
 * 全局异常过滤器（C7 §1）：
 * - ApiError：用单一来源表的 status/title；
 * - ZodError / ValidationPipe(HttpException 400/422)：422 + errors[]（字段路径）；
 * - HttpException：按状态码映射已知 code，未知映射 internal_error；
 * - 未预期异常：500 internal_error，日志留 requestId，响应不露堆栈/SQL。
 */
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
      errors = exception.issues.map((issue) => ({
        field: issue.path.join('.') || '(root)',
        code: (['required', 'invalid_type', 'too_small', 'too_big', 'invalid_string', 'invalid_enum_value'].includes(
          issue.code,
        )
          ? issue.code === 'too_small'
            ? 'min_length'
            : issue.code === 'too_big'
              ? 'max_length'
              : issue.code === 'invalid_string'
                ? 'format'
                : issue.code === 'invalid_enum_value'
                  ? 'enum'
                  : issue.code
          : 'invalid') as FieldErrorCode,
        message: issue.message,
      }));
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = status === 400 || status === 422 ? 'validation_failed' : this.codeForStatus(status);
      detail = ERROR_CODES[code].title;
      if (status === 400 || status === 422) errors = fieldErrorsFromValidation(exception.getResponse());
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
      409: 'conflict',
      413: 'file_too_large',
      429: 'rate_limited',
      500: 'internal_error',
      503: 'app_unavailable',
    };
    return byStatus[status] ?? 'internal_error';
  }
}

export { requestIdOf };
