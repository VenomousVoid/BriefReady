import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearUserTokenMaps,
  countUserTokenMaps,
  deleteBriefTokenMap,
  getTokenMapStorageKey,
  loadBriefTokenMap,
  saveBriefTokenMap,
} from './tokenMapStorage';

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

describe('tokenMapStorage', () => {
  it('stores token maps in localStorage under userId + briefId and deletes per brief or per user', () => {
    const localStorage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage });

    saveBriefTokenMap('user-1', 'brief-a', { '[[PERSON_1]]': 'Priya Sharma' });
    saveBriefTokenMap('user-1', 'brief-b', { '[[PHONE_1]]': '9876543210' });
    saveBriefTokenMap('user-2', 'brief-c', { '[[PERSON_1]]': 'Rohan' });

    expect(localStorage.getItem(getTokenMapStorageKey('user-1', 'brief-a'))).toBeTruthy();
    expect(loadBriefTokenMap('user-1', 'brief-a')).toEqual({ '[[PERSON_1]]': 'Priya Sharma' });
    expect(countUserTokenMaps('user-1')).toBe(2);
    expect(countUserTokenMaps('user-2')).toBe(1);

    deleteBriefTokenMap('user-1', 'brief-a');
    expect(loadBriefTokenMap('user-1', 'brief-a')).toBeNull();
    expect(countUserTokenMaps('user-1')).toBe(1);

    clearUserTokenMaps('user-1');
    expect(countUserTokenMaps('user-1')).toBe(0);
    expect(loadBriefTokenMap('user-2', 'brief-c')).toEqual({ '[[PERSON_1]]': 'Rohan' });
  });
});
