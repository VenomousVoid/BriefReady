import { escapeRegExp, WB_END, WB_START } from '../dhruv/privacy/wordBoundary.js';
import type { MaskSuggestion } from '../../types';

export interface MaskedPreviewSegment {
  text: string;
  isAmbiguousSuggestion: boolean;
}

const TOKEN_OR_WORD_PREFIX = '\\[\\[[A-Z_]+_\\d+\\]\\]';

export function splitMaskedPreviewSegments(
  maskedText: string,
  ambiguousSuggestions?: MaskSuggestion[],
): MaskedPreviewSegment[] {
  if (!maskedText || !ambiguousSuggestions || ambiguousSuggestions.length === 0) {
    return maskedText ? [{ text: maskedText, isAmbiguousSuggestion: false }] : [];
  }

  const values = [...new Set(ambiguousSuggestions.map((item) => item.value).filter(Boolean))]
    .sort((a, b) => b.length - a.length);

  if (values.length === 0) {
    return [{ text: maskedText, isAmbiguousSuggestion: false }];
  }

  const valueSet = new Set(values);
  const pattern = values.map((val) => escapeRegExp(val)).join('|');
  const regex = new RegExp(`(${TOKEN_OR_WORD_PREFIX})|(${WB_START}(?:${pattern})${WB_END})`, 'gu');

  const segments: MaskedPreviewSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(maskedText)) !== null) {
    if (match[1]) {
      // Token placeholder [[TYPE_N]] — leave untouched as plain text
      continue;
    }

    const matchedText = match[2];
    if (!matchedText || !valueSet.has(matchedText)) continue;

    if (match.index > lastIndex) {
      segments.push({
        text: maskedText.slice(lastIndex, match.index),
        isAmbiguousSuggestion: false,
      });
    }

    segments.push({
      text: matchedText,
      isAmbiguousSuggestion: true,
    });
    lastIndex = match.index + matchedText.length;
  }

  if (lastIndex < maskedText.length) {
    segments.push({
      text: maskedText.slice(lastIndex),
      isAmbiguousSuggestion: false,
    });
  }

  return segments.length > 0 ? segments : [{ text: maskedText, isAmbiguousSuggestion: false }];
}
