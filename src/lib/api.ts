import { z } from 'zod';
import type { ExtractResponse } from '../types';

export const CLIENT_TIMEOUT_MS = 30_000;

const extractResponseSchema = z.object({
  projectType: z.enum(['website', 'app', 'logo', 'generic']),
  items: z.array(z.object({
    id: z.string(),
    category: z.enum(['deliverable', 'feature', 'constraint', 'date', 'responsibility']),
    field: z.string(),
    text: z.string(),
    quote: z.string(),
    unclear: z.boolean(),
  })),
});

export class ExtractApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ExtractApiError';
  }
}

export function formatWaitDuration(seconds: number): string {
  const safeSeconds = Math.max(1, Math.ceil(seconds));
  if (safeSeconds < 60) {
    return `${safeSeconds} ${safeSeconds === 1 ? 'second' : 'seconds'}`;
  }
  if (safeSeconds < 3600) {
    const minutes = Math.ceil(safeSeconds / 60);
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  }
  const hours = Math.ceil(safeSeconds / 3600);
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

export function parseRetryAfter(header: string | null | undefined, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : undefined;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const diffSeconds = Math.ceil((dateMs - now) / 1000);
    return diffSeconds > 0 ? diffSeconds : 1;
  }
  return undefined;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return 'name' in error && error.name === 'AbortError';
}

export function createAbortError(message = 'Request cancelled.'): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(message, 'AbortError');
  }
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

export async function extract(
  maskedText: string,
  signal?: AbortSignal,
  timeoutMs = CLIENT_TIMEOUT_MS,
): Promise<ExtractResponse> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort(signal?.reason ?? createAbortError());
  signal?.addEventListener('abort', onAbort, { once: true });

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('Client extraction timeout'));
  }, timeoutMs);

  try {
    const response = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ maskedText }),
      signal: controller.signal,
    });

    if (signal?.aborted) {
      throw createAbortError();
    }

    const payload: unknown = await response.json().catch(() => null);

    if (signal?.aborted) {
      throw createAbortError();
    }

    if (!response.ok) {
      const code = getErrorCode(payload) ?? 'REQUEST_FAILED';
      const retryAfterSeconds = response.status === 429
        ? parseRetryAfter(response.headers?.get?.('Retry-After'))
        : undefined;
      const message =
        code === 'EMPTY_INPUT'
          ? 'Paste a request before analyzing it.'
          : code === 'MODEL_UNAVAILABLE' || response.status === 502 || response.status === 503
          ? 'The AI is busy right now. Please try again in a minute.'
          : response.status === 429
            ? retryAfterSeconds
              ? `Rate limit reached. Please wait ${formatWaitDuration(retryAfterSeconds)} before trying again.`
              : 'Rate limit reached. Please wait a moment before trying again.'
            : `Extraction request failed (${code}).`;
      throw new ExtractApiError(message, code, response.status, retryAfterSeconds);
    }

    const parsed = extractResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ExtractApiError('Extraction returned an invalid response.', 'INVALID_RESPONSE', response.status);
    }
    return parsed.data;
  } catch (error) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (timedOut) {
      throw new ExtractApiError('Extraction timed out after 30 seconds.', 'TIMEOUT', 408);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
  }
}

function getErrorCode(payload: unknown): string | null {
  if (
    payload &&
    typeof payload === 'object' &&
    'error' in payload &&
    payload.error &&
    typeof payload.error === 'object' &&
    'code' in payload.error &&
    typeof payload.error.code === 'string'
  ) {
    return payload.error.code;
  }
  return null;
}
