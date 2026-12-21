import { HttpException } from '@nestjs/common';
import { ERROR_CODES, type ErrorCode, type ProblemErrors } from './codes';

/** 业务异常：code 决定 HTTP 状态与中文 title（单一来源）。 */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly detail: string;
  readonly errors?: ProblemErrors[];

  constructor(code: ErrorCode, detail?: string, errors?: ProblemErrors[]) {
    super(ERROR_CODES[code].title);
    this.code = code;
    this.status = ERROR_CODES[code].status;
    this.detail = detail ?? ERROR_CODES[code].title;
    this.errors = errors;
  }
}

export const fail = (code: ErrorCode, detail?: string, errors?: ProblemErrors[]): never => {
  throw new ApiError(code, detail, errors);
};

/**
 * 503 语义区分（C7 §2）：模型不可用专用异常（HTTP 503，响应体 code='model_unavailable'）。
 * 其它 HttpException 503 一律映射 app_unavailable。
 */
export class ModelUnavailableHttpException extends HttpException {
  constructor(detail?: string) {
    super({ code: 'model_unavailable', message: detail ?? ERROR_CODES.model_unavailable.title }, 503);
  }
}
