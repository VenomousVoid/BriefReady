import type { AuditItem, ExtractResponse } from '../../types';
import {
  findFieldTitle,
  isDeferredItem,
  normalizeExtractedResponse,
} from './itemClassification';
import { normalizeQuote } from './normalize';

export interface ScopeDiffItem {
  kind: 'new' | 'answered' | 'changed' | 'deferred' | 'covered';
  field: string;
  title: string;
  quote: string;
  previous?: string;
}

/**
 * Compare agreed items against a later ExtractResponse
 */
export function diffScope(
  agreed: AuditItem[],
  later: ExtractResponse,
  laterText?: string,
): ScopeDiffItem[] {
  const normalizedLater = normalizeExtractedResponse(later);
  const result: ScopeDiffItem[] = [];

  const agreedByField = new Map<string, AuditItem>();
  const agreedOthers: AuditItem[] = [];
  for (const item of agreed) {
    if (item.field === 'other') {
      agreedOthers.push(item);
    } else {
      agreedByField.set(item.field, item);
    }
  }

  for (const item of normalizedLater.items) {
    const agreedMatch = item.field !== 'other'
      ? agreedByField.get(item.field)
      : agreedOthers.find((candidate) =>
        candidate.id === item.id ||
        normalizeQuote(candidate.title) === normalizeQuote(item.text) ||
        (candidate.value ? normalizeQuote(candidate.value) === normalizeQuote(item.text) : false),
      );

    const title = item.field !== 'other'
      ? (findFieldTitle(item.field) ?? agreedMatch?.title ?? item.text)
      : (agreedMatch?.title ?? item.text);

    if (isDeferredItem(item, laterText)) {
      result.push({
        kind: 'deferred',
        field: item.field,
        title,
        quote: item.quote,
        ...(agreedMatch?.value ? { previous: agreedMatch.value } : {}),
      });
      continue;
    }

    if (!agreedMatch) {
      result.push({
        kind: 'new',
        field: item.field,
        title,
        quote: item.quote,
      });
      continue;
    }

    if (agreedMatch.label === 'Missing' || agreedMatch.label === 'Unclear') {
      result.push({
        kind: 'answered',
        field: item.field,
        title,
        quote: item.quote,
        ...(agreedMatch.value ? { previous: agreedMatch.value } : {}),
      });
      continue;
    }

    const agreedNorm = normalizeQuote(agreedMatch.value || '');
    const laterNorm = normalizeQuote(item.text);

    if (agreedNorm === laterNorm) {
      result.push({
        kind: 'covered',
        field: item.field,
        title,
        quote: item.quote,
        previous: agreedMatch.value,
      });
    } else {
      result.push({
        kind: 'changed',
        field: item.field,
        title,
        quote: item.quote,
        previous: agreedMatch.value,
      });
    }
  }

  return result;
}
