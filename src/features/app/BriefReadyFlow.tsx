import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBrief } from '../../context/BriefContext';
import { isAbortError } from '../../lib/api';
import { supabase } from '../../lib/supabase/client';
import {
  buildBrief,
  clearBriefEdits,
  getActiveBriefText,
  hasNewBriefInformation,
  keepBriefEdits,
  saveBriefEdits,
} from '../../lib/brief/buildBrief';
import {
  applyAssumptionToAuditItems,
  buildProjectDescription,
  getAssumedItems,
  getConfirmedDeadline,
  getPendingQuestions,
  hasConfirmedDeadline,
  syncTodoTasks,
  undoAssumptionInState,
} from '../../lib/brief/buildPlan';
import { mergeClientAnswers } from '../../lib/brief/mergeClientAnswers';
import { stashPendingAuthState } from '../../lib/briefs/authStash';
import {
  buildBriefSavePayload,
  deriveBriefTitle,
  extractTokensFromValue,
  findMissingTokens,
} from '../../lib/briefs/briefPayload';
import { saveUserBrief } from '../../lib/briefs/briefRepository';
import { createBriefVersion, versionItemToAuditItem } from '../../lib/briefs/scopeHistory';
import { audit } from '../../lib/logic/audit';
import { hasConfirmedDateOrDuration } from '../../lib/logic/deadline';
import { findFlags } from '../../lib/logic/flags';
import { findFieldTitle } from '../../lib/logic/itemClassification';
import { mergeReplyItems, parseReply } from '../../lib/logic/parseReply';
import { countCodePoints, MAX_INPUT_LENGTH } from '../../lib/logic/normalize';
import {
  classifyPipelineErrorStatus,
  runPipeline,
  type AnalysisStatus,
  type PipelineStage,
} from '../../lib/logic/pipeline';
import { buildQuestions } from '../../lib/logic/questions';
import { readiness } from '../../lib/logic/readiness';
import { diffScope, type ScopeDiffItem } from '../../lib/logic/scopeDiff';
import { isGazetteerLoaded, loadGazetteer, mask, restore } from '../dhruv/privacyAdapter';
import {
  auditItems as sampleItems,
  extractResponse as sampleResponse,
  maskResult as sampleMask,
  raw as sampleRequest,
} from '../../fixtures/cafe';
import type { AuditItem, MaskResult, Question } from '../../types';
import type { ClientAnswer, ShareQuestion } from '../../types/contracts';
import { buildClientMessage, computeItemChanges } from './clientMessage';
import { shouldShowDetails } from './flowRouting';
import {
  appendClientLinkVersion,
  clearClientLinkMergePending,
  isClientLinkMergePending,
  markClientLinkMergePending,
} from './clientLinkMerge';
import { DetailsPage } from './DetailsPage';
import { ReplyDialog } from './ReplyDialog';
import { ScreenOne } from './ScreenOne';
import { ScreenTwo, type AutosaveState } from './ScreenTwo';
import { SiteHeader } from './SiteHeader';
import { TodoPage } from './TodoPage';
import { useToast } from './Toast';

const MAX_LENGTH = MAX_INPUT_LENGTH;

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
    versions,
    setVersions,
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
    briefContentLoaded,
    setBriefContentLoaded,
    loadedFromCloud,
    setLoadedFromCloud,
    missingTokenMap,
    setMissingTokenMap,
    existingTokensFloor,
    setExistingTokensFloor,
    todoTasks,
    setTodoTasks,
    dismissedTodoSourceIds,
    setDismissedTodoSourceIds,
    editedBrief,
    setEditedBrief,
    editedBriefAckGenerated,
    setEditedBriefAckGenerated,
    requestedView,
    clearRequestedView,
    restoredFromAuthStash,
    clearRestoredFromAuthStash,
    resetWorkspace,
    registerStartOverHandler,
    buildAuthStashSnapshot,
  } = useBrief();
  const { isConfigured: authConfigured, user, authBusy, signInWithGoogle } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [revealedTokens, setRevealedTokens] = useState<Set<string>>(() => new Set());
  const [selectedText, setSelectedText] = useState('');
  const [activeView, setActiveView] = useState<'review' | 'details' | 'todo'>('review');
  const [reopenedFromReply, setReopenedFromReply] = useState(false);
  const [mergedBannerMessage, setMergedBannerMessage] = useState('');
  const [mergeState, setMergeState] = useState({ running: false });
  const [gazetteerLoaded, setGazetteerLoaded] = useState(() => isGazetteerLoaded());

  const [requestLoading, setRequestLoading] = useState(false);
  const [requestStatus, setRequestStatus] = useState<AnalysisStatus>('idle');
  const [progressStage, setProgressStage] = useState<PipelineStage>('reading');
  const [requestError, setRequestError] = useState('');
  const [requestRateLimited, setRequestRateLimited] = useState(false);

  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyCustomValues, setReplyCustomValues] = useState<string[]>([]);
  const [selectedReplyText, setSelectedReplyText] = useState('');
  const [revealedReplyTokens, setRevealedReplyTokens] = useState<Set<string>>(() => new Set());
  const [replyLoading, setReplyLoading] = useState(false);
  const [replyStatus, setReplyStatus] = useState<AnalysisStatus>('idle');
  const [replyError, setReplyError] = useState('');
  const [replyRateLimited, setReplyRateLimited] = useState(false);

  const [briefCopied, setBriefCopied] = useState(false);
  const [questionsCopied, setQuestionsCopied] = useState(false);
  const [copyError, setCopyError] = useState('');

  const [savingBrief, setSavingBrief] = useState(false);
  const [autosaveState, setAutosaveState] = useState<AutosaveState>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [relativeNow, setRelativeNow] = useState(() => Date.now());
  const [saveStatus, setSaveStatus] = useState('');
  const [saveError, setSaveError] = useState('');

  const replyButtonRef = useRef<HTMLButtonElement>(null);
  const requestAbortRef = useRef<AbortController | null>(null);
  const requestRunIdRef = useRef(0);
  const replyAbortRef = useRef<AbortController | null>(null);
  const replyRunIdRef = useRef(0);
  const briefCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const questionsCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightSaveRef = useRef(false);
  const pendingFollowupSaveRef = useRef(false);
  const activeBriefIdRef = useRef<string | null>(activeBriefId);
  const lastSavedFingerprintRef = useRef<string | null>(null);
  const lastLoadedBriefIdRef = useRef<string | null>(loadedFromCloud ? activeBriefId : null);
  const latestSaveFnRef = useRef<() => Promise<void>>(async () => {});
  const startOverActionRef = useRef<() => void>(() => {});

  useEffect(() => {
    activeBriefIdRef.current = activeBriefId;
  }, [activeBriefId]);

  const isSampleMode = sampleMode || (rawText === sampleRequest && extractResponse === sampleResponse);

  const requestMask = useMemo(
    () => isSampleMode && rawText === sampleRequest && !maskAmounts && customValues.length === 0
      ? sampleMask
      : mask(rawText, maskAmounts, customValues),
    [rawText, maskAmounts, customValues, isSampleMode, gazetteerLoaded],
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
      todoTasks,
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
      todoTasks,
    ],
  );

  const replyMask = useMemo(
    () => mask(replyText, false, replyCustomValues, tokenMap, allExistingTokens),
    [replyText, replyCustomValues, tokenMap, allExistingTokens, gazetteerLoaded],
  );

  const hasAnalysis = extractResponse !== null;

  const ready = useMemo(() => readiness(auditItems), [auditItems]);
  const flags = useMemo(() => findFlags(requestMask.maskedText), [requestMask.maskedText]);
  const deadlineConfirmed = useMemo(
    () => hasConfirmedDeadline(auditItems),
    [auditItems],
  );
  const pendingQuestions = useMemo(
    () => getPendingQuestions(questions, auditItems),
    [questions, auditItems],
  );
  const mergeInProgress = mergeState.running || isClientLinkMergePending(activeBriefId);
  const detailsReady = shouldShowDetails({
    hasAnalysis,
    questionsLoaded: briefContentLoaded,
    questionCount: questions.length,
    pendingQuestionCount: pendingQuestions.length,
    briefComplete: ready.total > 0 && ready.blockers.length === 0,
    mergeInProgress,
  });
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
  const briefEditState = useMemo(
    () => ({ editedBrief, acknowledgedGenerated: editedBriefAckGenerated }),
    [editedBrief, editedBriefAckGenerated],
  );
  const activeBriefText = useMemo(
    () => getActiveBriefText(generatedBrief, editedBrief),
    [generatedBrief, editedBrief],
  );
  const hasNewBriefInfo = useMemo(
    () => hasNewBriefInformation(briefEditState, generatedBrief),
    [briefEditState, generatedBrief],
  );
  const syncedTodoTasks = useMemo(
    () => syncTodoTasks(todoTasks, visibleAuditItems, dismissedTodoSourceIds),
    [todoTasks, visibleAuditItems, dismissedTodoSourceIds],
  );
  const projectDescription = useMemo(
    () => buildProjectDescription(extractResponse?.projectType ?? 'generic', visibleAuditItems),
    [extractResponse, visibleAuditItems],
  );
  const confirmedDeadline = useMemo(
    () => getConfirmedDeadline(visibleAuditItems),
    [visibleAuditItems],
  );
  const assumedSummaryItems = useMemo(
    () => getAssumedItems(visibleAuditItems),
    [visibleAuditItems],
  );
  const todoTitle = useMemo(() => {
    if (!extractResponse) return 'Project TODO';
    return restore(deriveBriefTitle(rawText, extractResponse, visibleAuditItems), tokenMap);
  }, [rawText, extractResponse, visibleAuditItems, tokenMap]);

  useEffect(() => {
    if (!requestedView || !hasAnalysis || !briefContentLoaded || mergeInProgress) return;
    if (pendingQuestions.length > 0) {
      setActiveView('review');
    } else if (detailsReady && requestedView === 'review') {
      setActiveView('details');
    } else if (detailsReady) {
      setActiveView(requestedView);
    } else {
      setActiveView('review');
    }
    clearRequestedView();
  }, [
    requestedView,
    hasAnalysis,
    briefContentLoaded,
    mergeInProgress,
    pendingQuestions.length,
    detailsReady,
    clearRequestedView,
  ]);

  // Flow rule: once all questions are settled, automatically show Details and leave Brief review.
  useEffect(() => {
    if (!hasAnalysis || !briefContentLoaded || mergeInProgress) return;
    if (detailsReady) {
      setReopenedFromReply(false);
      if (activeView === 'review') {
        setActiveView('details');
      }
    } else if (activeView !== 'review') {
      setActiveView('review');
    }
  }, [hasAnalysis, briefContentLoaded, mergeInProgress, detailsReady, activeView]);

  useEffect(() => {
    if (gazetteerLoaded) return;
    let cancelled = false;
    void loadGazetteer().then(() => {
      if (!cancelled) {
        setGazetteerLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [gazetteerLoaded]);

  useEffect(() => {
    return () => {
      requestRunIdRef.current += 1;
      requestAbortRef.current?.abort();
      replyRunIdRef.current += 1;
      replyAbortRef.current?.abort();
      if (briefCopyTimerRef.current) clearTimeout(briefCopyTimerRef.current);
      if (questionsCopyTimerRef.current) clearTimeout(questionsCopyTimerRef.current);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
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
    setVersions([createBriefVersion('sample-brief', sampleItems, sampleResponse, 1, 'initial')]);
    setQuestions(sampleQuestions);
    setBriefContentLoaded(true);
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
    setRequestStatus('idle');
    setRequestError('');
    setRequestRateLimited(false);
    setReplyStatus('idle');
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
    if (briefCopyTimerRef.current) clearTimeout(briefCopyTimerRef.current);
    if (questionsCopyTimerRef.current) clearTimeout(questionsCopyTimerRef.current);
    setBriefCopied(false);
    setQuestionsCopied(false);
    setCopyError('');
    setActiveBriefId(null);
    setLoadedFromCloud(false);
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setSaveStatus('');
    setSaveError('');
    setActiveView('review');
    setReopenedFromReply(false);
    setDismissedTodoSourceIds([]);
    setTodoTasks(null);
    setEditedBrief(null);
    setEditedBriefAckGenerated(null);
  }, [
    sampleData,
    restoredFromAuthStash,
    loadedFromCloud,
    clearRestoredFromAuthStash,
    setRawTextValue,
    setMaskResult,
    setExtractResponse,
    setBriefContentLoaded,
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
    setDismissedTodoSourceIds,
    setTodoTasks,
    setEditedBrief,
    setEditedBriefAckGenerated,
  ]);

  function cancelRequest(userTriggered = false) {
    requestRunIdRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setRequestLoading(false);
    if (userTriggered) {
      setRequestStatus('cancelled');
      setRequestError('Analysis was cancelled. Your message is unchanged.');
      setRequestRateLimited(false);
    } else {
      setRequestStatus('idle');
      setRequestError('');
      setRequestRateLimited(false);
    }
  }

  function updateRequest(value: string) {
    cancelRequest();
    setRawText(value);
    setSampleMode(false);
    setAgreedItems([]);
    setVersions([]);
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
    setActiveView('review');
    setReopenedFromReply(false);
    setMergedBannerMessage('');
    setDismissedTodoSourceIds([]);
    setEditedBrief(null);
    setEditedBriefAckGenerated(null);
  }

  function hideCustomValue(value: string) {
    const clean = value.trim();
    if (!clean) return;
    setSampleMode(false);
    setCustomValues((current) => current.includes(clean) ? current : [...current, clean]);
  }

  function hideSelectedText() {
    const value = selectedText.trim();
    if (!value) return;
    hideCustomValue(value);
    setSelectedText('');
  }

  function removeCustomValue(value: string) {
    setCustomValues((current) => current.filter((item) => item !== value));
  }

  async function analyzeRequest() {
    if (requestLoading) return;
    if (!rawText.trim() || !/[\p{L}\p{N}]/u.test(rawText)) {
      setRequestStatus('failed');
      setRequestError('Paste a request before analyzing it.');
      setRequestRateLimited(false);
      return;
    }
    if (countCodePoints(rawText) > MAX_LENGTH) {
      setRequestStatus('failed');
      setRequestError(`Message must be ${MAX_LENGTH.toLocaleString()} characters or fewer.`);
      setRequestRateLimited(false);
      return;
    }

    if (!isGazetteerLoaded()) {
      await loadGazetteer();
      setGazetteerLoaded(true);
    }

    const latestMask = isSampleMode && rawText === sampleRequest && !maskAmounts && customValues.length === 0
      ? sampleMask
      : mask(rawText, maskAmounts, customValues);

    if (countCodePoints(latestMask.maskedText) > MAX_LENGTH) {
      setRequestStatus('failed');
      setRequestError(`Message must be ${MAX_LENGTH.toLocaleString()} characters or fewer.`);
      setRequestRateLimited(false);
      return;
    }

    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;
    const runId = ++requestRunIdRef.current;

    const approved: MaskResult = { ...latestMask, maskedText: latestMask.maskedText };
    setMaskResult(approved);
    setSubmittedTokenMap(null);
    setMaskedReplies([]);
    setIncludeQuotesWhenCopying(false);
    setRequestLoading(true);
    setRequestStatus('loading');
    setProgressStage('reading');
    setRequestError('');
    setRequestRateLimited(false);
    setExtractResponse(null);
    setAuditItems([]);
    setVersions([]);
    setQuestions([]);
    setBriefContentLoaded(false);
    setManualFallback(false);
    setItemChanges({});
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setSaveStatus('');
    setSaveError('');
    setActiveView('review');
    setReopenedFromReply(false);
    setMergedBannerMessage('');
    setDismissedTodoSourceIds([]);
    setTodoTasks(null);
    setEditedBrief(null);
    setEditedBriefAckGenerated(null);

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
      setVersions([createBriefVersion(crypto.randomUUID(), result.auditItems, result.extractResponse, 1, 'initial')]);
      setQuestions(result.questions);
      setBriefContentLoaded(true);
      setAgreedItems(result.auditItems);
      setScopeChanges([]);
      setRequestStatus('idle');
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error) || requestRunIdRef.current !== runId) {
        return;
      }
      const nextStatus = classifyPipelineErrorStatus(error);
      setRequestStatus(nextStatus);
      setRequestRateLimited(nextStatus === 'rate-limited');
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
    setVersions([createBriefVersion(crypto.randomUUID(), items, { projectType: 'generic', items: [] }, 1, 'initial')]);
    setQuestions(buildQuestions(items));
    setBriefContentLoaded(true);
    setAgreedItems(items);
    setScopeChanges([]);
    setItemChanges({});
    setSubmittedTokenMap(null);
    setMaskedReplies([]);
    setIncludeQuotesWhenCopying(false);
    setManualFallback(true);
    setRequestStatus('idle');
    setRequestError('');
    setRequestRateLimited(false);
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setSaveStatus('');
    setSaveError('');
    setActiveView('review');
    setReopenedFromReply(false);
    setDismissedTodoSourceIds([]);
    setTodoTasks(null);
    setEditedBrief(null);
    setEditedBriefAckGenerated(null);
  }

  function markAssumed(question: Question) {
    if (!question.assumption || question.fieldId === 'timeline') return;
    setSaveStatus('');
    setAuditItems((current) => applyAssumptionToAuditItems(current, question));
  }

  function undoAssumption(itemOrId: AuditItem | string) {
    const targetId = typeof itemOrId === 'string' ? itemOrId : itemOrId.id;
    setSaveStatus('');
    const next = undoAssumptionInState(auditItems, questions, targetId);
    setAuditItems(next.auditItems);
    setQuestions(next.questions);
    setItemChanges((current) => {
      if (!(targetId in current)) return current;
      const copy = { ...current };
      delete copy[targetId];
      return copy;
    });
  }

  async function handleMergeClientAnswers(
    linkId: string,
    clientAnswers: ClientAnswer[],
    storedQuestions: ShareQuestion[],
  ) {
    if (!user || !extractResponse || !submittedTokenMap || !activeBriefId) {
      throw new Error('Brief is not ready to merge client answers.');
    }

    markClientLinkMergePending(activeBriefId, linkId);
    setMergeState((current) => ({ ...current, running: true }));
    try {
      const mergeResult = mergeClientAnswers(auditItems, questions, storedQuestions, clientAnswers);
      const nextQuestions = questions.map((question) =>
        mergeResult.answeredQuestions.some((answered) => answered.id === question.id)
          ? { ...question, answer: mergeResult.answeredQuestions.find((a) => a.id === question.id)?.answer }
          : question,
      );
      const nextPending = getPendingQuestions(nextQuestions, mergeResult.updatedItems);
      if (pendingQuestions.length === 0 && nextPending.length > 0) {
        setReopenedFromReply(true);
        setActiveView('review');
      }

      const versionResult = appendClientLinkVersion(
        versions,
        activeBriefId,
        mergeResult.updatedItems,
        extractResponse,
        linkId,
      );
      const nextVersionNumber = versionResult.version.versionNumber;

      if (versionResult.created) {
        const { payload, tokenMap: nextTokenMap } = buildBriefSavePayload({
          rawText,
          maskedReplies,
          extractResponse,
          auditItems: mergeResult.updatedItems,
          versions: versionResult.versions,
          questions: nextQuestions,
          agreedItems,
          scopeChanges,
          itemChanges,
          draftAnswers,
          otherDrafts,
          manualNotes,
          manualFallback,
          maskAmounts,
          customValues,
          tokenMap: submittedTokenMap,
          todoTasks,
          dismissedTodoSourceIds,
        });

        await saveUserBrief(user.id, payload, nextTokenMap, activeBriefIdRef.current ?? activeBriefId);
        setSubmittedTokenMap(nextTokenMap);
        setAutosaveState('saved');
        setLastSavedAt(Date.now());
      }

      setAuditItems(mergeResult.updatedItems);
      setVersions(versionResult.versions);
      setQuestions(nextQuestions);
      setMergedBannerMessage(
        `Client answers were merged into Version ${nextVersionNumber} (${mergeResult.mergedCount} ${mergeResult.mergedCount === 1 ? 'answer' : 'answers'} applied).`,
      );

      if (!supabase) throw new Error('Could not mark link as merged.');
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (sessionError || !token) throw new Error('Could not restore the session to mark the link as merged.');

      const response = await fetch('/api/client-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'markMerged', linkId }),
      });

      if (!response.ok) {
        throw new Error('Could not mark link as merged.');
      }

      if (versionResult.created) {
        const mergedSummary =
          `Merged ${mergeResult.mergedCount} ${mergeResult.mergedCount === 1 ? 'answer' : 'answers'} ` +
          `(${mergeResult.leftOpenCount} left open, ${mergeResult.skippedCount} skipped)`;
        setSaveStatus(mergedSummary);
        showToast('Client answers merged into a new version');
      } else {
        setMergedBannerMessage(`Client answers were merged into Version ${nextVersionNumber}.`);
      }
      clearClientLinkMergePending(activeBriefId, linkId);
    } catch (error) {
      console.error('Merge client answers failed:', error);
      setSaveError('Could not merge answers. Please try again.');
      throw error;
    } finally {
      setMergeState((current) => ({ ...current, running: false }));
    }
  }

  function handleClientLinkFinished(linkId: string) {
    clearClientLinkMergePending(activeBriefId, linkId);
    setMergeState((current) => ({ ...current, running: false }));
  }

  function confirmQuestion(question: Question, confirmedValue: string) {
    const cleanValue = confirmedValue.trim();
    if (!cleanValue || cleanValue.toLowerCase().includes('not sure')) return;
    if (question.fieldId === 'timeline' && !hasConfirmedDateOrDuration(cleanValue)) {
      return;
    }

    setSaveStatus('');
    const existingItem = auditItems.find((item) => item.field === question.fieldId);
    const updatedItem: AuditItem = existingItem
      ? {
          id: existingItem.id,
          field: existingItem.field,
          title: existingItem.title,
          label: 'Confirmed',
          value: cleanValue,
          source: 'user',
          deferred: false,
        }
      : {
          id: question.id,
          field: question.fieldId,
          title: findFieldTitle(question.fieldId) ?? question.text,
          label: 'Confirmed',
          value: cleanValue,
          source: 'user',
        };

    const nextItems = existingItem
      ? auditItems.map((item) => (item.field === question.fieldId ? updatedItem : item))
      : [...auditItems, updatedItem];

    setAuditItems(nextItems);
    setQuestions((current) => current.map((candidate) => (
      candidate.id === question.id
        ? { ...candidate, answer: cleanValue }
        : candidate
    )));
    setItemChanges((current) => ({
      ...current,
      [updatedItem.id]: existingItem?.label === 'Confirmed' ? 'Updated' : 'Answered',
    }));
    setDismissedTodoSourceIds((current) => current.filter((id) => id !== updatedItem.id));
  }

  function toggleTodoTask(taskId: string) {
    setSaveStatus('');
    setTodoTasks(
      syncedTodoTasks.map((task) => (task.id === taskId ? { ...task, done: !task.done } : task)),
    );
  }

  function editTodoTask(taskId: string, nextText: string) {
    setSaveStatus('');
    setTodoTasks(
      syncedTodoTasks.map((task) => (task.id === taskId ? { ...task, text: nextText } : task)),
    );
  }

  function addTodoTask(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSaveStatus('');
    setTodoTasks([
      ...syncedTodoTasks,
      {
        id: `custom-${Date.now()}-${syncedTodoTasks.length + 1}`,
        text: trimmed,
        done: false,
      },
    ]);
  }

  function removeTodoTask(taskId: string) {
    setSaveStatus('');
    const removed = syncedTodoTasks.find((task) => task.id === taskId);
    if (removed?.sourceItemId) {
      const sourceId = removed.sourceItemId;
      setDismissedTodoSourceIds((current) =>
        current.includes(sourceId) ? current : [...current, sourceId],
      );
    }
    setTodoTasks(syncedTodoTasks.filter((task) => task.id !== taskId));
  }

  function moveTodoTask(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= syncedTodoTasks.length) return;
    setSaveStatus('');
    const next = [...syncedTodoTasks];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setTodoTasks(next);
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
    setReplyStatus('idle');
    setReplyError('');
    setReplyRateLimited(false);
    setRevealedReplyTokens(new Set());
    setReplyOpen(true);
  }

  function cancelReplyAnalysis() {
    replyRunIdRef.current += 1;
    replyAbortRef.current?.abort();
    replyAbortRef.current = null;
    setReplyLoading(false);
    setReplyStatus('cancelled');
    setReplyRateLimited(false);
    setReplyError('Reply analysis was cancelled. Your reply text is still here.');
  }

  function closeReplyPopup(force = false) {
    if (replyLoading && !force) return;
    replyRunIdRef.current += 1;
    replyAbortRef.current?.abort();
    replyAbortRef.current = null;
    setReplyLoading(false);
    setReplyStatus('idle');
    setReplyOpen(false);
  }

  function hideReplyValue(value: string) {
    const clean = value.trim();
    if (!clean) return;
    setReplyCustomValues((current) => current.includes(clean) ? current : [...current, clean]);
  }

  function hideSelectedReplyText() {
    const value = selectedReplyText.trim();
    if (!value) return;
    hideReplyValue(value);
    setSelectedReplyText('');
  }

  function removeCustomReplyValue(value: string) {
    setReplyCustomValues((current) => current.filter((item) => item !== value));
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
    if (replyLoading) return;
    if (!replyText.trim()) {
      setReplyStatus('failed');
      setReplyError('Paste a client reply before submitting.');
      setReplyRateLimited(false);
      return;
    }

    if (!isGazetteerLoaded()) {
      await loadGazetteer();
      setGazetteerLoaded(true);
    }

    const latestReplyMask = mask(replyText, false, replyCustomValues, tokenMap, allExistingTokens);

    if (!latestReplyMask.maskedText.trim()) {
      setReplyStatus('failed');
      setReplyError('Paste a client reply before submitting.');
      setReplyRateLimited(false);
      return;
    }
    if (
      !answersOnly &&
      (countCodePoints(replyText) > MAX_LENGTH || countCodePoints(latestReplyMask.maskedText) > MAX_LENGTH)
    ) {
      setReplyStatus('failed');
      setReplyError(`Reply must be ${MAX_LENGTH.toLocaleString()} characters or fewer.`);
      setReplyRateLimited(false);
      return;
    }

    replyAbortRef.current?.abort();
    const controller = new AbortController();
    replyAbortRef.current = controller;
    const runId = ++replyRunIdRef.current;

    const approved: MaskResult = { ...latestReplyMask, maskedText: latestReplyMask.maskedText };
    setReplyLoading(true);
    setReplyStatus('loading');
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
        const nextQuestions = questions.map((question) =>
          parsed.answeredQuestions.find((answer) => answer.id === question.id) ?? question
        );
        const nextPending = getPendingQuestions(nextQuestions, parsed.updatedItems);
        if (pendingQuestions.length === 0 && nextPending.length > 0) {
          setReopenedFromReply(true);
          setActiveView('review');
        } else if (nextPending.length === 0) {
          setReopenedFromReply(false);
          setActiveView('details');
          setMergedBannerMessage(
            `Client reply was merged into Version ${(versions.length || 1) + 1}.`,
          );
        }
        setSubmittedTokenMap(approved.tokenMap);
        setMaskedReplies((current) => [...current, approved.maskedText]);
        setMissingTokenMap(nextMissing.length > 0);
        setItemChanges(computeItemChanges(auditItems, parsed.updatedItems));
        setAuditItems(parsed.updatedItems);
        setVersions((current) => {
          const history = current.length ? current : [createBriefVersion(crypto.randomUUID(), auditItems, extractResponse, 1, 'initial')];
          return [...history, createBriefVersion(history[0].briefId, parsed.updatedItems, extractResponse, history.length + 1, 'reply', history[history.length - 1])];
        });
        setQuestions(nextQuestions);
        setScopeChanges(buildAnsweredScopeDiffs(parsed.answeredQuestions, [], parsed.updatedItems));
        setReplyStatus('idle');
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
      const nextQuestions = questions.map((question) =>
        answeredById.get(question.id) ?? question
      );
      const nextPending = getPendingQuestions(nextQuestions, merged.updatedItems);
      if (pendingQuestions.length === 0 && nextPending.length > 0) {
        setReopenedFromReply(true);
        setActiveView('review');
        setMergedBannerMessage('');
      } else if (nextPending.length === 0) {
        setReopenedFromReply(false);
        setActiveView('details');
        setMergedBannerMessage(
          `Client reply was merged into Version ${(versions.length || 1) + 1}.`,
        );
      }
      setSubmittedTokenMap(approved.tokenMap);
      setMaskedReplies((current) => [...current, approved.maskedText]);
      setMissingTokenMap(nextMissing.length > 0);
      setItemChanges(changes);
      setAuditItems(merged.updatedItems);
      setVersions((current) => {
        const history = current.length ? current : [createBriefVersion(crypto.randomUUID(), auditItems, extractResponse, 1, 'initial')];
        return [...history, createBriefVersion(history[0].briefId, merged.updatedItems, result.extractResponse, history.length + 1, 'reply', history[history.length - 1])];
      });
      setQuestions(nextQuestions);
      const baseDiff = diffScope(agreedItems, result.extractResponse, approved.maskedText);
      setScopeChanges(buildAnsweredScopeDiffs(parsed.answeredQuestions, baseDiff, merged.updatedItems));
      setReplyStatus('idle');
      setReplyOpen(false);
      setReplyText('');
      setReplyCustomValues([]);
      setSelectedReplyText('');
      setSaveStatus('');
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error) || replyRunIdRef.current !== runId) {
        return;
      }
      const nextStatus = classifyPipelineErrorStatus(error);
      setReplyStatus(nextStatus);
      setReplyRateLimited(nextStatus === 'rate-limited');
      setReplyError(error instanceof Error ? error.message : 'Reply extraction failed.');
    } finally {
      if (replyRunIdRef.current === runId) {
        replyAbortRef.current = null;
        setReplyLoading(false);
      }
    }
  }

  const briefSaveFingerprint = useMemo(() => {
    if (!extractResponse) return '';
    return JSON.stringify({
      rawText,
      maskedReplies,
      extractResponse,
      auditItems,
      versions,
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
      todoTasks,
      dismissedTodoSourceIds,
    });
  }, [
    rawText,
    maskedReplies,
    extractResponse,
    auditItems,
    versions,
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
    todoTasks,
    dismissedTodoSourceIds,
  ]);

  async function handleSaveBrief() {
    if (!authConfigured || !user || !extractResponse) return;
    if (inFlightSaveRef.current) {
      pendingFollowupSaveRef.current = true;
      return;
    }

    inFlightSaveRef.current = true;
    const capturedFingerprint = briefSaveFingerprint;
    setSavingBrief(true);
    setAutosaveState('saving');
    setSaveError('');

    try {
      const { payload, tokenMap: nextTokenMap } = buildBriefSavePayload({
        rawText,
        maskedReplies,
        extractResponse,
        auditItems,
        versions,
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
        todoTasks,
        dismissedTodoSourceIds,
      });
      const existingId = activeBriefIdRef.current;
      const saved = await saveUserBrief(user.id, payload, nextTokenMap, existingId);
      activeBriefIdRef.current = saved.id;
      lastLoadedBriefIdRef.current = saved.id;
      const wasFirstSave = lastSavedFingerprintRef.current === null;
      lastSavedFingerprintRef.current = capturedFingerprint;
      setActiveBriefId(saved.id);
      setLoadedFromCloud(true);
      setSubmittedTokenMap(nextTokenMap);
      setLastSavedAt(Date.now());
      setRelativeNow(Date.now());
      setAutosaveState('saved');
      setSaveStatus((current) => (current.startsWith('Merged ') ? current : 'All changes saved'));
      if (wasFirstSave) {
        showToast('Brief saved to your account');
      }
    } catch (error) {
      setAutosaveState('error');
      setSaveError(error instanceof Error ? error.message : 'Could not save brief.');
    } finally {
      inFlightSaveRef.current = false;
      setSavingBrief(false);
      if (pendingFollowupSaveRef.current) {
        pendingFollowupSaveRef.current = false;
        if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = setTimeout(() => {
          autosaveTimerRef.current = null;
          void latestSaveFnRef.current();
        }, 0);
      }
    }
  }

  latestSaveFnRef.current = handleSaveBrief;

  useEffect(() => {
    if (!authConfigured || !user || !extractResponse || requestLoading) {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (!user || !extractResponse) {
        lastSavedFingerprintRef.current = null;
        lastLoadedBriefIdRef.current = null;
        setAutosaveState('idle');
        setLastSavedAt(null);
      }
      return;
    }

    // When a saved brief was just loaded from the dashboard, treat its initial state as already saved.
    if (loadedFromCloud && activeBriefId && activeBriefId !== lastLoadedBriefIdRef.current) {
      lastLoadedBriefIdRef.current = activeBriefId;
      lastSavedFingerprintRef.current = briefSaveFingerprint;
      setAutosaveState('saved');
      setLastSavedAt(Date.now());
      setRelativeNow(Date.now());
      return;
    }

    // Opening the sample brief while signed in shouldn't write a row until the user changes something.
    if (isSampleMode && !activeBriefId && lastSavedFingerprintRef.current === null) {
      lastSavedFingerprintRef.current = briefSaveFingerprint;
      return;
    }

    if (lastSavedFingerprintRef.current === briefSaveFingerprint) {
      return;
    }

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }
    setAutosaveState('saving');
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      void latestSaveFnRef.current();
    }, 800);

    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [
    authConfigured,
    user,
    extractResponse,
    requestLoading,
    loadedFromCloud,
    activeBriefId,
    isSampleMode,
    briefSaveFingerprint,
  ]);

  useEffect(() => {
    if (autosaveState !== 'saved' || lastSavedAt === null) return;
    const interval = setInterval(() => {
      setRelativeNow(Date.now());
    }, 30000);
    return () => clearInterval(interval);
  }, [autosaveState, lastSavedAt]);

  const savedLabel = useMemo(() => {
    if (lastSavedAt === null) return 'just now';
    const elapsedSeconds = Math.max(0, Math.floor((relativeNow - lastSavedAt) / 1000));
    if (elapsedSeconds < 60) return 'just now';
    const elapsedMinutes = Math.floor(elapsedSeconds / 60);
    if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
    const elapsedHours = Math.floor(elapsedMinutes / 60);
    return `${elapsedHours}h ago`;
  }, [lastSavedAt, relativeNow]);

  function markVersionAgreed(versionId: string) {
    const target = versions.find((version) => version.id === versionId);
    if (!target) return;
    const agreedAt = new Date().toISOString();
    setVersions((current) => current.map((version) => ({
      ...version,
      agreed: version.id === versionId,
      ...(version.id === versionId ? { agreedAt } : { agreedAt: undefined }),
    })));
    setAgreedItems(target.items.map(versionItemToAuditItem));
  }

  function handleSignInToSave() {
    void signInWithGoogle(() => {
      stashPendingAuthState(buildAuthStashSnapshot(location.pathname));
    });
  }

  function handleSaveEditedBrief(text: string) {
    const next = saveBriefEdits(text, generatedBrief, briefEditState);
    setEditedBrief(next.editedBrief);
    setEditedBriefAckGenerated(next.acknowledgedGenerated);
  }

  function handleResetEditedBrief() {
    const next = clearBriefEdits();
    setEditedBrief(next.editedBrief);
    setEditedBriefAckGenerated(next.acknowledgedGenerated);
  }

  function handleKeepBriefEdits() {
    const next = keepBriefEdits(briefEditState, generatedBrief);
    setEditedBrief(next.editedBrief);
    setEditedBriefAckGenerated(next.acknowledgedGenerated);
  }

  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(activeBriefText);
      if (briefCopyTimerRef.current) clearTimeout(briefCopyTimerRef.current);
      setBriefCopied(true);
      setCopyError('');
      showToast('Brief copied to clipboard');
      briefCopyTimerRef.current = setTimeout(() => {
        setBriefCopied(false);
        briefCopyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopyError('Could not access the clipboard in this browser.');
      setBriefCopied(false);
      showToast('Could not copy brief', 'error');
    }
  }

  async function copyQuestions() {
    const message = buildClientMessage(pendingQuestions, tokenMap);
    try {
      await navigator.clipboard.writeText(message);
      if (questionsCopyTimerRef.current) clearTimeout(questionsCopyTimerRef.current);
      setQuestionsCopied(true);
      setCopyError('');
      showToast('Questions copied to clipboard');
      questionsCopyTimerRef.current = setTimeout(() => {
        setQuestionsCopied(false);
        questionsCopyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopyError('Could not access the clipboard in this browser.');
      setQuestionsCopied(false);
      showToast('Could not copy questions', 'error');
    }
  }

  function startOver() {
    cancelRequest();
    closeReplyPopup(true);
    resetWorkspace();
    setRevealedTokens(new Set());
    setSelectedText('');
    setReplyText('');
    setReplyCustomValues([]);
    setSelectedReplyText('');
    setRevealedReplyTokens(new Set());
    setReplyStatus('idle');
    setReplyError('');
    setReplyRateLimited(false);
    if (briefCopyTimerRef.current) clearTimeout(briefCopyTimerRef.current);
    if (questionsCopyTimerRef.current) clearTimeout(questionsCopyTimerRef.current);
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    activeBriefIdRef.current = null;
    lastSavedFingerprintRef.current = null;
    lastLoadedBriefIdRef.current = null;
    setBriefCopied(false);
    setQuestionsCopied(false);
    setCopyError('');
    setAutosaveState('idle');
    setLastSavedAt(null);
    setSaveStatus('');
    setSaveError('');
    setActiveView('review');
    setReopenedFromReply(false);
    setMergedBannerMessage('');
    setMergeState((current) => ({ ...current, running: false }));
    setDismissedTodoSourceIds([]);
    if (sampleData) {
      navigate('/');
    }
  }

  startOverActionRef.current = startOver;
  useEffect(
    () => registerStartOverHandler(() => startOverActionRef.current()),
    [registerStartOverHandler],
  );

  return (
    <div className="app-shell">
      <div
        aria-hidden={requestLoading || replyOpen ? true : undefined}
        className={requestLoading || replyOpen ? 'is-screen-blurred' : undefined}
      >
        <SiteHeader />
      </div>

      <main className={`main-content${replyOpen ? ' is-screen-blurred' : ''}`}>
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
            requestStatus={requestStatus}
            progressStage={progressStage}
            error={requestError}
            rateLimited={requestRateLimited}
            manualNotes={manualNotes}
            authConfigured={authConfigured}
            isSignedIn={Boolean(user)}
            onChangeRawText={updateRequest}
            onSelectText={setSelectedText}
            onToggleMaskAmounts={(checked) => {
              setMaskAmounts(checked);
              setSampleMode(false);
            }}
            onHideSelectedText={hideSelectedText}
            onHideAmbiguousValue={hideCustomValue}
            onToggleRevealToken={(token) => setRevealedTokens((current) => toggleSet(current, token))}
            onRemoveCustomValue={removeCustomValue}
            onAnalyze={analyzeRequest}
            onCancel={() => cancelRequest(true)}
            onChangeManualNotes={setManualNotes}
            onContinueManually={continueManually}
          />
        ) : !briefContentLoaded ? (
          <div className="loading-box" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Restoring brief…</span>
          </div>
        ) : detailsReady && activeView === 'todo' ? (
          <TodoPage
            title={todoTitle}
            description={projectDescription}
            deadline={confirmedDeadline}
            tasks={syncedTodoTasks}
            assumedItems={assumedSummaryItems}
            pendingCount={pendingQuestions.length}
            deadlineConfirmed={deadlineConfirmed}
            timelineQuestion={pendingQuestions.find((question) => question.fieldId === 'timeline')}
            timelineDraftAnswer={draftAnswers.timeline}
            onBackToAnalysis={() => setActiveView('review')}
            onViewDetails={() => setActiveView('details')}
            onSelectDeadline={(questionId, value) => updateDraftAnswer(questionId, value)}
            onConfirmDeadline={(question, value) => confirmQuestion(question, value)}
            onToggleTask={toggleTodoTask}
            onEditTask={editTodoTask}
            onAddTask={addTodoTask}
            onRemoveTask={removeTodoTask}
            onMoveTask={moveTodoTask}
            onUndoAssumption={undoAssumption}
          />
        ) : detailsReady ? (
          <DetailsPage
            rawText={rawText}
            visibleAuditItems={visibleAuditItems}
            auditItems={auditItems}
            tokenMap={tokenMap}
            readinessResult={ready}
            flags={flags}
            extractResponse={extractResponse}
            scopeChanges={scopeChanges}
            versions={versions}
            questions={questions}
            briefId={activeBriefId}
            mergedBannerMessage={mergedBannerMessage}
            onMarkAgreed={markVersionAgreed}
            onStartOver={startOver}
            onOpenReply={openReplyPopup}
            onViewTodo={() => setActiveView('todo')}
            onUndoAssumption={undoAssumption}
          />
        ) : (
          <ScreenTwo
            rawText={rawText}
            isSampleMode={isSampleMode}
            manualFallback={manualFallback}
            includeQuotesWhenCopying={includeQuotesWhenCopying}
            generatedBrief={generatedBrief}
            editedBrief={editedBrief}
            hasNewBriefInfo={hasNewBriefInfo}
            visibleAuditItems={visibleAuditItems}
            auditItems={auditItems}
            pendingQuestions={pendingQuestions}
            itemChanges={itemChanges}
            tokenMap={tokenMap}
            draftAnswers={draftAnswers}
            otherDrafts={otherDrafts}
            readinessResult={ready}
            flags={flags}
            extractResponse={extractResponse}
            scopeChanges={scopeChanges}
            briefCopied={briefCopied}
            questionsCopied={questionsCopied}
            copyError={copyError}
            replyButtonRef={replyButtonRef}
            authConfigured={authConfigured}
            isSignedIn={Boolean(user)}
            authBusy={authBusy}
            savingBrief={savingBrief}
            autosaveState={autosaveState}
            savedLabel={savedLabel}
            saveStatus={saveStatus}
            saveError={saveError}
            missingTokenMap={missingTokenMap}
            reopenedFromReply={reopenedFromReply}
            mergedBannerMessage={mergedBannerMessage}
            deadlineConfirmed={deadlineConfirmed}
            briefId={activeBriefId}
            allQuestions={questions}
            onStartOver={startOver}
            onToggleIncludeQuotesWhenCopying={setIncludeQuotesWhenCopying}
            onCopyBrief={copyBrief}
            onSaveEditedBrief={handleSaveEditedBrief}
            onResetEditedBrief={handleResetEditedBrief}
            onReplaceWithUpdatedBrief={handleResetEditedBrief}
            onKeepBriefEdits={handleKeepBriefEdits}
            onCopyQuestions={copyQuestions}
            onSelectDraftAnswer={updateDraftAnswer}
            onChangeOtherDraft={setOtherDraft}
            onConfirmQuestion={confirmQuestion}
            onUseAssumption={markAssumed}
            onUndoAssumption={undoAssumption}
            onOpenReply={openReplyPopup}
            onViewDetails={() => setActiveView('details')}
            onViewTodo={() => setActiveView('todo')}
            onSignInToSave={handleSignInToSave}
            onSaveBrief={() => {
              void handleSaveBrief();
            }}
            onRetrySave={() => {
              void handleSaveBrief();
            }}
            onMergeClientAnswers={handleMergeClientAnswers}
            onClientLinkFinished={handleClientLinkFinished}
          />
        )}
      </main>

      <ReplyDialog
        open={replyOpen}
        replyText={replyText}
        maxLength={MAX_LENGTH}
        replyMask={replyMask}
        revealedReplyTokens={revealedReplyTokens}
        replyCustomValues={replyCustomValues}
        selectedReplyText={selectedReplyText}
        loading={replyLoading}
        replyStatus={replyStatus}
        progressStage={progressStage}
        error={replyError}
        rateLimited={replyRateLimited}
        returnFocusTo={replyButtonRef}
        onChangeReplyText={(value) => {
          setReplyText(value);
          setReplyCustomValues((current) => current.filter((item) => value.includes(item)));
          setReplyStatus('idle');
          setReplyError('');
          setReplyRateLimited(false);
          setRevealedReplyTokens(new Set());
        }}
        onSelectReplyText={setSelectedReplyText}
        onHideSelectedReplyText={hideSelectedReplyText}
        onHideAmbiguousValue={hideReplyValue}
        onRemoveCustomReplyValue={removeCustomReplyValue}
        onToggleRevealReplyToken={(token) =>
          setRevealedReplyTokens((current) => toggleSet(current, token))
        }
        onSubmit={submitReply}
        onCancelAnalysis={cancelReplyAnalysis}
        onClose={() => closeReplyPopup()}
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
