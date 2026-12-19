import { z } from 'zod';
import { ClientAnswerSchema } from '../src/types/contracts.js';
import { getServiceClient, hashToken, checkRateLimit, type RateEntry } from './_clientLink.js';

const MAX_ANSWERS = 50;
const MAX_BODY_SIZE = 10 * 1024; // ~10 KB
const SUBMIT_PER_MINUTE_LIMIT = 10;
const GET_PER_MINUTE_LIMIT = 60;

const clientAnswerSubmitRateLimit = new Map<string, RateEntry>();
const clientAnswerGetRateLimit = new Map<string, RateEntry>();

function maskDefensiveFreeText(value: string): string {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[[EMAIL_?]]')
    .replace(/(?<!\d)(?:\+?\d[\d\s().-]{7,}\d)(?!\d)/g, '[[PHONE_?]]');
}

const getActionSchema = z.object({
  action: z.literal('get'),
  token: z.string().min(1),
});

const submitActionSchema = z.object({
  action: z.literal('submit'),
  token: z.string().min(1),
  answers: z.array(z.unknown()).max(MAX_ANSWERS),
});

const actionSchema = z.discriminatedUnion('action', [
  getActionSchema,
  submitActionSchema,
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

function estimateBodySize(body: unknown): number {
  try {
    return JSON.stringify(body).length;
  } catch {
    return 0;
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
    const body = request.body;
    if (
      body &&
      typeof body === 'object' &&
      'action' in body &&
      body.action === 'submit'
    ) {
      return errorResponse(response, 400, 'INVALID_ANSWER');
    }
    return errorResponse(response, 400, 'INVALID_REQUEST');
  }

  const action = parsedAction.data;
  const rateStatus = action.action === 'submit'
    ? checkRateLimit(clientAnswerSubmitRateLimit, request, SUBMIT_PER_MINUTE_LIMIT, Date.now())
    : checkRateLimit(clientAnswerGetRateLimit, request, GET_PER_MINUTE_LIMIT, Date.now());
  if (!rateStatus.allowed) {
    response.setHeader('Retry-After', String(rateStatus.retryAfterSeconds));
    return errorResponse(response, 429, 'RATE_LIMITED');
  }

  const supabase = getServiceClient();

  try {
    if (action.action === 'get') {
      const { token } = action;
      const tokenHash = hashToken(token);

      const { data: link, error: fetchError } = await supabase
        .from('client_links')
        .select('questions, expires_at, revoked_at, submitted_at')
        .eq('token_hash', tokenHash)
        .single();

      if (fetchError || !link) {
        return errorResponse(response, 404, 'LINK_NOT_FOUND');
      }

      const now = new Date();
      const expiresAt = new Date(link.expires_at);

      if (link.revoked_at) {
        return errorResponse(response, 410, 'LINK_REVOKED');
      }
      if (expiresAt <= now) {
        return errorResponse(response, 410, 'LINK_EXPIRED');
      }
      if (link.submitted_at) {
        return errorResponse(response, 410, 'ALREADY_ANSWERED');
      }

      return response.status(200).json({
        questions: link.questions,
        expiresAt: link.expires_at,
        alreadySubmitted: Boolean(link.submitted_at),
      });
    }

    if (action.action === 'submit') {
      const { token, answers } = action;
      const tokenHash = hashToken(token);

      const { data: link, error: fetchError } = await supabase
        .from('client_links')
        .select('questions, expires_at, revoked_at, submitted_at')
        .eq('token_hash', tokenHash)
        .single();

      if (fetchError || !link) {
        return errorResponse(response, 404, 'LINK_NOT_FOUND');
      }
      if (link.revoked_at) {
        return errorResponse(response, 410, 'LINK_REVOKED');
      }
      if (new Date(link.expires_at) <= new Date()) {
        return errorResponse(response, 410, 'LINK_EXPIRED');
      }
      if (link.submitted_at) {
        return errorResponse(response, 410, 'ALREADY_ANSWERED');
      }

      const parsedAnswers = z.array(ClientAnswerSchema).max(MAX_ANSWERS).safeParse(answers);
      if (!parsedAnswers.success) {
        return errorResponse(response, 400, 'INVALID_ANSWER');
      }

      const storedQuestions = link.questions as Array<{
        id: string;
        options: Array<{ id: string; label: string }>;
      }>;
      const storedQuestionMap = new Map(
        storedQuestions.map((question) => [question.id, question]),
      );
      const seenQuestionIds = new Set<string>();

      if (parsedAnswers.data.length > storedQuestions.length) {
        return errorResponse(response, 400, 'INVALID_ANSWER');
      }

      for (const answer of parsedAnswers.data) {
        if (seenQuestionIds.has(answer.questionId)) {
          return errorResponse(response, 400, 'INVALID_ANSWER');
        }
        seenQuestionIds.add(answer.questionId);

        const question = storedQuestionMap.get(answer.questionId);
        if (!question) {
          return errorResponse(response, 400, 'INVALID_ANSWER');
        }

        if (answer.optionId !== undefined) {
          const option = question.options.find((candidate) => candidate.id === answer.optionId);
          if (!option) {
            return errorResponse(response, 400, 'INVALID_ANSWER');
          }
          const normalizedLabel = option.label.trim().toLowerCase();
          if (normalizedLabel === 'other' || answer.optionId === 'other') {
            return errorResponse(response, 400, 'INVALID_ANSWER');
          }
        } else if (answer.otherText !== undefined) {
          const otherOption = question.options.find((candidate) =>
            candidate.id === 'other' ||
            candidate.label.trim().toLowerCase() === 'other',
          );
          if (!otherOption) {
            return errorResponse(response, 400, 'INVALID_ANSWER');
          }
        } else if (answer.notSure !== undefined) {
          const notSureOption = question.options.find((candidate) =>
            candidate.id === 'not-sure' ||
            candidate.label.trim().toLowerCase() === 'not sure',
          );
          if (!notSureOption) {
            return errorResponse(response, 400, 'INVALID_ANSWER');
          }
        } else {
          return errorResponse(response, 400, 'INVALID_ANSWER');
        }
      }

      const maskedAnswers = parsedAnswers.data.map((answer) =>
        answer.otherText !== undefined
          ? {
              ...answer,
              otherText: Array.from(maskDefensiveFreeText(answer.otherText)).slice(0, 500).join(''),
            }
          : answer,
      );

      // Atomic update: only succeed if not already submitted, not revoked, and not expired
      const { data: updated, error: updateError } = await supabase
        .from('client_links')
        .update({
          answers: maskedAnswers,
          submitted_at: new Date().toISOString(),
        })
        .eq('token_hash', tokenHash)
        .is('submitted_at', null)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString())
        .select('id')
        .single();

      if (updateError || !updated) {
        return errorResponse(response, 410, 'ALREADY_ANSWERED');
      }

      return response.status(200).json({ submitted: true });
    }

    return errorResponse(response, 400, 'INVALID_ACTION');
  } catch (error) {
    // Never log request body or answers
    console.error('Handler error:', error instanceof Error ? error.message : String(error));
    return errorResponse(response, 500, 'INTERNAL_ERROR');
  }
}
