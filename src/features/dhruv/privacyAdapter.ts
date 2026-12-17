import type { MaskResult } from '../../types';
import {
  isGazetteerLoaded,
  loadGazetteer,
  maskText,
  restoreText,
} from './privacy/index.js';

export { isGazetteerLoaded, loadGazetteer };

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
    tokenReasons: result.tokenReasons,
    suggestions: result.findings.map((finding) => ({
      start: finding.start,
      end: finding.end,
      value: finding.original,
      type: finding.type === 'URL' ? 'LINK' : finding.type,
    })),
    ambiguousSuggestions: result.ambiguousSuggestions,
  };
}

export function restore(text: string, tokenMap: Record<string, string>): string {
  return restoreText(text, tokenMap);
}
