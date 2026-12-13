import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearPendingAuthState,
  parseOAuthErrorFromUrl,
  peekPendingAuthState,
  PENDING_AUTH_STORAGE_KEY,
  stashPendingAuthState,
} from './authStash';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('authStash', () => {
  it('stashes, restores, and clears pending state in sessionStorage', () => {
    const sessionStorage = createMemoryStorage();
    vi.stubGlobal('window', { sessionStorage });

    stashPendingAuthState({
      returnPath: '/',
      rawText: 'Need a cafe site for Rohan',
      maskAmounts: false,
      customValues: [],
      manualNotes: '',
      manualFallback: false,
      sampleMode: false,
      extractResponse: { projectType: 'website', items: [] },
      auditItems: [],
      agreedItems: [],
      questions: [],
      scopeChanges: [],
      itemChanges: {},
      submittedTokenMap: { '[[PERSON_1]]': 'Rohan' },
      maskedReplies: [],
      draftAnswers: { q1: 'Other: Ask Rohan' },
      otherDrafts: { q1: 'Ask Rohan' },
      includeQuotesWhenCopying: false,
      activeBriefId: null,
      missingTokenMap: false,
      editedBrief: 'Custom brief for Rohan',
      editedBriefAckGenerated: 'Generated brief',
    });

    expect(sessionStorage.getItem(PENDING_AUTH_STORAGE_KEY)).toBeTruthy();
    const restored = peekPendingAuthState();
    expect(restored?.rawText).toBe('Need a cafe site for Rohan');
    expect(restored?.submittedTokenMap).toEqual({ '[[PERSON_1]]': 'Rohan' });
    expect(restored?.editedBrief).toBe('Custom brief for Rohan');
    expect(restored?.editedBriefAckGenerated).toBe('Generated brief');

    clearPendingAuthState();
    expect(sessionStorage.getItem(PENDING_AUTH_STORAGE_KEY)).toBeNull();
    expect(peekPendingAuthState()).toBeNull();
  });

  it('parses Google OAuth cancellation and error callbacks cleanly', () => {
    expect(parseOAuthErrorFromUrl('?error=access_denied', '')).toContain('cancelled');
    expect(parseOAuthErrorFromUrl('', '#error=server_error&error_description=Temporary+failure')).toContain(
      'Temporary failure',
    );
    expect(parseOAuthErrorFromUrl('?code=abc123', '')).toBeNull();
  });
});
