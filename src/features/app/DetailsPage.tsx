import { useState } from 'react';
import { buildProjectDescription, getAssumedItems } from '../../lib/brief/buildPlan';
import { isDeferredItem } from '../../lib/logic/itemClassification';
import type { Flag } from '../../lib/logic/flags';
import type { ReadinessResult } from '../../lib/logic/readiness';
import type { ScopeDiffItem } from '../../lib/logic/scopeDiff';
import type { AuditItem, ExtractResponse, Question } from '../../types';
import type { BriefVersion, ClientAnswer, ShareQuestion } from '../../types/contracts';
import { compareBriefVersions, deriveVersionActivity } from '../../lib/briefs/scopeHistory';
import { buildExportFilename, escapeHtml, triggerHtmlDownload } from '../../lib/brief/exportTodoHtml';
import { restore } from '../dhruv/privacyAdapter';
import { ArrowLeftIcon, ArrowRightIcon, UndoIcon } from './Icons';
import { OriginalRequest } from './ScreenTwo';
import { ClientLinkSection } from './ClientLinkSection';

interface DetailsPageProps {
  rawText: string;
  visibleAuditItems: AuditItem[];
  tokenMap: Record<string, string>;
  readinessResult: ReadinessResult;
  flags: Flag[];
  extractResponse: ExtractResponse | null;
  scopeChanges: ScopeDiffItem[];
  versions?: BriefVersion[];
  questions?: Question[];
  briefId?: string | null;
  userId?: string | null;
  sessionToken?: string | null;
  onMarkAgreed?: (versionId: string) => void;
  onBackToAnalysis: () => void;
  onViewTodo: () => void;
  onUndoAssumption?: (itemId: string) => void;
  onMergeClientAnswers?: (linkId: string, answers: ClientAnswer[], storedQuestions: ShareQuestion[]) => Promise<void>;
}

const SCOPE_KIND_LABELS: Record<ScopeDiffItem['kind'], string> = {
  new: 'New',
  answered: 'Answered',
  changed: 'Updated',
  deferred: 'Deferred',
  covered: 'Unchanged',
};

export function DetailsPage({
  rawText,
  visibleAuditItems,
  tokenMap,
  readinessResult,
  flags,
  extractResponse,
  scopeChanges,
  versions: versionsProp = [],
  questions = [],
  briefId = null,
  userId = null,
  sessionToken = null,
  onMarkAgreed,
  onBackToAnalysis,
  onViewTodo,
  onUndoAssumption,
  onMergeClientAnswers,
}: DetailsPageProps) {
  const versions = versionsProp;
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const selectedVersion = versions.find((version) => version.id === selectedVersionId) ?? versions[versions.length - 1];
  const agreedVersion = versions.find((version) => version.agreed);
  const previousVersion = selectedVersion ? versions.find((version) => version.versionNumber === selectedVersion.versionNumber - 1) : undefined;
  const changes = selectedVersion && agreedVersion && selectedVersion.id !== agreedVersion.id
    ? compareBriefVersions(agreedVersion, selectedVersion)
    : [];
  const displayedItems = selectedVersion?.items ?? [];
  function exportChangeRequest() {
    if (!selectedVersion || !agreedVersion) return;
    const body = changes.map((change) => `<li><strong>${escapeHtml(change.kind === 'new' ? 'New scope' : change.kind === 'changed' ? 'Changed' : change.kind === 'answered' ? 'Answered' : 'Already covered')}</strong>: ${escapeHtml(change.item.text || change.item.label)}<blockquote>${escapeHtml(change.item.quote)}</blockquote></li>`).join('');
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Change request</title><style>body{font:16px/1.5 system-ui;max-width:760px;margin:2rem auto;padding:0 1rem;color:#2f2118}li{margin:1rem 0}blockquote{border-left:3px solid #1f6b45;padding-left:1rem;color:#6b4a32}</style><h1>Scope change request</h1><p>Comparing version ${agreedVersion.versionNumber} (agreed) with version ${selectedVersion.versionNumber}.</p><ul>${body || '<li>No changes to report.</li>'}</ul></html>`;
    triggerHtmlDownload(buildExportFilename('change-request'), html);
  }
  const projectType = extractResponse?.projectType ?? 'generic';
  const description = buildProjectDescription(projectType, visibleAuditItems);
  const assumedItems = getAssumedItems(visibleAuditItems);

  const deliverables = extractResponse?.items.filter(
    (item) => (item.category === 'deliverable' || item.category === 'feature') && !isDeferredItem(item),
  ) ?? [];
  const responsibilities = extractResponse?.items.filter(
    (item) => item.category === 'responsibility',
  ) ?? [];

  return (
    <div className="details-page">
      <div className="screen-top-nav-row">
        <button className="btn-subtle" onClick={onBackToAnalysis} type="button">
          <ArrowLeftIcon />
          <span>Analysis</span>
        </button>
      </div>

      <div className="screen-header-row">
        <h1 className="page-title">Project details</h1>
      </div>

      {versions.length > 0 && selectedVersion && (
        <section className="panel" aria-label="Scope history">
          <h2 className="panel-title">Scope history</h2>
          <div className="details-version-nav" role="group" aria-label="Brief versions">
            {versions.map((version) => (
              <button key={version.id} type="button" className="btn btn-secondary btn-compact" aria-pressed={selectedVersion.id === version.id} onClick={() => setSelectedVersionId(version.id)}>
                Version {version.versionNumber}{version.agreed ? ' · Agreed' : ''}
              </button>
            ))}
          </div>
          <p className="quiet-text">{new Date(selectedVersion.createdAt).toLocaleString()} · {selectedVersion.trigger === 'initial' ? 'Initial brief' : 'Client reply'}</p>
          {previousVersion && <ul className="detail-list">{displayedItems.map((item) => {
            const activity = deriveVersionActivity(previousVersion, item);
            return <li key={item.id}><strong>{item.label}{activity ? ` · ${activity}` : ''}</strong>: {item.text || 'No value recorded'}{item.quote && <blockquote>{item.quote}</blockquote>}</li>;
          })}</ul>}
          {!previousVersion && <p className="quiet-text">Nothing to compare yet. A new version will appear after a client reply.</p>}
          <div className="details-version-nav">
            {onMarkAgreed && <button type="button" className="btn btn-secondary btn-compact" onClick={() => onMarkAgreed(selectedVersion.id)}>{selectedVersion.agreed ? 'Agreed baseline' : 'Mark as agreed'}</button>}
            {agreedVersion && selectedVersion.id !== agreedVersion.id && <button type="button" className="btn btn-secondary btn-compact" onClick={exportChangeRequest}>Export change request</button>}
          </div>
          {agreedVersion && selectedVersion.id !== agreedVersion.id && <section className="detail-block"><h3 className="subsection-title">Compared with agreed version {agreedVersion.versionNumber}</h3>{changes.length ? <ul className="detail-list">{changes.map((change) => <li key={change.item.id}><strong>{change.kind === 'new' ? 'New scope' : change.kind === 'changed' ? 'Changed' : change.kind === 'answered' ? 'Answered' : 'Already covered'}</strong>: {change.item.text || change.item.label}{change.item.quote && <blockquote>{change.item.quote}</blockquote>}</li>)}</ul> : <p className="quiet-text">No scope changes since the agreed version.</p>}</section>}
        </section>
      )}

      {userId && briefId && sessionToken && questions.length > 0 && onMergeClientAnswers && (
        <ClientLinkSection
          briefId={briefId}
          userId={userId}
          sessionToken={sessionToken}
          questions={questions}
          onMergeAnswers={onMergeClientAnswers}
        />
      )}

      <div className="details-stack">
        <section className="panel" aria-labelledby="details-description-heading">
          <h2 id="details-description-heading" className="panel-title">Project description</h2>
          <p className="detail-description-text">{description}</p>
          {assumedItems.length > 0 && (
            <div className="assumed-block">
              <h3 className="subsection-title">Assumed</h3>
              <ul className="detail-list">
                {assumedItems.map((item) => (
                  <li className="assumed-item-row" key={item.id}>
                    <div className="assumed-item-text">
                      <span className="assumed-tag">Assumed</span>{' '}
                      <span>{item.title}: {item.value}</span>
                    </div>
                    {onUndoAssumption && (
                      <button
                        aria-label={`Undo assumption: ${item.title}`}
                        className="btn btn-secondary btn-compact"
                        onClick={() => onUndoAssumption(item.id)}
                        type="button"
                      >
                        <UndoIcon />
                        <span>Undo</span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="details-more-heading">
          <h2 id="details-more-heading" className="panel-title">Analysis breakdown</h2>
          <div className="details-sections">
            <section className="detail-block" aria-labelledby="details-readiness-heading">
              <h3 id="details-readiness-heading" className="subsection-title">Readiness</h3>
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

            <section className="detail-block" aria-labelledby="details-flags-heading">
              <h3 id="details-flags-heading" className="subsection-title">Flags</h3>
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

            <section className="detail-block" aria-labelledby="details-dod-heading">
              <h3 id="details-dod-heading" className="subsection-title">Definition of Done</h3>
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

            <section className="detail-block" aria-labelledby="details-resp-heading">
              <h3 id="details-resp-heading" className="subsection-title">Responsibilities</h3>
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
              <section className="detail-block" aria-labelledby="details-scope-heading">
                <h3 id="details-scope-heading" className="subsection-title">Reply scope comparison</h3>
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
          </div>
        </section>

        <section className="panel" aria-labelledby="details-original-heading">
          <h2 id="details-original-heading" className="panel-title">Original message</h2>
          <div className="details-original-body">
            <OriginalRequest text={rawText} />
          </div>
        </section>
      </div>

      <div className="floating-cta-wrap">
        <button className="btn btn-primary floating-cta" onClick={onViewTodo} type="button">
          <span>View TODO</span>
          <ArrowRightIcon />
        </button>
      </div>
    </div>
  );
}
