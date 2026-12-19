import { afterEach, describe, expect, it, vi } from 'vitest';
import { extract } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('extract API client', () => {
  it('shows the existing empty-input message when the API returns EMPTY_INPUT', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      headers: { get: () => null },
      json: async () => ({ error: { code: 'EMPTY_INPUT' } }),
    }));

    await expect(extract('😀')).rejects.toMatchObject({
      code: 'EMPTY_INPUT',
      message: 'Paste a request before analyzing it.',
    });
  });
});
