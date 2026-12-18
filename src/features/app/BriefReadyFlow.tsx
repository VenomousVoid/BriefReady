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
import { DetailsPage } from './DetailsPage';
import { ReplyDialog } from './ReplyDialog';
import { ScreenOne } from './ScreenOne';
import { ScreenTwo } from './ScreenTwo';
import { SiteHeader } from './SiteHeader';
import { TodoPage } from './TodoPage';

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
    buildAuthStashSnapshot,
  } = useBrief();
  const { isConfigured: authConfigured, user, authBusy, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [revealedTokens, setRevealedTokens] = useState<Set<string>>(() => new Set());
  const [selectedText, setSelectedText] = useState('');
  const [activeView, setActiveView] = useState<'review' | 'details' | 'todo'>('review');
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
  const [sessionToken, setSessionToken] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !user) {
      setSessionToken(null);
      return;
    }
    
    void (async () => {
      const { data } = await supabase.auth.getSession();
      setSessionToken(data?.session?.access_token ?? null);
    })();
  }, [user]);

  const [briefCopied, setBriefCopied] = useState(false);
  const [questionsCopied, setQuestionsCopied] = useState(false);
  const [copyError, setCopyError] = useState('');

  const [savingBrief, setSavingBrief] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [saveError, setSaveError] = useState('');

  const replyButtonRef = useRef<HTMLButtonElement>(null);
  const requestAbortRef = useRef<AbortController | null>(null);
  const requestRunIdRef = useRef(0);
  const replyAbortRef = useRef<AbortController | null>(null);
  const replyRunIdRef = useRef(0);
  const briefCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const questionsCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    if (!requestedView || !hasAnalysis) return;
    if (requestedView === 'details' && pendingQuestions.length > 0) {
      setActiveView('review');
    } else {
      setActiveView(requestedView);
    }
    clearRequestedView();
  }, [requestedView, hasAnalysis, pendingQuestions.length, clearRequestedView]);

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
    if (!rawText.trim()) {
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
    setManualFallback(false);
    setItemChanges({});
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setSaveStatus('');
    setSaveError('');
    setActiveView('review');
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
    if (!user || !extractResponse || !submittedTokenMap) return;

    try {
      const questionMap = new Map(questions.map((q) => [q.id, q]));
      const answerMap = new Map(clientAnswers.map((a) => [a.questionId, a]));

      let replyText = '';
      for (const shareQ of storedQuestions) {
        const answer = answerMap.get(shareQ.id);
        if (!answer) continue;

        const originalQ = questionMap.get(shareQ.id);
        if (!originalQ) continue;

        if (answer.notSure) {
          replyText += `${originalQ.fieldId}: not sure\n`;
        } else if (answer.otherText) {
          replyText += `${originalQ.fieldId}: ${answer.otherText}\n`;
        } else if (answer.optionId) {
          const option = shareQ.options.find((opt) => opt.id === answer.optionId);
          if (option) {
            replyText += `${originalQ.fieldId}: ${option.label}\n`;
          }
        }
      }

      const parsed = parseReply(replyText, questions, auditItems);
      setAuditItems(parsed.updatedItems);
      setVersions((current) => {
        const history = current.length
          ? current
          : [createBriefVersion(crypto.randomUUID(), auditItems, extractResponse, 1, 'initial')];
        return [
          ...history,
          createBriefVersion(
            history[0].briefId,
            parsed.updatedItems,
            extractResponse,
            history.length + 1,
            'client_link',
            history[history.length - 1],
          ),
        ];
      });
      setQuestions((current) =>
        current.map((question) =>
          parsed.answeredQuestions.some((answered) => answered.id === question.id)
            ? { ...question, answer: parsed.answeredQuestions.find((a) => a.id === question.id)?.answer }
            : question,
        ),
      );

      if (activeBriefId && user) {
        const { payload, tokenMap: nextTokenMap } = buildBriefSavePayload({
          rawText,
          maskedReplies,
          extractResponse,
          auditItems: parsed.updatedItems,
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
          tokenMap: submittedTokenMap,
          todoTasks,
          dismissedTodoSourceIds,
        });

        await saveUserBrief(user.id, payload, nextTokenMap, activeBriefId);
        setSubmittedTokenMap(nextTokenMap);
      }

      if (supabase) {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData?.session?.access_token;
        
        if (token) {
          const response = await fetch('/api/client-link', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ action: 'markMerged', linkId }),
          });

          if (!response.ok) {
            console.error('Could not mark link as merged');
          }
        }
      }
    } catch (error) {
      console.error('Merge client answers failed:', error);
      throw error;
    }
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
        setSubmittedTokenMap(approved.tokenMap);
        setMaskedReplies((current) => [...current, approved.maskedText]);
        setMissingTokenMap(nextMissing.length > 0);
        setItemChanges(computeItemChanges(auditItems, parsed.updatedItems));
        setAuditItems(parsed.updatedItems);
        setVersions((current) => {
          const history = current.length ? current : [createBriefVersion(crypto.randomUUID(), auditItems, extractResponse, 1, 'initial')];
          return [...history, createBriefVersion(history[0].briefId, parsed.updatedItems, extractResponse, history.length + 1, 'reply', history[history.length - 1])];
        });
        setQuestions((current) => current.map((question) =>
          parsed.answeredQuestions.find((answer) => answer.id === question.id) ?? question
        ));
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
      setSubmittedTokenMap(approved.tokenMap);
      setMaskedReplies((current) => [...current, approved.maskedText]);
      setMissingTokenMap(nextMissing.length > 0);
      setItemChanges(changes);
      setAuditItems(merged.updatedItems);
      setVersions((current) => {
        const history = current.length ? current : [createBriefVersion(crypto.randomUUID(), auditItems, extractResponse, 1, 'initial')];
        return [...history, createBriefVersion(history[0].briefId, merged.updatedItems, result.extractResponse, history.length + 1, 'reply', history[history.length - 1])];
      });
      setQuestions((current) => current.map((question) =>
        answeredById.get(question.id) ?? question
      ));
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
      briefCopyTimerRef.current = setTimeout(() => {
        setBriefCopied(false);
        briefCopyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopyError('Could not access the clipboard in this browser.');
      setBriefCopied(false);
    }
  }

  async function copyQuestions() {
    const message = buildClientMessage(pendingQuestions, tokenMap);
    try {
      await navigator.clipboard.writeText(message);
      if (questionsCopyTimerRef.current) clearTimeout(questionsCopyTimerRef.current);
      setQuestionsCopied(true);
      setCopyError('');
      questionsCopyTimerRef.current = setTimeout(() => {
        setQuestionsCopied(false);
        questionsCopyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopyError('Could not access the clipboard in this browser.');
      setQuestionsCopied(false);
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
    setBriefCopied(false);
    setQuestionsCopied(false);
    setCopyError('');
    setSaveStatus('');
    setSaveError('');
    setActiveView('review');
    setDismissedTodoSourceIds([]);
    if (sampleData) {
      navigate('/');
    }
  }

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
        ) : activeView === 'details' && pendingQuestions.length === 0 ? (
          <DetailsPage
            rawText={rawText}
            visibleAuditItems={visibleAuditItems}
            tokenMap={tokenMap}
            readinessResult={ready}
            flags={flags}
            extractResponse={extractResponse}
            scopeChanges={scopeChanges}
            versions={versions}
            questions={questions}
            briefId={activeBriefId}
            userId={user?.id ?? null}
            sessionToken={sessionToken}
            onMarkAgreed={markVersionAgreed}
            onBackToAnalysis={() => setActiveView('review')}
            onViewTodo={() => setActiveView('todo')}
            onUndoAssumption={undoAssumption}
            onMergeClientAnswers={handleMergeClientAnswers}
          />
        ) : activeView === 'todo' ? (
          <TodoPage
            title={todoTitle}
            description={projectDescription}
            deadline={confirmedDeadline}
            tasks={syncedTodoTasks}
            assumedItems={assumedSummaryItems}
            pendingCount={pendingQuestions.length}
            deadlineConfirmed={deadlineConfirmed}
            onBackToAnalysis={() => setActiveView('review')}
            onToggleTask={toggleTodoTask}
            onEditTask={editTodoTask}
            onAddTask={addTodoTask}
            onRemoveTask={removeTodoTask}
            onMoveTask={moveTodoTask}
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
            saveStatus={saveStatus}
            saveError={saveError}
            missingTokenMap={missingTokenMap}
            deadlineConfirmed={deadlineConfirmed}
            briefId={activeBriefId}
            userId={user?.id ?? null}
            sessionToken={sessionToken}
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
            onMergeClientAnswers={handleMergeClientAnswers}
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
