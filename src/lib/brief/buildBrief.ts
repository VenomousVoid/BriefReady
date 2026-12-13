import type { AuditItem } from '../../types';
import { normalizeQuote } from '../logic/normalize';

export interface BuildBriefOptions {
  includeQuotes?: boolean;
}

function isSameText(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return normalizeQuote(a) === normalizeQuote(b);
}

function formatLine(base: string, quote: string | undefined, compareText: string, includeQuotes: boolean): string {
  if (!includeQuotes || !quote?.trim()) {
    return base;
  }
  const trimmedQuote = quote.trim();
  if (isSameText(trimmedQuote, compareText)) {
    return base;
  }
  return `${base} — "${trimmedQuote}"`;
}

export function buildBrief(items: AuditItem[], options: BuildBriefOptions = {}): string {
  const includeQuotes = Boolean(options.includeQuotes);
  const activeItems = items.filter((item) => !item.deferred);

  const confirmed = activeItems.filter((item) => item.label === 'Confirmed' && item.value?.trim());
  const toBeConfirmed = activeItems.filter((item) =>
    item.label === 'Unclear' || item.label === 'Missing' ||
    (item.label === 'Confirmed' && !item.value?.trim()));
  const assumptions = activeItems.filter((item) => item.label === 'Assumed');

  const lines = [
    'Draft, not a contract',
    '',
    'Confirmed',
    ...(confirmed.length
      ? confirmed.map((item) => {
          const val = item.value!.trim();
          const base = isSameText(item.title, val) ? `- ${item.title}` : `- ${item.title}: ${val}`;
          return formatLine(base, item.quote, val, includeQuotes);
        })
      : ['- None yet']),
    '',
    'To be confirmed',
    ...(toBeConfirmed.length
      ? toBeConfirmed.map((item) => {
          const val = item.value?.trim();
          if (item.label === 'Unclear' && val) {
            const base = isSameText(item.title, val)
              ? `- ${item.title} (to confirm)`
              : `- ${item.title}: ${val} (to confirm)`;
            return formatLine(base, item.quote, val, includeQuotes);
          }
          const base = `- ${item.title}: To be confirmed`;
          return formatLine(base, item.quote, item.title, includeQuotes);
        })
      : ['- None']),
    '',
    'Assumptions',
    ...(assumptions.length
      ? assumptions.map((item) => {
          const val = item.value?.trim();
          const base = val
            ? (isSameText(item.title, val) ? `- ${item.title}` : `- ${item.title}: ${val}`)
            : `- ${item.title}: To be confirmed`;
          return formatLine(base, item.quote, val || item.title, includeQuotes);
        })
      : ['- None']),
  ];

  return lines.join('\n');
}

export interface BriefEditState {
  editedBrief: string | null;
  acknowledgedGenerated: string | null;
}

export function getActiveBriefText(
  generatedBrief: string,
  editedBrief: string | null,
): string {
  return editedBrief !== null ? editedBrief : generatedBrief;
}

export function saveBriefEdits(
  editedText: string,
  currentGeneratedBrief: string,
  previousState?: BriefEditState,
): BriefEditState {
  const acknowledgedGenerated =
    previousState?.editedBrief !== null &&
    previousState?.acknowledgedGenerated !== null &&
    previousState?.acknowledgedGenerated !== undefined
      ? previousState.acknowledgedGenerated
      : currentGeneratedBrief;
  return {
    editedBrief: editedText,
    acknowledgedGenerated,
  };
}

export function hasNewBriefInformation(
  state: BriefEditState,
  currentGeneratedBrief: string,
): boolean {
  return (
    state.editedBrief !== null &&
    state.acknowledgedGenerated !== null &&
    currentGeneratedBrief !== state.acknowledgedGenerated
  );
}

export function keepBriefEdits(
  state: BriefEditState,
  currentGeneratedBrief: string,
): BriefEditState {
  if (state.editedBrief === null) return state;
  return {
    editedBrief: state.editedBrief,
    acknowledgedGenerated: currentGeneratedBrief,
  };
}

export function clearBriefEdits(): BriefEditState {
  return {
    editedBrief: null,
    acknowledgedGenerated: null,
  };
}
