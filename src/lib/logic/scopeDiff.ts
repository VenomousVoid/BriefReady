import type { AuditItem, ExtractResponse } from '../../types';
import { normalizeQuote } from './normalize';

export interface ScopeDiffItem {
  kind: 'new' | 'changed' | 'covered';
  field: string;
  quote: string;
  previous?: string;
}

/**
 * Compare agreed items against a later ExtractResponse
 */
export function diffScope(
  agreed: AuditItem[],
  later: ExtractResponse
): ScopeDiffItem[] {
  const result: ScopeDiffItem[] = [];

  // Build a map of agreed items by field
  const agreedByField = new Map<string, AuditItem>();
  for (const item of agreed) {
    if (item.value && item.quote) {
      agreedByField.set(item.field, item);
    }
  }

  // Check each item in the later response
  for (const item of later.items) {
    const agreed = agreedByField.get(item.field);

    if (!agreed) {
      // New field not in agreed
      result.push({
        kind: 'new',
        field: item.field,
        quote: item.quote,
      });
    } else {
      // Compare normalized values
      const agreedNorm = normalizeQuote(agreed.value || '');
      const laterNorm = normalizeQuote(item.text);

      if (agreedNorm === laterNorm) {
        result.push({
          kind: 'covered',
          field: item.field,
          quote: item.quote,
          previous: agreed.value,
        });
      } else {
        result.push({
          kind: 'changed',
          field: item.field,
          quote: item.quote,
          previous: agreed.value,
        });
      }
    }
  }

  return result;
}
