import type { MaskResult } from '../../types';
import { maskText, restoreText } from './privacy/index.js';

export function mask(
  rawText: string,
  maskAmounts = false,
  customValues: string[] = [],
  existingTokenMap?: Record<string, string>,
  existingTokens?: string[],
): MaskResult {
  const result = maskText(rawText, {
    enableOptional: maskAmounts ? ['AMOUNT'] : [],
    customValues,
    existingTokenMap,
    existingTokens,
  });

  return {
    maskedText: result.maskedText,
    tokenMap: result.tokenMap,
    suggestions: result.findings.map((finding) => ({
      start: finding.start,
      end: finding.end,
      value: finding.original,
      type: finding.type === 'URL' ? 'LINK' : finding.type,
    })),
  };
}

export function restore(text: string, tokenMap: Record<string, string>): string {
  return restoreText(text, tokenMap);
}
