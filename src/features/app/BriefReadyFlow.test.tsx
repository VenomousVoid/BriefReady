import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { BriefProvider } from '../../context/BriefContext';
import BriefReadyFlow from './BriefReadyFlow';
import { OriginalRequest, ScreenTwo } from './ScreenTwo';
import { buildClientMessage, computeItemChanges } from './clientMessage';
import type { AuditItem, Question } from '../../types';

describe('buildClientMessage', () => {
  it('numbers questions, letters every option, and explains Other and reply syntax', () => {
    const questions: Question[] = [
      {
        id: 'q1',
        fieldId: 'timeline',
        text: 'When do you need it?',
        options: ['Within a week', 'About a month'],
        tier: 'must',
      },
    ];

    const message = buildClientMessage(questions, {});

    expect(message).toContain('1. When do you need it?');
    expect(message).toContain('   a) Within a week');
    expect(message).toContain('   b) About a month');
    expect(message).toContain('   c) Other');
    expect(message).toContain('   d) Not sure');
    expect(message).toContain('Reply like: 1b, 2a.');
    expect(message).toContain('For Other, use 1c: your detail.');
  });
});

describe('OriginalRequest', () => {
  it('renders the original text rather than a restored masked copy', () => {
    const rawText = 'I am Aryan Mehta.';
    const markup = renderToStaticMarkup(createElement(OriginalRequest, { text: rawText }));

    expect(markup).toContain(rawText);
    expect(markup).not.toContain('[[PERSON_1]]');
  });
});

describe('computeItemChanges', () => {
  it('marks answers to Missing/Unclear as Answered, new items as New, confirmed edits as Updated, and deferred as Deferred', () => {
    const prev: AuditItem[] = [
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear', value: 'Soon', quote: 'soon', source: 'request' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Missing', source: 'checklist' },
      { id: 'style', field: 'style', title: 'Style', label: 'Confirmed', value: 'Minimal', quote: 'minimal', source: 'request' },
    ];
    const next: AuditItem[] = [
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Confirmed', value: 'June 15', quote: 'June 15', source: 'client_reply' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Confirmed', value: '₹50,000', quote: '50,000', source: 'client_reply' },
      { id: 'style', field: 'style', title: 'Style', label: 'Confirmed', value: 'Bold', quote: 'bold', source: 'client_reply' },
      { id: 'instagram', field: 'other', title: 'Instagram feed', label: 'Confirmed', value: 'Instagram feed', quote: 'Instagram feed', source: 'client_reply' },
      { id: 'hindi', field: 'other', title: 'Hindi version', label: 'Unclear', value: 'Hindi version can wait', quote: 'Hindi version can wait', source: 'client_reply', deferred: true },
    ];

    expect(computeItemChanges(prev, next)).toEqual({
      timeline: 'Answered',
      budget: 'Answered',
      style: 'Updated',
      instagram: 'New',
      hindi: 'Deferred',
    });
  });
});

describe('Two-screen UI rendering', () => {
  it('renders Screen 1 with requested headline, subtitle, input, masked preview, Analyze button, and no logo or B mark', () => {
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(BriefProvider, null, createElement(BriefReadyFlow)),
      ),
    );

    expect(markup).toContain('BriefReady');
    expect(markup).toContain('Make it make sense.');
    expect(markup).toContain(
      'Paste your client&#x27;s message to see what&#x27;s clear, what&#x27;s missing and what to ask next. Hidden values stay in your browser; only the masked preview is sent for analysis.',
    );
    expect(markup).toContain('Client message');
    expect(markup).toContain('Masked preview');
    expect(markup).toContain('>Analyze<');
    expect(markup).not.toContain('brand-mark');
    expect(markup).not.toContain('>B<');
  });

  it('renders Screen 2 with hidden quotes by default, Show quotes toggle, More details button above Add client reply, deduplicated titles, and field titles in changes', () => {
    const items: AuditItem[] = [
      { id: 'website', field: 'website', title: 'Website', label: 'Confirmed', value: 'Cafe site', quote: 'Need a modern cafe website', source: 'request' },
      { id: 'menu', field: 'menu', title: 'Menu', label: 'Confirmed', value: 'Menu', quote: 'Menu', source: 'request' },
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear', value: 'Quickly', quote: 'quickly', source: 'request' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Missing', source: 'checklist' },
      { id: 'booking', field: 'contact', title: 'Contact or booking', label: 'Confirmed', value: 'Booking form', quote: 'booking form', source: 'client_reply' },
    ];
    const questions: Question[] = [
      { id: 'q-budget', fieldId: 'budget', text: 'What is your budget?', options: ['Under $1000', '$1000-$5000'], tier: 'must' },
    ];

    const hiddenQuotesMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        rawText: 'Need a website quickly, etc.',
        isSampleMode: false,
        manualFallback: false,
        showQuotes: false,
        visibleAuditItems: items,
        pendingQuestions: questions,
        itemChanges: { timeline: 'Answered', booking: 'New' },
        tokenMap: {},
        draftAnswers: {},
        otherDrafts: {},
        readinessResult: { score: 60, settled: 2, total: 4, blockers: [] },
        flags: [{ kind: 'open_ended', quote: 'etc.', why: 'Open-ended list (etc)' }],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [
          { kind: 'answered', field: 'contact', title: 'Contact or booking', quote: 'booking form' },
        ],
        briefCopyStatus: '',
        questionsCopyStatus: '',
        copyError: '',
        replyButtonRef: { current: null },
        onToggleShowQuotes: () => {},
        onCopyBrief: () => {},
        onCopyQuestions: () => {},
        onSelectDraftAnswer: () => {},
        onChangeOtherDraft: () => {},
        onUseAssumption: () => {},
        onOpenReply: () => {},
      }),
    );

    expect(hiddenQuotesMarkup).toContain('Original message');
    expect(hiddenQuotesMarkup).toContain('Confirmed');
    expect(hiddenQuotesMarkup).toContain('Unclear');
    expect(hiddenQuotesMarkup).toContain('Not mentioned');
    expect(hiddenQuotesMarkup).toContain('Show quotes');
    expect(hiddenQuotesMarkup).toContain('Copy brief');
    expect(hiddenQuotesMarkup).toContain('Copy questions');
    expect(hiddenQuotesMarkup).toContain('Add client reply');
    expect(hiddenQuotesMarkup).toContain('Answered');
    expect(hiddenQuotesMarkup).toContain('New');
    expect(hiddenQuotesMarkup).toContain('<details class="more-details">');
    expect(hiddenQuotesMarkup).toContain('More details');
    expect(hiddenQuotesMarkup).not.toContain('<details class="more-details" open');
    // More details sits above Add client reply
    expect(hiddenQuotesMarkup.indexOf('More details')).toBeLessThan(
      hiddenQuotesMarkup.indexOf('Add client reply'),
    );
    // Quotes hidden by default
    expect(hiddenQuotesMarkup).not.toContain('<blockquote class="item-quote">');
    expect(hiddenQuotesMarkup).not.toContain('Need a modern cafe website');
    expect(hiddenQuotesMarkup).not.toContain('“booking form”');
    // Deduplicated Menu title/value and Flag (etc)
    expect(hiddenQuotesMarkup).not.toContain('<p class="audit-value">Menu</p>');
    expect(hiddenQuotesMarkup).not.toContain('(etc) (etc.)');
    // Field title shown instead of raw field id
    expect(hiddenQuotesMarkup).toContain('Contact or booking');

    const shownQuotesMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        rawText: 'Need a website quickly, etc.',
        isSampleMode: false,
        manualFallback: false,
        showQuotes: true,
        visibleAuditItems: items,
        pendingQuestions: questions,
        itemChanges: { timeline: 'Answered', booking: 'New' },
        tokenMap: {},
        draftAnswers: {},
        otherDrafts: {},
        readinessResult: { score: 60, settled: 2, total: 4, blockers: [] },
        flags: [{ kind: 'open_ended', quote: 'etc.', why: 'Open-ended list (etc)' }],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [
          { kind: 'answered', field: 'contact', title: 'Contact or booking', quote: 'booking form' },
        ],
        briefCopyStatus: '',
        questionsCopyStatus: '',
        copyError: '',
        replyButtonRef: { current: null },
        onToggleShowQuotes: () => {},
        onCopyBrief: () => {},
        onCopyQuestions: () => {},
        onSelectDraftAnswer: () => {},
        onChangeOtherDraft: () => {},
        onUseAssumption: () => {},
        onOpenReply: () => {},
      }),
    );

    expect(shownQuotesMarkup).toContain('<blockquote class="item-quote">Need a modern cafe website</blockquote>');
    expect(shownQuotesMarkup).toContain('“booking form”');
    expect(shownQuotesMarkup).not.toContain('(etc) (etc.)');
  });

  it('renders Screen 2 with cafe sample data cleanly and without logo or B mark', async () => {
    const cafe = await import('../../fixtures/cafe');
    const { buildQuestions } = await import('../../lib/logic/questions');
    const { readiness } = await import('../../lib/logic/readiness');
    const { findFlags } = await import('../../lib/logic/flags');
    const sampleQuestions = buildQuestions(cafe.auditItems);

    const ssrFlow = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(BriefProvider, null, createElement(BriefReadyFlow, { sampleData: true })),
      ),
    );
    expect(ssrFlow).toContain('BriefReady');
    expect(ssrFlow).not.toContain('brand-mark');

    const markup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        rawText: cafe.raw,
        isSampleMode: true,
        manualFallback: false,
        showQuotes: false,
        visibleAuditItems: cafe.auditItems,
        pendingQuestions: sampleQuestions.filter((q) => {
          const item = cafe.auditItems.find((i) => i.field === q.fieldId);
          return item && (item.label === 'Missing' || item.label === 'Unclear' || item.label === 'Assumed') && !q.answer;
        }),
        itemChanges: {},
        tokenMap: cafe.maskResult.tokenMap,
        draftAnswers: {},
        otherDrafts: {},
        readinessResult: readiness(cafe.auditItems),
        flags: findFlags(cafe.maskResult.maskedText),
        extractResponse: cafe.extractResponse,
        scopeChanges: [],
        briefCopyStatus: '',
        questionsCopyStatus: '',
        copyError: '',
        replyButtonRef: { current: null },
        onToggleShowQuotes: () => {},
        onCopyBrief: () => {},
        onCopyQuestions: () => {},
        onSelectDraftAnswer: () => {},
        onChangeOtherDraft: () => {},
        onUseAssumption: () => {},
        onOpenReply: () => {},
      }),
    );

    expect(markup).toContain('Sample data (not a real client)');
    expect(markup).toContain('Original message');
    expect(markup).toContain('Not mentioned');
    expect(markup).not.toContain('brand-mark');
  });
});
