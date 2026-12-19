import { beforeEach, describe, expect, it, vi } from 'vitest';

const { briefId, service } = vi.hoisted(() => {
  const userId = '00000000-0000-4000-8000-000000000001';
  const briefId = '00000000-0000-4000-8000-000000000002';
  const linkId = '00000000-0000-4000-8000-000000000003';

  const service = {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: userId } }, error: null })),
    },
    from: vi.fn((table: string) => {
      let inserted = false;
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: async () => ({ data: [], error: null }),
        single: async () => ({
          data: inserted ? { id: linkId } : { user_id: userId },
          error: null,
        }),
        insert: () => {
          inserted = table === 'client_links';
          return query;
        },
      };
      return query;
    }),
  };
  return { userId, briefId, linkId, service };
});

vi.mock('./_clientLink.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./_clientLink.js')>();
  return {
    ...actual,
    getServiceClient: () => service,
    newToken: () => 'token',
    hashToken: () => 'hash',
    LINK_TTL_MS: 60_000,
  };
});

import handler from './client-link';

function makeRequest(body: unknown, ip: string) {
  return {
    method: 'POST',
    body,
    headers: {
      authorization: 'Bearer valid',
      'x-forwarded-for': ip,
    },
  };
}

async function callHandler(body: unknown, ip: string) {
  const result: { status?: number; body?: unknown; headers: Record<string, string> } = {
    headers: {},
  };
  const response = {
    setHeader(name: string, value: string) {
      result.headers[name] = value;
    },
    status(code: number) {
      result.status = code;
      return response;
    },
    json(value: unknown) {
      result.body = value;
    },
  };
  await handler(makeRequest(body, ip), response);
  return result;
}

beforeEach(() => {
  service.auth.getUser.mockClear();
  service.from.mockClear();
});

describe('/api/client-link status rate limit', () => {
  it('allows status polling beyond the strict action limit', async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const result = await callHandler({ action: 'status', briefId }, '192.0.2.1');
      expect(result.status).toBe(200);
      expect(result.body).toEqual({ state: null });
    }
  });

  it('keeps the strict limit on link creation', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await callHandler({
        action: 'create',
        briefId,
        questions: [],
      }, '192.0.2.2');
      expect(result.status).toBe(201);
    }

    const limited = await callHandler({
      action: 'create',
      briefId,
      questions: [],
    }, '192.0.2.2');
    expect(limited.status).toBe(429);
  });

  it('keeps the request body size cap for status checks', async () => {
    const result = await callHandler({
      action: 'status',
      briefId,
      extra: 'x'.repeat(21 * 1024),
    }, '192.0.2.3');
    expect(result.status).toBe(413);
  });
});
