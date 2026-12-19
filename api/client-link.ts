import { z } from 'zod';
import { ShareQuestionSchema } from '../src/types/contracts.js';
import { getServiceClient, newToken, hashToken, LINK_TTL_MS } from './_clientLink.js';

const MAX_QUESTIONS = 50;
const MAX_QUESTION_TEXT_LENGTH = 500;
const MAX_OPTION_LABEL_LENGTH = 200;
const MAX_OPTIONS_PER_QUESTION = 20;
const MAX_BODY_SIZE = 20 * 1024;
const MINUTE_WINDOW_MS = 60_000;
const PER_MINUTE_LIMIT = 5;

interface RateEntry {
  count: number;
  resetAt: number;
}

const clientLinkMinuteRateLimit = new Map<string, RateEntry>();

function getClientKey(request: ApiRequest): string {
  const forwarded = request.headers['x-forwarded-for'];
  const ip = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim();
  return ip || request.headers['x-real-ip']?.toString() || 'unknown';
}

function checkClientLinkRateLimit(request: ApiRequest, now: number):
  { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const key = getClientKey(request);
  let entry = clientLinkMinuteRateLimit.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + MINUTE_WINDOW_MS };
    clientLinkMinuteRateLimit.set(key, entry);
  }
  if (entry.count >= PER_MINUTE_LIMIT) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { allowed: true };
}

function estimateBodySize(body: unknown): number {
  try {
    return JSON.stringify(body).length;
  } catch {
    return 0;
  }
}

const questionsArraySchema = z.array(ShareQuestionSchema)
  .max(MAX_QUESTIONS, `questions must contain at most ${MAX_QUESTIONS} entries`)
  .superRefine((questions, ctx) => {
    for (const [index, question] of questions.entries()) {
      if (Array.from(question.text).length > MAX_QUESTION_TEXT_LENGTH) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'text'],
          message: `question text must be at most ${MAX_QUESTION_TEXT_LENGTH} Unicode code points`,
        });
      }
      if (question.options.length > MAX_OPTIONS_PER_QUESTION) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'options'],
          message: `question must have at most ${MAX_OPTIONS_PER_QUESTION} options`,
        });
      }
      for (const [optIndex, option] of question.options.entries()) {
        if (Array.from(option.label).length > MAX_OPTION_LABEL_LENGTH) {
          ctx.addIssue({
            code: 'custom',
            path: [index, 'options', optIndex, 'label'],
            message: `option label must be at most ${MAX_OPTION_LABEL_LENGTH} Unicode code points`,
          });
        }
      }
    }
  });

const createActionSchema = z.object({
  action: z.literal('create'),
  briefId: z.string().uuid(),
  questions: questionsArraySchema,
});

const extendActionSchema = z.object({
  action: z.literal('extend'),
  linkId: z.string().uuid(),
});

const revokeActionSchema = z.object({
  action: z.literal('revoke'),
  linkId: z.string().uuid(),
});

const markMergedActionSchema = z.object({
  action: z.literal('markMerged'),
  linkId: z.string().uuid(),
});

const statusActionSchema = z.object({
  action: z.literal('status'),
  briefId: z.string().uuid(),
});

const actionSchema = z.discriminatedUnion('action', [
  createActionSchema,
  extendActionSchema,
  revokeActionSchema,
  markMergedActionSchema,
  statusActionSchema,
]);

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
}

function errorResponse(response: ApiResponse, status: number, code: string) {
  return response.status(status).json({ error: { code } });
}

function getAuthToken(request: ApiRequest): string | null {
  const authHeader = request.headers.authorization ?? request.headers.Authorization;
  const header = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!header) return null;
  
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

async function verifyUser(jwt: string): Promise<string | null> {
  try {
    const supabase = getServiceClient();
    const { data, error } = await supabase.auth.getUser(jwt);
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return errorResponse(response, 405, 'METHOD_NOT_ALLOWED');
  }

  if (estimateBodySize(request.body) > MAX_BODY_SIZE) {
    return errorResponse(response, 413, 'REQUEST_TOO_LARGE');
  }

  const parsedAction = actionSchema.safeParse(request.body);
  if (!parsedAction.success) {
    return errorResponse(response, 400, 'INVALID_REQUEST');
  }

  const rateStatus = parsedAction.data.action === 'status'
    ? { allowed: true as const }
    : checkClientLinkRateLimit(request, Date.now());
  if (!rateStatus.allowed) {
    response.setHeader('Retry-After', String(rateStatus.retryAfterSeconds));
    return errorResponse(response, 429, 'RATE_LIMITED');
  }

  const jwt = getAuthToken(request);
  if (!jwt) {
    return errorResponse(response, 401, 'UNAUTHORIZED');
  }

  let userId: string | null;
  try {
    userId = await verifyUser(jwt);
  } catch (error) {
    console.error('Auth service error:', error instanceof Error ? error.message : String(error));
    return errorResponse(response, 500, 'MISSING_ENV');
  }

  if (!userId) {
    return errorResponse(response, 401, 'UNAUTHORIZED');
  }

  const action = parsedAction.data;
  const supabase = getServiceClient();

  try {
    if (action.action === 'create') {
      const { briefId, questions } = action;

      console.log('[client-link API] Create action received:', { briefId, userId, questionCount: questions.length });

      // Check ownership
      const { data: brief, error: briefError } = await supabase
        .from('briefs')
        .select('user_id')
        .eq('id', briefId)
        .single();

      if (briefError || !brief) {
        console.error('Brief lookup failed:', {
          briefId,
          userId,
          error: briefError?.message,
          code: briefError?.code,
        });
        return errorResponse(response, 404, 'BRIEF_NOT_FOUND');
      }

      if (brief.user_id !== userId) {
        console.error('Ownership check failed:', { briefId, userId, ownerId: brief.user_id });
        return errorResponse(response, 403, 'FORBIDDEN');
      }

      const token = newToken();
      const tokenHash = hashToken(token);
      const expiresAt = new Date(Date.now() + LINK_TTL_MS).toISOString();

      const { data: link, error: insertError } = await supabase
        .from('client_links')
        .insert({
          brief_id: briefId,
          user_id: userId,
          token_hash: tokenHash,
          questions,
          expires_at: expiresAt,
        })
        .select('id')
        .single();

      if (insertError || !link) {
        console.error('Link insert failed:', {
          briefId,
          userId,
          error: insertError?.message,
          code: insertError?.code,
        });
        return errorResponse(response, 500, 'DB_ERROR');
      }

      return response.status(201).json({
        token,
        linkId: link.id,
        expiresAt,
      });
    }

    if (action.action === 'extend') {
      const { linkId } = action;

      const { data: link, error: fetchError } = await supabase
        .from('client_links')
        .select('user_id, revoked_at, submitted_at')
        .eq('id', linkId)
        .single();

      if (fetchError || !link) {
        return errorResponse(response, 404, 'LINK_NOT_FOUND');
      }

      if (link.user_id !== userId) {
        return errorResponse(response, 403, 'FORBIDDEN');
      }

      if (link.revoked_at) {
        return errorResponse(response, 409, 'LINK_REVOKED');
      }

      if (link.submitted_at) {
        return errorResponse(response, 409, 'LINK_SUBMITTED');
      }

      const expiresAt = new Date(Date.now() + LINK_TTL_MS).toISOString();

      const { error: updateError } = await supabase
        .from('client_links')
        .update({ expires_at: expiresAt })
        .eq('id', linkId);

      if (updateError) {
        console.error('Update error:', updateError);
        return errorResponse(response, 500, 'UPDATE_FAILED');
      }

      return response.status(200).json({ expiresAt });
    }

    if (action.action === 'revoke') {
      const { linkId } = action;

      const { data: link, error: fetchError } = await supabase
        .from('client_links')
        .select('user_id')
        .eq('id', linkId)
        .single();

      if (fetchError || !link) {
        return errorResponse(response, 404, 'LINK_NOT_FOUND');
      }

      if (link.user_id !== userId) {
        return errorResponse(response, 403, 'FORBIDDEN');
      }

      const { error: updateError } = await supabase
        .from('client_links')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', linkId);

      if (updateError) {
        console.error('Update error:', updateError);
        return errorResponse(response, 500, 'UPDATE_FAILED');
      }

      return response.status(200).json({ revoked: true });
    }

    if (action.action === 'markMerged') {
      const { linkId } = action;

      const { data: link, error: fetchError } = await supabase
        .from('client_links')
        .select('user_id, submitted_at, merged_at')
        .eq('id', linkId)
        .single();

      if (fetchError || !link) {
        return errorResponse(response, 404, 'LINK_NOT_FOUND');
      }

      if (link.user_id !== userId) {
        return errorResponse(response, 403, 'FORBIDDEN');
      }

      if (!link.submitted_at) {
        return errorResponse(response, 409, 'NOT_SUBMITTED');
      }

      if (link.merged_at) {
        return errorResponse(response, 409, 'ALREADY_MERGED');
      }

      const { error: updateError } = await supabase
        .from('client_links')
        .update({ merged_at: new Date().toISOString() })
        .eq('id', linkId);

      if (updateError) {
        console.error('Update error:', updateError);
        return errorResponse(response, 500, 'UPDATE_FAILED');
      }

      return response.status(200).json({ merged: true });
    }

    if (action.action === 'status') {
      const { briefId } = action;

      const { data: brief, error: briefError } = await supabase
        .from('briefs')
        .select('user_id')
        .eq('id', briefId)
        .single();

      if (briefError || !brief) {
        return errorResponse(response, 404, 'BRIEF_NOT_FOUND');
      }

      if (brief.user_id !== userId) {
        return errorResponse(response, 403, 'FORBIDDEN');
      }

      const { data: links, error: linksError } = await supabase
        .from('client_links')
        .select('id, expires_at, revoked_at, submitted_at, merged_at, created_at')
        .eq('brief_id', briefId)
        .order('created_at', { ascending: false })
        .limit(1);

      if (linksError) {
        console.error('Query error:', linksError);
        return errorResponse(response, 500, 'QUERY_FAILED');
      }

      if (!links || links.length === 0) {
        return response.status(200).json({ state: null });
      }

      const link = links[0];
      let state: string;

      if (link.merged_at) {
        state = 'merged';
      } else if (link.submitted_at) {
        state = 'submitted';
      } else if (link.revoked_at) {
        state = 'revoked';
      } else if (new Date(link.expires_at) <= new Date()) {
        state = 'expired';
      } else {
        state = 'active';
      }

      return response.status(200).json({
        state,
        linkId: link.id,
        expiresAt: link.expires_at,
      });
    }

    return errorResponse(response, 400, 'INVALID_ACTION');
  } catch (error) {
    console.error('Handler error:', error instanceof Error ? error.message : String(error));
    return errorResponse(response, 500, 'INTERNAL_ERROR');
  }
}
