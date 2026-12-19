import { createBriefVersion } from '../../lib/briefs/scopeHistory';
import type { AuditItem, ExtractResponse } from '../../types';
import type { BriefVersion } from '../../types/contracts';

const CLIENT_LINK_MERGE_PREFIX = 'briefready:client-link-merge:';

export function clientLinkVersionId(linkId: string): string {
  return `client-link:${linkId}`;
}

export function appendClientLinkVersion(
  versions: BriefVersion[],
  briefId: string,
  items: AuditItem[],
  extract: ExtractResponse,
  linkId: string,
): { versions: BriefVersion[]; version: BriefVersion; created: boolean } {
  const existing = versions.find((version) => version.id === clientLinkVersionId(linkId));
  if (existing) return { versions, version: existing, created: false };

  const history = versions.length
    ? versions
    : [createBriefVersion(briefId, items, extract, 1, 'initial')];
  const version = {
    ...createBriefVersion(
      history[0].briefId,
      items,
      extract,
      history.length + 1,
      'client_link',
      history[history.length - 1],
    ),
    id: clientLinkVersionId(linkId),
  };
  return { versions: [...history, version], version, created: true };
}

function mergeStorageKey(briefId: string): string {
  return `${CLIENT_LINK_MERGE_PREFIX}${briefId}`;
}

export function isClientLinkMergePending(briefId: string | null): boolean {
  if (!briefId || typeof window === 'undefined') return false;
  try {
    return Boolean(window.sessionStorage.getItem(mergeStorageKey(briefId)));
  } catch {
    return false;
  }
}

export function markClientLinkMergePending(briefId: string, linkId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(mergeStorageKey(briefId), linkId);
  } catch {
    // Session storage can be unavailable in restricted browser contexts.
  }
}

export function clearClientLinkMergePending(briefId: string | null, linkId?: string): void {
  if (!briefId || typeof window === 'undefined') return;
  try {
    const key = mergeStorageKey(briefId);
    if (!linkId || window.sessionStorage.getItem(key) === linkId) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Session storage can be unavailable in restricted browser contexts.
  }
}
