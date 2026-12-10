import { describe, expect, it } from 'vitest';
import {
  auditItems,
  extractResponse,
  invalidVerifierItem,
  masked,
  maskResult,
  raw,
} from './cafe';

describe('cafe fixtures', () => {
  it('uses exact masked-text substrings for all sample quotes', () => {
    const quotes = [
      ...extractResponse.items.map((item) => item.quote),
      ...auditItems.flatMap((item) => item.quote ? [item.quote] : []),
    ];

    for (const quote of quotes) {
      expect(masked).toContain(quote);
    }
  });

  it('includes a separate quote that should fail verification', () => {
    expect(masked).not.toContain(invalidVerifierItem.quote!);
  });

  it('keeps masking suggestions aligned with the raw request', () => {
    for (const suggestion of maskResult.suggestions) {
      expect(raw.slice(suggestion.start, suggestion.end)).toBe(suggestion.value);
    }
  });
});
