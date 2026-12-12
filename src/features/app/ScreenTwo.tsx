import type { RefObject } from 'react';
import type { Flag } from '../../lib/logic/flags';
import { isDeferredItem } from '../../lib/logic/itemClassification';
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
  showQuotes: boolean;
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
  onToggleShowQuotes: (checked: boolean) => void;
  onCopyBrief: () => void;
  onCopyQuestions: () => void;
  onSelectDraftAnswer: (questionId: string, answer: string) => void;
  onChangeOtherDraft: (questionId: string, value: string) => void;
  onUseAssumption: (question: Question) => void;
  onOpenReply: () => void;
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

function getUniqueFlagQuotes(flag: Flag, tokenMap: Record<string, string>): string[] {
  const quotes = Array.isArray(flag.quote) ? flag.quote : [flag.quote];
  const normalizedWhy = normalizeQuote(flag.why);
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const rawQuote of quotes) {
    const restored = restore(rawQuote, tokenMap).trim();
    const norm = normalizeQuote(restored).replace(/[.!?,;:]+$/g, '');
    if (!norm || seen.has(norm)) continue;
    if (normalizedWhy.includes(norm)) continue;
    seen.add(norm);
    unique.push(restored);
  }
  return unique;
}

export function OriginalRequest({ text }: { text: string }) {
  return <p className="original-text">{text}</p>;
}

export function ScreenTwo({
  rawText,
  isSampleMode,
  manualFallback,
  showQuotes,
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
  onToggleShowQuotes,
  onCopyBrief,
  onCopyQuestions,
  onSelectDraftAnswer,
  onChangeOtherDraft,
  onUseAssumption,
  onOpenReply,
}: ScreenTwoProps) {
  const confirmed = visibleAuditItems.filter((item) => item.label === 'Confirmed' && !item.deferred);
  const unclear = visibleAuditItems.filter((item) => item.label === 'Unclear' && !item.deferred);
  const notMentioned = visibleAuditItems.filter((item) => item.label === 'Missing' && !item.deferred);
  const assumed = visibleAuditItems.filter((item) => item.label === 'Assumed' && !item.deferred);
  const deferred = visibleAuditItems.filter((item) => Boolean(item.deferred));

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
              <label className="checkbox-label" htmlFor="show-quotes-toggle">
                <input
                  id="show-quotes-toggle"
                  type="checkbox"
                  checked={showQuotes}
                  onChange={(event) => onToggleShowQuotes(event.target.checked)}
                />
                Show quotes
              </label>
              <button className="btn btn-secondary" onClick={onCopyBrief} type="button">
                Copy brief
              </button>
            </div>
          </div>
          {briefCopyStatus && <p className="status-text" role="status">{briefCopyStatus}</p>}
          {copyError && <p className="error-text" role="alert">{copyError}</p>}

          <AuditGroup heading="Confirmed" items={confirmed} itemChanges={itemChanges} showQuotes={showQuotes} emptyText="No confirmed items yet." />
          <AuditGroup heading="Unclear" items={unclear} itemChanges={itemChanges} showQuotes={showQuotes} emptyText="No unclear items." />
          <AuditGroup heading="Not mentioned" items={notMentioned} itemChanges={itemChanges} showQuotes={showQuotes} emptyText="Nothing missing." />
          {assumed.length > 0 && (
            <AuditGroup heading="Assumed" items={assumed} itemChanges={itemChanges} showQuotes={showQuotes} emptyText="No assumptions." />
          )}
          {deferred.length > 0 && (
            <AuditGroup heading="Deferred" items={deferred} itemChanges={itemChanges} showQuotes={showQuotes} emptyText="Nothing deferred." />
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
                {flags.map((flag, index) => {
                  const uniqueQuotes = showQuotes ? getUniqueFlagQuotes(flag, tokenMap) : [];
                  return (
                    <li key={`${flag.kind}-${index}`}>
                      <strong className="item-title">
                        {flag.kind === 'contradiction' ? 'Contradiction' : 'Open-ended scope'}:
                      </strong>{' '}
                      {flag.why}
                      {uniqueQuotes.length > 0 ? ` (${uniqueQuotes.join(' / ')})` : ''}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="quiet-text">No contradictions or open-ended phrases detected.</p>
            )}
          </section>

          <section className="detail-block" aria-labelledby="dod-detail-heading">
            <h3 id="dod-detail-heading" className="subsection-title">Definition of Done</h3>
            {deliverables.length > 0 ? (
              <ul className="detail-list">
                {deliverables.map((item, index) => {
                  const restoredText = restore(item.text, tokenMap);
                  const restoredQuote = restore(item.quote, tokenMap);
                  return (
                    <li key={`${item.id}-${index}`}>
                      <strong className="item-title">{restoredText}</strong>
                      {showQuotes && restoredQuote && !isSameDisplayText(restoredText, restoredQuote) && (
                        <blockquote className="item-quote">{restoredQuote}</blockquote>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="quiet-text">No deliverables extracted.</p>
            )}
          </section>

          <section className="detail-block" aria-labelledby="resp-detail-heading">
            <h3 id="resp-detail-heading" className="subsection-title">Responsibilities</h3>
            {responsibilities.length > 0 ? (
              <ul className="detail-list">
                {responsibilities.map((item, index) => {
                  const restoredText = restore(item.text, tokenMap);
                  const restoredQuote = restore(item.quote, tokenMap);
                  return (
                    <li key={`${item.id}-${index}`}>
                      <strong className="item-title">{restoredText}</strong>
                      {showQuotes && restoredQuote && !isSameDisplayText(restoredText, restoredQuote) && (
                        <blockquote className="item-quote">{restoredQuote}</blockquote>
                      )}
                    </li>
                  );
                })}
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
                    {showQuotes && change.quote ? `: “${restore(change.quote, tokenMap)}”` : ''}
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
  showQuotes,
  emptyText,
}: {
  heading: string;
  items: AuditItem[];
  itemChanges: Record<string, ItemChangeTag>;
  showQuotes: boolean;
  emptyText: string;
}) {
  return (
    <div className="audit-group">
      <h3 className="subsection-title">{heading} ({items.length})</h3>
      {items.length > 0 ? (
        <ul className="audit-list">
          {items.map((item) => {
            const changeTag = itemChanges[item.id];
            const showValue = Boolean(item.value && !isSameDisplayText(item.title, item.value));
            return (
              <li className="audit-item" key={item.id}>
                <div className="audit-item-top">
                  <strong className="item-title">{item.title}</strong>
                  {changeTag && <span className="change-tag">{changeTag}</span>}
                </div>
                {showValue && <p className="audit-value">{item.value}</p>}
                {showQuotes && (
                  item.quote ? (
                    <blockquote className="item-quote">{item.quote}</blockquote>
                  ) : (
                    item.label !== 'Missing' && (
                      <p className="quiet-text">No direct quote in message.</p>
                    )
                  )
                )}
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
