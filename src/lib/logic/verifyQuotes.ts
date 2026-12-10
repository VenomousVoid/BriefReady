import type { ExtractResponse } from '../../types';
import { findQuote } from './normalize';

const TOKEN_PATTERN = /\[\[[A-Z]+_\d+\]\]/g;

interface VerifyResult {
  response: ExtractResponse;
  failedIds: string[];
  downgradedIds: string[];
}

/**
 * Check if text contains a mask token that isn't in the maskedText
 */
function hasInventedToken(text: string, maskedText: string): boolean {
  const tokens = text.match(TOKEN_PATTERN);
  if (!tokens) return false;

  for (const token of tokens) {
    if (!maskedText.includes(token)) {
      return true;
    }
  }
  return false;
}

/**
 * Verify quotes in the response. Returns the response with failed items
 * marked unclear, plus lists of failed and downgraded item ids.
 */
export function verifyQuotesDetailed(
  response: ExtractResponse,
  maskedText: string
): VerifyResult {
  const failedIds: string[] = [];
  const downgradedIds: string[] = [];

  const items = response.items.map((item) => {
    // Check for invented tokens
    const textHasInvented = hasInventedToken(item.text, maskedText);
    const quoteHasInvented = hasInventedToken(item.quote, maskedText);

    // Check if quote is found
    const found = findQuote(maskedText, item.quote);

    if (!found || textHasInvented || quoteHasInvented) {
      failedIds.push(item.id);
      if (!item.unclear) {
        downgradedIds.push(item.id);
      }
      return { ...item, unclear: true };
    }

    return item;
  });

  return {
    response: { ...response, items },
    failedIds,
    downgradedIds,
  };
}

/**
 * Verify quotes and return the updated response
 */
export function verifyQuotes(
  response: ExtractResponse,
  maskedText: string
): ExtractResponse {
  return verifyQuotesDetailed(response, maskedText).response;
}
