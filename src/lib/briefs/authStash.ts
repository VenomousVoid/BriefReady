import type { ItemChangeTag } from '../../features/app/clientMessage';
import type { TodoTask } from '../brief/buildPlan';
import type { ScopeDiffItem } from '../logic/scopeDiff';
import type { AuditItem, ExtractResponse, Question } from '../../types';
import { serializeTokenMap } from './tokenMapStorage';
import { validateBriefVersions } from './scopeHistory';
import type { BriefVersion } from '../../types/contracts';

export const PENDING_AUTH_STORAGE_KEY = 'briefready:pending-auth-state:v1';
const MAX_STASH_AGE_MS = 2 * 60 * 60 * 1000;

export interface PendingAuthState {
  version: 1;
  createdAt: number;
  returnPath: string;
  rawText: string;
  maskAmounts: boolean;
  customValues: string[];
  manualNotes: string;
  manualFallback: boolean;
  sampleMode: boolean;
  extractResponse: ExtractResponse | null;
  auditItems: AuditItem[];
  versions?: BriefVersion[];
  agreedItems: AuditItem[];
  questions: Question[];
  scopeChanges: ScopeDiffItem[];
  itemChanges: Record<string, ItemChangeTag>;
  submittedTokenMap: Record<string, string> | null;
  maskedReplies: string[];
  draftAnswers: Record<string, string>;
  otherDrafts: Record<string, string>;
  includeQuotesWhenCopying: boolean;
  activeBriefId: string | null;
  missingTokenMap: boolean;
  todoTasks?: TodoTask[] | null;
  dismissedTodoSourceIds?: string[];
  editedBrief?: string | null;
  editedBriefAckGenerated?: string | null;
}

function getSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function stashPendingAuthState(
  state: Omit<PendingAuthState, 'version' | 'createdAt'>,
): void {
  const storage = getSessionStorage();
  if (!storage) return;
  try {
    const payload: PendingAuthState = {
      ...state,
      submittedTokenMap: state.submittedTokenMap
        ? serializeTokenMap(state.submittedTokenMap)
        : null,
      version: 1,
      createdAt: Date.now(),
    };
    storage.setItem(PENDING_AUTH_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function peekPendingAuthState(): PendingAuthState | null {
  const storage = getSessionStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingAuthState>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > MAX_STASH_AGE_MS ||
      typeof parsed.rawText !== 'string'
    ) {
      return null;
    }
    return { ...parsed, versions: validateBriefVersions(parsed.versions) } as PendingAuthState;
  } catch {
    return null;
  }
}

export function clearPendingAuthState(): void {
  const storage = getSessionStorage();
  if (!storage) return;
  try {
    storage.removeItem(PENDING_AUTH_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function parseOAuthErrorFromUrl(search: string, hash: string): string | null {
  const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const searchParams = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const hashParams = new URLSearchParams(cleanHash);

  const error = searchParams.get('error') ?? hashParams.get('error');
  const description =
    searchParams.get('error_description') ?? hashParams.get('error_description');

  if (!error && !description) return null;
  if (error === 'access_denied') {
    return 'Google sign-in was cancelled. Your work is still here.';
  }
  return description
    ? `Google sign-in did not complete (${description}). Your work is still here.`
    : 'Google sign-in did not complete. Your work is still here.';
}

export function cleanOAuthErrorParamsFromLocation(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  let changed = false;

  for (const param of ['error', 'error_code', 'error_description']) {
    if (url.searchParams.has(param)) {
      url.searchParams.delete(param);
      changed = true;
    }
  }

  if (url.hash.includes('error=') || url.hash.includes('error_description=')) {
    url.hash = '';
    changed = true;
  }

  if (changed) {
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }
}
