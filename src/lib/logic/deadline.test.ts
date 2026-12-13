import { describe, expect, it } from 'vitest';
import { audit } from './audit';
import { hasConfirmedDateOrDuration, isTimelineItemConfirmed } from './deadline';
import { mergeReplyItems, parseReply } from './parseReply';
import { buildQuestions } from './questions';

describe('deadline validation', () => {
  it('accepts concrete dates and concrete durations, and rejects vague phrases', () => {
    expect(hasConfirmedDateOrDuration('2026-12-20')).toBe(true);
    expect(hasConfirmedDateOrDuration('12/20/2026')).toBe(true);
    expect(hasConfirmedDateOrDuration('June 15')).toBe(true);
    expect(hasConfirmedDateOrDuration('By Friday')).toBe(true);
    expect(hasConfirmedDateOrDuration('Tomorrow')).toBe(true);
    expect(hasConfirmedDateOrDuration('End of month')).toBe(true);
    expect(hasConfirmedDateOrDuration('Within 1 week (rush pricing)')).toBe(true);
    expect(hasConfirmedDateOrDuration('2-3 weeks')).toBe(true);
    expect(hasConfirmedDateOrDuration('About a month')).toBe(true);

    expect(hasConfirmedDateOrDuration('')).toBe(false);
    expect(hasConfirmedDateOrDuration('Quickly')).toBe(false);
    expect(hasConfirmedDateOrDuration('ASAP')).toBe(false);
    expect(hasConfirmedDateOrDuration('As soon as possible')).toBe(false);
    expect(hasConfirmedDateOrDuration('Soon')).toBe(false);
    expect(hasConfirmedDateOrDuration('Not sure')).toBe(false);
  });

  it('requires Confirmed label and non-deferred concrete date/duration for isTimelineItemConfirmed', () => {
    expect(
      isTimelineItemConfirmed({
        field: 'timeline',
        label: 'Confirmed',
        value: '2026-12-20',
      }),
    ).toBe(true);

    expect(
      isTimelineItemConfirmed({
        field: 'timeline',
        label: 'Assumed',
        value: '2-3 weeks',
      }),
    ).toBe(false);

    expect(
      isTimelineItemConfirmed({
        field: 'timeline',
        label: 'Confirmed',
        value: 'Quickly',
      }),
    ).toBe(false);

    expect(
      isTimelineItemConfirmed({
        field: 'timeline',
        label: 'Confirmed',
        value: '2-3 weeks',
        deferred: true,
      }),
    ).toBe(false);
  });

  it('forces vague timeline in audit to Unclear even if unclear flag is false', () => {
    const items = audit({
      projectType: 'website',
      items: [
        {
          id: 'tl',
          field: 'timeline',
          category: 'constraint',
          text: 'Soon',
          quote: 'soon',
          unclear: false,
        },
      ],
    });
    const timeline = items.find((item) => item.field === 'timeline');
    expect(timeline?.label).toBe('Unclear');
  });

  it('always includes a deadline question without assumption when deadline is missing or assumed', () => {
    const missingTimelineQuestions = buildQuestions([
      { id: 'pages', field: 'pages', title: 'Pages', label: 'Confirmed', value: '3 pages', source: 'request' },
    ]);
    const tlQuestion = missingTimelineQuestions.find((q) => q.fieldId === 'timeline');
    expect(tlQuestion).toBeDefined();
    expect(tlQuestion?.tier).toBe('must');
    expect(tlQuestion?.assumption).toBeUndefined();

    const assumedTimelineQuestions = buildQuestions([
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Assumed', value: '2 weeks', source: 'user' },
    ]);
    expect(assumedTimelineQuestions.some((q) => q.fieldId === 'timeline')).toBe(true);
  });

  it('rejects vague timeline answers in reply parsing and accepts concrete durations', () => {
    const timelineQuestion = {
      id: 'timeline',
      fieldId: 'timeline',
      text: 'When do you need this?',
      options: ['Within 1 week (rush pricing)', '2-3 weeks', 'About a month'],
      tier: 'must' as const,
    };
    const initialItems = [
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Missing' as const, source: 'checklist' as const },
    ];

    const vagueReply = parseReply('1d: Quickly', [timelineQuestion], initialItems);
    expect(vagueReply.answeredQuestions).toHaveLength(0);
    expect(vagueReply.updatedItems[0].label).toBe('Missing');

    const concreteReply = mergeReplyItems(
      initialItems,
      {
        projectType: 'website',
        items: [
          {
            id: 't1',
            field: 'timeline',
            category: 'constraint',
            text: 'June 15',
            quote: 'by June 15',
            unclear: false,
          },
        ],
      },
      'Need it finished by June 15',
      [timelineQuestion],
    );
    expect(concreteReply.updatedItems[0].label).toBe('Confirmed');
    expect(concreteReply.answeredQuestions).toHaveLength(1);
  });
});
