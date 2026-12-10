import { z } from 'zod';
import type { ExtractResponse } from '../types';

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
  ) {
    super(message);
    this.name = 'ExtractApiError';
  }
}

export async function extract(maskedText: string): Promise<ExtractResponse> {
  const response = await fetch('/api/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ maskedText }),
  });
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const code = getErrorCode(payload) ?? 'REQUEST_FAILED';
    throw new ExtractApiError(`Extraction request failed (${code}).`, code, response.status);
  }

  const parsed = extractResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ExtractApiError('Extraction returned an invalid response.', 'INVALID_RESPONSE', response.status);
  }
  return parsed.data;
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
