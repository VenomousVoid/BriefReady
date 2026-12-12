import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBrief } from '../../context/BriefContext';
import { ExtractApiError, isAbortError } from '../../lib/api';
import { buildBrief } from '../../lib/brief/buildBrief';
import { stashPendingAuthState } from '../../lib/briefs/authStash';
import {
  buildBriefSavePayload,
  extractTokensFromValue,
  findMissingTokens,
} from '../../lib/briefs/briefPayload';
import { saveUserBrief } from '../../lib/briefs/briefRepository';
import { audit } from '../../lib/logic/audit';
import { findFlags } from '../../lib/logic/flags';
import { findFieldTitle } from '../../lib/logic/itemClassification';
import { mergeReplyItems, parseReply } from '../../lib/logic/parseReply';
import { runPipeline, type PipelineStage } from '../../lib/logic/pipeline';
import { buildQuestions } from '../../lib/logic/questions';
import { readiness } from '../../lib/logic/readiness';
import { diffScope, type ScopeDiffItem } from '../../lib/logic/scopeDiff';
import { mask, restore } from '../dhruv/privacyAdapter';
import {
  auditItems as sampleItems,
  extractResponse as sampleResponse,
  maskResult as sampleMask,
  raw as sampleRequest,
} from '../../fixtures/cafe';
import type { AuditItem, MaskResult, Question } from '../../types';
import { buildClientMessage, computeItemChanges } from './clientMessage';
import { ReplyDialog } from './ReplyDialog';
import { ScreenOne } from './ScreenOne';
import { ScreenTwo } from './ScreenTwo';
import { SiteHeader } from './SiteHeader';

const MAX_LENGTH = 5000;

export default function BriefReadyFlow({ sampleData = false }: { sampleData?: boolean }) {
  const {
    rawText,
    setRawText,
    setRawTextValue,
    setMaskResult,
    extractResponse,
    setExtractResponse,
    auditItems,
    setAuditItems,
    questions,
    setQuestions,
    maskAmounts,
    setMaskAmounts,
    customValues,
    setCustomValues,
    manualNotes,
    setManualNotes,
    manualFallback,
    setManualFallback,
    sampleMode,
    setSampleMode,
    agreedItems,
    setAgreedItems,
    scopeChanges,
    setScopeChanges,
    itemChanges,
    setItemChanges,
    submittedTokenMap,
    setSubmittedTokenMap,
    maskedReplies,
    setMaskedReplies,
    draftAnswers,
    setDraftAnswers,
    otherDrafts,
    setOtherDrafts,
    includeQuotesWhenCopying,
    setIncludeQuotesWhenCopying,
    activeBriefId,
    setActiveBriefId,
    loadedFromCloud,
    setLoadedFromCloud,
    missingTokenMap,
    setMissingTokenMap,
    existingTokensFloor,
    setExistingTokensFloor,
    restoredFromAuthStash,
    clearRestoredFromAuthStash,
    resetWorkspace,
    buildAuthStashSnapshot,
  } = useBrief();
  const { isConfigured: authConfigured, user, authBusy, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [revealedTokens, setRevealedTokens] = useState<Set<string>>(() => new Set());
  const [selectedText, setSelectedText] = useState('');

  const [requestLoading, setRequestLoading] = useState(false);
  const [progressStage, setProgressStage] = useState<PipelineStage>('reading');
  const [requestError, setRequestError] = useState('');
  const [requestRateLimited, setRequestRateLimited] = useState(false);

  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyCustomValues, setReplyCustomValues] = useState<string[]>([]);
  const [selectedReplyText, setSelectedReplyText] = useState('');
  const [revealedReplyTokens, setRevealedReplyTokens] = useState<Set<string>>(() => new Set());
  const [replyLoading, setReplyLoading] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [replyRateLimited, setReplyRateLimited] = useState(false);

  const [briefCopyStatus, setBriefCopyStatus] = useState('');
  const [questionsCopyStatus, setQuestionsCopyStatus] = useState('');
  const [copyError, setCopyError] = useState('');

  const [savingBrief, setSavingBrief] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [saveError, setSaveError] = useState('');

  const replyButtonRef = useRef<HTMLButtonElement>(null);
  const requestAbortRef = useRef<AbortController | null>(null);
  const requestRunIdRef = useRef(0);
  const replyAbortRef = useRef<AbortController | null>(null);
  const replyRunIdRef = useRef(0);

  const isSampleMode = sampleMode || (rawText === sampleRequest && extractResponse === sampleResponse);

  const requestMask = useMemo(
    () => isSampleMode && rawText === sampleRequest && !maskAmounts && customValues.length === 0
      ? sampleMask
      : mask(rawText, maskAmounts, customValues),
    [rawText, maskAmounts, customValues, isSampleMode],
  );

  const tokenMap = submittedTokenMap ?? requestMask.tokenMap;

  const allExistingTokens = useMemo(
    () => extractTokensFromValue([
      existingTokensFloor,
      Object.keys(tokenMap),
      rawText,
      maskedReplies,
      auditItems,
      questions,
      agreedItems,
      scopeChanges,
      draftAnswers,
      otherDrafts,
      manualNotes,
    ]),
    [
      existingTokensFloor,
      tokenMap,
      rawText,
      maskedReplies,
      auditItems,
      questions,
      agreedItems,
      scopeChanges,
      draftAnswers,
      otherDrafts,
      manualNotes,
    ],
  );

  const replyMask = useMemo(
    () => mask(replyText, false, replyCustomValues, tokenMap, allExistingTokens),
    [replyText, replyCustomValues, tokenMap, allExistingTokens],
  );

  const hasAnalysis = extractResponse !== null;

  const ready = useMemo(() => readiness(auditItems), [auditItems]);
  const flags = useMemo(() => findFlags(requestMask.maskedText), [requestMask.maskedText]);
  const pendingQuestions = useMemo(
    () => questions.filter((question) => {
      const item = auditItems.find((candidate) => candidate.field === question.fieldId);
      return item &&
        !item.deferred &&
        (item.label === 'Missing' || item.label === 'Unclear' || item.label === 'Assumed') &&
        !question.answer;
    }),
    [questions, auditItems],
  );
  const visibleAuditItems = useMemo(
    () => auditItems.map((item) => ({
      ...item,
      title: restore(item.title, tokenMap),
      value: item.value === undefined ? undefined : restore(item.value, tokenMap),
      quote: item.quote === undefined ? undefined : restore(item.quote, tokenMap),
    })),
    [auditItems, tokenMap],
  );
  const generatedBrief = useMemo(
    () => buildBrief(visibleAuditItems, { includeQuotes: includeQuotesWhenCopying }),
    [visibleAuditItems, includeQuotesWhenCopying],
  );

  useEffect(() => {
    return () => {
      requestRunIdRef.current += 1;
      requestAbortRef.current?.abort();
      replyRunIdRef.current += 1;
      replyAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!sampleData) return;
    if (restoredFromAuthStash) {
      clearRestoredFromAuthStash();
      return;
    }
    if (loadedFromCloud) return;

    requestRunIdRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    replyRunIdRef.current += 1;
    replyAbortRef.current?.abort();
    replyAbortRef.current = null;
    setRequestLoading(false);
    setReplyLoading(false);

    const sampleQuestions = buildQuestions(sampleItems);
    setRawTextValue(sampleRequest);
    setMaskResult(sampleMask);
    setExtractResponse(sampleResponse);
    setAuditItems(sampleItems);
    setQuestions(sampleQuestions);
    setAgreedItems(sampleItems);
    setScopeChanges([]);
    setItemChanges({});
    setSubmittedTokenMap(null);
    setMaskedReplies([]);
    setIncludeQuotesWhenCopying(false);
    setSampleMode(true);
    setManualFallback(false);
    setMaskAmounts(false);
    setManualNotes('');
    setRequestError('');
    setRequestRateLimited(false);
    setReplyError('');
    setReplyRateLimited(false);
    setReplyText('');
    setReplyCustomValues([]);
    setSelectedReplyText('');
    setRevealedReplyTokens(new Set());
    setDraftAnswers({});
    setOtherDrafts({});
    setCustomValues([]);
    setRevealedTokens(new Set());
    setReplyOpen(false);
    setBriefCopyStatus('');
    setQuestionsCopyStatus('');
    setCopyError('');
    setActiveBriefId(null);
    setLoadedFromCloud(false);
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setSaveStatus('');
    setSaveError('');
  }, [
    sampleData,
    restoredFromAuthStash,
    loadedFromCloud,
    clearRestoredFromAuthStash,
    setRawTextValue,
    setMaskResult,
    setExtractResponse,
    setAuditItems,
    setQuestions,
    setAgreedItems,
    setScopeChanges,
    setItemChanges,
    setSubmittedTokenMap,
    setMaskedReplies,
    setIncludeQuotesWhenCopying,
    setSampleMode,
    setManualFallback,
    setMaskAmounts,
    setManualNotes,
    setDraftAnswers,
    setOtherDrafts,
    setCustomValues,
    setActiveBriefId,
    setLoadedFromCloud,
    setMissingTokenMap,
    setExistingTokensFloor,
  ]);

  function cancelRequest() {
    requestRunIdRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setRequestLoading(false);
    setRequestError('');
    setRequestRateLimited(false);
  }

  function updateRequest(value: string) {
    cancelRequest();
    setRawText(value);
    setSampleMode(false);
    setAgreedItems([]);
    setScopeChanges([]);
    setItemChanges({});
    setSubmittedTokenMap(null);
    setMaskedReplies([]);
    setIncludeQuotesWhenCopying(false);
    setManualFallback(false);
    setCustomValues((current) => current.filter((item) => value.includes(item)));
    setRevealedTokens(new Set());
    setActiveBriefId(null);
    setLoadedFromCloud(false);
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setSaveStatus('');
    setSaveError('');
  }

  function hideSelectedText() {
    const value = selectedText.trim();
    if (!value) return;
    setSampleMode(false);
    setCustomValues((current) => current.includes(value) ? current : [...current, value]);
    setSelectedText('');
  }

  function removeCustomValue(value: string) {
    setCustomValues((current) => current.filter((item) => item !== value));
  }

  async function analyzeRequest() {
    if (!rawText.trim()) {
      setRequestError('Paste a request before analyzing it.');
      setRequestRateLimited(false);
      return;
    }

    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;
    const runId = ++requestRunIdRef.current;

    const approved: MaskResult = { ...requestMask, maskedText: requestMask.maskedText };
    setMaskResult(approved);
    setSubmittedTokenMap(null);
    setMaskedReplies([]);
    setIncludeQuotesWhenCopying(false);
    setRequestLoading(true);
    setProgressStage('reading');
    setRequestError('');
    setRequestRateLimited(false);
    setExtractResponse(null);
    setAuditItems([]);
    setQuestions([]);
    setManualFallback(false);
    setItemChanges({});
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setSaveStatus('');
    setSaveError('');

    try {
      const result = await runPipeline(
        approved.maskedText,
        (stage) => {
          if (!controller.signal.aborted && requestRunIdRef.current === runId) {
            setProgressStage(stage);
          }
        },
        controller.signal,
      );
      if (controller.signal.aborted || requestRunIdRef.current !== runId) {
        return;
      }
      setExtractResponse(result.extractResponse);
      setAuditItems(result.auditItems);
      setQuestions(result.questions);
      setAgreedItems(result.auditItems);
      setScopeChanges([]);
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error) || requestRunIdRef.current !== runId) {
        return;
      }
      setRequestRateLimited(error instanceof ExtractApiError && error.status === 429);
      setRequestError(error instanceof Error ? error.message : 'Extraction failed.');
    } finally {
      if (requestRunIdRef.current === runId) {
        requestAbortRef.current = null;
        setRequestLoading(false);
      }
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
    setScopeChanges([]);
    setItemChanges({});
    setSubmittedTokenMap(null);
    setMaskedReplies([]);
    setIncludeQuotesWhenCopying(false);
    setManualFallback(true);
    setRequestError('');
    setRequestRateLimited(false);
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setSaveStatus('');
    setSaveError('');
  }

  function markAssumed(question: Question) {
    if (!question.assumption) return;
    setSaveStatus('');
    setAuditItems((current) => current.map((item) => item.field === question.fieldId
      ? { ...item, label: 'Assumed', value: question.assumption, source: 'user' }
      : item));
  }

  function updateDraftAnswer(questionId: string, value: string) {
    setSaveStatus('');
    setDraftAnswers((current) => ({ ...current, [questionId]: value }));
  }

  function setOtherDraft(questionId: string, value: string) {
    setSaveStatus('');
    setOtherDrafts((current) => ({ ...current, [questionId]: value }));
    updateDraftAnswer(questionId, value ? `Other: ${value}` : 'Other');
  }

  function openReplyPopup() {
    setReplyError('');
    setReplyRateLimited(false);
    setRevealedReplyTokens(new Set());
    setReplyOpen(true);
  }

  function closeReplyPopup() {
    replyRunIdRef.current += 1;
    replyAbortRef.current?.abort();
    replyAbortRef.current = null;
    setReplyLoading(false);
    setReplyOpen(false);
  }

  function hideSelectedReplyText() {
    const value = selectedReplyText.trim();
    if (!value) return;
    setReplyCustomValues((current) => current.includes(value) ? current : [...current, value]);
    setSelectedReplyText('');
  }

  function buildAnsweredScopeDiffs(
    answeredQuestions: Question[],
    existingDiff: ScopeDiffItem[],
    updatedItems: AuditItem[],
  ): ScopeDiffItem[] {
    const existingFields = new Set(existingDiff.map((entry) => entry.field));
    const additions: ScopeDiffItem[] = [];
    for (const question of answeredQuestions) {
      if (existingFields.has(question.fieldId)) continue;
      const prev = agreedItems.find((item) => item.field === question.fieldId);
      const updated = updatedItems.find((item) => item.field === question.fieldId);
      additions.push({
        kind: !prev ? 'new' : (prev.label === 'Missing' || prev.label === 'Unclear' ? 'answered' : 'changed'),
        field: question.fieldId,
        title: findFieldTitle(question.fieldId) ?? prev?.title ?? question.text,
        quote: updated?.quote ?? question.answer ?? '',
        ...(prev?.value ? { previous: prev.value } : {}),
      });
    }
    return [...existingDiff, ...additions];
  }

  async function submitReply(answersOnly = false) {
    if (!replyMask.maskedText.trim()) {
      setReplyError('Paste a client reply before submitting.');
      setReplyRateLimited(false);
      return;
    }

    replyAbortRef.current?.abort();
    const controller = new AbortController();
    replyAbortRef.current = controller;
    const runId = ++replyRunIdRef.current;

    const approved: MaskResult = { ...replyMask, maskedText: replyMask.maskedText };
    setReplyLoading(true);
    setProgressStage('reading');
    setReplyError('');
    setReplyRateLimited(false);

    try {
      const parsed = parseReply(approved.maskedText, pendingQuestions, auditItems);
      if (answersOnly) {
        if (controller.signal.aborted || replyRunIdRef.current !== runId) {
          return;
        }
        const nextMissing = findMissingTokens(
          [rawText, parsed.updatedItems, agreedItems, questions, scopeChanges, manualNotes],
          approved.tokenMap,
        );
        setSubmittedTokenMap(approved.tokenMap);
        setMaskedReplies((current) => [...current, approved.maskedText]);
        setMissingTokenMap(nextMissing.length > 0);
        setItemChanges(computeItemChanges(auditItems, parsed.updatedItems));
        setAuditItems(parsed.updatedItems);
        setQuestions((current) => current.map((question) =>
          parsed.answeredQuestions.find((answer) => answer.id === question.id) ?? question
        ));
        setScopeChanges(buildAnsweredScopeDiffs(parsed.answeredQuestions, [], parsed.updatedItems));
        setReplyOpen(false);
        setReplyText('');
        setReplyCustomValues([]);
        setSelectedReplyText('');
        setSaveStatus('');
        return;
      }

      const result = await runPipeline(
        approved.maskedText,
        (stage) => {
          if (!controller.signal.aborted && replyRunIdRef.current === runId) {
            setProgressStage(stage);
          }
        },
        controller.signal,
      );
      if (controller.signal.aborted || replyRunIdRef.current !== runId) {
        return;
      }

      const merged = mergeReplyItems(
        parsed.updatedItems,
        result.extractResponse,
        approved.maskedText,
        pendingQuestions,
      );
      const answeredById = new Map<string, Question>();
      for (const answer of parsed.answeredQuestions) {
        answeredById.set(answer.id, answer);
      }
      for (const answer of merged.answeredQuestions) {
        if (!answeredById.has(answer.id)) {
          answeredById.set(answer.id, answer);
        }
      }

      const changes = computeItemChanges(auditItems, merged.updatedItems);
      const nextMissing = findMissingTokens(
        [rawText, merged.updatedItems, agreedItems, questions, scopeChanges, manualNotes],
        approved.tokenMap,
      );
      setSubmittedTokenMap(approved.tokenMap);
      setMaskedReplies((current) => [...current, approved.maskedText]);
      setMissingTokenMap(nextMissing.length > 0);
      setItemChanges(changes);
      setAuditItems(merged.updatedItems);
      setQuestions((current) => current.map((question) =>
        answeredById.get(question.id) ?? question
      ));
      const baseDiff = diffScope(agreedItems, result.extractResponse, approved.maskedText);
      setScopeChanges(buildAnsweredScopeDiffs(parsed.answeredQuestions, baseDiff, merged.updatedItems));
      setReplyOpen(false);
      setReplyText('');
      setReplyCustomValues([]);
      setSelectedReplyText('');
      setSaveStatus('');
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error) || replyRunIdRef.current !== runId) {
        return;
      }
      setReplyRateLimited(error instanceof ExtractApiError && error.status === 429);
      setReplyError(error instanceof Error ? error.message : 'Reply extraction failed.');
    } finally {
      if (replyRunIdRef.current === runId) {
        replyAbortRef.current = null;
        setReplyLoading(false);
      }
    }
  }

  async function handleSaveBrief() {
    if (!user || !extractResponse) return;
    setSavingBrief(true);
    setSaveStatus('');
    setSaveError('');
    try {
      const { payload, tokenMap: nextTokenMap } = buildBriefSavePayload({
        rawText,
        maskedReplies,
        extractResponse,
        auditItems,
        questions,
        agreedItems,
        scopeChanges,
        itemChanges,
        draftAnswers,
        otherDrafts,
        manualNotes,
        manualFallback,
        maskAmounts,
        customValues,
        tokenMap,
      });
      const wasExisting = Boolean(activeBriefId);
      const saved = await saveUserBrief(user.id, payload, nextTokenMap, activeBriefId);
      setActiveBriefId(saved.id);
      setLoadedFromCloud(true);
      setSubmittedTokenMap(nextTokenMap);
      setSaveStatus(wasExisting ? 'Brief updated.' : 'Brief saved.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save brief.');
    } finally {
      setSavingBrief(false);
    }
  }

  function handleSignInToSave() {
    void signInWithGoogle(() => {
      stashPendingAuthState(buildAuthStashSnapshot(location.pathname));
    });
  }

  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(generatedBrief);
      setBriefCopyStatus('Brief copied.');
      setQuestionsCopyStatus('');
      setCopyError('');
    } catch {
      setCopyError('Could not access the clipboard in this browser.');
      setBriefCopyStatus('');
    }
  }

  async function copyQuestions() {
    const message = buildClientMessage(pendingQuestions, tokenMap);
    try {
      await navigator.clipboard.writeText(message);
      setQuestionsCopyStatus('Questions copied.');
      setBriefCopyStatus('');
      setCopyError('');
    } catch {
      setCopyError('Could not access the clipboard in this browser.');
      setQuestionsCopyStatus('');
    }
  }

  function startOver() {
    cancelRequest();
    closeReplyPopup();
    resetWorkspace();
    setRevealedTokens(new Set());
    setSelectedText('');
    setReplyText('');
    setReplyCustomValues([]);
    setSelectedReplyText('');
    setRevealedReplyTokens(new Set());
    setReplyError('');
    setReplyRateLimited(false);
    setBriefCopyStatus('');
    setQuestionsCopyStatus('');
    setCopyError('');
    setSaveStatus('');
    setSaveError('');
    if (sampleData) {
      navigate('/');
    }
  }

  return (
    <div className="app-shell">
      <SiteHeader onStartOver={startOver} showStartOver={hasAnalysis} />

      <main className="main-content">
        {!hasAnalysis ? (
          <ScreenOne
            rawText={rawText}
            maxLength={MAX_LENGTH}
            maskAmounts={maskAmounts}
            requestMask={requestMask}
            revealedTokens={revealedTokens}
            customValues={customValues}
            selectedText={selectedText}
            loading={requestLoading}
            progressStage={progressStage}
            error={requestError}
            rateLimited={requestRateLimited}
            manualNotes={manualNotes}
            onChangeRawText={updateRequest}
            onSelectText={setSelectedText}
            onToggleMaskAmounts={(checked) => {
              setMaskAmounts(checked);
              setSampleMode(false);
            }}
            onHideSelectedText={hideSelectedText}
            onToggleRevealToken={(token) => setRevealedTokens((current) => toggleSet(current, token))}
            onRemoveCustomValue={removeCustomValue}
            onAnalyze={analyzeRequest}
            onCancel={cancelRequest}
            onChangeManualNotes={setManualNotes}
            onContinueManually={continueManually}
          />
        ) : (
          <ScreenTwo
            rawText={rawText}
            isSampleMode={isSampleMode}
            manualFallback={manualFallback}
            includeQuotesWhenCopying={includeQuotesWhenCopying}
            visibleAuditItems={visibleAuditItems}
            pendingQuestions={pendingQuestions}
            itemChanges={itemChanges}
            tokenMap={tokenMap}
            draftAnswers={draftAnswers}
            otherDrafts={otherDrafts}
            readinessResult={ready}
            flags={flags}
            extractResponse={extractResponse}
            scopeChanges={scopeChanges}
            briefCopyStatus={briefCopyStatus}
            questionsCopyStatus={questionsCopyStatus}
            copyError={copyError}
            replyButtonRef={replyButtonRef}
            authConfigured={authConfigured}
            isSignedIn={Boolean(user)}
            authBusy={authBusy}
            savingBrief={savingBrief}
            saveStatus={saveStatus}
            saveError={saveError}
            missingTokenMap={missingTokenMap}
            onToggleIncludeQuotesWhenCopying={setIncludeQuotesWhenCopying}
            onCopyBrief={copyBrief}
            onCopyQuestions={copyQuestions}
            onSelectDraftAnswer={updateDraftAnswer}
            onChangeOtherDraft={setOtherDraft}
            onUseAssumption={markAssumed}
            onOpenReply={openReplyPopup}
            onSignInToSave={handleSignInToSave}
            onSaveBrief={() => {
              void handleSaveBrief();
            }}
          />
        )}
      </main>

      <ReplyDialog
        open={replyOpen}
        replyText={replyText}
        maxLength={MAX_LENGTH}
        replyMask={replyMask}
        revealedReplyTokens={revealedReplyTokens}
        selectedReplyText={selectedReplyText}
        loading={replyLoading}
        progressStage={progressStage}
        error={replyError}
        rateLimited={replyRateLimited}
        returnFocusTo={replyButtonRef}
        onChangeReplyText={(value) => {
          setReplyText(value);
          setReplyError('');
          setReplyRateLimited(false);
          setRevealedReplyTokens(new Set());
        }}
        onSelectReplyText={setSelectedReplyText}
        onHideSelectedReplyText={hideSelectedReplyText}
        onToggleRevealReplyToken={(token) =>
          setRevealedReplyTokens((current) => toggleSet(current, token))
        }
        onSubmit={submitReply}
        onClose={closeReplyPopup}
      />
    </div>
  );
}

function toggleSet(current: Set<string>, value: string) {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}
