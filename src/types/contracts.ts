import { z } from 'zod';
import type { Category, Label } from './index';

export interface VersionItem {
  id: string;
  category: Category;
  label: Label;
  text: string;
  quote: string;
  origin: 'initial' | 'reply' | 'client_link';
}

// Snapshots contain MASKED data only. Never include the token map or raw personal values.
export interface BriefVersion {
  id: string;
  briefId: string;
  versionNumber: number;
  createdAt: string;
  trigger: 'initial' | 'reply' | 'client_link';
  items: VersionItem[];
  agreed: boolean;
  agreedAt?: string;
}

// The text is neutral and must never contain placeholders such as [[PERSON_1]].
export interface ShareQuestion {
  id: string;
  text: string;
  options: { id: string; label: string }[];
}

export type ClientAnswer =
  | { questionId: string; optionId: string; otherText?: never; notSure?: never }
  | { questionId: string; optionId?: never; otherText: string; notSure?: never }
  | { questionId: string; optionId?: never; otherText?: never; notSure: true };

export interface AnswerSubmission {
  answers: ClientAnswer[];
  submittedAt: string;
}

export const MAX_ANSWERS = 50;
export const MAX_OTHER_TEXT_LENGTH = 500;

const unicodeCodePointLength = (value: string): number => Array.from(value).length;

const categorySchema = z.custom<Category>(
  (value) =>
    typeof value === 'string' &&
    ['deliverable', 'feature', 'constraint', 'date', 'responsibility'].includes(value),
);

const labelSchema = z.custom<Label>(
  (value) =>
    typeof value === 'string' &&
    ['Confirmed', 'Unclear', 'Missing', 'Assumed'].includes(value),
);

const versionItemSchema = z.object({
  id: z.string(),
  category: categorySchema,
  label: labelSchema,
  text: z.string(),
  quote: z.string(),
  origin: z.enum(['initial', 'reply', 'client_link']),
});

export const BriefVersionSchema = z.object({
  id: z.string(),
  briefId: z.string(),
  versionNumber: z.number().int().gte(1),
  createdAt: z.string().datetime({ offset: true }),
  trigger: z.enum(['initial', 'reply', 'client_link']),
  items: z.array(versionItemSchema),
  agreed: z.boolean(),
  agreedAt: z.string().datetime({ offset: true }).optional(),
});

export const briefVersionSchema = BriefVersionSchema;
export type BriefVersionFromSchema = z.infer<typeof BriefVersionSchema>;

export const ShareQuestionSchema = z.object({
  id: z.string(),
  text: z.string(),
  options: z.array(z.object({
    id: z.string(),
    label: z.string(),
  })),
});

export const shareQuestionSchema = ShareQuestionSchema;
export type ShareQuestionFromSchema = z.infer<typeof ShareQuestionSchema>;

export const ClientAnswerSchema = z.object({
  questionId: z.string(),
  optionId: z.string().optional(),
  otherText: z.string()
    .refine(
      (value) => unicodeCodePointLength(value) <= MAX_OTHER_TEXT_LENGTH,
      `otherText must be at most ${MAX_OTHER_TEXT_LENGTH} Unicode code points`,
    )
    .optional(),
  notSure: z.literal(true).optional(),
}).superRefine((answer, ctx) => {
  const selectedCount =
    (answer.optionId !== undefined ? 1 : 0) +
    (answer.otherText !== undefined ? 1 : 0) +
    (answer.notSure !== undefined ? 1 : 0);

  if (selectedCount !== 1) {
    ctx.addIssue({
      code: 'custom',
      message: 'Exactly one of optionId, otherText, or notSure must be provided',
    });
  }
});

export const clientAnswerSchema = ClientAnswerSchema;
export type ClientAnswerFromSchema = z.infer<typeof ClientAnswerSchema>;

export const AnswerSubmissionSchema = z.object({
  answers: z.array(ClientAnswerSchema),
  submittedAt: z.string().datetime({ offset: true }),
}).superRefine((submission, ctx) => {
  if (submission.answers.length > MAX_ANSWERS) {
    ctx.addIssue({
      code: 'custom',
      path: ['answers'],
      message: `answers must contain at most ${MAX_ANSWERS} entries`,
    });
  }

  const seen = new Set<string>();
  submission.answers.forEach((answer, index) => {
    if (seen.has(answer.questionId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['answers', index, 'questionId'],
        message: 'Duplicate questionId',
      });
    }
    seen.add(answer.questionId);
  });
});

export const answerSubmissionSchema = AnswerSubmissionSchema;
export type AnswerSubmissionFromSchema = z.infer<typeof AnswerSubmissionSchema>;
