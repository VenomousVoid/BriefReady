import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';
import { buildBrief } from '../../lib/brief/buildBrief';
import { diffScope, type ScopeDiffItem } from '../../lib/logic/scopeDiff';
import { findFlags } from '../../lib/logic/flags';
import { buildQuestions } from '../../lib/logic/questions';
import { parseReply } from '../../lib/logic/parseReply';
import { readiness } from '../../lib/logic/readiness';
import { runPipeline, type PipelineStage } from '../../lib/logic/pipeline';
import { matchVague } from '../../lib/logic/vagueWords';
import { audit } from '../../lib/logic/audit';
import { mask, restore } from '../dhruv/privacyAdapter';
import { raw as sampleRequest, maskResult as sampleMask, extractResponse as sampleResponse, auditItems as sampleItems } from '../../fixtures/cafe';
import type { AuditItem, MaskResult, Question } from '../../types';

const MAX_LENGTH = 5000;
const PIPELINE_STEPS: Array<{ id: PipelineStage; label: string }> = [
  { id: 'reading', label: 'Reading request' },
  { id: 'checking-quotes', label: 'Checking quotes' },
  { id: 'building-questions', label: 'Building questions' },
];
const TABS = ['Checklist', 'Brief', 'Changes'] as const;
type WorkspaceTab = typeof TABS[number];

export default function Workspace({ sampleData = false }: { sampleData?: boolean }) {
  const {
    rawText,
    setRawText,
    setMaskResult,
    extractResponse,
    setExtractResponse,
    auditItems,
    setAuditItems,
    questions,
    setQuestions,
  } = useBrief();
  const [maskAmounts, setMaskAmounts] = useState(false);
  const [customValues, setCustomValues] = useState<string[]>([]);
  const [revealedTokens, setRevealedTokens] = useState<Set<string>>(() => new Set());
  const [selectedText, setSelectedText] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualFallback, setManualFallback] = useState(false);
  const [sampleMode, setSampleMode] = useState(sampleData);
  const [requestError, setRequestError] = useState('');
  const [requestLoading, setRequestLoading] = useState(false);
  const [replyLoading, setReplyLoading] = useState(false);
  const [progressStage, setProgressStage] = useState<PipelineStage>('reading');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('Checklist');
  const [agreedItems, setAgreedItems] = useState<AuditItem[]>([]);
  const [scopeChanges, setScopeChanges] = useState<ScopeDiffItem[]>([]);
  const [scopeError, setScopeError] = useState('');
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState('');
  const [replyTokenMap, setReplyTokenMap] = useState<Record<string, string>>({});
  const [revealedReplyTokens, setRevealedReplyTokens] = useState<Set<string>>(() => new Set());
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [otherDrafts, setOtherDrafts] = useState<Record<string, string>>({});
  const [copyError, setCopyError] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const [briefText, setBriefText] = useState('');
  const [briefUpdatePending, setBriefUpdatePending] = useState(false);
  const previousGeneratedBrief = useRef('');
  const replyDialog = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const isSampleMode = sampleMode ||
    (rawText === sampleRequest && extractResponse === sampleResponse);

  const requestMask = useMemo(
    () => isSampleMode && rawText === sampleRequest && !maskAmounts && customValues.length === 0
      ? sampleMask
      : mask(rawText, maskAmounts, customValues),
    [rawText, maskAmounts, customValues, isSampleMode],
  );
  const requestPreview = requestMask.maskedText;
  const replyMask = useMemo(() => mask(replyText), [replyText]);
  const replyPreview = replyMask.maskedText;
  const tokenMap = requestMask.tokenMap;
  const hasAnalysis = extractResponse !== null;
  const ready = useMemo(() => readiness(auditItems), [auditItems]);
  const flags = useMemo(() => findFlags(requestPreview), [requestPreview]);
  const pendingQuestions = useMemo(
    () => questions.filter((question) => {
      const item = auditItems.find((candidate) => candidate.field === question.fieldId);
      return item &&
        (item.label === 'Missing' || item.label === 'Unclear' || item.label === 'Assumed') &&
        !question.answer;
    }),
    [questions, auditItems],
  );
  const visibleAuditItems = useMemo(
    () => auditItems.map((item) => ({
      ...item,
      title: restore(item.title, tokenMap),
      value: item.value === undefined
        ? undefined
        : restore(item.value, item.source === 'client_reply' && item.value.startsWith('Other:')
          ? replyTokenMap
          : tokenMap),
      quote: item.quote === undefined
        ? undefined
        : restore(item.quote, item.source === 'client_reply' ? replyTokenMap : tokenMap),
    })),
    [auditItems, tokenMap, replyTokenMap],
  );
  const generatedBrief = useMemo(
    () => buildBrief(visibleAuditItems),
    [visibleAuditItems],
  );

  useEffect(() => {
    if (!sampleData) return;
    const sampleQuestions = buildQuestions(sampleItems);
    setRawText(sampleRequest);
    setMaskResult(sampleMask);
    setExtractResponse(sampleResponse);
    setAuditItems(sampleItems);
    setQuestions(sampleQuestions);
    setAgreedItems(sampleItems);
    setScopeChanges([]);
    setSampleMode(true);
    setManualFallback(false);
    setMaskAmounts(false);
    setManualNotes('');
    setRequestError('');
    setScopeError('');
    setReplyError('');
    setReplyText('');
    setReplyTokenMap({});
    setRevealedReplyTokens(new Set());
    setDraftAnswers({});
    setOtherDrafts({});
    setBriefText('');
    previousGeneratedBrief.current = '';
    setBriefUpdatePending(false);
    setActiveTab('Checklist');
    setCustomValues([]);
    setRevealedTokens(new Set());
    setReplyOpen(false);
  }, [sampleData, setRawText, setMaskResult, setExtractResponse, setAuditItems, setQuestions]);

  useEffect(() => {
    if (!auditItems.length) return;
    if (!briefText || briefText === previousGeneratedBrief.current) {
      setBriefText(generatedBrief);
      previousGeneratedBrief.current = generatedBrief;
      setBriefUpdatePending(false);
    } else if (generatedBrief !== previousGeneratedBrief.current) {
      setBriefUpdatePending(true);
    }
  }, [auditItems.length, briefText, generatedBrief]);

  useEffect(() => {
    const dialog = replyDialog.current;
    if (!dialog) return;
    if (replyOpen && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLTextAreaElement>('#client-reply')?.focus();
    } else if (!replyOpen && dialog.open) {
      dialog.close();
    }
  }, [replyOpen]);

  function updateRequest(value: string) {
    setRawText(value);
    setSampleMode(false);
    setAgreedItems([]);
    setScopeChanges([]);
    setScopeError('');
    setRequestError('');
    setManualFallback(false);
    setReplyTokenMap({});
    setCustomValues([]);
    setRevealedTokens(new Set());
  }

  function invalidateAnalysis() {
    setMaskResult(null);
    setExtractResponse(null);
    setAuditItems([]);
    setQuestions([]);
    setAgreedItems([]);
    setScopeChanges([]);
    setScopeError('');
    setManualFallback(false);
  }

  function addSelectedText() {
    const value = selectedText.trim();
    if (!value) return;
    setSampleMode(false);
    setCustomValues((current) => current.includes(value) ? current : [...current, value]);
    invalidateAnalysis();
    setSelectedText('');
  }

  async function analyzeRequest() {
    if (!rawText.trim()) {
      setRequestError('Paste a request before analyzing it.');
      return;
    }

    const approved: MaskResult = { ...requestMask, maskedText: requestPreview };
    setMaskResult(approved);
    setRequestLoading(true);
    setProgressStage('reading');
    setRequestError('');
    setExtractResponse(null);
    setAuditItems([]);
    setQuestions([]);
    setManualFallback(false);

    try {
      const result = await runPipeline(approved.maskedText, setProgressStage);
      setExtractResponse(result.extractResponse);
      setAuditItems(result.auditItems);
      setQuestions(result.questions);
      setAgreedItems(result.auditItems);
      setScopeChanges([]);
      setScopeError('');
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : 'Extraction failed after two attempts.');
    } finally {
      setRequestLoading(false);
    }
  }

  function continueManually() {
    const checklistItems = audit({ projectType: 'generic', items: [] });
    const notes = manualNotes.split('\n').map((note) => note.trim()).filter(Boolean);
    const noteItems: AuditItem[] = notes.map((value, index) => ({
      id: `manual-note-${index + 1}`,
      field: `manual-note-${index + 1}`,
      title: `Manual note ${index + 1}`,
      label: 'Unclear',
      value,
      source: 'user',
    }));
    const items = [...checklistItems, ...noteItems];
    setExtractResponse({ projectType: 'generic', items: [] });
    setAuditItems(items);
    setQuestions(buildQuestions(items));
    setAgreedItems(items);
    setManualFallback(true);
    setRequestError('');
  }

  function markAssumed(question: Question) {
    if (!question.assumption) return;
    setAuditItems((current) => current.map((item) => item.field === question.fieldId
      ? { ...item, label: 'Assumed', value: question.assumption, source: 'user' }
      : item));
  }

  function updateDraftAnswer(questionId: string, value: string) {
    setDraftAnswers((current) => ({ ...current, [questionId]: value }));
  }

  function setOtherDraft(questionId: string, value: string) {
    setOtherDrafts((current) => ({ ...current, [questionId]: value }));
    updateDraftAnswer(questionId, value ? `Other: ${value}` : 'Other');
  }

  function openReplyDrawer() {
    setReplyText('');
    setReplyError('');
    setRevealedReplyTokens(new Set());
    setReplyOpen(true);
  }

  async function updateFromReply(answersOnly = false) {
    if (!replyPreview.trim()) {
      setReplyError('Paste a client reply before approving it.');
      return;
    }
    const approved: MaskResult = { ...replyMask, maskedText: replyPreview };
    setReplyTokenMap(approved.tokenMap);
    setReplyLoading(true);
    setProgressStage('reading');
    setReplyError('');

    try {
      const parsed = parseReply(approved.maskedText, pendingQuestions, auditItems);
      if (answersOnly) {
        setAuditItems(parsed.updatedItems);
        setQuestions((current) => current.map((question) =>
          parsed.answeredQuestions.find((answer) => answer.id === question.id) ?? question
        ));
        setScopeChanges([]);
        setScopeError('Scope comparison is unavailable because reply extraction failed twice.');
        setReplyOpen(false);
        setReplyText('');
        return;
      }

      const result = await runPipeline(approved.maskedText, setProgressStage);
      setAuditItems(parsed.updatedItems);
      setQuestions((current) => current.map((question) =>
        parsed.answeredQuestions.find((answer) => answer.id === question.id) ?? question
      ));
      setScopeChanges(diffScope(agreedItems, result.extractResponse));
      setScopeError('');
      setReplyOpen(false);
      setReplyText('');
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : 'Reply extraction failed after two attempts.');
      setScopeError('');
    } finally {
      setReplyLoading(false);
    }
  }

  async function copyQuestions() {
    const message = buildClientMessage(pendingQuestions, tokenMap);
    try {
      await navigator.clipboard.writeText(message);
      setCopyMessage('Questions copied.');
      setCopyError('');
    } catch {
      setCopyError('Could not access the clipboard. Copying is not available in this browser context.');
      setCopyMessage('');
    }
  }

  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(briefText);
      setCopyMessage('Brief copied.');
      setCopyError('');
    } catch {
      setCopyError('Could not access the clipboard. Copying is not available in this browser context.');
      setCopyMessage('');
    }
  }

  function appendReplyAnswers() {
    const newAnswers = visibleAuditItems
      .filter((item) => item.source === 'client_reply' && item.label === 'Confirmed' && item.value)
      .filter((item) => !briefText.includes(`- ${item.title}: ${item.value}`));
    if (!newAnswers.length) return;
    setBriefText((current) => [
      current.trim(),
      '',
      'Client reply updates',
      ...newAnswers.map((item) => `- ${item.title}: ${item.value}`),
    ].join('\n'));
    setBriefUpdatePending(false);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (index + direction + TABS.length) % TABS.length;
    setActiveTab(TABS[nextIndex]);
    tabRefs.current[nextIndex]?.focus();
  }

  const groupedItems = {
    Confirmed: visibleAuditItems.filter((item) => item.label === 'Confirmed'),
    Unclear: visibleAuditItems.filter((item) => item.label === 'Unclear'),
    Missing: visibleAuditItems.filter((item) => item.label === 'Missing'),
    Assumed: visibleAuditItems.filter((item) => item.label === 'Assumed'),
  };
  const definitionItems = extractResponse?.items.filter((item) =>
    item.category === 'deliverable' || item.category === 'feature'
  ) ?? [];
  const responsibilityItems = extractResponse?.items.filter((item) => item.category === 'responsibility') ?? [];

  return (
    <div className="workspace-shell">
      <header className="workspace-header">
        <Link className="workspace-brand" to="/" aria-label="BriefReady home">
          <span className="brand-mark" aria-hidden="true">B</span>
          <span>BriefReady</span>
        </Link>
        <div className="header-actions">
          {isSampleMode && <span className="sample-badge">Sample data · not a real client</span>}
          {!isSampleMode && <Link className="sample-link" to="/test">Load sample data</Link>}
          <span className="privacy-indicator"><span aria-hidden="true" /> Private by default</span>
        </div>
      </header>

      <main className="workspace page-content">
        <div className="workspace-intro">
          <div>
            <p className="eyebrow">Client request workspace</p>
            <h1>Make the ask make sense.</h1>
          </div>
          <p>Review what stays private, then turn the request into a clear, answerable brief.</p>
        </div>

        <div className="workspace-grid">
          <section className="request-pane" aria-labelledby="request-heading">
            <div className="pane-heading">
              <div>
                <span className="step-kicker">01 / REQUEST</span>
                <h2 id="request-heading">Your request</h2>
              </div>
              <span className="local-badge">Stays in this browser</span>
            </div>

            <label className="visually-hidden" htmlFor="client-request">Client request</label>
            <textarea
              id="client-request"
              className="workspace-request"
              maxLength={MAX_LENGTH}
              onChange={(event) => updateRequest(event.target.value)}
              onSelect={(event) => {
                const { selectionStart, selectionEnd } = event.currentTarget;
                setSelectedText(rawText.slice(selectionStart, selectionEnd));
              }}
              placeholder="Paste an email, message, or project request. Keep it exactly as received."
              value={rawText}
            />
            <div className="request-meta">
              <span>{rawText.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}</span>
              <label className="amount-toggle">
                <input
                  type="checkbox"
                  checked={maskAmounts}
                  onChange={(event) => {
                    setMaskAmounts(event.target.checked);
                    setSampleMode(false);
                    invalidateAnalysis();
                  }}
                />
                Also mask amounts
              </label>
            </div>

            <div className="detected-values">
              <div className="section-title-row">
                <h3>Detected values</h3>
                <span>{Object.keys(requestMask.tokenMap).length} hidden by default</span>
              </div>
              {Object.entries(requestMask.tokenMap).length > 0 ? (
                <div className="chip-list">
                  {Object.entries(requestMask.tokenMap).map(([token, value]) => {
                    const revealed = revealedTokens.has(token);
                    return (
                      <button
                        aria-pressed={revealed}
                        className={`privacy-chip${revealed ? ' revealed' : ''}`}
                        key={token}
                        onClick={() => setRevealedTokens((current) => toggleSet(current, token))}
                        type="button"
                      >
                        <span className="chip-type">{token.slice(2, token.indexOf('_'))}</span>
                        <span>{revealed ? value : 'Hidden · click to unhide'}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="quiet-note">No sensitive values detected yet. You can still select any text to hide it.</p>
              )}
              {selectedText.trim() && (
                <div className="selection-action">
                  <span>Selected: “{selectedText.trim()}”</span>
                  <button className="button button-secondary" onClick={addSelectedText} type="button">
                    Hide selected text
                  </button>
                </div>
              )}
            </div>

            <section className="send-preview" aria-labelledby="send-preview-heading">
              <div className="section-title-row">
                <h3 id="send-preview-heading">Exact text sent if you approve</h3>
                <span>Preview</span>
              </div>
              <p className="preview-explainer">Only this masked text goes to extraction. Chip reveals are local only; the token map stays here.</p>
              <pre className="preview-text" aria-live="polite">
                {requestPreview || 'Your approved preview will appear here.'}
              </pre>
            </section>

            {requestError && (
              <div className="inline-error" role="alert">
                <strong>Extraction failed after two attempts.</strong>
                <p>{requestError}</p>
                <div className="error-actions">
                  <button className="button button-secondary" disabled={requestLoading} onClick={analyzeRequest} type="button">
                    Retry
                  </button>
                </div>
                <label className="field-label" htmlFor="manual-notes">Manual fallback notes (optional)</label>
                <textarea
                  id="manual-notes"
                  className="manual-notes"
                  onChange={(event) => setManualNotes(event.target.value)}
                  placeholder="Add one detail per line. These notes stay in this browser."
                  value={manualNotes}
                />
                <button className="button button-secondary" onClick={continueManually} type="button">
                  Continue manually
                </button>
              </div>
            )}

            {manualFallback && (
              <p className="manual-mode-note" role="status">
                Manual fallback is active. No extraction was used; review and edit the draft yourself.
              </p>
            )}

            <button
              className="button button-primary approve-button"
              disabled={!rawText.trim() || requestLoading}
              onClick={analyzeRequest}
              type="button"
            >
              {requestLoading ? 'Analyzing…' : 'Approve & analyze'}
              {!requestLoading && <span aria-hidden="true">→</span>}
            </button>
            <p className="privacy-caption">Nothing is sent until you approve the preview above.</p>
          </section>

          <section className="results-pane" aria-label="Project readiness and results">
            <section className="readiness-card" aria-labelledby="readiness-heading">
              {requestLoading ? (
                <LoadingProgress stage={progressStage} />
              ) : (
                <>
                  <div className="readiness-top">
                    <div>
                      <span className="step-kicker">02 / READINESS</span>
                      <h2 id="readiness-heading">Project readiness</h2>
                    </div>
                    {hasAnalysis && <span className="score-value">{ready.score}<small>%</small></span>}
                  </div>
                  {hasAnalysis ? (
                    <>
                      <div
                        aria-label={`Readiness ${ready.score}%`}
                        aria-valuemax={100}
                        aria-valuemin={0}
                        aria-valuenow={ready.score}
                        className="readiness-meter"
                        role="progressbar"
                      >
                        <span style={{ width: `${ready.score}%` }} />
                      </div>
                      <p className="readiness-summary">
                        {ready.settled} of {ready.total} items settled
                        {manualFallback && <span className="manual-tag">Manual fallback</span>}
                      </p>
                      <div className="blockers">
                        <h3>{ready.blockers.length ? `${ready.blockers.length} blockers to resolve` : 'No blockers'}</h3>
                        {ready.blockers.length ? (
                          <ul>
                            {ready.blockers.slice(0, 4).map((item) => (
                              <li key={item.id}>
                                <span className={`status-dot ${item.label.toLowerCase()}`} aria-hidden="true" />
                                <span>{restore(item.title, tokenMap)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : <p className="quiet-note">Every tracked item is confirmed or explicitly assumed.</p>}
                      </div>
                    </>
                  ) : (
                    <p className="readiness-empty">Approve the masked preview to see what’s clear and what still needs an answer.</p>
                  )}
                  {hasAnalysis && (
                    <button className="button button-secondary reply-open-button" onClick={openReplyDrawer} type="button">
                      Add client reply
                    </button>
                  )}
                </>
              )}
            </section>

            <div className="workspace-tabs" role="tablist" aria-label="Project details">
              {TABS.map((tab, index) => (
                <button
                  aria-controls={`panel-${tab.toLowerCase()}`}
                  aria-selected={activeTab === tab}
                  className={activeTab === tab ? 'workspace-tab active' : 'workspace-tab'}
                  id={`tab-${tab.toLowerCase()}`}
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                  ref={(element) => { tabRefs.current[index] = element; }}
                  role="tab"
                  tabIndex={activeTab === tab ? 0 : -1}
                  type="button"
                >
                  {tab}
                  {tab === 'Changes' && scopeChanges.length > 0 && <span className="tab-count">{scopeChanges.length}</span>}
                </button>
              ))}
            </div>

            <div
              aria-labelledby={`tab-${activeTab.toLowerCase()}`}
              className="tab-panel"
              id={`panel-${activeTab.toLowerCase()}`}
              role="tabpanel"
              tabIndex={0}
            >
              {requestLoading ? (
                <LoadingSkeleton />
              ) : !hasAnalysis ? (
                <div className="empty-panel">
                  <span className="empty-mark" aria-hidden="true">B</span>
                  <h2>Your review will appear here</h2>
                  <p>Approve the exact masked text when you’re ready. Quotes, questions, and a draft brief stay together in this workspace.</p>
                </div>
              ) : activeTab === 'Checklist' ? (
                <div className="checklist-panel">
                  <div className="tab-heading-row">
                    <div>
                      <h2>Checklist</h2>
                      <p>Direct quotes support confirmed details. A draft choice never confirms an item.</p>
                    </div>
                    <button className="button button-secondary" onClick={copyQuestions} type="button">
                      Copy questions
                    </button>
                  </div>
                  {copyError && <p className="inline-error compact" role="alert">{copyError}</p>}
                  {copyMessage && <p className="copy-status" role="status">{copyMessage}</p>}

                  {flags.length > 0 && (
                    <section className="flag-section" aria-labelledby="flags-heading">
                      <h3 id="flags-heading">Needs a closer look</h3>
                      {flags.map((flag, index) => (
                        <div className="flag-card" key={`${flag.kind}-${index}`}>
                          <strong>{flag.kind === 'contradiction' ? 'Contradiction' : 'Open-ended scope'}</strong>
                          <span>{flag.why}</span>
                          <q>{(Array.isArray(flag.quote) ? flag.quote : [flag.quote])
                            .map((quote) => restore(quote, tokenMap)).join(' / ')}</q>
                        </div>
                      ))}
                    </section>
                  )}

                  {(['Confirmed', 'Unclear', 'Missing'] as const).map((label) => (
                    <section className="audit-group" key={label}>
                      <h3 className={`audit-group-title ${label.toLowerCase()}`}>
                        <span>{label}</span>
                        <span className="group-count">{groupedItems[label].length}</span>
                      </h3>
                      {groupedItems[label].length ? (
                        <ul className="audit-cards">
                          {groupedItems[label].map((item) => {
                            const question = questions.find((candidate) => candidate.fieldId === item.field);
                            return (
                              <li className="audit-card" key={item.id}>
                                <div className="audit-card-header">
                                  <div>
                                    <h4>{item.title}</h4>
                                    {item.value && <p className="audit-value">{item.value}</p>}
                                  </div>
                                  {item.source === 'client_reply' && <span className="source-tag">Client reply</span>}
                                </div>
                                {item.quote ? (
                                  <blockquote>{item.source === 'client_reply'
                                    ? restore(item.quote, replyTokenMap)
                                    : restore(item.quote, tokenMap)}</blockquote>
                                ) : <p className="no-quote">No direct quote in the request.</p>}
                                {question && (item.label === 'Missing' || item.label === 'Unclear') && (
                                  <InlineQuestion
                                    question={question}
                                    showStyleCards={item.field === 'style' &&
                                      matchVague(`${item.value ?? ''} ${item.quote ?? ''}`)?.field === 'style'}
                                    selected={draftAnswers[question.id] ?? ''}
                                    otherValue={otherDrafts[question.id] ?? ''}
                                    tokenMap={tokenMap}
                                    onSelect={updateDraftAnswer}
                                    onOtherChange={setOtherDraft}
                                    onAssume={markAssumed}
                                  />
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      ) : <p className="group-empty">No {label.toLowerCase()} items.</p>}
                    </section>
                  ))}

                  <section className="evidence-section">
                    <h3>Definition of Done</h3>
                    <p className="section-hint">Requested deliverables, shown only when the request contains them.</p>
                    <EvidenceList
                      items={definitionItems.map((item) => ({
                        text: item.text,
                        quote: item.quote,
                      }))}
                      tokenMap={tokenMap}
                      empty="No deliverables were identified in the request."
                    />
                  </section>
                  <section className="evidence-section">
                    <h3>Responsibilities</h3>
                    <p className="section-hint">Who is doing what, based on the extracted request.</p>
                    <EvidenceList
                      items={responsibilityItems.map((item) => ({
                        text: item.text,
                        quote: item.quote,
                      }))}
                      tokenMap={tokenMap}
                      empty="No responsibility details were identified in the request."
                    />
                  </section>

                  <section className="assumption-ledger" aria-labelledby="assumptions-heading">
                    <div className="tab-heading-row">
                      <div>
                        <h3 id="assumptions-heading">Assumption ledger</h3>
                        <p>Assumptions remain separate from client-confirmed details.</p>
                      </div>
                    </div>
                    {groupedItems.Assumed.length ? (
                      <ul className="ledger-list">
                        {groupedItems.Assumed.map((item) => {
                          const question = questions.find((candidate) => candidate.fieldId === item.field);
                          return (
                            <li key={item.id}>
                              <span className="assumed-marker">Assumed</span>
                              <span><strong>{item.title}:</strong> {item.value || 'To be confirmed'}</span>
                              {question && <span className="ledger-reply-hint">A client reply can still confirm or change this.</span>}
                            </li>
                          );
                        })}
                      </ul>
                    ) : <p className="group-empty">No assumptions yet.</p>}
                  </section>
                </div>
              ) : activeTab === 'Brief' ? (
                <section className="brief-panel">
                  <div className="tab-heading-row">
                    <div>
                      <h2>Project brief</h2>
                      <p>Editable draft · not a contract</p>
                    </div>
                    <button className="button button-secondary" onClick={copyBrief} type="button">Copy brief</button>
                  </div>
                  {briefUpdatePending && (
                    <div className="brief-update-notice" role="status">
                      New client answers are ready. Your manual edits are preserved.
                      <div className="error-actions">
                        <button className="button button-secondary" onClick={appendReplyAnswers} type="button">
                          Append confirmed reply answers
                        </button>
                        <button
                          className="text-action"
                          onClick={() => {
                            setBriefText(generatedBrief);
                            previousGeneratedBrief.current = generatedBrief;
                            setBriefUpdatePending(false);
                          }}
                          type="button"
                        >
                          Replace with regenerated draft
                        </button>
                      </div>
                    </div>
                  )}
                  <label className="visually-hidden" htmlFor="brief-editor">Editable project brief</label>
                  <textarea
                    className="brief-workspace-editor"
                    id="brief-editor"
                    onChange={(event) => setBriefText(event.target.value)}
                    value={briefText}
                  />
                  <p className="draft-note"><strong>Draft, not a contract.</strong> Review every line before sharing.</p>
                  {copyError && <p className="inline-error compact" role="alert">{copyError}</p>}
                  {copyMessage && <p className="copy-status" role="status">{copyMessage}</p>}
                </section>
              ) : (
                <section className="changes-panel">
                  <div className="tab-heading-row">
                    <div>
                      <h2>Scope changes</h2>
                      <p>Compare the original request with an approved client reply.</p>
                    </div>
                    <button className="button button-secondary" onClick={openReplyDrawer} type="button">
                      Add client reply
                    </button>
                  </div>
                  {scopeError && <p className="inline-error compact" role="alert">{scopeError}</p>}
                  {scopeChanges.length ? (
                    <ul className="scope-list">
                      {scopeChanges.map((item, index) => (
                        <ScopeCard
                          item={item}
                          key={`${item.field}-${index}`}
                          previousMap={tokenMap}
                          replyMap={replyTokenMap}
                        />
                      ))}
                    </ul>
                  ) : scopeError ? (
                    <div className="empty-panel compact-empty">
                      <h3>Scope comparison unavailable</h3>
                      <p>Retry reply extraction to compare new, changed, and already covered scope.</p>
                    </div>
                  ) : (
                    <div className="empty-panel compact-empty">
                      <h3>No reply comparison yet</h3>
                      <p>Approve a client reply to extract its scope and compare it with the original request.</p>
                    </div>
                  )}
                </section>
              )}
            </div>
          </section>
        </div>
      </main>

      <dialog
        aria-labelledby="reply-heading"
        className="reply-dialog"
        onCancel={() => setReplyOpen(false)}
        onClose={() => setReplyOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setReplyOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            setReplyOpen(false);
          }
        }}
        ref={replyDialog}
      >
        <div className="reply-dialog-header">
          <div>
            <span className="step-kicker">CLIENT REPLY</span>
            <h2 id="reply-heading">Update from your client</h2>
          </div>
          <button aria-label="Close reply drawer" className="dialog-close" onClick={() => setReplyOpen(false)} type="button">×</button>
        </div>
        <p className="drawer-intro">The reply stays here until approved. Review the masked preview before extraction.</p>
        <label className="field-label" htmlFor="client-reply">Paste client reply</label>
        <textarea
          autoFocus
          className="reply-input"
          id="client-reply"
          maxLength={MAX_LENGTH}
          onChange={(event) => {
            setReplyText(event.target.value);
            setReplyError('');
            setRevealedReplyTokens(new Set());
          }}
          placeholder="Paste their reply, including answers like 1b, 2a…"
          value={replyText}
        />
        {Object.keys(replyMask.tokenMap).length > 0 && (
          <div className="detected-values reply-detected">
            <h3>Detected values in reply</h3>
            <div className="chip-list">
              {Object.entries(replyMask.tokenMap).map(([token, value]) => {
                const revealed = revealedReplyTokens.has(token);
                return (
                  <button
                    aria-pressed={revealed}
                    className={`privacy-chip${revealed ? ' revealed' : ''}`}
                    key={token}
                    onClick={() => setRevealedReplyTokens((current) => toggleSet(current, token))}
                    type="button"
                  >
                    <span className="chip-type">{token.slice(2, token.indexOf('_'))}</span>
                    <span>{revealed ? value : 'Hidden · click to unhide'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <section className="send-preview reply-send-preview" aria-labelledby="reply-preview-heading">
          <div className="section-title-row">
            <h3 id="reply-preview-heading">Exact approved reply</h3>
            <span>Preview</span>
          </div>
          <pre className="preview-text">{replyPreview || 'Reply preview will appear here.'}</pre>
        </section>
        {replyLoading && (
          <>
            <LoadingProgress stage={progressStage} />
            <LoadingSkeleton />
          </>
        )}
        {replyError && (
          <div className="inline-error" role="alert">
            <strong>Reply extraction failed after two attempts.</strong>
            <p>{replyError}</p>
            <button className="button button-secondary" disabled={replyLoading} onClick={() => updateFromReply()} type="button">
              Retry extraction
            </button>
            <button className="text-action" disabled={replyLoading} onClick={() => updateFromReply(true)} type="button">
              Apply matching answers only
            </button>
          </div>
        )}
        <div className="drawer-actions">
          <button className="button button-primary" disabled={!replyText.trim() || replyLoading} onClick={() => updateFromReply()} type="button">
            {replyLoading ? 'Checking reply…' : 'Approve reply & update'}
          </button>
          <button className="text-action" disabled={replyLoading} onClick={() => setReplyOpen(false)} type="button">Cancel</button>
        </div>
        <p className="privacy-caption">Only this masked preview is sent. Chip reveals are local only; the token map remains in React state.</p>
      </dialog>

      <footer className="workspace-footer">Clearer projects start with clearer conversations.</footer>
    </div>
  );
}

function InlineQuestion({
  question,
  showStyleCards,
  selected,
  otherValue,
  tokenMap,
  onSelect,
  onOtherChange,
  onAssume,
}: {
  question: Question;
  showStyleCards: boolean;
  selected: string;
  otherValue: string;
  tokenMap: Record<string, string>;
  onSelect: (questionId: string, answer: string) => void;
  onOtherChange: (questionId: string, value: string) => void;
  onAssume: (question: Question) => void;
}) {
  return (
    <div className="inline-question">
      <h5>{question.text}</h5>
      <p className="question-hint">Draft choices only; a client reply is required to confirm.</p>
      <div className={showStyleCards ? 'style-choice-grid' : 'answer-choice-list'}>
        {question.options.map((option, index) => (
          <button
            aria-pressed={selected === option}
            className={`${showStyleCards ? 'style-choice' : 'answer-choice'}${selected === option ? ' selected' : ''}`}
            key={option}
            onClick={() => onSelect(question.id, option)}
            type="button"
          >
            {!showStyleCards && <span className="option-letter">{String.fromCharCode(97 + index)})</span>}
            {restore(option, tokenMap)}
          </button>
        ))}
        <button
          aria-pressed={selected === 'Other' || selected.startsWith('Other:')}
          className="answer-choice"
          onClick={() => onSelect(question.id, 'Other')}
          type="button"
        >
          <span className="option-letter">{String.fromCharCode(97 + question.options.length)})</span>
          Other
        </button>
        <button
          aria-pressed={selected === 'Not sure'}
          className="answer-choice"
          onClick={() => onSelect(question.id, 'Not sure')}
          type="button"
        >
          <span className="option-letter">{String.fromCharCode(98 + question.options.length)})</span>
          Not sure
        </button>
      </div>
      {(selected === 'Other' || selected.startsWith('Other:')) && (
        <div className="other-draft">
          <label className="field-label" htmlFor={`other-${question.id}`}>Other detail (draft only)</label>
          <input
            id={`other-${question.id}`}
            onChange={(event) => onOtherChange(question.id, event.target.value)}
            placeholder="Write the detail to ask the client about"
            value={otherValue}
          />
        </div>
      )}
      {selected && (
        <p className="draft-answer" role="status">
          Draft answer: {selected.startsWith('Other') ? otherValue || 'Other' : restore(selected, tokenMap)} · not confirmed
        </p>
      )}
      {question.assumption && (
        <button className="assumption-action" onClick={() => onAssume(question)} type="button">
          Use assumption: {restore(question.assumption, tokenMap)}
        </button>
      )}
    </div>
  );
}

function EvidenceList({
  items,
  tokenMap,
  empty,
}: {
  items: Array<{ text: string; quote: string }>;
  tokenMap: Record<string, string>;
  empty: string;
}) {
  if (!items.length) return <p className="group-empty">{empty}</p>;
  return (
    <ul className="evidence-list">
      {items.map((item, index) => (
        <li key={`${item.text}-${index}`}>
          <strong>{restore(item.text, tokenMap)}</strong>
          <blockquote>{restore(item.quote, tokenMap)}</blockquote>
        </li>
      ))}
    </ul>
  );
}

function ScopeCard({
  item,
  previousMap,
  replyMap,
}: {
  item: ScopeDiffItem;
  previousMap: Record<string, string>;
  replyMap: Record<string, string>;
}) {
  const label = item.kind === 'covered' ? 'Already covered' : item.kind === 'changed' ? 'Changed' : 'New';
  return (
    <li className="scope-card">
      <div className="scope-card-heading">
        <strong>{item.field.replace(/[_-]/g, ' ')}</strong>
        <span className={`scope-label ${item.kind}`}>{label}</span>
      </div>
      {item.previous && <p><span>Previously:</span> {restore(item.previous, previousMap)}</p>}
      <blockquote>{restore(item.quote, replyMap)}</blockquote>
    </li>
  );
}

function LoadingProgress({ stage }: { stage: PipelineStage }) {
  const activeIndex = PIPELINE_STEPS.findIndex((step) => step.id === stage);
  return (
    <div className="loading-progress" aria-live="polite">
      <p className="step-kicker">WORKING ON YOUR REQUEST</p>
      <ol>
        {PIPELINE_STEPS.map((step, index) => (
          <li className={index < activeIndex ? 'complete' : index === activeIndex ? 'active' : ''} key={step.id}>
            <span aria-hidden="true">{index < activeIndex ? '✓' : index + 1}</span>
            {step.label}
          </li>
        ))}
      </ol>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="loading-skeleton" aria-label="Loading project details">
      <div className="skeleton skeleton-heading" />
      <div className="skeleton skeleton-line" />
      <div className="skeleton-card">
        <div className="skeleton skeleton-line short" />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line medium" />
      </div>
      <div className="skeleton-card">
        <div className="skeleton skeleton-line short" />
        <div className="skeleton skeleton-line medium" />
      </div>
    </div>
  );
}

export function buildClientMessage(questions: Question[], tokenMap: Record<string, string>) {
  const lines = [
    'Hi! Thanks for the project request.',
    '',
    'A few questions to help clarify the scope:',
    '',
  ];
  questions.forEach((question, index) => {
    const number = index + 1;
    lines.push(`${number}. ${restore(question.text, tokenMap)}`);
    question.options.forEach((option, optionIndex) => {
      lines.push(`   ${String.fromCharCode(97 + optionIndex)}) ${restore(option, tokenMap)}`);
    });
    const otherLetter = String.fromCharCode(97 + question.options.length);
    const notSureLetter = String.fromCharCode(98 + question.options.length);
    lines.push(`   ${otherLetter}) Other — reply as “${number}${otherLetter}: your detail”`);
    lines.push(`   ${notSureLetter}) Not sure`);
    lines.push('');
  });
  const firstOtherLetter = questions[0]
    ? String.fromCharCode(97 + questions[0].options.length)
    : undefined;
  lines.push(`Reply like: 1b, 2a.${firstOtherLetter ? ` For Other, use 1${firstOtherLetter}: your detail.` : ''}`);
  return lines.join('\n');
}

function toggleSet(current: Set<string>, value: string) {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}
