import { useEffect, useRef, useState, type RefObject } from 'react';
import { buildBrief } from '../../lib/brief/buildBrief';
import { hasConfirmedDateOrDuration } from '../../lib/logic/deadline';
import type { Flag } from '../../lib/logic/flags';
import {
  findFieldTitle,
  isContactDetailItem,
  isContentFieldMatch,
  isDeferredItem,
} from '../../lib/logic/itemClassification';
import { normalizeQuote } from '../../lib/logic/normalize';
import { isMostlyDevanagari } from '../../lib/logic/languageDetect';
import { QUESTION_TIER_LABELS } from '../../lib/logic/questions';
import type { ReadinessResult } from '../../lib/logic/readiness';
import type { ScopeDiffItem } from '../../lib/logic/scopeDiff';
import type { AuditItem, ExtractResponse, Question } from '../../types';
import type { ClientAnswer, ShareQuestion } from '../../types/contracts';
import { restore } from '../dhruv/privacyAdapter';
import type { ItemChangeTag } from './clientMessage';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronsUpDownIcon,
  ChevronUpIcon,
  CircleIcon,
  CopyIcon,
  EditIcon,
  InfoIcon,
  LinkIcon,
  LockIcon,
  LogInIcon,
  RefreshIcon,
  ReplyIcon,
  UndoIcon,
  XIcon,
} from './Icons';
import {
  ClientLinkModal,
  useClientLink,
  type ClientLinkState,
} from './ClientLinkSection';
import { ConfirmDialog } from './ConfirmDialog';
import { Tooltip } from './Tooltip';

export type AutosaveState = 'idle' | 'saving' | 'saved' | 'error';

interface ScreenTwoProps {
  rawText: string;
  isSampleMode: boolean;
  manualFallback: boolean;
  includeQuotesWhenCopying: boolean;
  generatedBrief?: string;
  editedBrief?: string | null;
  hasNewBriefInfo?: boolean;
  visibleAuditItems: AuditItem[];
  auditItems: AuditItem[];
  pendingQuestions: Question[];
  allQuestions?: Question[];
  itemChanges: Record<string, ItemChangeTag>;
  tokenMap: Record<string, string>;
  draftAnswers: Record<string, string>;
  otherDrafts: Record<string, string>;
  readinessResult: ReadinessResult;
  flags: Flag[];
  extractResponse: ExtractResponse | null;
  scopeChanges: ScopeDiffItem[];
  briefCopied: boolean;
  questionsCopied: boolean;
  copyError: string;
  replyButtonRef: RefObject<HTMLButtonElement | null>;
  authConfigured?: boolean;
  isSignedIn?: boolean;
  authBusy?: boolean;
  savingBrief?: boolean;
  autosaveState?: AutosaveState;
  savedLabel?: string;
  saveStatus?: string;
  saveError?: string;
  missingTokenMap?: boolean;
  reopenedFromReply?: boolean;
  mergedBannerMessage?: string;
  defaultDetailsOpen?: boolean;
  defaultClientLinkOpen?: boolean;
  clientLinkStateOverride?: ClientLinkState;
  deadlineConfirmed?: boolean;
  briefId?: string | null;
  onStartOver: () => void;
  onToggleIncludeQuotesWhenCopying: (checked: boolean) => void;
  onCopyBrief: () => void;
  onSaveEditedBrief?: (text: string) => void;
  onResetEditedBrief?: () => void;
  onReplaceWithUpdatedBrief?: () => void;
  onKeepBriefEdits?: () => void;
  onCopyQuestions: () => void;
  onSelectDraftAnswer: (questionId: string, answer: string) => void;
  onChangeOtherDraft: (questionId: string, value: string) => void;
  onConfirmQuestion?: (question: Question, confirmedValue: string) => void;
  onUseAssumption: (question: Question) => void;
  onUndoAssumption?: (item: AuditItem) => void;
  onOpenReply: () => void;
  onViewDetails?: () => void;
  onViewTodo?: () => void;
  onSignInToSave?: () => void;
  onSaveBrief?: () => void;
  onRetrySave?: () => void;
  onMergeClientAnswers?: (linkId: string, answers: ClientAnswer[], storedQuestions: ShareQuestion[]) => Promise<void>;
  onClientLinkFinished?: (linkId: string) => void;
}

const SCOPE_KIND_LABELS: Record<ScopeDiffItem['kind'], string> = {
  new: 'New',
  answered: 'Answered',
  changed: 'Updated',
  deferred: 'Deferred',
  covered: 'Unchanged',
};

const PRIVACY_TOOLTIP_TEXT =
  'Only the masked version is saved. Anything you left unhidden is saved as written.';

const AUDIT_GROUP_TOOLTIPS: Record<string, string> = {
  Confirmed: 'Clearly stated in the client message or confirmed by you.',
  Unclear: 'Mentioned vaguely — clarify this before promising scope or dates.',
  'Not mentioned': 'Not found in the message yet. Ask the client or use an assumption.',
  Assumed: 'A working assumption used to keep moving until the client confirms it.',
};

function isSameDisplayText(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return normalizeQuote(a) === normalizeQuote(b);
}

interface BriefRowDisplay {
  name: string;
  category: string;
  value?: string;
}

function getBriefRowDisplay(item: AuditItem): BriefRowDisplay {
  const checklistCategory = findFieldTitle(item.field);

  if (
    item.field === 'content' &&
    item.value &&
    !isContentFieldMatch({ text: item.value, quote: item.quote ?? '', field: item.field })
  ) {
    return {
      name: item.value,
      category: 'Other',
    };
  }

  if (
    item.field === 'contact' &&
    item.value &&
    item.value.length <= 40 &&
    !isContactDetailItem({ text: item.value, quote: item.quote ?? '', field: item.field })
  ) {
    return {
      name: item.value,
      category: checklistCategory ?? 'Contact or booking',
    };
  }

  const category = checklistCategory ?? (item.field === 'website' ? 'Deliverable' : 'Other');
  const value = item.value && !isSameDisplayText(item.title, item.value) ? item.value : undefined;

  return {
    name: item.title,
    category,
    value,
  };
}

export function OriginalRequest({ text }: { text: string }) {
  return <p className="original-text" lang={isMostlyDevanagari(text) ? 'hi' : undefined}>{text}</p>;
}

function scrollIntoViewRespectingMotion(element: HTMLElement | null) {
  if (!element || typeof element.scrollIntoView !== 'function') return;
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  element.scrollIntoView({
    behavior: reducedMotion ? 'auto' : 'smooth',
    block: 'start',
  });
}

export function ScreenTwo({
  rawText,
  isSampleMode,
  manualFallback,
  includeQuotesWhenCopying,
  generatedBrief,
  editedBrief = null,
  hasNewBriefInfo = false,
  visibleAuditItems,
  auditItems,
  pendingQuestions,
  allQuestions = [],
  itemChanges,
  tokenMap,
  draftAnswers,
  otherDrafts,
  readinessResult,
  flags,
  extractResponse,
  scopeChanges,
  briefCopied,
  questionsCopied,
  copyError,
  replyButtonRef,
  authConfigured = false,
  isSignedIn = false,
  authBusy = false,
  savingBrief = false,
  autosaveState,
  savedLabel = 'just now',
  saveStatus = '',
  saveError = '',
  missingTokenMap = false,
  reopenedFromReply = false,
  mergedBannerMessage = '',
  defaultDetailsOpen = false,
  defaultClientLinkOpen = false,
  clientLinkStateOverride,
  briefId = null,
  onStartOver,
  onToggleIncludeQuotesWhenCopying,
  onCopyBrief,
  onSaveEditedBrief,
  onResetEditedBrief,
  onReplaceWithUpdatedBrief,
  onKeepBriefEdits,
  onCopyQuestions,
  onSelectDraftAnswer,
  onChangeOtherDraft,
  onConfirmQuestion,
  onUseAssumption,
  onUndoAssumption,
  onOpenReply,
  onViewDetails,
  onSignInToSave,
  onSaveBrief,
  onRetrySave,
  onMergeClientAnswers,
  onClientLinkFinished,
}: ScreenTwoProps) {
  const confirmed = visibleAuditItems.filter((item) => item.label === 'Confirmed' && !item.deferred);
  const unclear = visibleAuditItems.filter((item) => item.label === 'Unclear' && !item.deferred);
  const notMentioned = visibleAuditItems.filter((item) => item.label === 'Missing' && !item.deferred);
  const assumed = visibleAuditItems.filter((item) => item.label === 'Assumed' && !item.deferred);
  const deferred = visibleAuditItems.filter((item) => Boolean(item.deferred));

  const briefItems = [...confirmed, ...unclear, ...notMentioned, ...assumed, ...deferred];
  const resolvedGeneratedBrief =
    generatedBrief ?? buildBrief(visibleAuditItems, { includeQuotes: includeQuotesWhenCopying });
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(() => new Set());
  const [detailsOpen, setDetailsOpen] = useState(defaultDetailsOpen);
  const [clientLinkOpen, setClientLinkOpen] = useState(defaultClientLinkOpen);
  const [startOverConfirmOpen, setStartOverConfirmOpen] = useState(false);
  const [isEditingBrief, setIsEditingBrief] = useState(false);
  const [briefDraft, setBriefDraft] = useState('');
  const [draftBaseGenerated, setDraftBaseGenerated] = useState<string | null>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const clientLinkButtonRef = useRef<HTMLButtonElement>(null);
  const startOverButtonRef = useRef<HTMLButtonElement>(null);
  const shouldScrollDetailsRef = useRef(false);

  const clientLink = useClientLink({
    briefId,
    questions: allQuestions.length > 0 ? allQuestions : pendingQuestions,
    auditItems,
    onMergeAnswers: onMergeClientAnswers,
    onLinkFinished: onClientLinkFinished,
  });

  const effectiveLink = clientLinkStateOverride
    ? { ...clientLink, state: clientLinkStateOverride }
    : clientLink;
  const hasClientAnswered = effectiveLink.state.type === 'submitted';

  useEffect(() => {
    setIsEditingBrief(false);
    setBriefDraft('');
    setDraftBaseGenerated(null);
  }, [rawText]);

  useEffect(() => {
    if (detailsOpen && shouldScrollDetailsRef.current) {
      shouldScrollDetailsRef.current = false;
      scrollIntoViewRespectingMotion(detailsRef.current);
    }
  }, [detailsOpen]);

  const effectiveHasNewInfo = Boolean(
    hasNewBriefInfo ||
      (isEditingBrief &&
        editedBrief === null &&
        draftBaseGenerated !== null &&
        resolvedGeneratedBrief !== draftBaseGenerated),
  );

  function handleStartEditBrief() {
    setBriefDraft(editedBrief ?? resolvedGeneratedBrief);
    setDraftBaseGenerated(resolvedGeneratedBrief);
    setIsEditingBrief(true);
  }

  function handleSaveBriefEdits() {
    onSaveEditedBrief?.(briefDraft);
    setIsEditingBrief(false);
    setDraftBaseGenerated(null);
  }

  function handleCancelBriefEdits() {
    setIsEditingBrief(false);
    setBriefDraft('');
    setDraftBaseGenerated(null);
  }

  function handleResetToGenerated() {
    onResetEditedBrief?.();
    setIsEditingBrief(false);
    setBriefDraft('');
    setDraftBaseGenerated(null);
  }

  function handleReplaceWithUpdated() {
    onReplaceWithUpdatedBrief?.();
    setIsEditingBrief(false);
    setBriefDraft('');
    setDraftBaseGenerated(null);
  }

  function handleKeepEdits() {
    onKeepBriefEdits?.();
    setDraftBaseGenerated(resolvedGeneratedBrief);
  }

  const allExpanded =
    briefItems.length > 0 && briefItems.every((item) => expandedRowIds.has(item.id));

  function toggleAllRows() {
    if (allExpanded) {
      setExpandedRowIds(new Set());
    } else {
      setExpandedRowIds(new Set(briefItems.map((item) => item.id)));
    }
  }

  function handleRowToggle(itemId: string, isOpen: boolean) {
    setExpandedRowIds((current) => {
      if (current.has(itemId) === isOpen) return current;
      const next = new Set(current);
      if (isOpen) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  }

  function handleDetailsToggle(isOpen: boolean) {
    if (isOpen && !detailsOpen) {
      shouldScrollDetailsRef.current = true;
    }
    setDetailsOpen(isOpen);
  }

  function handleViewDetailsClick() {
    if (pendingQuestions.length > 0) return;
    if (onViewDetails) {
      onViewDetails();
      return;
    }
    if (detailsOpen) {
      scrollIntoViewRespectingMotion(detailsRef.current);
      return;
    }
    shouldScrollDetailsRef.current = true;
    setDetailsOpen(true);
  }

  const deliverables = extractResponse?.items.filter(
    (item) => (item.category === 'deliverable' || item.category === 'feature') && !isDeferredItem(item),
  ) ?? [];
  const responsibilities = extractResponse?.items.filter(
    (item) => item.category === 'responsibility',
  ) ?? [];

  const remainingCount = pendingQuestions.length;
  const viewDetailsLabel = remainingCount > 0
    ? `View details · ${remainingCount} ${remainingCount === 1 ? 'question' : 'questions'} left`
    : 'View details';
  const viewDetailsTooltip = remainingCount > 0
    ? `Confirm or assume the remaining ${remainingCount} ${remainingCount === 1 ? 'question' : 'questions'} to unlock the project summary, scope history, and TODO list`
    : 'Open the full project summary, scope history, and TODO list';
  const viewDetailsCaption = remainingCount > 0
    ? 'Unlocks summary & TODO once answered'
    : 'Open scope summary & TODO list';

  const resolvedAutosaveState: AutosaveState =
    autosaveState ??
    (savingBrief ? 'saving' : saveError ? 'error' : saveStatus ? 'saved' : 'idle');

  const handleRetry = onRetrySave ?? onSaveBrief;
  const expandTooltip = allExpanded
    ? 'Hide item details and collapse every row'
    : 'Show category, value, and quotes for every item';

  return (
    <div className="screen-two">
      <div className="screen-top-nav-row">
        <button
          className="btn-subtle"
          onClick={() => setStartOverConfirmOpen(true)}
          ref={startOverButtonRef}
          type="button"
        >
          <ArrowLeftIcon />
          <span>Start over</span>
        </button>
      </div>

      <div className="screen-header-row brief-review-header">
        <div className="screen-header-left">
          <div>
            <h1 className="page-title">Brief review</h1>
            <p className="page-subtitle">
              Confirm or assume each open question below to unlock Project details and TODO.
            </p>
          </div>
          {isSampleMode && <span className="quiet-text">Sample data (not a real client)</span>}
          {manualFallback && <span className="quiet-text">Manual checklist</span>}
        </div>

        {authConfigured && (
          <div className="screen-header-save">
            {isSignedIn ? (
              <div className="autosave-status-wrap">
                {resolvedAutosaveState === 'saving' && (
                  <span className="autosave-status" role="status" aria-live="polite">
                    Saving…
                  </span>
                )}
                {resolvedAutosaveState === 'saved' && (
                  <span className="autosave-status is-saved" role="status" aria-live="polite">
                    {saveStatus && saveStatus.startsWith('Merged ')
                      ? saveStatus
                      : `All changes saved · ${savedLabel}`}
                  </span>
                )}
                {resolvedAutosaveState === 'error' && (
                  <Tooltip content={saveError || 'Save failed. Click to try again.'} placement="bottom">
                    <button
                      className="autosave-status-retry"
                      onClick={handleRetry}
                      role="alert"
                      type="button"
                    >
                      Couldn&apos;t save · Retry
                    </button>
                  </Tooltip>
                )}
                <Tooltip content={PRIVACY_TOOLTIP_TEXT} placement="bottom">
                  <button
                    aria-label="Privacy note: only the masked version is saved"
                    className="info-icon-btn"
                    type="button"
                  >
                    <InfoIcon />
                  </button>
                </Tooltip>
              </div>
            ) : (
              <div className="autosave-status-wrap">
                <Tooltip content={PRIVACY_TOOLTIP_TEXT} placement="bottom">
                  <button
                    aria-label="Privacy note: only the masked version is saved"
                    className="info-icon-btn"
                    type="button"
                  >
                    <InfoIcon />
                  </button>
                </Tooltip>
                <button
                  className="btn btn-secondary"
                  disabled={authBusy}
                  onClick={onSignInToSave}
                  type="button"
                >
                  <LogInIcon />
                  <span>{authBusy ? 'Logging in…' : 'Log in to save'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {mergedBannerMessage && (
        <div className="merged-version-banner" role="status">
          <CheckIcon />
          <span>{mergedBannerMessage}</span>
        </div>
      )}

      {reopenedFromReply && (
        <div className="reopened-reply-notice" role="status">
          New questions came up from the client&apos;s reply
        </div>
      )}

      {missingTokenMap && (
        <div className="missing-map-notice" role="status">
          Hidden values for this brief aren&apos;t in this browser, so placeholders are shown instead. Any new reply will get new token numbers.
        </div>
      )}

      <div className="two-col-grid">
        <section className="panel" aria-labelledby="brief-heading">
          <div className="panel-header-row">
            <div>
              <h2 id="brief-heading" className="panel-title">Project brief</h2>
              <p className="panel-hint">Draft, not a contract.</p>
            </div>
            <div className="panel-actions">
              {!isEditingBrief && editedBrief === null && (
                <Tooltip content={expandTooltip}>
                  <button
                    className="btn btn-secondary"
                    disabled={briefItems.length === 0}
                    onClick={toggleAllRows}
                    type="button"
                  >
                    <ChevronsUpDownIcon />
                    <span>{allExpanded ? 'Collapse all' : 'Expand all'}</span>
                  </button>
                </Tooltip>
              )}
              <Tooltip content="Edit the generated brief text manually">
                <button
                  className="btn btn-secondary"
                  disabled={isEditingBrief}
                  onClick={handleStartEditBrief}
                  type="button"
                >
                  <EditIcon />
                  <span>Edit brief</span>
                </button>
              </Tooltip>
              <Tooltip content="Copy the project brief text to your clipboard">
                <button
                  className={`btn btn-secondary${briefCopied ? ' is-copied' : ''}`}
                  disabled={isEditingBrief}
                  onClick={onCopyBrief}
                  type="button"
                >
                  {briefCopied ? <CheckIcon /> : <CopyIcon />}
                  <span>{briefCopied ? 'Copied' : 'Copy brief'}</span>
                </button>
              </Tooltip>
            </div>
          </div>
          {copyError && <p className="error-text" role="alert">{copyError}</p>}

          {effectiveHasNewInfo && (
            <div className="brief-new-info-banner" role="status">
              <p className="brief-new-info-text">The brief has new information</p>
              <div className="brief-new-info-actions">
                <button
                  className="btn btn-secondary btn-confirm-ready btn-compact"
                  onClick={handleReplaceWithUpdated}
                  type="button"
                >
                  <RefreshIcon />
                  <span>Replace with updated brief</span>
                </button>
                <button
                  className="btn btn-secondary btn-compact"
                  onClick={handleKeepEdits}
                  type="button"
                >
                  <CheckIcon />
                  <span>Keep my edits</span>
                </button>
              </div>
            </div>
          )}

          {isEditingBrief ? (
            <div className="brief-editor">
              <label className="sr-only" htmlFor="edit-brief-textarea">
                Edit project brief
              </label>
              <textarea
                id="edit-brief-textarea"
                className="text-input brief-edit-textarea"
                onChange={(event) => setBriefDraft(event.target.value)}
                rows={14}
                value={briefDraft}
              />
              <div className="brief-edit-actions">
                <button
                  className="btn btn-secondary btn-confirm-ready"
                  disabled={!briefDraft.trim()}
                  onClick={handleSaveBriefEdits}
                  type="button"
                >
                  <CheckIcon />
                  <span>Save edits</span>
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={handleCancelBriefEdits}
                  type="button"
                >
                  <XIcon />
                  <span>Cancel</span>
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={handleResetToGenerated}
                  type="button"
                >
                  <UndoIcon />
                  <span>Reset to generated</span>
                </button>
              </div>
              <p className="quiet-text brief-account-note">
                Text edits are not saved to your account.
              </p>
            </div>
          ) : editedBrief !== null ? (
            <div className="edited-brief-view">
              <pre className="edited-brief-text">{editedBrief}</pre>
              <p className="quiet-text brief-account-note">
                Text edits are not saved to your account.
              </p>
            </div>
          ) : (
            <>
              <div className="brief-copy-option">
                <label className="checkbox-label" htmlFor="include-quotes-copy-toggle">
                  <input
                    id="include-quotes-copy-toggle"
                    type="checkbox"
                    checked={includeQuotesWhenCopying}
                    onChange={(event) => onToggleIncludeQuotesWhenCopying(event.target.checked)}
                  />
                  Include quotes when copying
                </label>
              </div>

              <AuditGroup
                heading="Confirmed"
                boldHeading
                items={confirmed}
                itemChanges={itemChanges}
                expandedRowIds={expandedRowIds}
                onRowToggle={handleRowToggle}
                emptyText="No confirmed items yet."
              />
              <AuditGroup
                heading="Unclear"
                boldHeading
                items={unclear}
                itemChanges={itemChanges}
                expandedRowIds={expandedRowIds}
                onRowToggle={handleRowToggle}
                emptyText="No unclear items."
              />
              <AuditGroup
                heading="Not mentioned"
                boldHeading
                items={notMentioned}
                itemChanges={itemChanges}
                expandedRowIds={expandedRowIds}
                onRowToggle={handleRowToggle}
                emptyText="Nothing missing."
              />
              {assumed.length > 0 && (
                <AuditGroup
                  heading="Assumed"
                  boldHeading={false}
                  items={assumed}
                  itemChanges={itemChanges}
                  expandedRowIds={expandedRowIds}
                  onRowToggle={handleRowToggle}
                  onUndoItem={onUndoAssumption}
                  showUndo
                  emptyText="No assumptions."
                />
              )}
              {deferred.length > 0 && (
                <AuditGroup
                  heading="Deferred"
                  boldHeading={false}
                  items={deferred}
                  itemChanges={itemChanges}
                  expandedRowIds={expandedRowIds}
                  onRowToggle={handleRowToggle}
                  emptyText="Nothing deferred."
                />
              )}
            </>
          )}
        </section>

        <section className="panel" aria-labelledby="questions-heading">
          <div className="panel-header-row">
            <div>
              <h2 id="questions-heading" className="panel-title">Questions for the client</h2>
              <p className="panel-hint">
                Selecting an option saves a draft. Confirm answers received by phone or add a client reply.
              </p>
            </div>
            <div className="panel-actions">
              <Tooltip content="Create a link your client can open to answer these questions">
                <button
                  className="btn btn-secondary client-link-toolbar-btn"
                  onClick={() => setClientLinkOpen(true)}
                  ref={clientLinkButtonRef}
                  type="button"
                >
                  <LinkIcon />
                  <span>Client link</span>
                  {hasClientAnswered && (
                    <span className="client-link-answered-badge">Answered</span>
                  )}
                </button>
              </Tooltip>
              <Tooltip content="Paste your client's reply and we'll update the brief">
                <button
                  className="btn btn-secondary"
                  onClick={onOpenReply}
                  ref={replyButtonRef}
                  type="button"
                >
                  <ReplyIcon />
                  <span>Add client reply</span>
                </button>
              </Tooltip>
              <Tooltip content="Copy these questions to send on WhatsApp or email">
                <button
                  className={`btn btn-secondary${questionsCopied ? ' is-copied' : ''}`}
                  disabled={pendingQuestions.length === 0}
                  onClick={onCopyQuestions}
                  type="button"
                >
                  {questionsCopied ? <CheckIcon /> : <CopyIcon />}
                  <span>{questionsCopied ? 'Copied' : 'Copy questions'}</span>
                </button>
              </Tooltip>
            </div>
          </div>

          {pendingQuestions.length > 0 ? (
            <ol className="questions-list">
              {pendingQuestions.map((question, index) => {
                const selected = draftAnswers[question.id] ?? '';
                const otherLetter = String.fromCharCode(97 + question.options.length);
                const notSureLetter = String.fromCharCode(98 + question.options.length);
                const isTimeline = question.fieldId === 'timeline';
                const isOtherSelected = selected === 'Other' || selected.startsWith('Other:');
                const confirmCandidate = isOtherSelected
                  ? (otherDrafts[question.id] ?? '').trim()
                  : selected.trim();
                const isNotSureSelected = confirmCandidate.toLowerCase().includes('not sure');
                const canConfirm =
                  Boolean(confirmCandidate) &&
                  !isNotSureSelected &&
                  (!isTimeline || hasConfirmedDateOrDuration(confirmCandidate));
                const showTimelineHint =
                  isTimeline &&
                  Boolean(confirmCandidate) &&
                  !isNotSureSelected &&
                  !hasConfirmedDateOrDuration(confirmCandidate);

                return (
                  <li className="question-item" key={question.id}>
                    <div className="question-item-header">
                      <h3 className="question-title">
                        {index + 1}. {restore(question.text, tokenMap)}
                        {isTimeline ? ' (required)' : ''}
                      </h3>
                      <span className={`question-tier-tag is-tier-${question.tier}`}>
                        {QUESTION_TIER_LABELS[question.tier]}
                      </span>
                    </div>
                    <div className="option-list">
                      {question.options.map((option, optionIndex) => {
                        const letter = String.fromCharCode(97 + optionIndex);
                        const isSelected = selected === option;
                        return (
                          <button
                            aria-pressed={isSelected}
                            className={`btn btn-option${isSelected ? ' is-selected' : ''}`}
                            key={option}
                            onClick={() => onSelectDraftAnswer(question.id, option)}
                            type="button"
                          >
                            {isSelected ? <CheckIcon /> : <CircleIcon />}
                            <span>{letter})</span>
                            <span>{restore(option, tokenMap)}</span>
                          </button>
                        );
                      })}
                      <button
                        aria-pressed={isOtherSelected}
                        className={`btn btn-option${isOtherSelected ? ' is-selected' : ''}`}
                        onClick={() => onSelectDraftAnswer(question.id, 'Other')}
                        type="button"
                      >
                        {isOtherSelected ? <CheckIcon /> : <CircleIcon />}
                        <span>{otherLetter})</span>
                        <span>Other</span>
                      </button>
                      <button
                        aria-pressed={selected === 'Not sure'}
                        className={`btn btn-option${selected === 'Not sure' ? ' is-selected' : ''}`}
                        onClick={() => onSelectDraftAnswer(question.id, 'Not sure')}
                        type="button"
                      >
                        {selected === 'Not sure' ? <CheckIcon /> : <CircleIcon />}
                        <span>{notSureLetter})</span>
                        <span>Not sure</span>
                      </button>
                    </div>

                    {isTimeline && (
                      <div className="date-input-group">
                        {question.suggestedDate && (
                          <button
                            aria-pressed={selected === question.suggestedDate}
                            className={`btn btn-option${selected === question.suggestedDate ? ' is-selected' : ''}`}
                            onClick={() => onSelectDraftAnswer(question.id, question.suggestedDate!)}
                            type="button"
                          >
                            {selected === question.suggestedDate ? <CheckIcon /> : <CircleIcon />}
                            <span>
                              Assumed from &ldquo;{question.suggestedDateLabel}&rdquo;: {question.suggestedDate} (confirm with client)
                            </span>
                          </button>
                        )}
                        <label className="field-label" htmlFor={`date-${question.id}`}>
                          Or enter a target date
                        </label>
                        <input
                          id={`date-${question.id}`}
                          className="text-field date-field"
                          onChange={(event) => onSelectDraftAnswer(question.id, event.target.value)}
                          type="date"
                          value={/^\d{4}-\d{2}-\d{2}$/.test(selected) ? selected : ''}
                        />
                      </div>
                    )}

                    {isOtherSelected && (
                      <div className="other-input-group">
                        <label className="field-label" htmlFor={`other-${question.id}`}>
                          Other detail
                        </label>
                        <input
                          id={`other-${question.id}`}
                          className="text-field"
                          onChange={(event) => onChangeOtherDraft(question.id, event.target.value)}
                          placeholder={
                            isTimeline
                              ? 'Enter a specific date or duration (e.g. 2 weeks or June 20)'
                              : 'Write the detail to confirm with the client'
                          }
                          type="text"
                          value={otherDrafts[question.id] ?? ''}
                        />
                      </div>
                    )}

                    {showTimelineHint && (
                      <p className="quiet-text deadline-hint">
                        Enter a specific date or duration (e.g. 2 weeks or 2026-12-20). &ldquo;Quickly&rdquo; doesn&apos;t count.
                      </p>
                    )}

                    <div className="question-actions-row">
                      {onConfirmQuestion && (
                        <button
                          className={`btn btn-secondary${canConfirm ? ' btn-confirm-ready' : ''}`}
                          disabled={!canConfirm}
                          onClick={() => onConfirmQuestion(question, confirmCandidate)}
                          type="button"
                        >
                          <CheckIcon />
                          <span>Client confirmed this</span>
                        </button>
                      )}
                      {question.assumption && !isTimeline && (
                        <button
                          className="btn btn-link"
                          onClick={() => onUseAssumption(question)}
                          type="button"
                        >
                          <CheckIcon />
                          <span>Use assumption: {restore(question.assumption, tokenMap)}</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="empty-state-box">
              <p className="empty-state-title">No open questions left</p>
              <p className="quiet-text">
                All checklist items are confirmed or assumed. Open Project details to review your scope and TODO list.
              </p>
              {onViewDetails && (
                <button
                  className="btn btn-secondary"
                  onClick={handleViewDetailsClick}
                  type="button"
                >
                  <span>Open Project details</span>
                  <ArrowRightIcon />
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      <details
        className="more-details"
        open={detailsOpen}
        onToggle={(event) => handleDetailsToggle(event.currentTarget.open)}
        ref={detailsRef}
      >
        <summary className="btn-subtle more-details-summary">
          <span>{detailsOpen ? 'Hide details' : 'More details'}</span>
          {detailsOpen ? <ChevronUpIcon /> : <ChevronDownIcon />}
        </summary>
        <div className="more-details-body">
          <section className="detail-block" aria-labelledby="readiness-detail-heading">
            <h3 id="readiness-detail-heading" className="subsection-title">Readiness</h3>
            <p className="detail-text tabular-nums">
              {readinessResult.score}% ready ({readinessResult.settled} of {readinessResult.total} items settled)
            </p>
            <p className="quiet-text readiness-explanation">
              Calculated from the share of core checklist items that are confirmed or assumed rather than unclear or missing.
            </p>
            {readinessResult.blockers.length > 0 ? (
              <ul className="detail-list">
                {readinessResult.blockers.map((item) => (
                  <li key={item.id}>
                    {restore(item.title, tokenMap)} ({item.label === 'Missing' ? 'Not mentioned' : item.label})
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet-text">No blockers remaining.</p>
            )}
          </section>

          <section className="detail-block" aria-labelledby="flags-detail-heading">
            <h3 id="flags-detail-heading" className="subsection-title">Flags</h3>
            {flags.length > 0 ? (
              <ul className="detail-list">
                {flags.map((flag, index) => (
                  <li key={`${flag.kind}-${index}`}>
                    <strong className="item-title">
                      {flag.kind === 'contradiction' ? 'Contradiction' : 'Open-ended scope'}:
                    </strong>{' '}
                    {flag.why}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet-text">No contradictions or open-ended phrases detected.</p>
            )}
          </section>

          <section className="detail-block" aria-labelledby="dod-detail-heading">
            <h3 id="dod-detail-heading" className="subsection-title">Definition of Done</h3>
            {deliverables.length > 0 ? (
              <ul className="detail-list">
                {deliverables.map((item, index) => (
                  <li key={`${item.id}-${index}`}>
                    <span>{restore(item.text, tokenMap)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet-text">No deliverables extracted.</p>
            )}
          </section>

          <section className="detail-block" aria-labelledby="resp-detail-heading">
            <h3 id="resp-detail-heading" className="subsection-title">Responsibilities</h3>
            {responsibilities.length > 0 ? (
              <ul className="detail-list">
                {responsibilities.map((item, index) => (
                  <li key={`${item.id}-${index}`}>
                    <span>{restore(item.text, tokenMap)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet-text">No responsibility details extracted.</p>
            )}
          </section>

          {scopeChanges.length > 0 && (
            <section className="detail-block" aria-labelledby="scope-detail-heading">
              <h3 id="scope-detail-heading" className="subsection-title">Reply scope comparison</h3>
              <ul className="detail-list">
                {scopeChanges.map((change, index) => (
                  <li key={`${change.field}-${index}`}>
                    <span>{restore(change.title, tokenMap)}</span> ({SCOPE_KIND_LABELS[change.kind]})
                    {change.previous ? ` (previously: ${restore(change.previous, tokenMap)})` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="detail-block" aria-labelledby="original-heading">
            <h3 id="original-heading" className="subsection-title">Original message</h3>
            <OriginalRequest text={rawText} />
          </section>
        </div>
      </details>

      <div className="floating-cta-wrap">
        <span className="floating-cta-caption" aria-hidden="true">
          {viewDetailsCaption}
        </span>
        <Tooltip content={viewDetailsTooltip} placement="top">
          <button
            className="btn btn-primary floating-cta"
            disabled={remainingCount > 0}
            onClick={handleViewDetailsClick}
            type="button"
          >
            {remainingCount > 0 && <LockIcon />}
            <span>{viewDetailsLabel}</span>
            {remainingCount === 0 && <ArrowRightIcon />}
          </button>
        </Tooltip>
      </div>

      <ClientLinkModal
        authBusy={authBusy}
        isSignedIn={isSignedIn}
        link={effectiveLink}
        onClose={() => setClientLinkOpen(false)}
        onCopyQuestions={onCopyQuestions}
        onOpenReply={() => {
          setClientLinkOpen(false);
          onOpenReply();
        }}
        onSignIn={onSignInToSave}
        open={clientLinkOpen}
        questionsCopied={questionsCopied}
        returnFocusTo={clientLinkButtonRef}
      />

      <ConfirmDialog
        confirmLabel="Start over"
        description="This clears the current review and any unsaved draft answers. Your saved briefs stay in your Dashboard."
        destructive
        onCancel={() => setStartOverConfirmOpen(false)}
        onConfirm={() => {
          setStartOverConfirmOpen(false);
          onStartOver();
        }}
        open={startOverConfirmOpen}
        returnFocusTo={startOverButtonRef}
        title="Start over?"
      />
    </div>
  );
}

function AuditGroup({
  heading,
  boldHeading,
  items,
  itemChanges,
  expandedRowIds,
  onRowToggle,
  onUndoItem,
  showUndo = false,
  emptyText,
}: {
  heading: string;
  boldHeading: boolean;
  items: AuditItem[];
  itemChanges: Record<string, ItemChangeTag>;
  expandedRowIds: Set<string>;
  onRowToggle: (itemId: string, isOpen: boolean) => void;
  onUndoItem?: (item: AuditItem) => void;
  showUndo?: boolean;
  emptyText: string;
}) {
  const groupHelp = AUDIT_GROUP_TOOLTIPS[heading];

  return (
    <div className="audit-group">
      <div className="audit-group-heading-row">
        <h3 className={`subsection-title${boldHeading ? ' is-bold-heading' : ' is-regular-heading'}`}>
          {heading} ({items.length})
        </h3>
        {groupHelp && (
          <Tooltip content={groupHelp}>
            <button
              aria-label={`What ${heading} means`}
              className="info-icon-btn"
              type="button"
            >
              <InfoIcon />
            </button>
          </Tooltip>
        )}
      </div>
      {items.length > 0 ? (
        <ul className="audit-list">
          {items.map((item) => {
            const changeTag = itemChanges[item.id];
            const display = getBriefRowDisplay(item);
            return (
              <li className="audit-item" key={item.id}>
                <div className="audit-item-with-action">
                  <details
                    className="brief-row-details"
                    open={expandedRowIds.has(item.id)}
                    onToggle={(event) => onRowToggle(item.id, event.currentTarget.open)}
                  >
                    <summary className="brief-row-summary">
                      <span className="brief-row-main">
                        <span className="brief-row-title">{display.name}</span>
                        {changeTag && <span className="change-tag">{changeTag}</span>}
                      </span>
                      <ChevronDownIcon className="brief-row-chevron" />
                    </summary>
                    <div className="brief-row-body">
                      <p className="brief-detail-line">
                        <span className="quiet-text">Category:</span> {display.category}
                      </p>
                      {display.value && (
                        <p className="brief-detail-line">
                          <span className="quiet-text">Value:</span> {display.value}
                        </p>
                      )}
                      {item.quote?.trim() ? (
                        <blockquote className="item-quote">
                          {isMostlyDevanagari(item.quote.trim()) ? (
                            <span lang="hi">{item.quote.trim()}</span>
                          ) : (
                            item.quote.trim()
                          )}
                        </blockquote>
                      ) : (
                        <p className="quiet-text">No direct quote in message.</p>
                      )}
                    </div>
                  </details>
                  {showUndo && (
                    <button
                      aria-label={`Undo assumption: ${display.name}`}
                      className="btn btn-secondary btn-compact audit-undo-btn"
                      onClick={() => onUndoItem?.(item)}
                      type="button"
                    >
                      <UndoIcon />
                      <span>Undo</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="quiet-text">{emptyText}</p>
      )}
    </div>
  );
}
