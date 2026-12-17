import type { ExtractResponse, AuditItem } from '../../types';
import { CHECKLISTS } from './checklists';
import { hasConfirmedDateOrDuration, parseHinglishRelativeDate } from './deadline';
import { isDeferredItem, normalizeExtractedResponse } from './itemClassification';
import { matchVague } from './vagueWords';

/**
 * Convert ExtractResponse into AuditItems, labeling each as Confirmed/Unclear/Missing
 */
export function audit(response: ExtractResponse, today: Date = new Date()): AuditItem[] {
  const normalized = normalizeExtractedResponse(response);
  const result: AuditItem[] = [];
  const checklist = CHECKLISTS[normalized.projectType];
  const usedFieldIds = new Set<string>();

  // Process extracted items
  for (const item of normalized.items) {
    const deferred = isDeferredItem(item);
    if (!deferred) {
      usedFieldIds.add(item.field);
    }

    const combined = `${item.text} ${item.quote}`;
    const isVague = matchVague(combined) !== undefined;
    const missingTimelinePrecision =
      item.field === 'timeline' &&
      !hasConfirmedDateOrDuration(combined);
    const relativeTimeline =
      item.field === 'timeline' && missingTimelinePrecision
        ? parseHinglishRelativeDate(combined, today)
        : undefined;

    const label = deferred || item.unclear || isVague || missingTimelinePrecision
      ? 'Unclear'
      : 'Confirmed';

    const field = checklist.find((f) => f.id === item.field);
    const title = field ? field.title : item.text;
    const value = relativeTimeline && !item.text.includes(relativeTimeline.suggestedDate)
      ? `${item.text} (assumed target: ${relativeTimeline.suggestedDate} — please confirm)`
      : item.text;

    result.push({
      id: item.id,
      field: item.field,
      title,
      label,
      value,
      quote: item.quote,
      source: 'request',
      ...(deferred ? { deferred: true } : {}),
    });
  }

  // Add missing checklist fields
  for (const field of checklist) {
    if (!usedFieldIds.has(field.id)) {
      result.push({
        id: field.id,
        field: field.id,
        title: field.title,
        label: 'Missing',
        source: 'checklist',
      });
    }
  }

  return result;
}
