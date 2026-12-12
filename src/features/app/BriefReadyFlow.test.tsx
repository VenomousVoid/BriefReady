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

  it('renders Screen 2 Project brief as closed <details> rows with own item names, category/value/quote details, Expand all, and Include quotes when copying', () => {
    const items: AuditItem[] = [
      { id: 'website', field: 'website', title: 'Website', label: 'Confirmed', value: 'Cafe site', quote: 'Need a modern cafe website', source: 'request' },
      { id: 'menu', field: 'content', title: 'Text and images', label: 'Confirmed', value: 'Menu', quote: 'Menu', source: 'request' },
      { id: 'gallery', field: 'content', title: 'Text and images', label: 'Confirmed', value: 'Gallery', quote: 'gallery', source: 'request' },
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear', value: 'Quickly', quote: 'quickly', source: 'request' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Missing', source: 'checklist' },
      { id: 'booking', field: 'contact', title: 'Contact or booking', label: 'Confirmed', value: 'Online booking', quote: 'online booking', source: 'client_reply' },
    ];
    const questions: Question[] = [
      { id: 'q-budget', fieldId: 'budget', text: 'What is your budget?', options: ['Under $1000', '$1000-$5000'], tier: 'must' },
    ];

    const markup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        rawText: 'Need a website quickly, etc.',
        isSampleMode: false,
        manualFallback: false,
        includeQuotesWhenCopying: false,
        visibleAuditItems: items,
        pendingQuestions: questions,
        itemChanges: { timeline: 'Updated', booking: 'New' },
        tokenMap: {},
        draftAnswers: {},
        otherDrafts: {},
        readinessResult: { score: 60, settled: 2, total: 4, blockers: [] },
        flags: [{ kind: 'open_ended', quote: 'etc.', why: 'Open-ended list (etc)' }],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [
          { kind: 'answered', field: 'contact', title: 'Contact or booking', quote: 'online booking' },
        ],
        briefCopyStatus: '',
        questionsCopyStatus: '',
        copyError: '',
        replyButtonRef: { current: null },
        onToggleIncludeQuotesWhenCopying: () => {},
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
    expect(markup).toContain('Expand all');
    expect(markup).toContain('Include quotes when copying');
    expect(markup).not.toContain('Show quotes');
    expect(markup).toContain('Copy brief');
    expect(markup).toContain('Copy questions');
    expect(markup).toContain('Add client reply');
    expect(markup).toContain('Updated');
    expect(markup).toContain('New');
    expect(markup).toContain('<details class="brief-row-details">');
    expect(markup).not.toContain('<details class="brief-row-details" open');
    expect(markup).toContain('<details class="more-details">');
    expect(markup).toContain('More details');
    expect(markup).not.toContain('<details class="more-details" open');
    expect(markup.indexOf('More details')).toBeLessThan(markup.indexOf('Add client reply'));

    // Closed summary shows item's own name for Menu, Gallery, Online booking (never Text and images for Menu/Gallery)
    expect(markup).toContain('<strong class="item-title">Menu</strong>');
    expect(markup).toContain('<strong class="item-title">Gallery</strong>');
    expect(markup).toContain('<strong class="item-title">Online booking</strong>');
    expect(markup).not.toContain('<strong class="item-title">Text and images</strong>');

    // Open body has category, value when differing from name, and quote or "No direct quote in message."
    expect(markup).toContain('Category:</span> Contact or booking');
    expect(markup).toContain('Value:</span> Cafe site');
    expect(markup).not.toContain('Value:</span> Menu');
    expect(markup).not.toContain('Value:</span> Online booking');
    expect(markup).toContain('<blockquote class="item-quote">Need a modern cafe website</blockquote>');
    expect(markup).toContain('No direct quote in message.');
    expect(markup).not.toContain('(etc) (etc.)');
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
        includeQuotesWhenCopying: false,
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
        onToggleIncludeQuotesWhenCopying: () => {},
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

  it('renders Screen 2 save controls for guest vs signed-in, privacy notice, and missing token map banner', async () => {
    const { AuthProvider } = await import('../../context/AuthContext');
    const { SiteHeader } = await import('./SiteHeader');
    const { DashboardListView } = await import('../dashboard/DashboardPage');

    const baseProps = {
      rawText: 'Hi [[PERSON_1]], need a website.',
      isSampleMode: false,
      manualFallback: false,
      includeQuotesWhenCopying: false,
      visibleAuditItems: [],
      pendingQuestions: [],
      itemChanges: {},
      tokenMap: {},
      draftAnswers: {},
      otherDrafts: {},
      readinessResult: { score: 0, settled: 0, total: 4, blockers: [] },
      flags: [],
      extractResponse: { projectType: 'website' as const, items: [] },
      scopeChanges: [],
      briefCopyStatus: '',
      questionsCopyStatus: '',
      copyError: '',
      replyButtonRef: { current: null },
      onToggleIncludeQuotesWhenCopying: () => {},
      onCopyBrief: () => {},
      onCopyQuestions: () => {},
      onSelectDraftAnswer: () => {},
      onChangeOtherDraft: () => {},
      onUseAssumption: () => {},
      onOpenReply: () => {},
    };

    const guestMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        authConfigured: true,
        isSignedIn: false,
        missingTokenMap: true,
      }),
    );
    expect(guestMarkup).toContain('Sign in to save brief');
    expect(guestMarkup).toContain(
      'Only the masked version is saved. Anything you left unhidden is saved as written.',
    );
    expect(guestMarkup).toContain('placeholders are shown instead');

    const signedInMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        authConfigured: true,
        isSignedIn: true,
      }),
    );
    expect(signedInMarkup).toContain('Save brief');
    expect(signedInMarkup).not.toContain('Sign in to save brief');

    const unconfiguredMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        authConfigured: false,
        isSignedIn: false,
      }),
    );
    expect(unconfiguredMarkup).not.toContain('Save brief');
    expect(unconfiguredMarkup).not.toContain('Sign in to save brief');

    const headerGuest = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthProvider,
          { valueOverride: { isConfigured: true, loading: false, user: null } },
          createElement(BriefProvider, null, createElement(SiteHeader)),
        ),
      ),
    );
    expect(headerGuest).toContain('>Sign in<');

    const headerSignedIn = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthProvider,
          {
            valueOverride: {
              isConfigured: true,
              loading: false,
              user: { id: 'u1', name: 'Priya Sharma', avatarUrl: 'https://example.com/a.png', email: 'priya@example.com' },
            },
          },
          createElement(BriefProvider, null, createElement(SiteHeader)),
        ),
      ),
    );
    expect(headerSignedIn).toContain('Priya Sharma');
    expect(headerSignedIn).toContain('>Sign out<');
    expect(headerSignedIn).toContain('/dashboard');

    const dashboardMarkup = renderToStaticMarkup(
      createElement(DashboardListView, {
        briefs: [
          {
            id: 'brief-1',
            user_id: 'u1',
            title: 'Cafe website for [[PERSON_1]]',
            project_type: 'website',
            masked_request: 'Hi [[PERSON_1]]',
            masked_replies: [],
            extract_response: { projectType: 'website', items: [] },
            audit_items: [],
            questions: [],
            agreed_items: [],
            scope_changes: [],
            item_changes: {},
            draft_answers: {},
            other_drafts: {},
            manual_notes: '',
            manual_fallback: false,
            mask_amounts: false,
            created_at: '2026-12-12T10:00:00.000Z',
            updated_at: '2026-12-12T10:00:00.000Z',
          },
        ],
        loading: false,
        error: '',
        confirmDeleteId: 'brief-1',
        deletingId: null,
        userId: 'u1',
        onRetry: () => {},
        onNewBrief: () => {},
        onContinue: () => {},
        onRequestDelete: () => {},
        onCancelDelete: () => {},
        onConfirmDelete: () => {},
      }),
    );
    expect(dashboardMarkup).toContain('Saved briefs');
    expect(dashboardMarkup).toContain('New brief');
    expect(dashboardMarkup).toContain('Cafe website for [[PERSON_1]]');
    expect(dashboardMarkup).toContain('Hidden values not in this browser');
    expect(dashboardMarkup).toContain('Confirm delete');
  });
});
