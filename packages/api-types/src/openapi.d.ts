/**
 * 占位类型。CI 中运行 `pnpm gen:types` 重新生成本文件，校验 git diff 为空：
 * 后端 OpenAPI `/api/openapi.json` 就绪后以生成结果替换本占位，禁止手改生成文件。
 */

export type paths = Record<string, never>;

export interface components {
  schemas: {
    /** GET /api/v1/me 的响应（C6/C7：含 permissions 供 D-A / D-C 判定）。 */
    MeResponse: {
      id: string;
      username: string;
      displayName?: string;
      permissions: string[];
    };
    /** RFC7807 application/problem+json（C7）。 */
    Problem: {
      type: string;
      title: string;
      status: number;
      detail?: string;
      code: string;
      requestId: string;
      errors?: Array<{ field: string; code: string; message: string }>;
    };
  };
}

export type operations = Record<string, never>;
