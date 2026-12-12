import { useState, type RefObject } from 'react';
import type { Flag } from '../../lib/logic/flags';
import {
  findFieldTitle,
  isContactDetailItem,
  isContentFieldMatch,
  isDeferredItem,
} from '../../lib/logic/itemClassification';
import { normalizeQuote } from '../../lib/logic/normalize';
import type { ReadinessResult } from '../../lib/logic/readiness';
import type { ScopeDiffItem } from '../../lib/logic/scopeDiff';
import type { AuditItem, ExtractResponse, Question } from '../../types';
import { restore } from '../dhruv/privacyAdapter';
import type { ItemChangeTag } from './clientMessage';

interface ScreenTwoProps {
  rawText: string;
  isSampleMode: boolean;
  manualFallback: boolean;
  includeQuotesWhenCopying: boolean;
  visibleAuditItems: AuditItem[];
  pendingQuestions: Question[];
  itemChanges: Record<string, ItemChangeTag>;
  tokenMap: Record<string, string>;
  draftAnswers: Record<string, string>;
  otherDrafts: Record<string, string>;
  readinessResult: ReadinessResult;
  flags: Flag[];
  extractResponse: ExtractResponse | null;
  scopeChanges: ScopeDiffItem[];
  briefCopyStatus: string;
  questionsCopyStatus: string;
  copyError: string;
  replyButtonRef: RefObject<HTMLButtonElement | null>;
  authConfigured?: boolean;
  isSignedIn?: boolean;
  authBusy?: boolean;
  savingBrief?: boolean;
  saveStatus?: string;
  saveError?: string;
  missingTokenMap?: boolean;
  onToggleIncludeQuotesWhenCopying: (checked: boolean) => void;
  onCopyBrief: () => void;
  onCopyQuestions: () => void;
  onSelectDraftAnswer: (questionId: string, answer: string) => void;
  onChangeOtherDraft: (questionId: string, value: string) => void;
  onUseAssumption: (question: Question) => void;
  onOpenReply: () => void;
  onSignInToSave?: () => void;
  onSaveBrief?: () => void;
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

  // If an item was placed under Text and images (content) when it's not really content ownership (e.g. Menu, Gallery)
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

  // If a contact item is a short feature/method name (e.g. Online booking, Booking form, Contact form)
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
  return <p className="original-text">{text}</p>;
}

export function ScreenTwo({
  rawText,
  isSampleMode,
  manualFallback,
  includeQuotesWhenCopying,
  visibleAuditItems,
  pendingQuestions,
  itemChanges,
  tokenMap,
  draftAnswers,
  otherDrafts,
  readinessResult,
  flags,
  extractResponse,
  scopeChanges,
  briefCopyStatus,
  questionsCopyStatus,
  copyError,
  replyButtonRef,
  authConfigured = false,
  isSignedIn = false,
  authBusy = false,
  savingBrief = false,
  saveStatus = '',
  saveError = '',
  missingTokenMap = false,
  onToggleIncludeQuotesWhenCopying,
  onCopyBrief,
  onCopyQuestions,
  onSelectDraftAnswer,
  onChangeOtherDraft,
  onUseAssumption,
  onOpenReply,
  onSignInToSave,
  onSaveBrief,
}: ScreenTwoProps) {
  const confirmed = visibleAuditItems.filter((item) => item.label === 'Confirmed' && !item.deferred);
  const unclear = visibleAuditItems.filter((item) => item.label === 'Unclear' && !item.deferred);
  const notMentioned = visibleAuditItems.filter((item) => item.label === 'Missing' && !item.deferred);
  const assumed = visibleAuditItems.filter((item) => item.label === 'Assumed' && !item.deferred);
  const deferred = visibleAuditItems.filter((item) => Boolean(item.deferred));

  const briefItems = [...confirmed, ...unclear, ...notMentioned, ...assumed, ...deferred];
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(() => new Set());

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

  const deliverables = extractResponse?.items.filter(
    (item) => (item.category === 'deliverable' || item.category === 'feature') && !isDeferredItem(item),
  ) ?? [];
  const responsibilities = extractResponse?.items.filter(
    (item) => item.category === 'responsibility',
  ) ?? [];

  return (
    <div className="screen-two">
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
                {savingBrief ? 'Saving…' : 'Save brief'}
              </button>
            ) : (
              <button
                className="btn btn-primary"
                disabled={authBusy}
                onClick={onSignInToSave}
                type="button"
              >
                {authBusy ? 'Signing in…' : 'Sign in to save brief'}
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

      <section className="panel original-panel" aria-labelledby="original-heading">
        <div className="panel-header-row">
          <h2 id="original-heading" className="panel-title">Original message</h2>
        </div>
        <OriginalRequest text={rawText} />
      </section>

      <div className="two-col-grid">
        <section className="panel" aria-labelledby="brief-heading">
          <div className="panel-header-row">
            <div>
              <h2 id="brief-heading" className="panel-title">Project brief</h2>
              <p className="panel-hint">Draft, not a contract.</p>
            </div>
            <div className="panel-actions">
              <button
                className="btn btn-secondary"
                disabled={briefItems.length === 0}
                onClick={toggleAllRows}
                type="button"
              >
                {allExpanded ? 'Collapse all' : 'Expand all'}
              </button>
              <button className="btn btn-secondary" onClick={onCopyBrief} type="button">
                Copy brief
              </button>
            </div>
          </div>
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
          {briefCopyStatus && <p className="status-text" role="status">{briefCopyStatus}</p>}
          {copyError && <p className="error-text" role="alert">{copyError}</p>}

          <AuditGroup
            heading="Confirmed"
            items={confirmed}
            itemChanges={itemChanges}
            expandedRowIds={expandedRowIds}
            onRowToggle={handleRowToggle}
            emptyText="No confirmed items yet."
          />
          <AuditGroup
            heading="Unclear"
            items={unclear}
            itemChanges={itemChanges}
            expandedRowIds={expandedRowIds}
            onRowToggle={handleRowToggle}
            emptyText="No unclear items."
          />
          <AuditGroup
            heading="Not mentioned"
            items={notMentioned}
            itemChanges={itemChanges}
            expandedRowIds={expandedRowIds}
            onRowToggle={handleRowToggle}
            emptyText="Nothing missing."
          />
          {assumed.length > 0 && (
            <AuditGroup
              heading="Assumed"
              items={assumed}
              itemChanges={itemChanges}
              expandedRowIds={expandedRowIds}
              onRowToggle={handleRowToggle}
              emptyText="No assumptions."
            />
          )}
          {deferred.length > 0 && (
            <AuditGroup
              heading="Deferred"
              items={deferred}
              itemChanges={itemChanges}
              expandedRowIds={expandedRowIds}
              onRowToggle={handleRowToggle}
              emptyText="Nothing deferred."
            />
          )}
        </section>

        <section className="panel" aria-labelledby="questions-heading">
          <div className="panel-header-row">
            <div>
              <h2 id="questions-heading" className="panel-title">Questions for the client</h2>
              <p className="panel-hint">Draft choices stay local until the client confirms.</p>
            </div>
            <button
              className="btn btn-secondary"
              disabled={pendingQuestions.length === 0}
              onClick={onCopyQuestions}
              type="button"
            >
              Copy questions
            </button>
          </div>
          {questionsCopyStatus && <p className="status-text" role="status">{questionsCopyStatus}</p>}

          {pendingQuestions.length > 0 ? (
            <ol className="questions-list">
              {pendingQuestions.map((question, index) => {
                const selected = draftAnswers[question.id] ?? '';
                const otherLetter = String.fromCharCode(97 + question.options.length);
                const notSureLetter = String.fromCharCode(98 + question.options.length);
                return (
                  <li className="question-item" key={question.id}>
                    <h3 className="question-title">
                      {index + 1}. {restore(question.text, tokenMap)}
                    </h3>
                    <div className="option-list">
                      {question.options.map((option, optionIndex) => {
                        const letter = String.fromCharCode(97 + optionIndex);
                        return (
                          <button
                            aria-pressed={selected === option}
                            className={`btn btn-option${selected === option ? ' is-selected' : ''}`}
                            key={option}
                            onClick={() => onSelectDraftAnswer(question.id, option)}
                            type="button"
                          >
                            <span>{letter})</span>
                            <span>{restore(option, tokenMap)}</span>
                          </button>
                        );
                      })}
                      <button
                        aria-pressed={selected === 'Other' || selected.startsWith('Other:')}
                        className={`btn btn-option${selected === 'Other' || selected.startsWith('Other:') ? ' is-selected' : ''}`}
                        onClick={() => onSelectDraftAnswer(question.id, 'Other')}
                        type="button"
                      >
                        <span>{otherLetter})</span>
                        <span>Other</span>
                      </button>
                      <button
                        aria-pressed={selected === 'Not sure'}
                        className={`btn btn-option${selected === 'Not sure' ? ' is-selected' : ''}`}
                        onClick={() => onSelectDraftAnswer(question.id, 'Not sure')}
                        type="button"
                      >
                        <span>{notSureLetter})</span>
                        <span>Not sure</span>
                      </button>
                    </div>
                    {(selected === 'Other' || selected.startsWith('Other:')) && (
                      <div className="other-input-group">
                        <label className="field-label" htmlFor={`other-${question.id}`}>
                          Other detail
                        </label>
                        <input
                          id={`other-${question.id}`}
                          className="text-field"
                          onChange={(event) => onChangeOtherDraft(question.id, event.target.value)}
                          placeholder="Write the detail to confirm with the client"
                          type="text"
                          value={otherDrafts[question.id] ?? ''}
                        />
                      </div>
                    )}
                    {question.assumption && (
                      <button
                        className="btn btn-link"
                        onClick={() => onUseAssumption(question)}
                        type="button"
                      >
                        Use assumption: {restore(question.assumption, tokenMap)}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="quiet-text">All checklist items are confirmed or assumed.</p>
          )}
        </section>
      </div>

      <details className="more-details">
        <summary className="btn btn-secondary more-details-summary">
          <span>More details</span>
          <svg
            aria-hidden="true"
            className="more-details-arrow"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
          >
            <path
              d="M4 6l4 4 4-4"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </summary>
        <div className="more-details-body">
          <section className="detail-block" aria-labelledby="readiness-detail-heading">
            <h3 id="readiness-detail-heading" className="subsection-title">Readiness</h3>
            <p className="detail-text">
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
                    <strong className="item-title">{restore(item.text, tokenMap)}</strong>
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
                    <strong className="item-title">{restore(item.text, tokenMap)}</strong>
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
                    <strong className="item-title">{restore(change.title, tokenMap)}</strong> ({SCOPE_KIND_LABELS[change.kind]})
                    {change.previous ? ` (previously: ${restore(change.previous, tokenMap)})` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </details>

      <div className="center-action">
        <button
          className="btn btn-primary"
          onClick={onOpenReply}
          ref={replyButtonRef}
          type="button"
        >
          Add client reply
        </button>
      </div>
    </div>
  );
}

function AuditGroup({
  heading,
  items,
  itemChanges,
  expandedRowIds,
  onRowToggle,
  emptyText,
}: {
  heading: string;
  items: AuditItem[];
  itemChanges: Record<string, ItemChangeTag>;
  expandedRowIds: Set<string>;
  onRowToggle: (itemId: string, isOpen: boolean) => void;
  emptyText: string;
}) {
  return (
    <div className="audit-group">
      <h3 className="subsection-title">{heading} ({items.length})</h3>
      {items.length > 0 ? (
        <ul className="audit-list">
          {items.map((item) => {
            const changeTag = itemChanges[item.id];
            const display = getBriefRowDisplay(item);
            return (
              <li className="audit-item" key={item.id}>
                <details
                  className="brief-row-details"
                  open={expandedRowIds.has(item.id)}
                  onToggle={(event) => onRowToggle(item.id, event.currentTarget.open)}
                >
                  <summary className="brief-row-summary">
                    <span className="brief-row-main">
                      <strong className="item-title">{display.name}</strong>
                      {changeTag && <span className="change-tag">{changeTag}</span>}
                    </span>
                    <svg
                      aria-hidden="true"
                      className="brief-row-chevron"
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                    >
                      <path
                        d="M4 6l4 4 4-4"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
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
                      <blockquote className="item-quote">{item.quote.trim()}</blockquote>
                    ) : (
                      <p className="quiet-text">No direct quote in message.</p>
                    )}
                  </div>
                </details>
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
