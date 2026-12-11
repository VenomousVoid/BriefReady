import { describe, expect, it } from 'vitest';
import handler, { FIELD_IDS } from './extract';
import { CHECKLISTS } from '../src/lib/logic/checklists';


function createResponse() {
  const state: {
    status?: number;
    body?: unknown;
    headers: Record<string, string>;
  } = { headers: {} };
  const response = {
    setHeader(name: string, value: string) {
      state.headers[name] = value;
      return response;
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

describe('extract API request handling', () => {
  it('accepts POST only', async () => {
    const { response, state } = createResponse();
    await handler({ method: 'GET', headers: {} }, response);
    expect(state.status).toBe(405);
    expect(state.headers.Allow).toBe('POST');
    expect(state.body).toEqual({ error: { code: 'METHOD_NOT_ALLOWED' } });
  });

  it('rejects empty or oversized input with clear error codes', async () => {
    const emptyResult = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.201' },
      body: { maskedText: ' \n ' },
    }, emptyResult.response);
    expect(emptyResult.state.status).toBe(400);
    expect(emptyResult.state.body).toEqual({ error: { code: 'EMPTY_INPUT' } });

    const longResult = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.202' },
      body: { maskedText: 'a'.repeat(5001) },
    }, longResult.response);
    expect(longResult.state.status).toBe(413);
    expect(longResult.state.body).toEqual({ error: { code: 'INPUT_TOO_LONG' } });
  });

  it('limits requests per client IP in memory', async () => {
    const ip = '192.0.2.203';
    for (let count = 0; count < 30; count += 1) {
      const { response, state } = createResponse();
      await handler({
        method: 'POST',
        headers: { 'x-forwarded-for': ip },
        body: { maskedText: '' },
      }, response);
      expect(state.status).toBe(400);
    }

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': ip },
      body: { maskedText: '' },
    }, response);
    expect(state.status).toBe(429);
    expect(state.body).toEqual({ error: { code: 'RATE_LIMITED' } });
  });
});

describe('FIELD_IDS synchronization', () => {
  it('contains every checklist field id', () => {
    const checklistIds = new Set<string>();
    for (const fields of Object.values(CHECKLISTS)) {
      for (const field of fields) {
        checklistIds.add(field.id);
      }
    }
    for (const id of checklistIds) {
      expect(FIELD_IDS).toContain(id);
    }
  });
});
