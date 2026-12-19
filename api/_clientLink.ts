import { randomBytes, createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const LINK_TTL_MS = 24 * 60 * 60 * 1000;

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function getServiceClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured');
  }
  
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export const MINUTE_WINDOW_MS = 60_000;

export interface RateEntry {
  count: number;
  resetAt: number;
}

export interface RateLimitRequest {
  headers: Record<string, string | string[] | undefined>;
}

export function getClientKey(request: RateLimitRequest): string {
  const forwarded = request.headers['x-forwarded-for'];
  const ip = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim();
  return ip || request.headers['x-real-ip']?.toString() || 'unknown';
}

export function checkRateLimit(
  store: Map<string, RateEntry>,
  request: RateLimitRequest,
  limit: number,
  now: number,
  windowMs = MINUTE_WINDOW_MS,
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const key = getClientKey(request);
  let entry = store.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    store.set(key, entry);
  }
  if (entry.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { allowed: true };
}

