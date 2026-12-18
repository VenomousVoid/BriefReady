import { z } from 'zod';
import { ClientAnswerSchema } from '../src/types/contracts.js';
import { getServiceClient, hashToken } from './_clientLink.js';

const MAX_ANSWERS = 50;
const MAX_BODY_SIZE = 10 * 1024; // ~10 KB

const getActionSchema = z.object({
  action: z.literal('get'),
  token: z.string().min(1),
});

const submitActionSchema = z.object({
  action: z.literal('submit'),
  token: z.string().min(1),
  answers: z.array(ClientAnswerSchema)
    .max(MAX_ANSWERS, `answers must contain at most ${MAX_ANSWERS} entries`)
    .superRefine((answers, ctx) => {
      const seen = new Set<string>();
      for (const [index, answer] of answers.entries()) {
        if (seen.has(answer.questionId)) {
          ctx.addIssue({
            code: 'custom',
            path: [index, 'questionId'],
            message: 'Duplicate questionId',
          });
        }
        seen.add(answer.questionId);
      }
    }),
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
    return errorResponse(response, 400, 'INVALID_REQUEST');
  }

  const action = parsedAction.data;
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
        return errorResponse(response, 404, 'NOT_FOUND');
      }

      const now = new Date();
      const expiresAt = new Date(link.expires_at);

      if (link.revoked_at || expiresAt <= now) {
        return errorResponse(response, 410, 'LINK_EXPIRED');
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

      // Verify all questionIds exist in stored questions
      const { data: link, error: fetchError } = await supabase
        .from('client_links')
        .select('questions')
        .eq('token_hash', tokenHash)
        .single();

      if (fetchError || !link) {
        return errorResponse(response, 404, 'NOT_FOUND');
      }

      const storedQuestions = link.questions as Array<{ id: string }>;
      const validQuestionIds = new Set(storedQuestions.map((q) => q.id));

      for (const answer of answers) {
        if (!validQuestionIds.has(answer.questionId)) {
          return errorResponse(response, 400, 'INVALID_QUESTION_ID');
        }
      }

      // Atomic update: only succeed if not already submitted, not revoked, and not expired
      const { data: updated, error: updateError } = await supabase
        .from('client_links')
        .update({
          answers,
          submitted_at: new Date().toISOString(),
        })
        .eq('token_hash', tokenHash)
        .is('submitted_at', null)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString())
        .select('id')
        .single();

      if (updateError || !updated) {
        return errorResponse(response, 409, 'ALREADY_SUBMITTED_OR_INVALID');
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
