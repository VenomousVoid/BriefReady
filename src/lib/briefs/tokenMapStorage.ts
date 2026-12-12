const TOKEN_MAP_PREFIX = 'briefready:tokenMap:';

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getTokenMapStorageKey(userId: string, briefId: string): string {
  return `${TOKEN_MAP_PREFIX}${userId}:${briefId}`;
}

export function serializeTokenMap(tokenMap: Record<string, string>): Record<string, string> {
  const plain: Record<string, string> = {};
  for (const [token, value] of Object.entries(tokenMap)) {
    if (typeof value === 'string' && value.length > 0) {
      plain[token] = value;
    }
  }
  return plain;
}

export function loadBriefTokenMap(userId: string, briefId: string): Record<string, string> | null {
  const storage = getStorage();
  if (!storage || !userId || !briefId) return null;
  try {
    const raw = storage.getItem(getTokenMapStorageKey(userId, briefId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return serializeTokenMap(parsed as Record<string, string>);
  } catch {
    return null;
  }
}

export function saveBriefTokenMap(
  userId: string,
  briefId: string,
  tokenMap: Record<string, string>,
): void {
  const storage = getStorage();
  if (!storage || !userId || !briefId) return;
  try {
    storage.setItem(
      getTokenMapStorageKey(userId, briefId),
      JSON.stringify(serializeTokenMap(tokenMap)),
    );
  } catch {
    // Ignore storage quota or privacy-mode errors cleanly.
  }
}

export function deleteBriefTokenMap(userId: string, briefId: string): void {
  const storage = getStorage();
  if (!storage || !userId || !briefId) return;
  try {
    storage.removeItem(getTokenMapStorageKey(userId, briefId));
  } catch {
    // Ignore storage errors cleanly.
  }
}

export function getUserTokenMapKeys(userId: string): string[] {
  const storage = getStorage();
  if (!storage || !userId) return [];
  const prefix = `${TOKEN_MAP_PREFIX}${userId}:`;
  const keys: string[] = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key && key.startsWith(prefix)) {
        keys.push(key);
      }
    }
  } catch {
    return [];
  }
  return keys;
}

export function countUserTokenMaps(userId: string): number {
  return getUserTokenMapKeys(userId).length;
}

export function clearUserTokenMaps(userId: string): void {
  const storage = getStorage();
  if (!storage || !userId) return;
  const keys = getUserTokenMapKeys(userId);
  try {
    for (const key of keys) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage errors cleanly.
  }
}
