const DEVANAGARI_CHAR_RE = /[\u0900-\u097F]/g;
const LETTER_CHAR_RE = /\p{L}/gu;

const WB_START = '(?<![\\p{L}\\p{M}\\p{N}_])';
const WB_END = '(?![\\p{L}\\p{M}\\p{N}_])';

const STRONG_HINGLISH_MARKERS = [
  'hai',
  'hain',
  'hoon',
  'hun',
  'chahiye',
  'chaahiye',
  'karna',
  'karo',
  'nahi',
  'nhi',
  'aur',
  'bhai',
  'bhaiya',
  'mera',
  'naam',
  'banwana',
  'banana',
  'rakhna',
  'jaldi',
  'theek',
  'thik',
  'batao',
  'batana',
  'agle',
  'hafte',
  'mahine',
  'hazaar',
  'hajar',
  'lakh',
  'rupaye',
  'wala',
  'waala',
  'kya',
  'kyun',
  'kaise',
  'abhi',
  'thoda',
  'bohot',
  'bahut',
  'haan',
  'bilkul',
  'pata',
  'batata',
  'rehne',
  'dekh',
  'dena',
  'lenge',
  'wagairah',
  'wagerah',
  'samjha',
  'samajh',
  'zaroorat',
  'ji',
];

const SUPPORTING_HINGLISH_MARKERS = [
  'hu',
  'ha',
  'main',
  'mai',
  'ye',
  'mein',
  'pe',
  'ko',
  'se',
  'ka',
  'ki',
  'ke',
  'tak',
  'bol',
  'bhi',
  'ek',
];

const STRONG_MARKER_RE = new RegExp(
  `${WB_START}(?:${STRONG_HINGLISH_MARKERS.join('|')})${WB_END}`,
  'giu',
);

const SUPPORTING_MARKER_RE = new RegExp(
  `${WB_START}(?:${SUPPORTING_HINGLISH_MARKERS.join('|')})${WB_END}`,
  'giu',
);

export type DetectedInputLanguage = 'hinglish' | 'english';

/**
 * Cheap client-side heuristic to show an informational "Hinglish detected" / "English" chip.
 * Never blocks input and never alters outbound text.
 */
export function detectInputLanguage(text: string): DetectedInputLanguage {
  const normalized = text.normalize('NFC').trim();
  if (!normalized) return 'english';

  const devanagariMatches = normalized.match(DEVANAGARI_CHAR_RE) ?? [];
  if (devanagariMatches.length > 0) {
    const letters = normalized.match(LETTER_CHAR_RE) ?? [];
    const share = letters.length > 0 ? devanagariMatches.length / letters.length : 0;
    if (share >= 0.1 || devanagariMatches.length >= 2) {
      return 'hinglish';
    }
  }

  const strongMatches = normalized.match(STRONG_MARKER_RE) ?? [];
  if (strongMatches.length >= 1) {
    return 'hinglish';
  }

  const supportingMatches = normalized.match(SUPPORTING_MARKER_RE) ?? [];
  if (supportingMatches.length >= 2) {
    return 'hinglish';
  }

  return 'english';
}

/**
 * Returns true when text contains Devanagari letters and they outnumber Latin letters.
 * Used to attach lang="hi" on quote spans and Devanagari text blocks.
 */
export function isMostlyDevanagari(text: string | undefined): boolean {
  if (!text) return false;
  const devanagariCount = (text.match(DEVANAGARI_CHAR_RE) ?? []).length;
  if (devanagariCount === 0) return false;
  const latinCount = (text.match(/[A-Za-z]/g) ?? []).length;
  return devanagariCount > latinCount;
}
