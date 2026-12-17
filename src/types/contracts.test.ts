import { describe, expect, it } from 'vitest';
import {
  AnswerSubmissionSchema,
  BriefVersionSchema,
  ClientAnswerSchema,
  MAX_ANSWERS,
  MAX_OTHER_TEXT_LENGTH,
  ShareQuestionSchema,
} from './contracts';

describe('shared contracts', () => {
  it('accepts a valid ShareQuestion', () => {
    expect(ShareQuestionSchema.safeParse({
      id: 'q-timeline',
      text: 'When should the work be completed?',
      options: [
        { id: 'week', label: 'Within 1 week' },
        { id: 'month', label: 'Within 1 month' },
      ],
    }).success).toBe(true);
  });

  it('accepts a valid ClientAnswer', () => {
    expect(ClientAnswerSchema.safeParse({
      questionId: 'q-timeline',
      optionId: 'week',
    }).success).toBe(true);
  });

  it('accepts a valid AnswerSubmission', () => {
    expect(AnswerSubmissionSchema.safeParse({
      answers: [
        { questionId: 'q-timeline', optionId: 'week' },
        { questionId: 'q-style', otherText: 'Warm and editorial' },
        { questionId: 'q-budget', notSure: true },
      ],
      submittedAt: '2026-12-17T14:30:00Z',
    }).success).toBe(true);
  });

  it('accepts a valid BriefVersion', () => {
    expect(BriefVersionSchema.safeParse({
      id: 'version-1',
      briefId: 'brief-1',
      versionNumber: 1,
      createdAt: '2026-12-17T14:30:00Z',
      trigger: 'initial',
      items: [{
        id: 'item-1',
        category: 'feature',
        label: 'Confirmed',
        text: 'Build a responsive website',
        quote: 'responsive website',
        origin: 'initial',
      }],
      agreed: false,
    }).success).toBe(true);
  });

  it('rejects a ClientAnswer with no answer field', () => {
    expect(ClientAnswerSchema.safeParse({
      questionId: 'q-timeline',
    }).success).toBe(false);
  });

  it('rejects a ClientAnswer with more than one answer field', () => {
    expect(ClientAnswerSchema.safeParse({
      questionId: 'q-timeline',
      optionId: 'week',
      notSure: true,
    }).success).toBe(false);
  });

  it('rejects duplicate questionIds', () => {
    expect(AnswerSubmissionSchema.safeParse({
      answers: [
        { questionId: 'q-timeline', optionId: 'week' },
        { questionId: 'q-timeline', notSure: true },
      ],
      submittedAt: '2026-12-17T14:30:00Z',
    }).success).toBe(false);
  });

  it('rejects more than MAX_ANSWERS answers', () => {
    expect(AnswerSubmissionSchema.safeParse({
      answers: Array.from({ length: MAX_ANSWERS + 1 }, (_, index) => ({
        questionId: `q-${index}`,
        notSure: true,
      })),
      submittedAt: '2026-12-17T14:30:00Z',
    }).success).toBe(false);
  });

  it('rejects otherText over the Unicode code point limit', () => {
    expect(AnswerSubmissionSchema.safeParse({
      answers: [{
        questionId: 'q-style',
        otherText: 'क'.repeat(MAX_OTHER_TEXT_LENGTH + 1),
      }],
      submittedAt: '2026-12-17T14:30:00Z',
    }).success).toBe(false);
  });

  it('accepts Devanagari otherText exactly at the limit', () => {
    expect(AnswerSubmissionSchema.safeParse({
      answers: [{
        questionId: 'q-style',
        otherText: 'क'.repeat(MAX_OTHER_TEXT_LENGTH),
      }],
      submittedAt: '2026-12-17T14:30:00Z',
    }).success).toBe(true);
  });

  it('allows optionId, otherText, and notSure across different questions', () => {
    expect(AnswerSubmissionSchema.safeParse({
      answers: [
        { questionId: 'q-timeline', optionId: 'week' },
        { questionId: 'q-style', otherText: 'Warm and editorial' },
        { questionId: 'q-budget', notSure: true },
      ],
      submittedAt: '2026-12-17T14:30:00Z',
    }).success).toBe(true);
  });

  it('rejects a BriefVersion with versionNumber below 1', () => {
    expect(BriefVersionSchema.safeParse({
      id: 'version-0',
      briefId: 'brief-1',
      versionNumber: 0,
      createdAt: '2026-12-17T14:30:00Z',
      trigger: 'initial',
      items: [],
      agreed: false,
    }).success).toBe(false);
  });
});
