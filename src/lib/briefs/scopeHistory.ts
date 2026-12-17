import { BriefVersionSchema, type BriefVersion, type VersionItem } from '../../types/contracts';
import type { AuditItem } from '../../types';
import type { ExtractResponse } from '../../types';

const ACTIVE_GUEST_VERSION_KEY = 'briefready:scope-history:active:v1';
const GUEST_VERSION_PREFIX = 'briefready:scope-history:v1:';

export interface VersionChange {
  kind: 'new' | 'answered' | 'changed' | 'covered';
  item: VersionItem;
  previousText?: string;
}

export function createBriefVersion(
  briefId: string,
  items: AuditItem[],
  extract: ExtractResponse | null,
  versionNumber: number,
  trigger: BriefVersion['trigger'],
  previous?: BriefVersion,
): BriefVersion {
  const extracted = extract?.items ?? [];
  const version: BriefVersion = {
    id: `${briefId}:v${versionNumber}`,
    briefId,
    versionNumber,
    createdAt: new Date().toISOString(),
    trigger,
    agreed: false,
    items: items.map((item) => {
      const source = extracted.find((candidate) => candidate.field === item.field || candidate.id === item.id);
      const category = source?.category ?? (item.field === 'timeline' || item.field === 'deadline' ? 'date' : item.field.includes('responsib') ? 'responsibility' : 'constraint');
      return {
        id: item.field === 'other' || item.field.startsWith('manual-note-') ? `item:${item.id}` : `field:${item.field}`,
        category,
        label: item.label,
        text: item.value ?? '',
        quote: item.quote ?? source?.quote ?? '',
        origin: item.source === 'client_reply' ? 'reply' : trigger,
      };
    }),
    ...(previous?.agreedAt && previous.agreed ? { agreedAt: previous.agreedAt } : {}),
  };
  return BriefVersionSchema.parse(version);
}

export function validateBriefVersions(value: unknown): BriefVersion[] {
  if (!Array.isArray(value)) return [];
  const parsed: BriefVersion[] = [];
  for (const item of value) {
    const result = BriefVersionSchema.safeParse(item);
    if (!result.success) return [];
    parsed.push(result.data);
  }
  if (parsed.some((version, index) =>
    index > 0 && (version.briefId !== parsed[0].briefId || version.versionNumber !== index + 1),
  )) return [];
  return parsed;
}

export function loadGuestBriefVersions(): BriefVersion[] {
  if (typeof window === 'undefined') return [];
  try {
    const briefId = window.localStorage.getItem(ACTIVE_GUEST_VERSION_KEY);
    if (!briefId) return [];
    const value = window.localStorage.getItem(`${GUEST_VERSION_PREFIX}${briefId}`);
    if (!value) return [];
    return validateBriefVersions(JSON.parse(value));
  } catch {
    return [];
  }
}

export function saveGuestBriefVersions(versions: BriefVersion[]): void {
  if (typeof window === 'undefined' || versions.length === 0) return;
  const validated = validateBriefVersions(versions);
  if (validated.length !== versions.length) return;
  try {
    window.localStorage.setItem(`${GUEST_VERSION_PREFIX}${validated[0].briefId}`, JSON.stringify(validated));
    window.localStorage.setItem(ACTIVE_GUEST_VERSION_KEY, validated[0].briefId);
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
}

export function clearActiveGuestBriefVersions(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACTIVE_GUEST_VERSION_KEY);
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
}

export function compareBriefVersions(
  previous: BriefVersion | undefined,
  current: BriefVersion,
): VersionChange[] {
  const previousById = new Map((previous?.items ?? []).map((item) => [item.id, item]));
  return current.items.map((item) => {
    const old = previousById.get(item.id);
    if (!old) return { kind: 'new', item };
    if ((old.label === 'Missing' || old.label === 'Unclear') && item.label === 'Confirmed') {
      return { kind: 'answered', item, previousText: old.text };
    }
    if (old.text !== item.text || old.label !== item.label) {
      return { kind: 'changed', item, previousText: old.text };
    }
    return { kind: 'covered', item, previousText: old.text };
  });
}

export function deriveVersionActivity(
  previous: BriefVersion | undefined,
  current: VersionItem,
): 'New' | 'Answered' | 'Updated' | null {
  const old = previous?.items.find((item) => item.id === current.id);
  if (!old) return previous ? 'New' : null;
  if (
    (old.label === 'Missing' || old.label === 'Unclear') &&
    current.label === 'Confirmed' &&
    (current.origin === 'reply' || current.origin === 'client_link')
  ) return 'Answered';
  if (old.text !== current.text || old.label !== current.label) return 'Updated';
  return null;
}

export function versionItemToAuditItem(item: VersionItem): AuditItem {
  const field = item.id.startsWith('field:') ? item.id.slice('field:'.length) : 'other';
  const id = item.id.startsWith('item:') ? item.id.slice('item:'.length) : item.id;
  return {
    id,
    field,
    title: field === 'other' ? 'Additional scope' : field.replace(/[-_]/g, ' '),
    label: item.label,
    ...(item.text ? { value: item.text } : {}),
    ...(item.quote ? { quote: item.quote } : {}),
    source: item.origin === 'initial' ? 'request' : 'client_reply',
  };
}

