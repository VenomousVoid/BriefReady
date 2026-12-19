import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockDb = vi.hoisted(() => ({
  link: null as null | {
    questions: Array<{ id: string; options: Array<{ id: string; label: string }> }>;
    expires_at: string;
    revoked_at: string | null;
    submitted_at: string | null;
  },
  storedAnswers: null as unknown,
  updateFails: false,
}));

vi.mock('./_clientLink.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./_clientLink.js')>();
  return {
    ...actual,
    getServiceClient: () => {
    let operation: 'select' | 'update' = 'select';
    const query = {
      from: () => query,
      select: () => query,
      eq: () => query,
      is: () => query,
      gt: () => query,
      update: (payload: { answers: unknown }) => {
        operation = 'update';
        mockDb.storedAnswers = payload.answers;
        return query;
      },
      single: async () => {
        if (operation === 'select') {
          return { data: mockDb.link, error: mockDb.link ? null : new Error('not found') };
        }
        if (mockDb.updateFails || !mockDb.link) {
          return { data: null, error: new Error('update failed') };
        }
        mockDb.link.submitted_at = new Date().toISOString();
        return { data: { id: 'link-id' }, error: null };
      },
    };
    return { from: () => query };
  },
  hashToken: (token: string) => `hash:${token}`,
  };
});

import handler from './client-answer.js';

function createResponse() {
  const state: { status?: number; body?: unknown; headers: Record<string, string> } = {
    headers: {},
  };
  const response = {
    setHeader(name: string, value: string) {
      state.headers[name] = value;
    },
    status(code: number) {
      state.status = code;
      return response;
    },
    json(body: unknown) {
      state.body = body;
    },
  };
  return { response, state };
}

function request(action: 'get' | 'submit', answers?: unknown[], ip?: string) {
  return {
    method: 'POST',
    headers: ip ? { 'x-forwarded-for': ip } : {},
    body: action === 'get'
      ? { action, token: 'test-token' }
      : { action, token: 'test-token', answers },
  };
}

function expectError(state: { status?: number; body?: unknown }, status: number, code: string) {
  expect(state.status).toBe(status);
  expect(state.body).toEqual({ error: { code } });
}

const questionSnapshot = [{
  id: 'q1',
  options: [
    { id: 'yes', label: 'Yes' },
    { id: 'other', label: 'Other' },
    { id: 'not-sure', label: 'Not sure' },
  ],
}];

function setActiveLink() {
  mockDb.link = {
    questions: questionSnapshot,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    revoked_at: null,
    submitted_at: null,
  };
  mockDb.storedAnswers = null;
  mockDb.updateFails = false;
}

beforeEach(() => {
  setActiveLink();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('client-answer API', () => {
  it('masks phone numbers and emails before storing Other text', async () => {
    const { response, state } = createResponse();
    await handler(request('submit', [{
      questionId: 'q1',
      otherText: 'Call 415-555-0134 or email client@example.com',
    }]), response);

    expect(state.status).toBe(200);
    expect(mockDb.storedAnswers).toEqual([{
      questionId: 'q1',
      otherText: 'Call [[PHONE_?]] or email [[EMAIL_?]]',
    }]);
  });

  it('rejects an option id not present in the stored question snapshot', async () => {
    const { response, state } = createResponse();
    await handler(request('submit', [{ questionId: 'q1', optionId: 'unknown' }]), response);

    expectError(state, 400, 'INVALID_ANSWER');
    expect(mockDb.storedAnswers).toBeNull();
  });

  it('rejects free text when an option answer was also selected', async () => {
    const { response, state } = createResponse();
    await handler(request('submit', [{
      questionId: 'q1',
      optionId: 'yes',
      otherText: 'not an Other answer',
    }]), response);

    expectError(state, 400, 'INVALID_ANSWER');
    expect(mockDb.storedAnswers).toBeNull();
  });

  it('rejects a second submission with ALREADY_ANSWERED', async () => {
    const first = createResponse();
    await handler(request('submit', [{ questionId: 'q1', optionId: 'yes' }]), first.response);
    expect(first.state.status).toBe(200);

    const second = createResponse();
    await handler(request('submit', [{ questionId: 'q1', optionId: 'yes' }]), second.response);
    expectError(second.state, 410, 'ALREADY_ANSWERED');
  });

  it.each(['get', 'submit'] as const)(
    'returns distinct expired and revoked link errors for %s',
    async (action) => {
      mockDb.link!.expires_at = new Date(Date.now() - 60_000).toISOString();
      const expired = createResponse();
      await handler(request(action, []), expired.response);
      expectError(expired.state, 410, 'LINK_EXPIRED');

      setActiveLink();
      mockDb.link!.revoked_at = new Date().toISOString();
      const revoked = createResponse();
      await handler(request(action, []), revoked.response);
      expectError(revoked.state, 410, 'LINK_REVOKED');
    },
  );

  it('rate-limits submit to 10 requests per minute per IP', async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      setActiveLink();
      const { response, state } = createResponse();
      await handler(request('submit', [{ questionId: 'q1', optionId: 'yes' }], '198.51.100.1'), response);
      expect(state.status).toBe(200);
    }

    setActiveLink();
    const limited = createResponse();
    await handler(request('submit', [{ questionId: 'q1', optionId: 'yes' }], '198.51.100.1'), limited.response);
    expectError(limited.state, 429, 'RATE_LIMITED');
    expect(Number(limited.state.headers['Retry-After'])).toBeGreaterThan(0);
  });

  it('rate-limits get to 60 requests per minute per IP', async () => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const { response, state } = createResponse();
      await handler(request('get', undefined, '198.51.100.2'), response);
      expect(state.status).toBe(200);
    }

    const limited = createResponse();
    await handler(request('get', undefined, '198.51.100.2'), limited.response);
    expectError(limited.state, 429, 'RATE_LIMITED');
    expect(Number(limited.state.headers['Retry-After'])).toBeGreaterThan(0);
  });
});
