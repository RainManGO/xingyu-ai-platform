import { z } from 'zod';
import { extractJsonObject, llmAuthHeaders, normalizeBaseUrl, type LlmConfig } from '../../portal/llm';
import {
  buildF17Messages,
  F17_PROMPT_VERSION,
  type F17PromptContext,
} from './prompts/f17-spec-chat';

export const F17_LLM_TIMEOUT_CAP_MS = 60000;
export const F17_MAX_SPEC_BYTES = 64 * 1024;
export const F17_RECENT_MESSAGE_LIMIT = 20;

const missingItemSchema = z.string().trim().min(1).max(200);

export function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function serializedByteLength(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

export const draftSpecSchema = z.unknown().superRefine((value, ctx) => {
  if (!isPlainJsonObject(value)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'spec 须为 JSON 对象' });
    return;
  }
  if (serializedByteLength(value) > F17_MAX_SPEC_BYTES) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'spec 序列化后不得超过 64KB' });
  }
});

export const f17LlmOutputSchema = z
  .object({
    reply: z.string().trim().min(1).max(4000),
    spec: z.union([draftSpecSchema, z.null()]),
    missingItems: z.array(missingItemSchema).max(20),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.spec === null && value.missingItems.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['missingItems'],
        message: 'spec 为 null 时 missingItems 必须为 []',
      });
    }
  });

export interface F17LlmOutput {
  reply: string;
  spec: Record<string, unknown> | null;
  missingItems: string[];
}

function isAbortError(err: unknown): boolean {
  return err !== null && typeof err === 'object' && (err as { name?: unknown }).name === 'AbortError';
}

type AttemptResult = { ok: true; value: F17LlmOutput } | { ok: false; retryable: boolean };

async function attemptF17Chat(
  config: LlmConfig,
  ctx: F17PromptContext,
  fetchImpl: typeof fetch,
): Promise<AttemptResult> {
  const controller = new AbortController();
  const timeoutMs = Math.min(config.timeoutMs, F17_LLM_TIMEOUT_CAP_MS);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetchImpl(`${normalizeBaseUrl(config.baseUrl)}/chat/completions`, {
        method: 'POST',
        headers: llmAuthHeaders(config.apiKey),
        body: JSON.stringify({
          model: config.model,
          temperature: 0,
          messages: buildF17Messages(ctx),
        }),
        signal: controller.signal,
      });
    } catch {
      return { ok: false, retryable: true };
    }
    if (!response.ok) {
      return { ok: false, retryable: response.status >= 500 };
    }
    let payload: { choices?: Array<{ message?: { content?: unknown } }> };
    try {
      payload = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
    } catch (err) {
      return { ok: false, retryable: isAbortError(err) };
    }
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) return { ok: false, retryable: false };
    let raw: unknown;
    try {
      raw = extractJsonObject(content);
    } catch {
      return { ok: false, retryable: false };
    }
    const parsed = f17LlmOutputSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, retryable: false };
    return {
      ok: true,
      value: {
        reply: parsed.data.reply,
        spec: parsed.data.spec as Record<string, unknown> | null,
        missingItems: parsed.data.missingItems,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

/** F17 同步 LLM 调用：超时 min(timeoutMs, 60s)；仅网络/超时/5xx 重试 1 次；结构化失败不重试。 */
export async function callF17Chat(
  config: LlmConfig,
  ctx: F17PromptContext,
  fetchImpl: typeof fetch,
): Promise<F17LlmOutput & { promptVersion: string }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await attemptF17Chat(config, ctx, fetchImpl);
    if (result.ok) return { ...result.value, promptVersion: F17_PROMPT_VERSION };
    if (result.retryable && attempt === 0) continue;
    throw new Error('model_unavailable');
  }
  throw new Error('model_unavailable');
}
