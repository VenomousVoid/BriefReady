import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECKLISTS } from '../src/lib/logic/checklists.js';

const generateContentMock = vi.hoisted(() => vi.fn());

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(() => ({
    models: {
      generateContent: generateContentMock,
    },
  })),
}));

import handler, {
  DAY_WINDOW_MS,
  DEFAULT_DAILY_REQUEST_CAP,
  FIELD_IDS,
  MINUTE_WINDOW_MS,
  PER_DAY_IP_LIMIT,
  PER_MINUTE_LIMIT,
  SERVER_TIMEOUT_MS,
  resetRateLimits,
} from './extract.js';

const originalApiKey = process.env.GEMINI_API_KEY;
const originalModel = process.env.GEMINI_MODEL;
const originalFallbackModel = process.env.GEMINI_FALLBACK_MODEL;
const originalDailyCap = process.env.DAILY_REQUEST_CAP;
const originalConsoleError = console.error;
let loggedErrors: Parameters<typeof console.error>[] = [];

beforeEach(() => {
  resetRateLimits();
  loggedErrors = [];
  console.error = (...args) => {
    loggedErrors.push(args);
  };
});

afterEach(() => {
  console.error = originalConsoleError;
  vi.useRealTimers();
  generateContentMock.mockReset();
  if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalApiKey;
  if (originalModel === undefined) delete process.env.GEMINI_MODEL;
  else process.env.GEMINI_MODEL = originalModel;
  if (originalFallbackModel === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
  else process.env.GEMINI_FALLBACK_MODEL = originalFallbackModel;
  if (originalDailyCap === undefined) delete process.env.DAILY_REQUEST_CAP;
  else process.env.DAILY_REQUEST_CAP = originalDailyCap;
});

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

function mockGeminiSuccess() {
  generateContentMock.mockResolvedValue({
    text: JSON.stringify({
      projectType: 'website',
      items: [],
    }),
  });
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
    const blankResult = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.200' },
      body: { maskedText: '' },
    }, blankResult.response);
    expect(blankResult.state.status).toBe(400);
    expect(blankResult.state.body).toEqual({ error: { code: 'EMPTY_INPUT' } });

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

  it('rejects emoji-only text as empty input', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'test-model';
    mockGeminiSuccess();

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.199' },
      body: { maskedText: '😀🔥🧑‍💻' },
    }, response);

    expect(state.status).toBe(400);
    expect(state.body).toEqual({ error: { code: 'EMPTY_INPUT' } });
  });

  it.each([
    'Mera naam Rohit hai, cafe ka website banana hai.',
    'मुझे एक वेबसाइट चाहिए।',
    '😀 Need a cafe website.',
  ])('accepts text containing letters or digits: %s', async (maskedText) => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'test-model';
    mockGeminiSuccess();

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.230' },
      body: { maskedText },
    }, response);

    expect(state.status).toBe(200);
  });

  it('enforces 5 requests per minute per IP with Retry-After and resets after the window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T00:00:00Z'));
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    mockGeminiSuccess();

    const ip = '192.0.2.203';
    for (let count = 0; count < PER_MINUTE_LIMIT; count += 1) {
      const { response, state } = createResponse();
      await handler({
        method: 'POST',
        headers: { 'x-forwarded-for': ip },
        body: { maskedText: 'Need a modern website.' },
      }, response);
      expect(state.status).toBe(200);
    }
    expect(generateContentMock).toHaveBeenCalledTimes(PER_MINUTE_LIMIT);

    const blocked = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': ip },
      body: { maskedText: 'Need a modern website.' },
    }, blocked.response);
    expect(blocked.state.status).toBe(429);
    expect(blocked.state.body).toEqual({ error: { code: 'RATE_LIMITED' } });
    expect(Number(blocked.state.headers['Retry-After'])).toBeGreaterThan(0);
    expect(Number(blocked.state.headers['Retry-After'])).toBeLessThanOrEqual(60);
    expect(generateContentMock).toHaveBeenCalledTimes(PER_MINUTE_LIMIT);

    await vi.advanceTimersByTimeAsync(MINUTE_WINDOW_MS);

    const afterReset = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': ip },
      body: { maskedText: 'Need a modern website.' },
    }, afterReset.response);
    expect(afterReset.state.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(PER_MINUTE_LIMIT + 1);
  });

  it('enforces 30 requests per day per IP, counts before Gemini, and resets after 24 hours', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T00:00:00Z'));
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    process.env.DAILY_REQUEST_CAP = '100';
    mockGeminiSuccess();

    const ip = '192.0.2.205';
    for (let batch = 0; batch < PER_DAY_IP_LIMIT / PER_MINUTE_LIMIT; batch += 1) {
      for (let count = 0; count < PER_MINUTE_LIMIT; count += 1) {
        const { response, state } = createResponse();
        await handler({
          method: 'POST',
          headers: { 'x-forwarded-for': ip },
          body: { maskedText: 'Need a modern website.' },
        }, response);
        expect(state.status).toBe(200);
      }
      await vi.advanceTimersByTimeAsync(MINUTE_WINDOW_MS);
    }
    expect(generateContentMock).toHaveBeenCalledTimes(PER_DAY_IP_LIMIT);

    const blocked = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': ip },
      body: { maskedText: 'Need a modern website.' },
    }, blocked.response);
    expect(blocked.state.status).toBe(429);
    expect(blocked.state.body).toEqual({ error: { code: 'RATE_LIMITED' } });
    expect(Number(blocked.state.headers['Retry-After'])).toBeGreaterThan(60);
    expect(generateContentMock).toHaveBeenCalledTimes(PER_DAY_IP_LIMIT);

    await vi.advanceTimersByTimeAsync(DAY_WINDOW_MS);

    const afterDayReset = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': ip },
      body: { maskedText: 'Need a modern website.' },
    }, afterDayReset.response);
    expect(afterDayReset.state.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(PER_DAY_IP_LIMIT + 1);
  });

  it('enforces global DAILY_REQUEST_CAP with a safe default and resets after 24 hours', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T00:00:00Z'));
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    process.env.DAILY_REQUEST_CAP = '3';
    mockGeminiSuccess();

    expect(DEFAULT_DAILY_REQUEST_CAP).toBeGreaterThan(PER_DAY_IP_LIMIT);

    for (let i = 1; i <= 3; i += 1) {
      const { response, state } = createResponse();
      await handler({
        method: 'POST',
        headers: { 'x-forwarded-for': `192.0.2.${i}` },
        body: { maskedText: 'Need a modern website.' },
      }, response);
      expect(state.status).toBe(200);
    }
    expect(generateContentMock).toHaveBeenCalledTimes(3);

    const blocked = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.99' },
      body: { maskedText: 'Need a modern website.' },
    }, blocked.response);
    expect(blocked.state.status).toBe(429);
    expect(blocked.state.body).toEqual({ error: { code: 'RATE_LIMITED' } });
    expect(Number(blocked.state.headers['Retry-After'])).toBeGreaterThan(0);
    expect(generateContentMock).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(DAY_WINDOW_MS);

    const afterReset = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.99' },
      body: { maskedText: 'Need a modern website.' },
    }, afterReset.response);
    expect(afterReset.state.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(4);
  });

  it('retries a transient primary model failure once with the fallback model and validates its response', async () => {
    process.env.GEMINI_API_KEY = 'test-secret-key';
    process.env.GEMINI_MODEL = 'primary-model';
    process.env.GEMINI_FALLBACK_MODEL = 'fallback-model';
    const maskedText = 'Need a [[PERSON_1]] website.';
    generateContentMock
      .mockRejectedValueOnce(Object.assign(
        new Error(`503 for ${maskedText} using test-secret-key`),
        { status: 503 },
      ))
      .mockResolvedValueOnce({
        text: JSON.stringify({ projectType: 'website', items: [] }),
      });

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.220' },
      body: { maskedText },
    }, response);

    expect(state.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    const calls = generateContentMock.mock.calls.map(([params]) => params as {
      model: string;
      contents: string;
      config: { responseJsonSchema: unknown };
    });
    expect(calls.map((call) => call.model)).toEqual(['primary-model', 'fallback-model']);
    expect(calls[1]?.contents).toBe(calls[0]?.contents);
    expect(calls[1]?.config.responseJsonSchema).toEqual(calls[0]?.config.responseJsonSchema);
    const logOutput = loggedErrors.flat().join(' ');
    expect(logOutput).not.toContain('test-secret-key');
    expect(logOutput).not.toContain(maskedText);
  });

  it('uses the fallback model when the primary model is rate limited', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'primary-model';
    process.env.GEMINI_FALLBACK_MODEL = 'fallback-model';
    generateContentMock
      .mockRejectedValueOnce(Object.assign(new Error('Primary rate limited'), { status: 429 }))
      .mockResolvedValueOnce({
        text: JSON.stringify({ projectType: 'website', items: [] }),
      });

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.223' },
      body: { maskedText: 'Need a website.' },
    }, response);

    expect(state.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[1]?.[0]).toMatchObject({ model: 'fallback-model' });
  });

  it('rejects fallback output that fails the extraction schema', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'primary-model';
    process.env.GEMINI_FALLBACK_MODEL = 'fallback-model';
    generateContentMock
      .mockRejectedValueOnce(Object.assign(new Error('Primary unavailable'), { status: 503 }))
      .mockResolvedValueOnce({
        text: JSON.stringify({ projectType: 'invalid', items: [] }),
      });

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.224' },
      body: { maskedText: 'Need a website.' },
    }, response);

    expect(state.status).toBe(502);
    expect(state.body).toEqual({ error: { code: 'FALLBACK_FAILED' } });
    expect(generateContentMock).toHaveBeenCalledTimes(2);
  });

  it('returns MODEL_UNAVAILABLE and logs safely when the fallback also gets a 503', async () => {
    process.env.GEMINI_API_KEY = 'test-secret-key';
    process.env.GEMINI_MODEL = 'primary-model';
    process.env.GEMINI_FALLBACK_MODEL = 'fallback-model';
    const maskedText = 'A private masked message.';
    generateContentMock
      .mockRejectedValueOnce(Object.assign(
        new Error(`primary 503: ${maskedText} test-secret-key`),
        { status: 503 },
      ))
      .mockRejectedValueOnce(Object.assign(
        new Error(`fallback 503: ${maskedText} test-secret-key`),
        { status: 503 },
      ));

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.221' },
      body: { maskedText },
    }, response);

    expect(state.status).toBe(503);
    expect(state.body).toEqual({ error: { code: 'MODEL_UNAVAILABLE' } });
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    const logOutput = loggedErrors.flat().join(' ');
    expect(logOutput).toContain('"status":503');
    expect(logOutput).toContain('"model":"fallback-model"');
    expect(logOutput).toContain('"timestamp"');
    expect(logOutput).not.toContain('test-secret-key');
    expect(logOutput).not.toContain(maskedText);
  });

  it('retries the primary model once after 1 second when GEMINI_FALLBACK_MODEL is unset', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'primary-model';
    delete process.env.GEMINI_FALLBACK_MODEL;
    generateContentMock
      .mockRejectedValueOnce(Object.assign(
        new Error('Primary model is unavailable'),
        { status: 503 },
      ))
      .mockRejectedValueOnce(Object.assign(
        new Error('Primary model retry unavailable'),
        { status: 503 },
      ));

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.222' },
      body: { maskedText: 'Need a website.' },
    }, response);

    expect(state.status).toBe(503);
    expect(state.body).toEqual({ error: { code: 'MODEL_UNAVAILABLE' } });
    expect(generateContentMock).toHaveBeenCalledTimes(2);
  });

  it('times out the Gemini call on the server and returns 504', async () => {
    vi.useFakeTimers();
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';

    let receivedSignal: AbortSignal | undefined;
    generateContentMock.mockImplementation((params: { config?: { abortSignal?: AbortSignal } }) => {
      receivedSignal = params.config?.abortSignal;
      return new Promise(() => {});
    });

    const { response, state } = createResponse();
    const pending = handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.204' },
      body: { maskedText: 'Need a modern website.' },
    }, response);

    await vi.advanceTimersByTimeAsync(SERVER_TIMEOUT_MS);
    await pending;

    expect(receivedSignal?.aborted).toBe(true);
    expect(state.status).toBe(504);
    expect(state.body).toEqual({ error: { code: 'EXTRACTION_TIMEOUT' } });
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

describe('Stage 1 Hinglish prompt and Unicode length cap', () => {
  it('counts Unicode code points for the 5,000-character cap (Devanagari and surrogate pairs)', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    mockGeminiSuccess();

    // 4900 Devanagari chars + 100 2-unit emojis = 5000 code points (5100 UTF-16 code units)
    const atLimit = 'अ'.repeat(4900) + '🙏'.repeat(100);
    expect(atLimit.length).toBe(5100);

    const accepted = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.210' },
      body: { maskedText: atLimit },
    }, accepted.response);
    expect(accepted.state.status).toBe(200);

    const overLimit = `${atLimit}ब`; // 5001 code points
    const rejected = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.211' },
      body: { maskedText: overLimit },
    }, rejected.response);
    expect(rejected.state.status).toBe(413);
    expect(rejected.state.body).toEqual({ error: { code: 'INPUT_TOO_LONG' } });
  });

  it('includes Hinglish/Devanagari verbatim quote rules and 3 few-shot examples in systemInstruction', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    mockGeminiSuccess();

    const { response, state } = createResponse();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.212' },
      body: { maskedText: 'cafe ka website banana hai jaldi' },
    }, response);

    expect(state.status).toBe(200);
    const call = generateContentMock.mock.calls[0]?.[0] as {
      config?: { systemInstruction?: string };
    };
    const instruction = call?.config?.systemInstruction ?? '';

    expect(instruction).toContain('romanized Hindi (Hinglish), Devanagari, or a mix');
    expect(instruction).toContain('Never translate, transliterate');
    expect(instruction).toContain('cafe ka website banana hai');
    expect(instruction).toContain('अपने स्कूल के लिए एक वेबसाइट चाहिए');
    expect(instruction).toContain('3 revisions tak theek hai');
  });
});
