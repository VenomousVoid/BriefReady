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
  CheckSquareIcon,
  ChevronDownIcon,
  ChevronsUpDownIcon,
  ChevronUpIcon,
  CircleIcon,
  CopyIcon,
  EditIcon,
  LogInIcon,
  RefreshIcon,
  ReplyIcon,
  SaveIcon,
  UndoIcon,
  XIcon,
} from './Icons';
import { ClientLinkSection } from './ClientLinkSection';

interface ScreenTwoProps {
  rawText: string;
  isSampleMode: boolean;
  manualFallback: boolean;
  includeQuotesWhenCopying: boolean;
  generatedBrief?: string;
  editedBrief?: string | null;
  hasNewBriefInfo?: boolean;
  visibleAuditItems: AuditItem[];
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
  saveStatus?: string;
  saveError?: string;
  missingTokenMap?: boolean;
  defaultDetailsOpen?: boolean;
  deadlineConfirmed?: boolean;
  briefId?: string | null;
  userId?: string | null;
  sessionToken?: string | null;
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
  onMergeClientAnswers?: (linkId: string, answers: ClientAnswer[], storedQuestions: ShareQuestion[]) => Promise<void>;
}

const SCOPE_KIND_LABELS: Record<ScopeDiffItem['kind'], string> = {
  new: 'New',
  answered: 'Answered',
  changed: 'Updated',
  deferred: 'Deferred',
  covered: 'Unchanged',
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
  saveStatus = '',
  saveError = '',
  missingTokenMap = false,
  defaultDetailsOpen = false,
  deadlineConfirmed = true,
  briefId = null,
  userId = null,
  sessionToken = null,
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
  onViewTodo,
  onSignInToSave,
  onSaveBrief,
  onMergeClientAnswers,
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
  const [isEditingBrief, setIsEditingBrief] = useState(false);
  const [briefDraft, setBriefDraft] = useState('');
  const [draftBaseGenerated, setDraftBaseGenerated] = useState<string | null>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const shouldScrollDetailsRef = useRef(false);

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
  const todoDisabledReason = !deadlineConfirmed
    ? `Disabled until ${remainingCount} ${remainingCount === 1 ? 'question' : 'questions'} & deadline confirmed`
    : `Disabled until ${remainingCount} ${remainingCount === 1 ? 'question is' : 'questions are'} confirmed`;

  return (
    <div className="screen-two">
      <div className="screen-top-nav-row screen-top-nav-split">
        <button className="btn-subtle" onClick={onStartOver} type="button">
          <ArrowLeftIcon />
          <span>Start over</span>
        </button>

        {onViewTodo && (
          <div className="todo-nav-status">
            <button
              className="btn btn-secondary btn-compact"
              disabled={remainingCount > 0}
              onClick={onViewTodo}
              type="button"
            >
              <CheckSquareIcon />
              <span>TODO</span>
            </button>
            {remainingCount > 0 && (
              <span className="quiet-text todo-disabled-reason">{todoDisabledReason}</span>
            )}
          </div>
        )}
      </div>

      <div className="screen-header-row">
        <h1 className="page-title">Brief review</h1>
        {isSampleMode && <span className="quiet-text">Sample data (not a real client)</span>}
        {manualFallback && <span className="quiet-text">Manual checklist</span>}
      </div>

      {missingTokenMap && (
        <div className="missing-map-notice" role="status">
          Hidden values for this brief aren&apos;t in this browser, so placeholders are shown instead. Any new reply will get new token numbers.
        </div>
      )}

      {authConfigured && (
        <div className="save-brief-bar">
          <div className="save-brief-controls">
            {isSignedIn ? (
              <button
                className="btn btn-primary"
                disabled={savingBrief}
                onClick={onSaveBrief}
                type="button"
              >
                <SaveIcon />
                <span>{savingBrief ? 'Saving…' : 'Save brief'}</span>
              </button>
            ) : (
              <button
                className="btn btn-primary"
                disabled={authBusy}
                onClick={onSignInToSave}
                type="button"
              >
                <LogInIcon />
                <span>{authBusy ? 'Logging in…' : 'Log in to save brief'}</span>
              </button>
            )}
            <p className="quiet-text save-privacy-note">
              Only the masked version is saved. Anything you left unhidden is saved as written.
            </p>
          </div>
          {saveStatus && <p className="status-text" role="status">{saveStatus}</p>}
          {saveError && <p className="error-text" role="alert">{saveError}</p>}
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
                <button
                  className="btn btn-secondary"
                  disabled={briefItems.length === 0}
                  onClick={toggleAllRows}
                  type="button"
                >
                  <ChevronsUpDownIcon />
                  <span>{allExpanded ? 'Collapse all' : 'Expand all'}</span>
                </button>
              )}
              <button
                className="btn btn-secondary"
                disabled={isEditingBrief}
                onClick={handleStartEditBrief}
                type="button"
              >
                <EditIcon />
                <span>Edit brief</span>
              </button>
              <button
                className={`btn btn-secondary${briefCopied ? ' is-copied' : ''}`}
                disabled={isEditingBrief}
                onClick={onCopyBrief}
                type="button"
              >
                {briefCopied ? <CheckIcon /> : <CopyIcon />}
                <span>{briefCopied ? 'Copied' : 'Copy brief'}</span>
              </button>
            </div>
          </div>
          {copyError && <p className="error-text" role="alert">{copyError}</p>}

          {effectiveHasNewInfo && (
            <div className="brief-new-info-banner" role="status">
              <p className="brief-new-info-text">The brief has new information</p>
              <div className="brief-new-info-actions">
                <button
                  className="btn btn-primary btn-compact"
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
                  className="btn btn-primary"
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
            <button
              className={`btn btn-secondary${questionsCopied ? ' is-copied' : ''}`}
              disabled={pendingQuestions.length === 0}
              onClick={onCopyQuestions}
              type="button"
            >
              {questionsCopied ? <CheckIcon /> : <CopyIcon />}
              <span>{questionsCopied ? 'Copied' : 'Copy questions'}</span>
            </button>
          </div>

          {onMergeClientAnswers && (
            <ClientLinkSection
              briefId={briefId}
              userId={userId}
              sessionToken={sessionToken}
              questions={allQuestions}
              onMergeAnswers={onMergeClientAnswers}
            />
          )}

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
                          className="btn btn-primary"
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
            <p className="quiet-text">All checklist items are confirmed or assumed.</p>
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

      <div className="center-action">
        <button
          className="btn btn-secondary"
          onClick={onOpenReply}
          ref={replyButtonRef}
          type="button"
        >
          <ReplyIcon />
          <span>Add client reply</span>
        </button>
      </div>

      <div className="floating-cta-wrap">
        <button
          className="btn btn-primary floating-cta"
          disabled={remainingCount > 0}
          onClick={handleViewDetailsClick}
          type="button"
        >
          <span>{viewDetailsLabel}</span>
          <ArrowRightIcon />
        </button>
      </div>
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
  return (
    <div className="audit-group">
      <h3 className={`subsection-title${boldHeading ? ' is-bold-heading' : ' is-regular-heading'}`}>
        {heading} ({items.length})
      </h3>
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
