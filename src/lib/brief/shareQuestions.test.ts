import { describe, expect, it } from 'vitest';
import { ShareQuestionSchema } from '../../types/contracts';
import {
  buildShareQuestions,
  normalizeOptionLabel,
  normalizeShareOptions,
  NOT_SURE_OPTION_ID,
  NOT_SURE_OPTION_LABEL,
  OTHER_OPTION_ID,
  OTHER_OPTION_LABEL,
} from './shareQuestions';

describe('shareQuestions', () => {
  it('appends exactly one Other and one Not sure last, in that order', () => {
    const [question] = buildShareQuestions([
      {
        id: 'q-deliverables',
        text: 'What deliverables do you need?',
        options: ['Landing page', 'Full website'],
      },
    ]);

    expect(question.options).toEqual([
      { id: 'Landing page', label: 'Landing page' },
      { id: 'Full website', label: 'Full website' },
      { id: OTHER_OPTION_ID, label: OTHER_OPTION_LABEL },
      { id: NOT_SURE_OPTION_ID, label: NOT_SURE_OPTION_LABEL },
    ]);
  });

  it('never yields more than one Other or Not sure when input already contains them', () => {
    const built = buildShareQuestions([
      {
        id: 'q-budget',
        text: 'What is your budget?',
        options: [
          'Not sure',
          'Fixed amount',
          'Other',
          '  other  ',
          'Range',
          'NOT   SURE',
          'Not sure yet',
        ],
      },
      {
        id: 'q-timeline',
        text: 'When do you need it?',
        options: ['other', 'not-sure', 'not_sure', 'notsure'],
      },
    ]);

    for (const question of built) {
      const ids = question.options.map((opt) => opt.id);
      const normalizedLabels = question.options.map((opt) => normalizeOptionLabel(opt.label));

      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(normalizedLabels).size).toBe(normalizedLabels.length);

      expect(normalizedLabels.filter((label) => label === 'other')).toHaveLength(1);
      expect(normalizedLabels.filter((label) => label === 'not sure')).toHaveLength(1);

      expect(question.options.slice(-2)).toEqual([
        { id: OTHER_OPTION_ID, label: OTHER_OPTION_LABEL },
        { id: NOT_SURE_OPTION_ID, label: NOT_SURE_OPTION_LABEL },
      ]);
    }

    expect(built[0].options.map((opt) => opt.label)).toEqual([
      'Fixed amount',
      'Range',
      'Not sure yet',
      'Other',
      'Not sure',
    ]);

    expect(built[1].options).toEqual([
      { id: OTHER_OPTION_ID, label: OTHER_OPTION_LABEL },
      { id: NOT_SURE_OPTION_ID, label: NOT_SURE_OPTION_LABEL },
    ]);
  });

  it('deduplicates regular options by both option id and normalized label', () => {
    const normalized = normalizeShareOptions([
      { id: 'opt-a', label: 'Weekly updates' },
      { id: 'opt-a', label: 'Duplicate id entry' },
      { id: 'opt-b', label: '  weekly   updates ' },
      { id: 'opt-c', label: 'Milestone updates' },
      { id: 'custom-other', label: 'Other' },
      { id: 'other', label: 'Other' },
      { id: 'not_sure', label: 'Not sure' },
      { id: 'not-sure', label: 'Not sure' },
    ]);

    expect(normalized).toEqual([
      { id: 'opt-a', label: 'Weekly updates' },
      { id: 'opt-c', label: 'Milestone updates' },
      { id: OTHER_OPTION_ID, label: OTHER_OPTION_LABEL },
      { id: NOT_SURE_OPTION_ID, label: NOT_SURE_OPTION_LABEL },
    ]);
  });

  it('round-trips built ShareQuestion objects through ShareQuestionSchema and JSON', () => {
    const built = buildShareQuestions([
      {
        id: 'item-hosting',
        text: 'Do you already have hosting?',
        options: ['Yes', 'No', 'no', 'Other', 'Not sure'],
      },
      {
        id: 'timeline',
        text: 'When should we launch?',
        options: [],
      },
    ]);

    for (const question of built) {
      const parsed = ShareQuestionSchema.safeParse(question);
      expect(parsed.success).toBe(true);
      if (!parsed.success) continue;

      const jsonRoundTrip = JSON.parse(JSON.stringify(parsed.data));
      expect(ShareQuestionSchema.parse(jsonRoundTrip)).toEqual(question);
    }
  });
});
