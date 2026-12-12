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
  it('marks newly added items as New and changed items as Updated', () => {
    const prev: AuditItem[] = [
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear', value: 'Soon', quote: 'soon', source: 'request' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Confirmed', value: '$1000', quote: '$1000', source: 'request' },
    ];
    const next: AuditItem[] = [
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Confirmed', value: 'June 15', quote: 'June 15', source: 'client_reply' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Confirmed', value: '$1000', quote: '$1000', source: 'request' },
      { id: 'booking', field: 'contact', title: 'Contact or booking', label: 'Confirmed', value: 'Online booking', quote: 'online booking', source: 'client_reply' },
    ];

    expect(computeItemChanges(prev, next)).toEqual({
      timeline: 'Updated',
      booking: 'New',
    });
  });
});

describe('Two-screen UI rendering', () => {
  it('renders Screen 1 with input, masked preview, Analyze button, and no logo or B mark', () => {
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(BriefProvider, null, createElement(BriefReadyFlow)),
      ),
    );

    expect(markup).toContain('BriefReady');
    expect(markup).toContain('Client message');
    expect(markup).toContain('Masked preview');
    expect(markup).toContain('>Analyze<');
    expect(markup).not.toContain('brand-mark');
    expect(markup).not.toContain('>B<');
  });

  it('renders Screen 2 with Not mentioned label, Copy brief, Copy questions, Add client reply, Updated/New tags, and collapsed More details', () => {
    const items: AuditItem[] = [
      { id: 'website', field: 'website', title: 'Website', label: 'Confirmed', value: 'Cafe site', quote: 'Need a website', source: 'request' },
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear', value: 'Quickly', quote: 'quickly', source: 'request' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Missing', source: 'checklist' },
      { id: 'booking', field: 'contact', title: 'Contact or booking', label: 'Confirmed', value: 'Booking form', quote: 'booking form', source: 'client_reply' },
    ];
    const questions: Question[] = [
      { id: 'q-budget', fieldId: 'budget', text: 'What is your budget?', options: ['Under $1000', '$1000-$5000'], tier: 'must' },
    ];

    const markup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        rawText: 'Need a website quickly.',
        isSampleMode: false,
        manualFallback: false,
        visibleAuditItems: items,
        pendingQuestions: questions,
        itemChanges: { timeline: 'Updated', booking: 'New' },
        tokenMap: {},
        replyTokenMap: {},
        draftAnswers: {},
        otherDrafts: {},
        readinessResult: { score: 60, settled: 2, total: 4, blockers: [] },
        flags: [],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [],
        briefCopyStatus: '',
        questionsCopyStatus: '',
        copyError: '',
        replyButtonRef: { current: null },
        onCopyBrief: () => {},
        onCopyQuestions: () => {},
        onSelectDraftAnswer: () => {},
        onChangeOtherDraft: () => {},
        onUseAssumption: () => {},
        onOpenReply: () => {},
      }),
    );

    expect(markup).toContain('Original message');
    expect(markup).toContain('Confirmed');
    expect(markup).toContain('Unclear');
    expect(markup).toContain('Not mentioned');
    expect(markup).toContain('Copy brief');
    expect(markup).toContain('Copy questions');
    expect(markup).toContain('Add client reply');
    expect(markup).toContain('Updated');
    expect(markup).toContain('New');
    expect(markup).toContain('<details class="more-details">');
    expect(markup).toContain('More details');
    expect(markup).not.toContain('<details class="more-details" open');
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
        visibleAuditItems: cafe.auditItems,
        pendingQuestions: sampleQuestions.filter((q) => {
          const item = cafe.auditItems.find((i) => i.field === q.fieldId);
          return item && (item.label === 'Missing' || item.label === 'Unclear' || item.label === 'Assumed') && !q.answer;
        }),
        itemChanges: {},
        tokenMap: cafe.maskResult.tokenMap,
        replyTokenMap: {},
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
