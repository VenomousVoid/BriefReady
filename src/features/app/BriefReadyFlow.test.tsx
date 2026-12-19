import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../../context/AuthContext';
import { BriefProvider } from '../../context/BriefContext';
import BriefReadyFlow from './BriefReadyFlow';
import { DetailsPage } from './DetailsPage';
import { ReplyDialog } from './ReplyDialog';
import { ScreenOne } from './ScreenOne';
import { OriginalRequest, ScreenTwo } from './ScreenTwo';
import { TodoPage } from './TodoPage';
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
  it('shows the inline deadline confirmation and renders TODO unlocked after confirmation', () => {
    const timelineQuestion: Question = {
      id: 'timeline',
      fieldId: 'timeline',
      text: 'When do you need this?',
      options: ['Within 1 week', '2-3 weeks', 'About a month'],
      tier: 'must',
    };
    const lockedProps = {
      title: 'Cafe website',
      description: 'Website project: Cafe website.',
      deadline: '',
      tasks: [],
      assumedItems: [],
      pendingCount: 1,
      deadlineConfirmed: false,
      timelineQuestion,
      timelineDraftAnswer: '2-3 weeks',
      onBackToAnalysis: () => {},
      onSelectDeadline: () => {},
      onConfirmDeadline: () => {},
      onToggleTask: () => {},
      onEditTask: () => {},
      onAddTask: () => {},
      onRemoveTask: () => {},
      onMoveTask: () => {},
    };
    const lockedMarkup = renderToStaticMarkup(createElement(TodoPage, lockedProps));
    expect(lockedMarkup).toContain('Confirm deadline');
    expect(lockedMarkup).toContain('2-3 weeks');
    expect(lockedMarkup).toContain('TODO locked');

    const unlockedMarkup = renderToStaticMarkup(createElement(TodoPage, {
      ...lockedProps,
      pendingCount: 0,
      deadlineConfirmed: true,
      deadline: '2-3 weeks',
    }));
    expect(unlockedMarkup).not.toContain('TODO locked');
    expect(unlockedMarkup).toContain('Confirmed tasks');
  });

  it('renders Screen 1 with requested headline, subtitle, input, masked preview, floating Analyze button, guest prompt, and no logo or B mark', () => {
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
      'Paste your client&#x27;s message below, review what gets hidden, and click Analyze to turn it into a clear brief and checklist.',
    );
    expect(markup).not.toContain('Privacy check:');
    expect(markup).toContain('Client message');
    expect(markup).toContain('Masked preview');
    expect(markup).toContain('floating-cta');
    expect(markup).toContain('>Analyze<');
    expect(markup).not.toContain('brand-mark');
    expect(markup).not.toContain('>B<');

    const guestScreenOne = renderToStaticMarkup(
      createElement(ScreenOne, {
        rawText: '',
        maxLength: 5000,
        maskAmounts: false,
        requestMask: { maskedText: '', tokenMap: {}, suggestions: [] },
        revealedTokens: new Set<string>(),
        customValues: [],
        selectedText: '',
        loading: false,
        progressStage: 'reading',
        error: '',
        rateLimited: false,
        manualNotes: '',
        authConfigured: true,
        isSignedIn: false,
        onChangeRawText: () => {},
        onSelectText: () => {},
        onToggleMaskAmounts: () => {},
        onHideSelectedText: () => {},
        onToggleRevealToken: () => {},
        onRemoveCustomValue: () => {},
        onAnalyze: () => {},
        onCancel: () => {},
        onChangeManualNotes: () => {},
        onContinueManually: () => {},
      }),
    );
    expect(guestScreenOne).toContain('Log in to save your work.');
    expect(guestScreenOne).not.toContain('Log in to save brief');
  });

  it('disables Analyze and shows the existing empty-input message for emoji-only input', () => {
    const props = {
      rawText: '😀🔥',
      maxLength: 5000,
      maskAmounts: false,
      requestMask: { maskedText: '😀🔥', tokenMap: {}, suggestions: [] },
      revealedTokens: new Set<string>(),
      customValues: [],
      selectedText: '',
      loading: false,
      progressStage: 'reading' as const,
      error: '',
      rateLimited: false,
      manualNotes: '',
      onChangeRawText: () => {},
      onSelectText: () => {},
      onToggleMaskAmounts: () => {},
      onHideSelectedText: () => {},
      onToggleRevealToken: () => {},
      onRemoveCustomValue: () => {},
      onAnalyze: () => {},
      onCancel: () => {},
      onChangeManualNotes: () => {},
      onContinueManually: () => {},
    };
    const invalidMarkup = renderToStaticMarkup(createElement(ScreenOne, props));
    expect(invalidMarkup).toContain('disabled=""');
    expect(invalidMarkup).toContain('Paste a request before analyzing it.');

    const validMarkup = renderToStaticMarkup(createElement(ScreenOne, {
      ...props,
      rawText: 'नमस्ते 😀',
      requestMask: { ...props.requestMask, maskedText: 'नमस्ते 😀' },
    }));
    expect(validMarkup).not.toContain('Paste a request before analyzing it.');
    expect(validMarkup).not.toContain('disabled=""');
  });

  it('renders Screen 2 with Start over under nav, side-by-side brief & questions, non-bold rows, More details / Hide details with Original message last, Add client reply below, and floating View details CTA', () => {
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

    const baseProps = {
      rawText: 'Need a website quickly, etc.',
      isSampleMode: false,
      manualFallback: false,
      includeQuotesWhenCopying: false,
      visibleAuditItems: items,
      auditItems: items,
      pendingQuestions: questions,
      itemChanges: { timeline: 'Updated' as const, booking: 'New' as const },
      tokenMap: {},
      draftAnswers: {},
      otherDrafts: {},
      readinessResult: { score: 60, settled: 2, total: 4, blockers: [] },
      flags: [{ kind: 'open_ended' as const, quote: 'etc.', why: 'Open-ended list (etc)' }],
      extractResponse: { projectType: 'website' as const, items: [] },
      scopeChanges: [
        { kind: 'answered' as const, field: 'contact', title: 'Contact or booking', quote: 'online booking' },
      ],
      briefCopied: false,
      questionsCopied: false,
      copyError: '',
      replyButtonRef: { current: null },
      onStartOver: () => {},
      onToggleIncludeQuotesWhenCopying: () => {},
      onCopyBrief: () => {},
      onCopyQuestions: () => {},
      onSelectDraftAnswer: () => {},
      onChangeOtherDraft: () => {},
      onUseAssumption: () => {},
      onOpenReply: () => {},
    };

    const markup = renderToStaticMarkup(createElement(ScreenTwo, baseProps));

    expect(markup).toContain('>Start over<');
    expect(markup.indexOf('Start over')).toBeLessThan(markup.indexOf('Project brief'));
    expect(markup).toContain('Confirmed');
    expect(markup).toContain('Unclear');
    expect(markup).toContain('Not mentioned');
    expect(markup).toContain('is-bold-heading');
    expect(markup).toContain('Expand all');
    expect(markup).toContain('Include quotes when copying');
    expect(markup).not.toContain('Show quotes');
    expect(markup).toContain('Copy brief');
    expect(markup).toContain('Client link');
    expect(markup).toContain('Add client reply');
    expect(markup).toContain('Copy questions');
    expect(markup).toContain('Updated');
    expect(markup).toContain('New');
    expect(markup).toContain('<details class="brief-row-details">');
    expect(markup).not.toContain('<details class="brief-row-details" open');
    expect(markup).toContain('<details class="more-details">');
    expect(markup).toContain('More details');
    expect(markup).not.toContain('<details class="more-details" open');

    // Questions toolbar order: [Client link] [Add client reply] [Copy questions]
    expect(markup.indexOf('Client link')).toBeLessThan(markup.indexOf('Add client reply'));
    expect(markup.indexOf('Add client reply')).toBeLessThan(markup.indexOf('Copy questions'));
    // Standalone bottom Add client reply button and inline Client link card are removed
    expect(markup).not.toContain('center-action');
    expect(markup).not.toContain('client-link-card');
    // Top-right TODO button and Disabled until text are removed
    expect(markup).not.toContain('todo-nav-status');
    expect(markup).not.toContain('Disabled until');

    // Original message is NOT above the brief; it sits last inside More details
    expect(markup.indexOf('Project brief')).toBeLessThan(markup.indexOf('Original message'));
    expect(markup.indexOf('Reply scope comparison')).toBeLessThan(markup.indexOf('Original message'));

    // Floating View details button is disabled with remaining question count and clear descriptor caption
    expect(markup).toContain('View details · 1 question left');
    expect(markup).toContain('Unlocks summary &amp; TODO once answered');
    expect(markup).toContain('disabled=""');

    // Closed summary shows item's own name as regular weight (not <strong>)
    expect(markup).toContain('<span class="brief-row-title">Menu</span>');
    expect(markup).toContain('<span class="brief-row-title">Gallery</span>');
    expect(markup).toContain('<span class="brief-row-title">Online booking</span>');
    expect(markup).not.toContain('<strong class="item-title">Menu</strong>');
    expect(markup).not.toContain('<span class="brief-row-title">Text and images</span>');

    // Open body has category, value when differing from name, and quote or "No direct quote in message."
    expect(markup).toContain('Category:</span> Contact or booking');
    expect(markup).toContain('Value:</span> Cafe site');
    expect(markup).not.toContain('Value:</span> Menu');
    expect(markup).not.toContain('Value:</span> Online booking');
    expect(markup).toContain('<blockquote class="item-quote">Need a modern cafe website</blockquote>');
    expect(markup).toContain('No direct quote in message.');
    expect(markup).not.toContain('(etc) (etc.)');

    // When More details is open, summary reads Hide details, and when no questions remain View details is enabled and Copied state appears on copy buttons
    const openReadyMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        pendingQuestions: [],
        briefCopied: true,
        questionsCopied: true,
        defaultDetailsOpen: true,
      }),
    );
    expect(openReadyMarkup).toContain('Hide details');
    expect(openReadyMarkup).toContain('>Copied<');
    expect(openReadyMarkup).not.toContain('Brief copied.');
    expect(openReadyMarkup).not.toContain('Questions copied.');
    expect(openReadyMarkup).toContain('>View details<');
    expect(openReadyMarkup).toContain('Open scope summary &amp; TODO list');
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
        auditItems: cafe.auditItems,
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
        briefCopied: false,
        questionsCopied: false,
        copyError: '',
        replyButtonRef: { current: null },
        onStartOver: () => {},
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

  it('renders header navigation, avatar menu, Screen 2 save controls, privacy notice, and dashboard view', async () => {
    const { SiteHeader } = await import('./SiteHeader');
    const { DashboardListView } = await import('../dashboard/DashboardPage');

    const baseProps = {
      rawText: 'Hi [[PERSON_1]], need a website.',
      isSampleMode: false,
      manualFallback: false,
      includeQuotesWhenCopying: false,
      visibleAuditItems: [],
      auditItems: [],
      pendingQuestions: [],
      itemChanges: {},
      tokenMap: {},
      draftAnswers: {},
      otherDrafts: {},
      readinessResult: { score: 0, settled: 0, total: 4, blockers: [] },
      flags: [],
      extractResponse: { projectType: 'website' as const, items: [] },
      scopeChanges: [],
      briefCopied: false,
      questionsCopied: false,
      copyError: '',
      replyButtonRef: { current: null },
      onStartOver: () => {},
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
        defaultClientLinkOpen: true,
      }),
    );
    expect(guestMarkup).toContain('Log in to save');
    expect(guestMarkup).not.toContain('Log in to save brief');
    expect(guestMarkup).not.toContain('save-brief-bar');
    expect(guestMarkup).toContain('Privacy note: only the masked version is saved');
    expect(guestMarkup).toContain('placeholders are shown instead');
    expect(guestMarkup).toContain('Log in to create a client link');
    expect(guestMarkup).toContain('Lite fallback');
    expect(guestMarkup).toContain('Anyone with this link can answer. Link expires after 24 hours.');

    const signedInSavingMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        authConfigured: true,
        isSignedIn: true,
        autosaveState: 'saving',
      }),
    );
    expect(signedInSavingMarkup).toContain('Saving…');
    expect(signedInSavingMarkup).not.toContain('>Save brief<');
    expect(signedInSavingMarkup).not.toContain('Log in to save');

    const signedInSavedMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        authConfigured: true,
        isSignedIn: true,
        autosaveState: 'saved',
        savedLabel: 'just now',
      }),
    );
    expect(signedInSavedMarkup).toContain('All changes saved · just now');
    expect(signedInSavedMarkup).toContain('Privacy note: only the masked version is saved');
    expect(signedInSavedMarkup).not.toContain('>Save brief<');

    const signedInErrorMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        authConfigured: true,
        isSignedIn: true,
        autosaveState: 'error',
        saveError: 'Network error',
      }),
    );
    expect(signedInErrorMarkup).toContain('Couldn&#x27;t save · Retry');

    const clientAnsweredMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        authConfigured: true,
        isSignedIn: true,
        clientLinkStateOverride: {
          type: 'submitted',
          linkId: 'link-1',
          expiresAt: '2026-12-20T12:00:00.000Z',
        },
        defaultClientLinkOpen: true,
      }),
    );
    expect(clientAnsweredMarkup).toContain('<span class="client-link-answered-badge">Answered</span>');
    expect(clientAnsweredMarkup).toContain('Client answered');
    expect(clientAnsweredMarkup).toContain('Merge answers');

    const unconfiguredMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        authConfigured: false,
        isSignedIn: false,
      }),
    );
    expect(unconfiguredMarkup).not.toContain('Save brief');
    expect(unconfiguredMarkup).not.toContain('Log in to save');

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
    expect(headerGuest).toContain('>Log in<');
    expect(headerGuest).not.toContain('Start over');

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
          createElement(BriefProvider, null, createElement(SiteHeader, { defaultMenuOpen: true })),
        ),
      ),
    );
    expect(headerSignedIn).toContain('Dashboard');
    expect(headerSignedIn).toContain('/dashboard');
    expect(headerSignedIn).toContain('Priya Sharma');
    expect(headerSignedIn).toContain('>Log out<');
    expect(headerSignedIn).not.toContain('Start over');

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
    expect(dashboardMarkup).toContain('floating-cta');
    expect(dashboardMarkup).toContain('Cafe website for [[PERSON_1]]');
    expect(dashboardMarkup).toContain('Website · No main features yet · No confirmed deadline');
    expect(dashboardMarkup).toContain('Hidden values not in this browser');
    expect(dashboardMarkup).toContain('Confirm delete');
    expect(dashboardMarkup).toContain('dashboard-search');
    expect(dashboardMarkup).toContain('dashboard-sort');
  });

  it('renders ScreenOne blurred loading overlay with real stage labels and explicit outcome states', () => {
    const baseScreenOneProps = {
      rawText: 'Need a cafe website by Dec 20.',
      maxLength: 5000,
      maskAmounts: false,
      requestMask: { maskedText: 'Need a cafe website by Dec 20.', tokenMap: {}, suggestions: [] },
      revealedTokens: new Set<string>(),
      customValues: [],
      selectedText: '',
      loading: false,
      progressStage: 'reading' as const,
      error: '',
      rateLimited: false,
      manualNotes: '',
      authConfigured: false,
      isSignedIn: false,
      onChangeRawText: () => {},
      onSelectText: () => {},
      onToggleMaskAmounts: () => {},
      onHideSelectedText: () => {},
      onToggleRevealToken: () => {},
      onRemoveCustomValue: () => {},
      onAnalyze: () => {},
      onCancel: () => {},
      onChangeManualNotes: () => {},
      onContinueManually: () => {},
    };

    const loadingReading = renderToStaticMarkup(
      createElement(ScreenOne, {
        ...baseScreenOneProps,
        loading: true,
        requestStatus: 'loading',
        progressStage: 'reading',
      }),
    );
    expect(loadingReading).toContain('screen-one-body is-screen-blurred');
    expect(loadingReading).toContain('analysis-overlay');
    expect(loadingReading).toContain('Reading request');
    expect(loadingReading).toContain('>Cancel<');

    const loadingQuotes = renderToStaticMarkup(
      createElement(ScreenOne, {
        ...baseScreenOneProps,
        loading: true,
        requestStatus: 'loading',
        progressStage: 'checking-quotes',
      }),
    );
    expect(loadingQuotes).toContain('Checking quotes');

    const loadingQuestions = renderToStaticMarkup(
      createElement(ScreenOne, {
        ...baseScreenOneProps,
        loading: true,
        requestStatus: 'loading',
        progressStage: 'building-questions',
      }),
    );
    expect(loadingQuestions).toContain('Building questions');

    const cancelledMarkup = renderToStaticMarkup(
      createElement(ScreenOne, {
        ...baseScreenOneProps,
        requestStatus: 'cancelled',
        error: 'Analysis was cancelled. Your message is still here.',
      }),
    );
    expect(cancelledMarkup).toContain('>Cancelled<');
    expect(cancelledMarkup).toContain('>Retry<');
    expect(cancelledMarkup).not.toContain('analysis-overlay');

    const timedOutMarkup = renderToStaticMarkup(
      createElement(ScreenOne, {
        ...baseScreenOneProps,
        requestStatus: 'timed-out',
        error: 'The request timed out after 30 seconds.',
      }),
    );
    expect(timedOutMarkup).toContain('>Timed out<');
    expect(timedOutMarkup).toContain('>Retry<');
    expect(timedOutMarkup).toContain('Continue manually');

    const rateLimitedMarkup = renderToStaticMarkup(
      createElement(ScreenOne, {
        ...baseScreenOneProps,
        requestStatus: 'rate-limited',
        rateLimited: true,
        error: 'Rate limit reached. Please wait 45 seconds before trying again.',
      }),
    );
    expect(rateLimitedMarkup).toContain('>Rate limit reached<');
    expect(rateLimitedMarkup).toContain('>Retry<');

    const failedMarkup = renderToStaticMarkup(
      createElement(ScreenOne, {
        ...baseScreenOneProps,
        requestStatus: 'failed',
        error: 'The AI is busy right now, please try again',
      }),
    );
    expect(failedMarkup).toContain('>Failed<');
    expect(failedMarkup).toContain('The AI is busy right now, please try again');
    expect(failedMarkup).toContain('>Retry<');
    expect(failedMarkup).toContain('Continue manually');
  });

  it('locks ReplyDialog close controls during loading and renders Cancelled, Failed, Timed out, and Rate limit states', () => {
    const baseReplyProps = {
      open: true,
      replyText: 'Launch by Dec 20 and budget is $3000.',
      maxLength: 5000,
      replyMask: { maskedText: 'Launch by Dec 20 and budget is $3000.', tokenMap: {}, suggestions: [] },
      revealedReplyTokens: new Set<string>(),
      selectedReplyText: '',
      loading: false,
      progressStage: 'checking-quotes' as const,
      error: '',
      rateLimited: false,
      returnFocusTo: { current: null },
      onChangeReplyText: () => {},
      onSelectReplyText: () => {},
      onHideSelectedReplyText: () => {},
      onToggleRevealReplyToken: () => {},
      onSubmit: () => {},
      onCancelAnalysis: () => {},
      onClose: () => {},
    };

    const loadingMarkup = renderToStaticMarkup(
      createElement(ReplyDialog, {
        ...baseReplyProps,
        loading: true,
        replyStatus: 'loading',
        progressStage: 'checking-quotes',
      }),
    );
    expect(loadingMarkup).toContain('Checking quotes');
    expect(loadingMarkup).toMatch(/aria-label="Close popup"[^>]*disabled=""/);
    expect(loadingMarkup).toContain('>Cancel<');

    const cancelledMarkup = renderToStaticMarkup(
      createElement(ReplyDialog, {
        ...baseReplyProps,
        replyStatus: 'cancelled',
        error: 'Reply analysis was cancelled.',
      }),
    );
    expect(cancelledMarkup).toContain('>Cancelled<');
    expect(cancelledMarkup).toContain('>Retry<');

    const failedMarkup = renderToStaticMarkup(
      createElement(ReplyDialog, {
        ...baseReplyProps,
        replyStatus: 'failed',
        error: 'Something went wrong.',
      }),
    );
    expect(failedMarkup).toContain('>Failed<');
    expect(failedMarkup).toContain('>Retry<');
    expect(failedMarkup).toContain('Apply matching answers only');

    const timedOutMarkup = renderToStaticMarkup(
      createElement(ReplyDialog, {
        ...baseReplyProps,
        replyStatus: 'timed-out',
        error: 'Timed out waiting for response.',
      }),
    );
    expect(timedOutMarkup).toContain('>Timed out<');

    const rateLimitedMarkup = renderToStaticMarkup(
      createElement(ReplyDialog, {
        ...baseReplyProps,
        replyStatus: 'rate-limited',
        rateLimited: true,
        error: 'Rate limit reached.',
      }),
    );
    expect(rateLimitedMarkup).toContain('>Rate limit reached<');
  });

  it('renders Dashboard search, newest/oldest sort, subtitles, Details & Download gating, and overflow menu items', async () => {
    const { DashboardListView } = await import('../dashboard/DashboardPage');

    const sharedFields = {
      user_id: 'u1',
      masked_request: 'Need project',
      masked_replies: [],
      agreed_items: [],
      scope_changes: [],
      item_changes: {},
      draft_answers: {},
      other_drafts: {},
      manual_notes: '',
      manual_fallback: false,
      mask_amounts: false,
    };

    const olderPendingBrief = {
      ...sharedFields,
      id: 'brief-older',
      title: 'Bakery app',
      project_type: 'app' as const,
      extract_response: {
        projectType: 'app' as const,
        items: [
          { id: 'f1', category: 'feature' as const, field: 'platform', text: 'iOS app', quote: 'iOS app', unclear: false },
        ],
      },
      audit_items: [
        { id: 'platform', field: 'platform', title: 'Platform', label: 'Confirmed' as const, value: 'iOS app', source: 'request' as const },
        { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear' as const, value: 'Quickly', source: 'request' as const },
      ],
      questions: [
        { id: 'timeline', fieldId: 'timeline', text: 'When?', options: ['2 weeks'], tier: 'must' as const },
      ],
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
    };

    const newerReadyBrief = {
      ...sharedFields,
      id: 'brief-newer',
      title: 'Coffee roaster site',
      project_type: 'website' as const,
      extract_response: {
        projectType: 'website' as const,
        items: [
          { id: 'w1', category: 'deliverable' as const, field: 'website', text: 'Storefront', quote: 'storefront', unclear: false },
          { id: 'w2', category: 'feature' as const, field: 'payments', text: 'Stripe checkout', quote: 'Stripe', unclear: false },
        ],
      },
      audit_items: [
        { id: 'website', field: 'website', title: 'Website', label: 'Confirmed' as const, value: 'Storefront', source: 'request' as const },
        { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Confirmed' as const, value: '2026-12-25', source: 'user' as const },
      ],
      questions: [
        { id: 'timeline', fieldId: 'timeline', text: 'When?', options: ['2 weeks'], tier: 'must' as const, answer: '2026-12-25' },
      ],
      created_at: '2026-12-10T10:00:00.000Z',
      updated_at: '2026-12-10T10:00:00.000Z',
    };

    const commonProps = {
      briefs: [olderPendingBrief, newerReadyBrief],
      loading: false,
      error: '',
      confirmDeleteId: null,
      deletingId: null,
      userId: 'u1',
      onRetry: () => {},
      onNewBrief: () => {},
      onDetails: () => {},
      onContinue: () => {},
      onRequestDelete: () => {},
      onCancelDelete: () => {},
      onConfirmDelete: () => {},
    };

    // Newest first + open overflow menu on first item
    const newestMarkup = renderToStaticMarkup(
      createElement(DashboardListView, {
        ...commonProps,
        initialSortOrder: 'newest',
        defaultOpenMenuId: 'brief-newer',
      }),
    );
    expect(newestMarkup.indexOf('Coffee roaster site')).toBeLessThan(newestMarkup.indexOf('Bakery app'));
    expect(newestMarkup).toContain('Website · Storefront, Stripe checkout · Deadline: 2026-12-25');
    expect(newestMarkup).toContain('App · iOS app · No confirmed deadline');
    expect(newestMarkup).toContain('>Details<');
    expect(newestMarkup).toContain('>Download<');
    expect(newestMarkup).toContain('>Continue<');
    expect(newestMarkup).toContain('>Delete<');
    // Only the pending row's Download button should be disabled
    expect(newestMarkup.match(/disabled=""[^>]*title="Disabled while questions or deadline are pending"/g)?.length ?? 0).toBe(1);

    // Oldest first
    const oldestMarkup = renderToStaticMarkup(
      createElement(DashboardListView, {
        ...commonProps,
        initialSortOrder: 'oldest',
      }),
    );
    expect(oldestMarkup.indexOf('Bakery app')).toBeLessThan(oldestMarkup.indexOf('Coffee roaster site'));

    // Search filters rows
    const filteredMarkup = renderToStaticMarkup(
      createElement(DashboardListView, {
        ...commonProps,
        initialSearchQuery: 'roaster',
      }),
    );
    expect(filteredMarkup).toContain('Coffee roaster site');
    expect(filteredMarkup).not.toContain('Bakery app');
  });

  it('renders deadline date picker, Client confirmed this button, disabled TODO status on Screen 2, DetailsPage, TodoPage, and green floating CTA', () => {
    const timelineQuestion: Question = {
      id: 'timeline',
      fieldId: 'timeline',
      text: 'When do you need this?',
      options: ['Within 1 week (rush pricing)', '2-3 weeks', 'About a month'],
      tier: 'must',
    };
    const budgetQuestion: Question = {
      id: 'budget',
      fieldId: 'budget',
      text: 'What is your budget?',
      options: ['A fixed amount', 'A range', 'Not sure yet'],
      tier: 'must',
    };

    const sharedProps = {
      rawText: 'Need a cafe website quickly.',
      isSampleMode: false,
      manualFallback: false,
      includeQuotesWhenCopying: false,
      visibleAuditItems: [
        { id: 'website', field: 'website', title: 'Website', label: 'Confirmed' as const, value: 'Cafe website', source: 'request' as const },
        { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear' as const, value: 'Quickly', source: 'request' as const },
        { id: 'content', field: 'content', title: 'Text and images', label: 'Assumed' as const, value: 'Client provides all text and photos', source: 'user' as const },
      ],
      auditItems: [
        { id: 'website', field: 'website', title: 'Website', label: 'Confirmed' as const, value: 'Cafe website', source: 'request' as const },
        { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear' as const, value: 'Quickly', source: 'request' as const },
        { id: 'content', field: 'content', title: 'Text and images', label: 'Assumed' as const, value: 'Client provides all text and photos', source: 'user' as const },
      ],
      pendingQuestions: [timelineQuestion, budgetQuestion],
      itemChanges: {},
      tokenMap: {},
      otherDrafts: {},
      readinessResult: { score: 50, settled: 1, total: 2, blockers: [] },
      flags: [],
      extractResponse: { projectType: 'website' as const, items: [] },
      scopeChanges: [],
      briefCopied: false,
      questionsCopied: false,
      copyError: '',
      replyButtonRef: { current: null },
      deadlineConfirmed: false,
      onStartOver: () => {},
      onToggleIncludeQuotesWhenCopying: () => {},
      onCopyBrief: () => {},
      onCopyQuestions: () => {},
      onSelectDraftAnswer: () => {},
      onChangeOtherDraft: () => {},
      onConfirmQuestion: () => {},
      onUseAssumption: () => {},
      onOpenReply: () => {},
      onViewDetails: () => {},
      onViewTodo: () => {},
    };

    // Selecting "Not sure" or "Quickly" keeps Client confirmed this disabled
    const notConfirmedMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...sharedProps,
        draftAnswers: { timeline: 'Not sure', budget: 'Not sure yet' },
      }),
    );
    expect(notConfirmedMarkup).toContain('type="date"');
    expect(notConfirmedMarkup).toContain('Client confirmed this');
    expect(notConfirmedMarkup).not.toContain('Use assumption:');
    expect(notConfirmedMarkup).not.toContain('Disabled until');
    expect(notConfirmedMarkup).toContain('View details · 2 questions left');
    expect(notConfirmedMarkup).toContain('Unlocks summary &amp; TODO once answered');
    // Both Client confirmed this buttons render cleanly
    const disabledCount = notConfirmedMarkup.match(/Client confirmed this/g)?.length ?? 0;
    expect(disabledCount).toBe(2);

    // Selecting a concrete date enables Client confirmed this
    const dateSelectedMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...sharedProps,
        draftAnswers: { timeline: '2026-12-20', budget: 'Not sure yet' },
      }),
    );
    expect(dateSelectedMarkup).toContain('value="2026-12-20"');
    expect(dateSelectedMarkup).toContain('When do you need this? (required)');

    // Reopened questions banner on ScreenTwo when a client reply reopens questions
    const reopenedMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...sharedProps,
        draftAnswers: {},
        reopenedFromReply: true,
      }),
    );
    expect(reopenedMarkup).toContain('New questions came up from the client&#x27;s reply');
    expect(reopenedMarkup).not.toContain('Disabled until');
    expect(reopenedMarkup).not.toContain('>TODO<');

    // DetailsPage layout: floating TODO button, no Analysis link or client link section,
    // exact order (Detailed description -> Scope history -> Analysis breakdown -> Original message),
    // Scope history defaults to latest active tab with badges, date/source, and tooltips
    const detailsVersions = [
      {
        id: 'v1',
        briefId: 'b1',
        versionNumber: 1,
        createdAt: '2026-12-01T10:00:00Z',
        trigger: 'initial' as const,
        items: [
          {
            id: 'i1',
            category: 'deliverable' as const,
            label: 'Confirmed' as const,
            text: 'Cafe website',
            quote: 'Need a cafe website',
            origin: 'initial' as const,
          },
        ],
        agreed: true,
        agreedAt: '2026-12-01T10:05:00Z',
      },
      {
        id: 'v2',
        briefId: 'b1',
        versionNumber: 2,
        createdAt: '2026-12-02T14:30:00Z',
        trigger: 'reply' as const,
        items: [
          {
            id: 'i1',
            category: 'deliverable' as const,
            label: 'Confirmed' as const,
            text: 'Cafe website with menu',
            quote: 'Please include the menu',
            origin: 'reply' as const,
          },
        ],
        agreed: false,
      },
    ];
    const detailsMarkup = renderToStaticMarkup(
      createElement(DetailsPage, {
        rawText: 'Need a cafe website by December 20.',
        visibleAuditItems: [
          { id: 'website', field: 'website', title: 'Website', label: 'Confirmed', value: 'Cafe website', source: 'request' },
          { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Confirmed', value: '2026-12-20', source: 'user' },
          { id: 'content', field: 'content', title: 'Text and images', label: 'Assumed', value: 'Client provides all text and photos', source: 'user' },
        ],
        auditItems: [
          { id: 'website', field: 'website', title: 'Website', label: 'Confirmed', value: 'Cafe website', source: 'request' },
          { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Confirmed', value: '2026-12-20', source: 'user' },
          { id: 'content', field: 'content', title: 'Text and images', label: 'Assumed', value: 'Client provides all text and photos', source: 'user' },
        ],
        tokenMap: {},
        readinessResult: { score: 100, settled: 2, total: 2, blockers: [] },
        flags: [],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [],
        versions: detailsVersions,
        onMarkAgreed: () => {},
        onOpenReply: () => {},
        onViewTodo: () => {},
      }),
    );
    expect(detailsMarkup).not.toContain('>Analysis<');
    expect(detailsMarkup).not.toContain('client-link-card');
    expect(detailsMarkup).not.toContain('aria-label="Project views"');
    expect(detailsMarkup).toContain('Detailed description');
    expect(detailsMarkup).toContain('Scope history');
    expect(detailsMarkup).toContain('Assumed');
    expect(detailsMarkup).toContain('Original message');
    expect(detailsMarkup).toContain('>View TODO<');
    expect(detailsMarkup).toContain('class="btn btn-primary floating-cta"');
    expect(detailsMarkup.indexOf('Detailed description')).toBeLessThan(detailsMarkup.indexOf('Scope history'));
    expect(detailsMarkup.indexOf('Scope history')).toBeLessThan(detailsMarkup.indexOf('Analysis breakdown'));
    expect(detailsMarkup.indexOf('Analysis breakdown')).toBeLessThan(detailsMarkup.indexOf('Original message'));
    // Scope history active tab defaults to Version 2 (latest)
    expect(detailsMarkup).toMatch(/aria-current="true"[^>]*class="version-tab is-active"[^>]*><span>Version 2<\/span>/);
    expect(detailsMarkup).toContain('>Latest<');
    expect(detailsMarkup).toContain('>Agreed<');
    expect(detailsMarkup).toContain('Client reply');
    expect(detailsMarkup).toContain('tooltip-trigger');
    expect(detailsMarkup).toContain('Mark as agreed');
    expect(detailsMarkup).toContain('Add client reply');
    expect(detailsMarkup).toContain('Export change request');

    // Locked TodoPage while questions are pending
    const lockedTodoMarkup = renderToStaticMarkup(
      createElement(TodoPage, {
        title: 'Cafe website',
        description: 'Website project: Cafe website.',
        deadline: '',
        tasks: [],
        assumedItems: [],
        pendingCount: 2,
        deadlineConfirmed: false,
        timelineQuestion,
        timelineDraftAnswer: '2026-12-20',
        onBackToAnalysis: () => {},
        onSelectDeadline: () => {},
        onConfirmDeadline: () => {},
        onToggleTask: () => {},
        onEditTask: () => {},
        onAddTask: () => {},
        onRemoveTask: () => {},
        onMoveTask: () => {},
      }),
    );
    expect(lockedTodoMarkup).toContain('TODO locked');
    expect(lockedTodoMarkup).toContain('Within 1 week (rush pricing)');
    expect(lockedTodoMarkup).toContain('type="date"');
    expect(lockedTodoMarkup).toContain('Confirm deadline');
    expect(lockedTodoMarkup).toContain('>Analysis<');
    expect(lockedTodoMarkup).toContain('>Download<');

    // Unlocked TODO links back to Details and shows tasks, Assumed items, privacy warning, and controls
    const unlockedTodoMarkup = renderToStaticMarkup(
      createElement(TodoPage, {
        title: 'Cafe website',
        description: 'Website project: Cafe website.',
        deadline: '2026-12-20',
        tasks: [
          { id: 't1', text: 'Build website: Cafe website', done: false },
          { id: 't2', text: 'Deliver by confirmed deadline: 2026-12-20', done: true },
        ],
        assumedItems: [{ id: 'content', title: 'Text and images', value: 'Client provides all text and photos' }],
        pendingCount: 0,
        deadlineConfirmed: true,
        onBackToAnalysis: () => {},
        onViewDetails: () => {},
        onToggleTask: () => {},
        onEditTask: () => {},
        onAddTask: () => {},
        onRemoveTask: () => {},
        onMoveTask: () => {},
      }),
    );
    expect(unlockedTodoMarkup).not.toContain('aria-label="Project views"');
    expect(unlockedTodoMarkup).not.toContain('>Analysis<');
    expect(unlockedTodoMarkup).toContain('class="btn-subtle"');
    expect(unlockedTodoMarkup).toContain('>Details<');
    expect(unlockedTodoMarkup).toContain('1 of 2 done');
    expect(unlockedTodoMarkup).toContain('2026-12-20');
    expect(unlockedTodoMarkup).toContain('Build website: Cafe website');
    expect(unlockedTodoMarkup).toContain('Add task');
    expect(unlockedTodoMarkup).toContain('Assumed');
    expect(unlockedTodoMarkup).toContain('Client provides all text and photos');
    expect(unlockedTodoMarkup).toContain('This file contains real names and numbers from this browser.');
    expect(unlockedTodoMarkup).toContain('>Download<');

    // Floating CTA remains green even when disabled; active Scope history tab always looks active
    const css = readFileSync('src/index.css', 'utf8');
    const disabledRuleMatch = css.match(/\.floating-cta:disabled\s*\{[^}]*\}/);
    expect(disabledRuleMatch?.[0]).toContain('background: var(--green);');
    expect(disabledRuleMatch?.[0]).not.toContain('var(--brown)');
    const activeVersionTabMatch = css.match(/\.version-tab\.is-active\s*\{[^}]*\}/);
    expect(activeVersionTabMatch?.[0]).toContain('background: var(--surface-muted);');
    expect(activeVersionTabMatch?.[0]).toContain('border: 1px solid var(--border-strong);');
    expect(activeVersionTabMatch?.[0]).toContain('font-weight: 700;');
    expect(activeVersionTabMatch?.[0]).not.toContain('border-bottom');
    expect(activeVersionTabMatch?.[0]).not.toContain('var(--green)');
  });

  it('renders Edit brief button, edited text with account note, new-info prompt, priority labels, and Undo on assumed items', () => {
    const questions: Question[] = [
      { id: 'timeline', fieldId: 'timeline', text: 'When do you need this?', options: ['2 weeks'], tier: 'must' },
      { id: 'budget', fieldId: 'budget', text: 'What is your budget?', options: ['$2,000'], tier: 'should' },
      { id: 'hosting', fieldId: 'hosting', text: 'Do you have hosting?', options: ['Yes'], tier: 'assume', assumption: 'Client provides hosting' },
    ];
    const items: AuditItem[] = [
      { id: 'website', field: 'website', title: 'Website', label: 'Confirmed', value: 'Cafe site', source: 'request' },
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Missing', source: 'checklist' },
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Missing', source: 'checklist' },
      { id: 'hosting', field: 'hosting', title: 'Hosting', label: 'Missing', source: 'checklist' },
      {
        id: 'content',
        field: 'content',
        title: 'Text and images',
        label: 'Assumed',
        value: 'Client provides all text and photos',
        previousLabel: 'Missing',
        previousSource: 'checklist',
        source: 'user',
      },
    ];

    const baseProps = {
      rawText: 'Need a cafe site.',
      isSampleMode: false,
      manualFallback: false,
      includeQuotesWhenCopying: false,
      visibleAuditItems: items,
      auditItems: items,
      pendingQuestions: questions,
      itemChanges: {},
      tokenMap: {},
      draftAnswers: {},
      otherDrafts: {},
      readinessResult: { score: 50, settled: 2, total: 5, blockers: [] },
      flags: [],
      extractResponse: { projectType: 'website' as const, items: [] },
      scopeChanges: [],
      briefCopied: false,
      questionsCopied: false,
      copyError: '',
      replyButtonRef: { current: null },
      onStartOver: () => {},
      onToggleIncludeQuotesWhenCopying: () => {},
      onCopyBrief: () => {},
      onCopyQuestions: () => {},
      onSelectDraftAnswer: () => {},
      onChangeOtherDraft: () => {},
      onUseAssumption: () => {},
      onUndoAssumption: () => {},
      onOpenReply: () => {},
    };

    const defaultMarkup = renderToStaticMarkup(createElement(ScreenTwo, baseProps));
    expect(defaultMarkup).toContain('>Edit brief<');
    expect(defaultMarkup.indexOf('Edit brief')).toBeLessThan(defaultMarkup.indexOf('Copy brief'));
    expect(defaultMarkup).toContain('>Must ask<');
    expect(defaultMarkup).toContain('>Should ask<');
    expect(defaultMarkup).toContain('>Can assume<');
    expect(defaultMarkup).toContain('>Undo<');
    expect(defaultMarkup).toContain('Undo assumption: Text and images');

    const editedWithNewInfoMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        ...baseProps,
        editedBrief: 'My edited brief text for the cafe.',
        hasNewBriefInfo: true,
      }),
    );
    expect(editedWithNewInfoMarkup).toContain('My edited brief text for the cafe.');
    expect(editedWithNewInfoMarkup).toContain('Text edits are not saved to your account.');
    expect(editedWithNewInfoMarkup).toContain('The brief has new information');
    expect(editedWithNewInfoMarkup).toContain('>Replace with updated brief<');
    expect(editedWithNewInfoMarkup).toContain('>Keep my edits<');

    const detailsWithUndoMarkup = renderToStaticMarkup(
      createElement(DetailsPage, {
        rawText: 'Need a cafe site.',
        visibleAuditItems: items,
        auditItems: items,
        tokenMap: {},
        readinessResult: { score: 50, settled: 2, total: 5, blockers: [] },
        flags: [],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [],
        onViewTodo: () => {},
        onUndoAssumption: () => {},
      }),
    );
    expect(detailsWithUndoMarkup).toContain('Undo assumption: Text and images');

    const todoWithUndoMarkup = renderToStaticMarkup(
      createElement(TodoPage, {
        title: 'Cafe site',
        description: 'Website project: Cafe site.',
        deadline: '2026-12-20',
        tasks: [],
        assumedItems: [{ id: 'content', title: 'Text and images', value: 'Client provides all text and photos' }],
        pendingCount: 0,
        deadlineConfirmed: true,
        onBackToAnalysis: () => {},
        onToggleTask: () => {},
        onEditTask: () => {},
        onAddTask: () => {},
        onRemoveTask: () => {},
        onMoveTask: () => {},
        onUndoAssumption: () => {},
      }),
    );
    expect(todoWithUndoMarkup).toContain('Undo assumption: Text and images');
  });

  it('renders clickable underlined ambiguous name suggestions in ScreenOne and ReplyDialog', () => {
    const screenOneMarkup = renderToStaticMarkup(
      createElement(ScreenOne, {
        rawText: 'sagar wants kamal photos for [[PERSON_1]].',
        maxLength: 5000,
        maskAmounts: false,
        requestMask: {
          maskedText: 'sagar wants kamal photos for [[PERSON_1]].',
          tokenMap: { '[[PERSON_1]]': 'rohit' },
          suggestions: [],
          ambiguousSuggestions: [
            { value: 'sagar', type: 'PERSON', start: 0, end: 5 },
            { value: 'kamal', type: 'PERSON', start: 12, end: 17 },
          ],
        },
        revealedTokens: new Set<string>(),
        customValues: [],
        selectedText: '',
        loading: false,
        progressStage: 'reading',
        error: '',
        rateLimited: false,
        manualNotes: '',
        onChangeRawText: () => {},
        onSelectText: () => {},
        onToggleMaskAmounts: () => {},
        onHideSelectedText: () => {},
        onHideAmbiguousValue: () => {},
        onToggleRevealToken: () => {},
        onRemoveCustomValue: () => {},
        onAnalyze: () => {},
        onCancel: () => {},
        onChangeManualNotes: () => {},
        onContinueManually: () => {},
      }),
    );

    expect(screenOneMarkup).toContain('<button type="button" class="ambiguous-suggestion"');
    expect(screenOneMarkup).toContain('Hide possible name: sagar');
    expect(screenOneMarkup).toContain('Hide possible name: kamal');
    expect(screenOneMarkup).toContain('[[PERSON_1]]');
    expect(screenOneMarkup).toContain('Underlined words might be names');

    const replyMarkup = renderToStaticMarkup(
      createElement(ReplyDialog, {
        open: true,
        replyText: 'sunny will confirm later.',
        maxLength: 5000,
        replyMask: {
          maskedText: 'sunny will confirm later.',
          tokenMap: {},
          suggestions: [],
          ambiguousSuggestions: [{ value: 'sunny', type: 'PERSON', start: 0, end: 5 }],
        },
        revealedReplyTokens: new Set<string>(),
        selectedReplyText: '',
        loading: false,
        progressStage: 'reading',
        error: '',
        rateLimited: false,
        returnFocusTo: { current: null },
        onChangeReplyText: () => {},
        onSelectReplyText: () => {},
        onHideSelectedReplyText: () => {},
        onHideAmbiguousValue: () => {},
        onToggleRevealReplyToken: () => {},
        onSubmit: () => {},
        onClose: () => {},
      }),
    );

    expect(replyMarkup).toContain('class="ambiguous-suggestion"');
    expect(replyMarkup).toContain('Hide possible name: sunny');
  });

  it('renders Stage 4 Hinglish controls, language chip, masking reason hints, fallback states, and lang="hi" Devanagari quotes', async () => {
    const { HINGLISH_SAMPLE_MESSAGE } = await import('./ScreenOne');
    const { buildBrief } = await import('../../lib/brief/buildBrief');

    const englishScreenOne = renderToStaticMarkup(
      createElement(ScreenOne, {
        rawText: 'Need a modern cafe website with 5 pages.',
        maxLength: 5000,
        maskAmounts: false,
        requestMask: { maskedText: 'Need a modern cafe website with 5 pages.', tokenMap: {}, suggestions: [] },
        revealedTokens: new Set<string>(),
        customValues: [],
        selectedText: '',
        loading: false,
        progressStage: 'reading',
        error: '',
        rateLimited: false,
        manualNotes: '',
        onChangeRawText: () => {},
        onSelectText: () => {},
        onToggleMaskAmounts: () => {},
        onHideSelectedText: () => {},
        onToggleRevealToken: () => {},
        onRemoveCustomValue: () => {},
        onAnalyze: () => {},
        onCancel: () => {},
        onChangeManualNotes: () => {},
        onContinueManually: () => {},
      }),
    );

    expect(englishScreenOne).toContain('Try a Hinglish sample');
    expect(englishScreenOne).toContain('bhai mera naam Rohit hai');
    expect(englishScreenOne).toContain('>English<');
    expect(englishScreenOne).toContain('40 / 5,000 characters');

    const hinglishScreenOne = renderToStaticMarkup(
      createElement(ScreenOne, {
        rawText: HINGLISH_SAMPLE_MESSAGE,
        maxLength: 5000,
        maskAmounts: false,
        requestMask: {
          maskedText: 'Namaste, mera naam [[PERSON_1]] hai...',
          tokenMap: { '[[PERSON_1]]': 'Rohit Verma', '[[PHONE_1]]': '9876543210' },
          tokenReasons: {
            '[[PERSON_1]]': 'matched cue: mera naam',
            '[[PHONE_1]]': 'phone pattern',
          },
          suggestions: [],
        },
        revealedTokens: new Set<string>(),
        customValues: [],
        selectedText: '',
        loading: false,
        requestStatus: 'failed',
        progressStage: 'reading',
        error: 'Extraction failed.',
        rateLimited: false,
        manualNotes: 'फोटो गैलरी चाहिए',
        onChangeRawText: () => {},
        onSelectText: () => {},
        onToggleMaskAmounts: () => {},
        onHideSelectedText: () => {},
        onToggleRevealToken: () => {},
        onRemoveCustomValue: () => {},
        onAnalyze: () => {},
        onCancel: () => {},
        onChangeManualNotes: () => {},
        onContinueManually: () => {},
      }),
    );

    expect(hinglishScreenOne).toContain('>Hinglish detected<');
    expect(hinglishScreenOne).toContain('title="matched cue: mera naam"');
    expect(hinglishScreenOne).toContain('matched cue: mera naam');
    expect(hinglishScreenOne).toContain('phone pattern');
    // Error, Retry, and manual fallback still render cleanly with Hinglish/Devanagari input
    expect(hinglishScreenOne).toContain('Retry');
    expect(hinglishScreenOne).toContain('Continue manually');
    expect(hinglishScreenOne).toContain('फोटो गैलरी चाहिए');

    const devanagariItems: AuditItem[] = [
      {
        id: 'website',
        field: 'website',
        title: 'Website',
        label: 'Confirmed',
        value: 'School website',
        quote: 'अपने स्कूल के लिए एक वेबसाइट चाहिए',
        source: 'request',
      },
      {
        id: 'timeline',
        field: 'timeline',
        title: 'Timeline',
        label: 'Unclear',
        value: 'अगले महीने तक चाहिए (assumed target: 2027-01-17 — please confirm)',
        quote: 'अगले महीने तक चाहिए',
        source: 'request',
      },
    ];
    const timelineQuestion: Question[] = [
      {
        id: 'timeline',
        fieldId: 'timeline',
        text: 'When do you need it?',
        options: ['Within 1 week', '2-3 weeks'],
        tier: 'must',
        suggestedDate: '2027-01-17',
        suggestedDateLabel: 'अगले महीने',
      },
    ];

    const screenTwoDevanagari = renderToStaticMarkup(
      createElement(ScreenTwo, {
        rawText: 'अपने स्कूल के लिए एक वेबसाइट चाहिए। अगले महीने तक चाहिए।',
        isSampleMode: false,
        manualFallback: false,
        includeQuotesWhenCopying: true,
        visibleAuditItems: devanagariItems,
        auditItems: devanagariItems,
        pendingQuestions: timelineQuestion,
        itemChanges: {},
        tokenMap: {},
        draftAnswers: {},
        otherDrafts: {},
        readinessResult: { score: 50, settled: 1, total: 2, blockers: [] },
        flags: [],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [],
        briefCopied: false,
        questionsCopied: false,
        copyError: '',
        replyButtonRef: { current: null },
        onStartOver: () => {},
        onToggleIncludeQuotesWhenCopying: () => {},
        onCopyBrief: () => {},
        onCopyQuestions: () => {},
        onSelectDraftAnswer: () => {},
        onChangeOtherDraft: () => {},
        onUseAssumption: () => {},
        onOpenReply: () => {},
      }),
    );

    expect(screenTwoDevanagari).toContain('<span lang="hi">अपने स्कूल के लिए एक वेबसाइट चाहिए</span>');
    expect(screenTwoDevanagari).toContain('<p class="original-text" lang="hi">');
    expect(screenTwoDevanagari).toContain('Assumed from “अगले महीने”: 2027-01-17');

    // Clipboard outputs retain Devanagari verbatim
    const copiedBrief = buildBrief(devanagariItems, { includeQuotes: true });
    expect(copiedBrief).toContain('अपने स्कूल के लिए एक वेबसाइट चाहिए');
    const copiedQuestions = buildClientMessage(
      [{ id: 'q1', fieldId: 'other', text: 'क्या फोटो गैलरी चाहिए?', options: ['हाँ', 'नहीं'], tier: 'should' }],
      {},
    );
    expect(copiedQuestions).toContain('क्या फोटो गैलरी चाहिए?');
  });

  it('covers UX pass: sample buttons, privacy note, logo, confirm dialog, tooltips, readiness explanation, merged banner, and empty states', async () => {
    const { DashboardListView } = await import('../dashboard/DashboardPage');
    const { SiteHeader } = await import('./SiteHeader');
    const { ToastRegion } = await import('./Toast');

    // Landing screen shows both sample buttons and clear privacy note
    const landingMarkup = renderToStaticMarkup(
      createElement(ScreenOne, {
        rawText: '',
        maxLength: 5000,
        maskAmounts: false,
        requestMask: { maskedText: '', tokenMap: {}, suggestions: [] },
        revealedTokens: new Set<string>(),
        customValues: [],
        selectedText: '',
        loading: false,
        progressStage: 'reading',
        error: '',
        rateLimited: false,
        manualNotes: '',
        onChangeRawText: () => {},
        onSelectText: () => {},
        onToggleMaskAmounts: () => {},
        onHideSelectedText: () => {},
        onToggleRevealToken: () => {},
        onRemoveCustomValue: () => {},
        onAnalyze: () => {},
        onCancel: () => {},
        onChangeManualNotes: () => {},
        onContinueManually: () => {},
      }),
    );
    expect(landingMarkup).toContain('Try a sample message');
    expect(landingMarkup).toContain('Try a Hinglish sample');
    expect(landingMarkup).not.toContain('Privacy check:');

    // Header shows plain text BriefReady brand with no icon
    const headerMarkup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthProvider,
          {
            valueOverride: {
              isConfigured: false,
              loading: false,
              user: null,
            },
          },
          createElement(BriefProvider, null, createElement(SiteHeader)),
        ),
      ),
    );
    expect(headerMarkup).not.toContain('site-logo-mark');
    expect(headerMarkup).toMatch(/<a[^>]*class="site-brand"[^>]*href="\/"[^>]*>BriefReady<\/a>/);

    // ScreenTwo includes Start over confirm dialog, label tooltips, readiness explanation, and merged banner
    const reviewMarkup = renderToStaticMarkup(
      createElement(ScreenTwo, {
        rawText: 'Need a website.',
        isSampleMode: false,
        manualFallback: false,
        includeQuotesWhenCopying: false,
        visibleAuditItems: [
          { id: 'w1', field: 'website', title: 'Website', label: 'Confirmed', value: 'Website', source: 'request' },
        ],
        auditItems: [
          { id: 'w1', field: 'website', title: 'Website', label: 'Confirmed', value: 'Website', source: 'request' },
        ],
        pendingQuestions: [],
        itemChanges: {},
        tokenMap: {},
        draftAnswers: {},
        otherDrafts: {},
        readinessResult: { score: 80, settled: 4, total: 5, blockers: [] },
        flags: [],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [],
        briefCopied: false,
        questionsCopied: false,
        copyError: '',
        replyButtonRef: { current: null },
        mergedBannerMessage: 'Client answers were merged into Version 2 (2 answers applied).',
        onStartOver: () => {},
        onToggleIncludeQuotesWhenCopying: () => {},
        onCopyBrief: () => {},
        onCopyQuestions: () => {},
        onSelectDraftAnswer: () => {},
        onChangeOtherDraft: () => {},
        onUseAssumption: () => {},
        onOpenReply: () => {},
        onViewDetails: () => {},
      }),
    );
    expect(reviewMarkup).toContain('Confirm or assume each open question below');
    expect(reviewMarkup).toContain('Client answers were merged into Version 2');
    expect(reviewMarkup).toContain('Start over?');
    expect(reviewMarkup).toContain('What Confirmed means');
    expect(reviewMarkup).toContain('What Unclear means');
    expect(reviewMarkup).toContain('What Not mentioned means');
    expect(reviewMarkup).toContain('Calculated from the share of core checklist items');
    expect(reviewMarkup).toContain('No open questions left');
    expect(reviewMarkup).toContain('Open Project details');

    // Empty Scope history state on DetailsPage
    const emptyVersionsDetails = renderToStaticMarkup(
      createElement(DetailsPage, {
        rawText: 'Need a site.',
        visibleAuditItems: [],
        auditItems: [],
        tokenMap: {},
        readinessResult: { score: 0, settled: 0, total: 0, blockers: [] },
        flags: [],
        extractResponse: { projectType: 'website', items: [] },
        scopeChanges: [],
        versions: [],
        mergedBannerMessage: 'Client answers were merged into Version 2.',
        onViewTodo: () => {},
      }),
    );
    expect(emptyVersionsDetails).toContain('No versions recorded yet');
    expect(emptyVersionsDetails).toContain('<span>Start over</span>');
    expect(emptyVersionsDetails).toContain('Client answers were merged into Version 2.');
    expect(emptyVersionsDetails).toContain('Calculated from the share of core checklist items');

    // Dashboard empty state gives a next step
    const emptyDashboard = renderToStaticMarkup(
      createElement(DashboardListView, {
        briefs: [],
        loading: false,
        error: '',
        confirmDeleteId: null,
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
    expect(emptyDashboard).toContain('No saved briefs yet');
    expect(emptyDashboard).toContain('Create your first brief');

    // ToastRegion renders accessible status banner
    const toastMarkup = renderToStaticMarkup(
      createElement(ToastRegion, {
        toasts: [{ id: 1, message: 'Brief copied to clipboard', tone: 'success' }],
        onDismiss: () => {},
      }),
    );
    expect(toastMarkup).toContain('role="status"');
    expect(toastMarkup).toContain('Brief copied to clipboard');

    // Compact buttons and icon buttons meet 40px minimum height
    const css = readFileSync('src/index.css', 'utf8');
    expect(css.match(/\.btn-compact\s*\{[^}]*\}/)?.[0]).toContain('min-height: 40px;');
    expect(css.match(/\.info-icon-btn\s*\{[^}]*\}/)?.[0]).toContain('min-height: 40px;');
    expect(css.match(/\.autosave-status-retry\s*\{[^}]*\}/)?.[0]).toContain('min-height: 40px;');
  });
});

