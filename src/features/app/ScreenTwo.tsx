import type { RefObject } from 'react';
import type { Flag } from '../../lib/logic/flags';
import type { ReadinessResult } from '../../lib/logic/readiness';
import type { ScopeDiffItem } from '../../lib/logic/scopeDiff';
import type { AuditItem, ExtractResponse, Question } from '../../types';
import { restore } from '../dhruv/privacyAdapter';
import type { ItemChangeTag } from './clientMessage';

interface ScreenTwoProps {
  rawText: string;
  isSampleMode: boolean;
  manualFallback: boolean;
  visibleAuditItems: AuditItem[];
  pendingQuestions: Question[];
  itemChanges: Record<string, ItemChangeTag>;
  tokenMap: Record<string, string>;
  replyTokenMap: Record<string, string>;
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
  onCopyBrief: () => void;
  onCopyQuestions: () => void;
  onSelectDraftAnswer: (questionId: string, answer: string) => void;
  onChangeOtherDraft: (questionId: string, value: string) => void;
  onUseAssumption: (question: Question) => void;
  onOpenReply: () => void;
}

export function OriginalRequest({ text }: { text: string }) {
  return <p className="original-text">{text}</p>;
}

export function ScreenTwo({
  rawText,
  isSampleMode,
  manualFallback,
  visibleAuditItems,
  pendingQuestions,
  itemChanges,
  tokenMap,
  replyTokenMap,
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
  onCopyBrief,
  onCopyQuestions,
  onSelectDraftAnswer,
  onChangeOtherDraft,
  onUseAssumption,
  onOpenReply,
}: ScreenTwoProps) {
  const confirmed = visibleAuditItems.filter((item) => item.label === 'Confirmed');
  const unclear = visibleAuditItems.filter((item) => item.label === 'Unclear');
  const notMentioned = visibleAuditItems.filter((item) => item.label === 'Missing');
  const assumed = visibleAuditItems.filter((item) => item.label === 'Assumed');

  const deliverables = extractResponse?.items.filter(
    (item) => item.category === 'deliverable' || item.category === 'feature',
  ) ?? [];
  const responsibilities = extractResponse?.items.filter(
    (item) => item.category === 'responsibility',
  ) ?? [];

  return (
    <div className="screen-two">
      <section className="panel original-panel" aria-labelledby="original-heading">
        <div className="panel-header-row">
          <h1 id="original-heading" className="panel-title">Original message</h1>
          {isSampleMode && <span className="quiet-text">Sample data (not a real client)</span>}
          {manualFallback && <span className="quiet-text">Manual checklist</span>}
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
            <button className="btn btn-secondary" onClick={onCopyBrief} type="button">
              Copy brief
            </button>
          </div>
          {briefCopyStatus && <p className="status-text" role="status">{briefCopyStatus}</p>}
          {copyError && <p className="error-text" role="alert">{copyError}</p>}

          <AuditGroup heading="Confirmed" items={confirmed} itemChanges={itemChanges} emptyText="No confirmed items yet." />
          <AuditGroup heading="Unclear" items={unclear} itemChanges={itemChanges} emptyText="No unclear items." />
          <AuditGroup heading="Not mentioned" items={notMentioned} itemChanges={itemChanges} emptyText="Nothing missing." />
          {assumed.length > 0 && (
            <AuditGroup heading="Assumed" items={assumed} itemChanges={itemChanges} emptyText="No assumptions." />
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

      <details className="more-details">
        <summary className="more-details-summary">More details</summary>
        <div className="more-details-body">
          <section className="detail-block" aria-labelledby="readiness-detail-heading">
            <h2 id="readiness-detail-heading" className="subsection-title">Readiness</h2>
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
            <h2 id="flags-detail-heading" className="subsection-title">Flags</h2>
            {flags.length > 0 ? (
              <ul className="detail-list">
                {flags.map((flag, index) => (
                  <li key={`${flag.kind}-${index}`}>
                    <strong>{flag.kind === 'contradiction' ? 'Contradiction' : 'Open-ended scope'}:</strong> {flag.why}{' '}
                    ({(Array.isArray(flag.quote) ? flag.quote : [flag.quote])
                      .map((quote) => restore(quote, tokenMap))
                      .join(' / ')})
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet-text">No contradictions or open-ended phrases detected.</p>
            )}
          </section>

          <section className="detail-block" aria-labelledby="dod-detail-heading">
            <h2 id="dod-detail-heading" className="subsection-title">Definition of Done</h2>
            {deliverables.length > 0 ? (
              <ul className="detail-list">
                {deliverables.map((item, index) => (
                  <li key={`${item.id}-${index}`}>
                    <strong>{restore(item.text, tokenMap)}</strong>
                    <blockquote className="item-quote">{restore(item.quote, tokenMap)}</blockquote>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet-text">No deliverables extracted.</p>
            )}
          </section>

          <section className="detail-block" aria-labelledby="resp-detail-heading">
            <h2 id="resp-detail-heading" className="subsection-title">Responsibilities</h2>
            {responsibilities.length > 0 ? (
              <ul className="detail-list">
                {responsibilities.map((item, index) => (
                  <li key={`${item.id}-${index}`}>
                    <strong>{restore(item.text, tokenMap)}</strong>
                    <blockquote className="item-quote">{restore(item.quote, tokenMap)}</blockquote>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet-text">No responsibility details extracted.</p>
            )}
          </section>

          {scopeChanges.length > 0 && (
            <section className="detail-block" aria-labelledby="scope-detail-heading">
              <h2 id="scope-detail-heading" className="subsection-title">Reply scope comparison</h2>
              <ul className="detail-list">
                {scopeChanges.map((change, index) => (
                  <li key={`${change.field}-${index}`}>
                    <strong>{change.field.replace(/[_-]/g, ' ')}</strong> ({change.kind}):{' '}
                    “{restore(change.quote, replyTokenMap)}”
                    {change.previous ? ` (previously: ${restore(change.previous, tokenMap)})` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </details>
    </div>
  );
}

function AuditGroup({
  heading,
  items,
  itemChanges,
  emptyText,
}: {
  heading: string;
  items: AuditItem[];
  itemChanges: Record<string, ItemChangeTag>;
  emptyText: string;
}) {
  return (
    <div className="audit-group">
      <h3 className="subsection-title">{heading} ({items.length})</h3>
      {items.length > 0 ? (
        <ul className="audit-list">
          {items.map((item) => {
            const changeTag = itemChanges[item.id];
            return (
              <li className="audit-item" key={item.id}>
                <div className="audit-item-top">
                  <strong>{item.title}</strong>
                  {changeTag && <span className="change-tag">{changeTag}</span>}
                </div>
                {item.value && <p className="audit-value">{item.value}</p>}
                {item.quote ? (
                  <blockquote className="item-quote">{item.quote}</blockquote>
                ) : (
                  <p className="quiet-text">No direct quote in message.</p>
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
