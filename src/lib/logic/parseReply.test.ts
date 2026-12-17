import { describe, expect, it } from 'vitest';
import { mergeReplyItems, parseReply } from './parseReply';
import type { Question, AuditItem, ExtractResponse } from '../../types';

describe('parseReply', () => {
  it('should extract answers from client reply', () => {
    const questions: Question[] = [
      {
        id: 'q1',
        fieldId: 'timeline',
        text: 'When do you need this?',
        options: ['Within 1 week', '2-3 weeks', 'About a month'],
        tier: 'must',
      },
      {
        id: 'q2',
        fieldId: 'style',
        text: 'What style do you prefer?',
        options: ['Minimal and light', 'Dark and premium', 'Bold and colourful'],
        tier: 'should',
      },
    ];

    const currentAuditItems: AuditItem[] = [
      {
        id: 'timeline',
        field: 'timeline',
        title: 'Timeline',
        label: 'Missing',
        source: 'checklist',
      },
    ];

    const replyText = `
      Hi! Thanks for the questions.
      I need it within 1 week if possible.
      I prefer a minimal and light style.
    `;

    const { updatedItems, answeredQuestions } = parseReply(
      replyText,
      questions,
      currentAuditItems
    );

    expect(answeredQuestions).toHaveLength(2);
    expect(answeredQuestions[0].answer).toBe('Within 1 week');
    expect(answeredQuestions[1].answer).toBe('Minimal and light');

    const timelineItem = updatedItems.find((item) => item.field === 'timeline');
    expect(timelineItem?.label).toBe('Confirmed');
    expect(timelineItem?.value).toBe('Within 1 week');
    expect(timelineItem?.source).toBe('client_reply');
  });

  it('should handle replies with no matching answers', () => {
    const questions: Question[] = [
      {
        id: 'q1',
        fieldId: 'budget',
        text: 'What is your budget?',
        options: ['Under $1000', '$1000-$5000', 'Over $5000'],
        tier: 'must',
      },
    ];

    const currentAuditItems: AuditItem[] = [];
    const replyText = 'I am not sure about the budget yet.';

    const { answeredQuestions } = parseReply(replyText, questions, currentAuditItems);

    expect(answeredQuestions).toHaveLength(0);
  });

  it('matches numbered letter answers', () => {
    const questions: Question[] = [
      { id: 'q1', fieldId: 'budget', text: 'Budget?', options: ['Under $1000', 'Over $1000'], tier: 'must' },
      { id: 'q2', fieldId: 'style', text: 'Style?', options: ['Minimal', 'Bold'], tier: 'should' },
    ];

    const { answeredQuestions } = parseReply('1b, 2a', questions, []);

    expect(answeredQuestions.map((question) => question.answer)).toEqual(['Over $1000', 'Minimal']);
  });

  it('accepts a specified Other answer but never confirms Not sure', () => {
    const questions: Question[] = [
      { id: 'q1', fieldId: 'scope', text: 'What else?', options: ['A', 'B'], tier: 'must' },
      { id: 'q2', fieldId: 'budget', text: 'Budget?', options: ['Fixed', 'Not sure yet'], tier: 'should' },
    ];

    const result = parseReply('1c: add a booking page, 2b', questions, []);

    expect(result.answeredQuestions).toHaveLength(1);
    expect(result.answeredQuestions[0].answer).toBe('Other: add a booking page');
    expect(result.updatedItems[0].quote).toBe('add a booking page');
  });

  it('does not confirm substring matches or unsure replies', () => {
    const questions: Question[] = [
      { id: 'q1', fieldId: 'decision', text: 'Proceed?', options: ['No', 'Yes'], tier: 'must' },
    ];

    expect(parseReply('I do not know yet', questions, []).answeredQuestions).toHaveLength(0);
    expect(parseReply('Not sure', questions, []).answeredQuestions).toHaveLength(0);
  });

  it('should preserve existing audit items', () => {
    const questions: Question[] = [];
    const currentAuditItems: AuditItem[] = [
      {
        id: 'existing',
        field: 'website',
        title: 'Website',
        label: 'Confirmed',
        value: 'Modern website',
        source: 'request',
      },
    ];

    const replyText = 'Thanks!';

    const { updatedItems } = parseReply(replyText, questions, currentAuditItems);

    expect(updatedItems).toHaveLength(1);
    expect(updatedItems[0].id).toBe('existing');
    expect(updatedItems[0].label).toBe('Confirmed');
  });
});

describe('mergeReplyItems', () => {
  it('merges quote-verified free-text client reply items into the checklist while keeping 1b, 2a parsing', () => {
    const questions: Question[] = [
      { id: 'q1', fieldId: 'budget', text: 'Budget?', options: ['Under $1000', 'Over $1000'], tier: 'must' },
      { id: 'q2', fieldId: 'style', text: 'Style?', options: ['Minimal', 'Bold'], tier: 'should' },
      { id: 'q3', fieldId: 'timeline', text: 'Timeline?', options: ['1 week', '1 month'], tier: 'must' },
    ];
    const currentAuditItems: AuditItem[] = [
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Missing', source: 'checklist' },
      { id: 'style', field: 'style', title: 'Style', label: 'Missing', source: 'checklist' },
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear', value: 'Quickly', quote: 'quickly', source: 'request' },
    ];

    const replyText = '1b, 2a. We need this launched by June 15 and also want an online booking form.';
    const parsed = parseReply(replyText, questions, currentAuditItems);

    const extractedReply: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'reply-timeline',
          category: 'date',
          field: 'timeline',
          text: 'June 15 launch',
          quote: 'launched by June 15',
          unclear: false,
        },
        {
          id: 'reply-booking',
          category: 'feature',
          field: 'contact',
          text: 'Online booking form',
          quote: 'online booking form',
          unclear: false,
        },
        {
          id: 'reply-unverified',
          category: 'constraint',
          field: 'pages',
          text: '10 pages',
          quote: 'quote not in reply text',
          unclear: false,
        },
      ],
    };

    const merged = mergeReplyItems(parsed.updatedItems, extractedReply, replyText, questions);

    expect(parsed.answeredQuestions.map((q) => q.answer)).toEqual(['Over $1000', 'Minimal']);
    expect(merged.updatedItems.find((i) => i.field === 'budget')).toMatchObject({
      label: 'Confirmed',
      value: 'Over $1000',
      source: 'client_reply',
    });
    expect(merged.updatedItems.find((i) => i.field === 'style')).toMatchObject({
      label: 'Confirmed',
      value: 'Minimal',
      source: 'client_reply',
    });
    expect(merged.updatedItems.find((i) => i.field === 'timeline')).toMatchObject({
      label: 'Confirmed',
      value: 'June 15 launch',
      quote: 'launched by June 15',
      source: 'client_reply',
    });
    expect(merged.updatedItems.find((i) => i.field === 'contact')).toMatchObject({
      label: 'Confirmed',
      value: 'Online booking form',
      quote: 'online booking form',
      source: 'client_reply',
    });
    expect(merged.updatedItems.find((i) => i.field === 'pages')).toMatchObject({
      label: 'Unclear',
      source: 'client_reply',
    });
    expect(merged.answeredQuestions.map((q) => q.fieldId)).toContain('timeline');
  });

  it('marks "can wait" and "later" reply items as deferred and never Confirmed', () => {
    const currentAuditItems: AuditItem[] = [
      { id: 'payments', field: 'payments', title: 'Online payments', label: 'Missing', source: 'checklist' },
    ];
    const replyText = 'We want an Instagram feed. Hindi version can wait. Online payments later.';
    const extractedReply: ExtractResponse = {
      projectType: 'website',
      items: [
        { id: 'ig', category: 'feature', field: 'other', text: 'Instagram feed', quote: 'Instagram feed', unclear: false },
        { id: 'hindi', category: 'feature', field: 'other', text: 'Hindi version', quote: 'Hindi version', unclear: false },
        { id: 'payments', category: 'feature', field: 'payments', text: 'Online payments later', quote: 'Online payments later', unclear: false },
      ],
    };

    const merged = mergeReplyItems(currentAuditItems, extractedReply, replyText, []);

    expect(merged.updatedItems.find((i) => i.id === 'ig')).toMatchObject({
      label: 'Confirmed',
      title: 'Instagram feed',
    });
    const hindi = merged.updatedItems.find((i) => i.id === 'hindi');
    expect(hindi?.deferred).toBe(true);
    expect(hindi?.label).not.toBe('Confirmed');

    const payments = merged.updatedItems.find((i) => i.id === 'payments');
    expect(payments?.deferred).toBe(true);
    expect(payments?.label).not.toBe('Confirmed');
  });

  it('prevents a new phone number in a reply from overwriting unrelated fields or booking features', () => {
    const currentAuditItems: AuditItem[] = [
      { id: 'item-1', field: 'timeline', title: 'Timeline', label: 'Confirmed', value: 'June 15', quote: 'June 15', source: 'request' },
      { id: 'contact', field: 'contact', title: 'Contact or booking', label: 'Confirmed', value: 'Online booking form', quote: 'online booking form', source: 'request' },
    ];
    const replyText = 'My new number is [[PHONE_2]].';
    const extractedReply: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'item-1',
          category: 'responsibility',
          field: 'timeline',
          text: 'New number [[PHONE_2]]',
          quote: 'new number is [[PHONE_2]]',
          unclear: false,
        },
      ],
    };

    const merged = mergeReplyItems(currentAuditItems, extractedReply, replyText, []);

    expect(merged.updatedItems.find((i) => i.field === 'timeline')?.value).toBe('June 15');
    expect(merged.updatedItems.find((i) => i.field === 'contact')?.value).toBe('Online booking form');
    expect(merged.updatedItems.some((i) => i.value === 'New number [[PHONE_2]]')).toBe(true);
  });
});

describe('Hinglish reply parser (Stage 3c)', () => {
  it('handles affirmative ("haan theek hai", "ha ji") and negative ("nahi", "nhi chahiye") replies cleanly', () => {
    const yesNoQ: Question[] = [
      { id: 'q1', fieldId: 'confirm', text: 'Proceed?', options: ['No', 'Yes'], tier: 'should' },
    ];
    const loginQ: Question[] = [
      { id: 'login', fieldId: 'login', text: 'Need login?', options: ['No', 'Email and password'], tier: 'should' },
    ];

    expect(parseReply('haan theek hai', yesNoQ, []).answeredQuestions[0]?.answer).toBe('Yes');
    expect(parseReply('ha ji', yesNoQ, []).answeredQuestions[0]?.answer).toBe('Yes');
    expect(parseReply('nahi', loginQ, []).answeredQuestions[0]?.answer).toBe('No');
    expect(parseReply('nhi chahiye', loginQ, []).answeredQuestions[0]?.answer).toBe('No');

    // Affirmative also confirms non-negative assumptions and suggested relative dates
    const timelineSuggested: Question[] = [
      {
        id: 'timeline',
        fieldId: 'timeline',
        text: 'When do you need this?',
        options: ['Within 1 week (rush pricing)', '2-3 weeks', 'About a month'],
        tier: 'must',
        suggestedDate: '2026-12-24',
        suggestedDateLabel: 'agle hafte',
      },
    ];
    expect(parseReply('ha ji', timelineSuggested, []).answeredQuestions[0]?.answer).toBe('2026-12-24');
  });

  it('handles "option B", "b wala", "15 tak chahiye", and "budget 55 hazaar"', () => {
    const styleQ: Question[] = [
      { id: 'style', fieldId: 'style', text: 'Style?', options: ['Minimal and light', 'Dark and premium', 'Bold'], tier: 'should' },
    ];
    expect(parseReply('option B', styleQ, []).answeredQuestions[0]?.answer).toBe('Dark and premium');
    expect(parseReply('b wala', styleQ, []).answeredQuestions[0]?.answer).toBe('Dark and premium');

    const timelineQ: Question[] = [
      { id: 'timeline', fieldId: 'timeline', text: 'When?', options: ['Within 1 week', '2-3 weeks'], tier: 'must' },
    ];
    const today = new Date(2026, 11, 10); // Dec 10, 2026 -> 15 tak => 2026-12-15
    const dateParsed = parseReply('15 tak chahiye', timelineQ, [], today);
    expect(dateParsed.answeredQuestions[0]?.answer).toBe('2026-12-15');
    expect(dateParsed.updatedItems.find((i) => i.field === 'timeline')).toMatchObject({
      label: 'Confirmed',
      value: '2026-12-15',
      quote: '15 tak chahiye',
    });

    const budgetQ: Question[] = [
      { id: 'budget', fieldId: 'budget', text: 'Budget?', options: ['A fixed amount', 'A range', 'Not sure yet'], tier: 'must' },
    ];
    const budgetParsed = parseReply('budget 55 hazaar', budgetQ, []);
    expect(budgetParsed.answeredQuestions[0]?.answer).toBe('55 hazaar');
    expect(budgetParsed.updatedItems.find((i) => i.field === 'budget')).toMatchObject({
      label: 'Confirmed',
      value: '55 hazaar',
      quote: 'budget 55 hazaar',
    });
  });

  it('maps "pata nahi" to unresolved Not sure and leaves "baad mein batata hoon" unresolved', () => {
    const questions: Question[] = [
      { id: 'login', fieldId: 'login', text: 'Login?', options: ['No', 'Email'], tier: 'should' },
      { id: 'budget', fieldId: 'budget', text: 'Budget?', options: ['Fixed', 'Range'], tier: 'must' },
    ];
    const initial: AuditItem[] = [
      { id: 'login', field: 'login', title: 'User accounts', label: 'Missing', source: 'checklist' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Missing', source: 'checklist' },
    ];

    const pataNahi = parseReply('pata nahi', questions, initial);
    expect(pataNahi.answeredQuestions).toHaveLength(0);
    expect(pataNahi.updatedItems).toEqual(initial);

    const baadMein = parseReply('baad mein batata hoon', questions, initial);
    expect(baadMein.answeredQuestions).toHaveLength(0);
    expect(baadMein.updatedItems).toEqual(initial);
  });

  it('masks sensitive personal info in replies before parsing or saving quotes', () => {
    const scopeQ: Question[] = [
      { id: 'scope', fieldId: 'contact', text: 'How to contact?', options: ['Form', 'Phone'], tier: 'should' },
    ];
    const parsed = parseReply(
      '1c: mera naam rohit hai aur 9876543210 pe call karna',
      scopeQ,
      [],
    );

    expect(parsed.answeredQuestions).toHaveLength(1);
    expect(parsed.answeredQuestions[0].answer).not.toContain('rohit');
    expect(parsed.answeredQuestions[0].answer).not.toContain('9876543210');
    expect(parsed.updatedItems[0].quote).toContain('[[PERSON_1]]');
    expect(parsed.updatedItems[0].quote).toContain('[[PHONE_1]]');
  });
});
