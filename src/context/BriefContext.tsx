import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type { ItemChangeTag } from '../features/app/clientMessage';
import { restore } from '../features/dhruv/privacyAdapter';
import {
  clearPendingAuthState,
  peekPendingAuthState,
  type PendingAuthState,
} from '../lib/briefs/authStash';
import {
  extractTokensFromValue,
  findMissingTokens,
  type SavedBriefRecord,
} from '../lib/briefs/briefPayload';
import { serializeTokenMap } from '../lib/briefs/tokenMapStorage';
import { hasConfirmedDeadline, type TodoTask } from '../lib/brief/buildPlan';
import { clearClientLinkMergePending } from '../features/app/clientLinkMerge';
import { buildQuestions } from '../lib/logic/questions';
import type { ScopeDiffItem } from '../lib/logic/scopeDiff';
import type { BriefVersion } from '../types/contracts';
import { clearActiveGuestBriefVersions, loadGuestBriefVersions, saveGuestBriefVersions, validateBriefVersions, versionItemToAuditItem } from '../lib/briefs/scopeHistory';
import type {
  AuditItem,
  ExtractResponse,
  MaskResult,
  Question,
} from '../types';
import { useAuth } from './AuthContext';

interface BriefContextValue {
  rawText: string;
  setRawText: (text: string) => void;
  setRawTextValue: Dispatch<SetStateAction<string>>;
  maskResult: MaskResult | null;
  setMaskResult: Dispatch<SetStateAction<MaskResult | null>>;
  extractResponse: ExtractResponse | null;
  setExtractResponse: Dispatch<SetStateAction<ExtractResponse | null>>;
  auditItems: AuditItem[];
  setAuditItems: Dispatch<SetStateAction<AuditItem[]>>;
  versions: BriefVersion[];
  setVersions: Dispatch<SetStateAction<BriefVersion[]>>;
  questions: Question[];
  setQuestions: Dispatch<SetStateAction<Question[]>>;
  maskAmounts: boolean;
  setMaskAmounts: Dispatch<SetStateAction<boolean>>;
  customValues: string[];
  setCustomValues: Dispatch<SetStateAction<string[]>>;
  manualNotes: string;
  setManualNotes: Dispatch<SetStateAction<string>>;
  manualFallback: boolean;
  setManualFallback: Dispatch<SetStateAction<boolean>>;
  sampleMode: boolean;
  setSampleMode: Dispatch<SetStateAction<boolean>>;
  agreedItems: AuditItem[];
  setAgreedItems: Dispatch<SetStateAction<AuditItem[]>>;
  scopeChanges: ScopeDiffItem[];
  setScopeChanges: Dispatch<SetStateAction<ScopeDiffItem[]>>;
  itemChanges: Record<string, ItemChangeTag>;
  setItemChanges: Dispatch<SetStateAction<Record<string, ItemChangeTag>>>;
  submittedTokenMap: Record<string, string> | null;
  setSubmittedTokenMap: Dispatch<SetStateAction<Record<string, string> | null>>;
  maskedReplies: string[];
  setMaskedReplies: Dispatch<SetStateAction<string[]>>;
  draftAnswers: Record<string, string>;
  setDraftAnswers: Dispatch<SetStateAction<Record<string, string>>>;
  otherDrafts: Record<string, string>;
  setOtherDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  includeQuotesWhenCopying: boolean;
  setIncludeQuotesWhenCopying: Dispatch<SetStateAction<boolean>>;
  activeBriefId: string | null;
  setActiveBriefId: Dispatch<SetStateAction<string | null>>;
  briefContentLoaded: boolean;
  setBriefContentLoaded: Dispatch<SetStateAction<boolean>>;
  loadedFromCloud: boolean;
  setLoadedFromCloud: Dispatch<SetStateAction<boolean>>;
  missingTokenMap: boolean;
  setMissingTokenMap: Dispatch<SetStateAction<boolean>>;
  existingTokensFloor: string[];
  setExistingTokensFloor: Dispatch<SetStateAction<string[]>>;
  todoTasks: TodoTask[] | null;
  setTodoTasks: Dispatch<SetStateAction<TodoTask[] | null>>;
  dismissedTodoSourceIds: string[];
  setDismissedTodoSourceIds: Dispatch<SetStateAction<string[]>>;
  editedBrief: string | null;
  setEditedBrief: Dispatch<SetStateAction<string | null>>;
  editedBriefAckGenerated: string | null;
  setEditedBriefAckGenerated: Dispatch<SetStateAction<string | null>>;
  requestedView: 'review' | 'details' | 'todo' | null;
  clearRequestedView: () => void;
  restoredFromAuthStash: boolean;
  clearRestoredFromAuthStash: () => void;
  resetWorkspace: () => void;
  requestStartOver: () => void;
  registerStartOverHandler: (handler: () => void) => () => void;
  loadSavedBrief: (
    brief: SavedBriefRecord,
    localTokenMap: Record<string, string> | null,
    targetView?: 'review' | 'details' | 'todo',
  ) => void;
  buildAuthStashSnapshot: (returnPath: string) => Omit<PendingAuthState, 'version' | 'createdAt'>;
}

const BriefContext = createContext<BriefContextValue | null>(null);

function restoreStringRecord(
  record: Record<string, string>,
  tokenMap: Record<string, string>,
): Record<string, string> {
  const restored: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    restored[key] = restore(value, tokenMap);
  }
  return restored;
}

export function BriefProvider({ children }: { children: ReactNode }) {
  const { user, removedValuesVersion } = useAuth();
  const [initialStash] = useState<PendingAuthState | null>(() => peekPendingAuthState());

  const [rawText, setRawTextState] = useState(() => initialStash?.rawText ?? '');
  const [maskResult, setMaskResult] = useState<MaskResult | null>(null);
  const [extractResponse, setExtractResponse] = useState<ExtractResponse | null>(
    () => initialStash?.extractResponse ?? null,
  );
  const [auditItems, setAuditItems] = useState<AuditItem[]>(
    () => initialStash?.auditItems ?? [],
  );
  const [versions, setVersions] = useState<BriefVersion[]>(() => {
    const stashed = validateBriefVersions(initialStash?.versions);
    return stashed.length ? stashed : loadGuestBriefVersions();
  });
  const [questions, setQuestions] = useState<Question[]>(
    () => initialStash?.questions ?? [],
  );

  const [maskAmounts, setMaskAmounts] = useState(() => initialStash?.maskAmounts ?? false);
  const [customValues, setCustomValues] = useState<string[]>(
    () => initialStash?.customValues ?? [],
  );
  const [manualNotes, setManualNotes] = useState(() => initialStash?.manualNotes ?? '');
  const [manualFallback, setManualFallback] = useState(
    () => initialStash?.manualFallback ?? false,
  );
  const [sampleMode, setSampleMode] = useState(() => initialStash?.sampleMode ?? false);
  const [agreedItems, setAgreedItems] = useState<AuditItem[]>(
    () => initialStash?.agreedItems ?? [],
  );
  const [scopeChanges, setScopeChanges] = useState<ScopeDiffItem[]>(
    () => initialStash?.scopeChanges ?? [],
  );
  const [itemChanges, setItemChanges] = useState<Record<string, ItemChangeTag>>(
    () => initialStash?.itemChanges ?? {},
  );
  const [submittedTokenMap, setSubmittedTokenMap] = useState<Record<string, string> | null>(
    () => initialStash?.submittedTokenMap ?? null,
  );
  const [maskedReplies, setMaskedReplies] = useState<string[]>(
    () => initialStash?.maskedReplies ?? [],
  );
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>(
    () => initialStash?.draftAnswers ?? {},
  );
  const [otherDrafts, setOtherDrafts] = useState<Record<string, string>>(
    () => initialStash?.otherDrafts ?? {},
  );
  const [includeQuotesWhenCopying, setIncludeQuotesWhenCopying] = useState(
    () => initialStash?.includeQuotesWhenCopying ?? false,
  );
  const [activeBriefId, setActiveBriefId] = useState<string | null>(
    () => initialStash?.activeBriefId ?? null,
  );
  const [briefContentLoaded, setBriefContentLoaded] = useState(
    () => Boolean(
      initialStash?.extractResponse &&
      Array.isArray(initialStash.questions) &&
      Array.isArray(initialStash.versions),
    ),
  );
  const [loadedFromCloud, setLoadedFromCloud] = useState(() => Boolean(initialStash?.activeBriefId));
  const [missingTokenMap, setMissingTokenMap] = useState(
    () => initialStash?.missingTokenMap ?? false,
  );
  const [existingTokensFloor, setExistingTokensFloor] = useState<string[]>(() =>
    initialStash
      ? extractTokensFromValue([
          initialStash.rawText,
          initialStash.maskedReplies,
          initialStash.extractResponse,
          initialStash.auditItems,
          initialStash.questions,
          initialStash.agreedItems,
          initialStash.scopeChanges,
          initialStash.draftAnswers,
          initialStash.otherDrafts,
          initialStash.manualNotes,
          initialStash.todoTasks,
        ])
      : [],
  );
  const [restoredFromAuthStash, setRestoredFromAuthStash] = useState(() => Boolean(initialStash));
  const [todoTasks, setTodoTasks] = useState<TodoTask[] | null>(
    () => (Array.isArray(initialStash?.todoTasks) ? initialStash.todoTasks : null),
  );
  const [dismissedTodoSourceIds, setDismissedTodoSourceIds] = useState<string[]>(
    () => (Array.isArray(initialStash?.dismissedTodoSourceIds) ? initialStash.dismissedTodoSourceIds : []),
  );
  const [editedBrief, setEditedBrief] = useState<string | null>(
    () => (typeof initialStash?.editedBrief === 'string' ? initialStash.editedBrief : null),
  );
  const [editedBriefAckGenerated, setEditedBriefAckGenerated] = useState<string | null>(
    () => (typeof initialStash?.editedBriefAckGenerated === 'string' ? initialStash.editedBriefAckGenerated : null),
  );
  const [requestedView, setRequestedView] = useState<'review' | 'details' | 'todo' | null>(null);
  const startOverHandlerRef = useRef<(() => void) | null>(null);

  // Clear the sessionStorage stash once restored on mount so it never lingers.
  useEffect(() => {
    clearPendingAuthState();
  }, []);

  useEffect(() => {
    if (!user && versions.length) saveGuestBriefVersions(versions);
  }, [user, versions]);

  useEffect(() => {
    if (user || loadedFromCloud || extractResponse || auditItems.length || !versions.length) return;
    const latest = versions[versions.length - 1];
    const restoredItems = latest.items.map(versionItemToAuditItem);
    setAuditItems(restoredItems);
    setExtractResponse({
      projectType: 'generic',
      items: latest.items.map((item) => ({
        id: item.id,
        category: item.category,
        field: item.id.startsWith('field:') ? item.id.slice(6) : 'other',
        text: item.text,
        quote: item.quote ?? '',
        unclear: item.label === 'Unclear' || item.label === 'Missing',
      })),
    });
    setQuestions(buildQuestions(restoredItems));
    setBriefContentLoaded(true);
  }, [user, loadedFromCloud, extractResponse, auditItems.length, versions]);

  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    const nextUserId = user?.id ?? null;
    prevUserIdRef.current = nextUserId;
    if (prevUserId && !nextUserId) {
      setActiveBriefId(null);
      setLoadedFromCloud(false);
    }
  }, [user]);

  const resetWorkspace = useCallback(() => {
    clearClientLinkMergePending(activeBriefId);
    setRawTextState('');
    setMaskResult(null);
    setExtractResponse(null);
    setAuditItems([]);
    setVersions([]);
    clearActiveGuestBriefVersions();
    setQuestions([]);
    setBriefContentLoaded(false);
    setMaskAmounts(false);
    setCustomValues([]);
    setManualNotes('');
    setManualFallback(false);
    setSampleMode(false);
    setAgreedItems([]);
    setScopeChanges([]);
    setItemChanges({});
    setSubmittedTokenMap(null);
    setMaskedReplies([]);
    setDraftAnswers({});
    setOtherDrafts({});
    setIncludeQuotesWhenCopying(false);
    setActiveBriefId(null);
    setLoadedFromCloud(false);
    setMissingTokenMap(false);
    setExistingTokensFloor([]);
    setTodoTasks(null);
    setDismissedTodoSourceIds([]);
    setEditedBrief(null);
    setEditedBriefAckGenerated(null);
    setRequestedView(null);
    setRestoredFromAuthStash(false);
  }, [activeBriefId]);

  const registerStartOverHandler = useCallback((handler: () => void) => {
    startOverHandlerRef.current = handler;
    return () => {
      if (startOverHandlerRef.current === handler) {
        startOverHandlerRef.current = null;
      }
    };
  }, []);

  const requestStartOver = useCallback(() => {
    if (startOverHandlerRef.current) {
      startOverHandlerRef.current();
    } else {
      resetWorkspace();
    }
  }, [resetWorkspace]);

  const prevRemovedVersionRef = useRef(removedValuesVersion);
  useEffect(() => {
    if (removedValuesVersion === prevRemovedVersionRef.current) return;
    prevRemovedVersionRef.current = removedValuesVersion;
    if (activeBriefId !== null || loadedFromCloud) {
      resetWorkspace();
    }
  }, [removedValuesVersion, activeBriefId, loadedFromCloud, resetWorkspace]);

  const setRawText = useCallback((text: string) => {
    setRawTextState(text);
    setMaskResult(null);
    setExtractResponse(null);
    setAuditItems([]);
    setQuestions([]);
    setBriefContentLoaded(false);
    setTodoTasks(null);
    setDismissedTodoSourceIds([]);
    setEditedBrief(null);
    setEditedBriefAckGenerated(null);
    setRequestedView(null);
  }, []);

  const clearRestoredFromAuthStash = useCallback(() => {
    setRestoredFromAuthStash(false);
  }, []);

  const clearRequestedView = useCallback(() => {
    setRequestedView(null);
  }, []);

  const loadSavedBrief = useCallback(
    (
      brief: SavedBriefRecord,
      localTokenMap: Record<string, string> | null,
      targetView: 'review' | 'details' | 'todo' = 'review',
    ) => {
      const tokenMap = localTokenMap ? serializeTokenMap(localTokenMap) : {};
      const missingTokens = findMissingTokens(brief, tokenMap);
      const allTokens = extractTokensFromValue(brief);
      const customFromMap = Object.entries(tokenMap)
        .filter(([token]) => token.startsWith('[[CUSTOM_'))
        .map(([, value]) => value);

      const loadedAuditItems = brief.audit_items ?? [];
      let loadedQuestions = brief.questions ?? [];
      if (
        !hasConfirmedDeadline(loadedAuditItems) &&
        !loadedQuestions.some((q) => q.fieldId === 'timeline')
      ) {
        const timelineQuestion = buildQuestions(loadedAuditItems).find(
          (q) => q.fieldId === 'timeline',
        );
        if (timelineQuestion) {
          loadedQuestions = [timelineQuestion, ...loadedQuestions];
        }
      }

      const loadedTodoTasks: TodoTask[] | null = Array.isArray(brief.todo_tasks)
        ? brief.todo_tasks.map((task) => ({
            id: task.id,
            ...(task.sourceItemId ? { sourceItemId: task.sourceItemId } : {}),
            text: restore(task.text, tokenMap),
            done: Boolean(task.done),
          }))
        : null;

      setRawTextState(restore(brief.masked_request, tokenMap));
      setMaskResult(null);
      setExtractResponse(brief.extract_response);
      setAuditItems(loadedAuditItems);
      setVersions(validateBriefVersions(brief.versions));
      setQuestions(loadedQuestions);
      setBriefContentLoaded(true);
      setAgreedItems(brief.agreed_items);
      setScopeChanges(brief.scope_changes);
      setItemChanges(brief.item_changes);
      setSubmittedTokenMap(tokenMap);
      setMaskedReplies(brief.masked_replies);
      setDraftAnswers(restoreStringRecord(brief.draft_answers, tokenMap));
      setOtherDrafts(restoreStringRecord(brief.other_drafts, tokenMap));
      setManualNotes(restore(brief.manual_notes, tokenMap));
      setManualFallback(brief.manual_fallback);
      setMaskAmounts(brief.mask_amounts);
      setCustomValues(customFromMap);
      setSampleMode(false);
      setIncludeQuotesWhenCopying(false);
      setActiveBriefId(brief.id);
      setLoadedFromCloud(true);
      setMissingTokenMap(missingTokens.length > 0);
      setExistingTokensFloor(allTokens);
      setTodoTasks(loadedTodoTasks);
      setDismissedTodoSourceIds(
        Array.isArray(brief.dismissed_todo_source_ids) ? brief.dismissed_todo_source_ids : [],
      );
      setEditedBrief(null);
      setEditedBriefAckGenerated(null);
      setRequestedView(targetView);
      setRestoredFromAuthStash(false);
    },
    [],
  );

  const buildAuthStashSnapshot = useCallback(
    (returnPath: string): Omit<PendingAuthState, 'version' | 'createdAt'> => ({
      returnPath,
      rawText,
      maskAmounts,
      customValues,
      manualNotes,
      manualFallback,
      sampleMode,
      extractResponse,
      auditItems,
      versions,
      agreedItems,
      questions,
      scopeChanges,
      itemChanges,
      submittedTokenMap,
      maskedReplies,
      draftAnswers,
      otherDrafts,
      includeQuotesWhenCopying,
      activeBriefId,
      missingTokenMap,
      todoTasks,
      dismissedTodoSourceIds,
      editedBrief,
      editedBriefAckGenerated,
    }),
    [
      rawText,
      maskAmounts,
      customValues,
      manualNotes,
      manualFallback,
      sampleMode,
      extractResponse,
      auditItems,
      versions,
      agreedItems,
      questions,
      scopeChanges,
      itemChanges,
      submittedTokenMap,
      maskedReplies,
      draftAnswers,
      otherDrafts,
      includeQuotesWhenCopying,
      activeBriefId,
      missingTokenMap,
      todoTasks,
      dismissedTodoSourceIds,
      editedBrief,
      editedBriefAckGenerated,
    ],
  );

  const value = useMemo(
    () => ({
      rawText,
      setRawText,
      setRawTextValue: setRawTextState,
      maskResult,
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
      requestStartOver,
      registerStartOverHandler,
      loadSavedBrief,
      buildAuthStashSnapshot,
    }),
    [
      rawText,
      setRawText,
      maskResult,
      extractResponse,
      auditItems,
      versions,
      questions,
      maskAmounts,
      customValues,
      manualNotes,
      manualFallback,
      sampleMode,
      agreedItems,
      scopeChanges,
      itemChanges,
      submittedTokenMap,
      maskedReplies,
      draftAnswers,
      otherDrafts,
      includeQuotesWhenCopying,
      activeBriefId,
      briefContentLoaded,
      loadedFromCloud,
      missingTokenMap,
      existingTokensFloor,
      todoTasks,
      dismissedTodoSourceIds,
      editedBrief,
      editedBriefAckGenerated,
      requestedView,
      clearRequestedView,
      restoredFromAuthStash,
      clearRestoredFromAuthStash,
      resetWorkspace,
      requestStartOver,
      registerStartOverHandler,
      loadSavedBrief,
      buildAuthStashSnapshot,
    ],
  );

  return <BriefContext.Provider value={value}>{children}</BriefContext.Provider>;
}

export function useBrief() {
  const context = useContext(BriefContext);
  if (!context) {
    throw new Error('useBrief must be used within BriefProvider');
  }
  return context;
}
