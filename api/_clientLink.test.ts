import { afterEach, describe, expect, it } from 'vitest';
import { newToken, hashToken, getServiceClient, LINK_TTL_MS } from './_clientLink.js';

const originalUrl = process.env.SUPABASE_URL;
const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

afterEach(() => {
  if (originalUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = originalUrl;
  if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
});

describe('_clientLink', () => {
  it('newToken generates 32 random bytes as base64url', () => {
    const token1 = newToken();
    const token2 = newToken();
    
    expect(token1).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(token2).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(token1).not.toBe(token2);
  });

  it('hashToken returns SHA-256 hex', () => {
    const token = 'test-token-123';
    const hash = hashToken(token);
    
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(token)).toBe(hash);
    expect(hashToken('different')).not.toBe(hash);
  });

  it('getServiceClient throws clear error if SUPABASE_URL is missing', () => {
    delete process.env.SUPABASE_URL;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    
    expect(() => getServiceClient()).toThrow('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured');
  });

  it('getServiceClient throws clear error if SUPABASE_SERVICE_ROLE_KEY is missing', () => {
    process.env.SUPABASE_URL = 'https://test.supabase.co';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    
    expect(() => getServiceClient()).toThrow('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured');
  });

  it('LINK_TTL_MS is 24 hours', () => {
    expect(LINK_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });
});
