export interface NormResult {
  norm: string;
  starts: number[];
  ends: number[];
}

const MIN_QUOTE_LENGTH = 3;

/**
 * Normalize text: NFKC, lowercase, collapse whitespace, map quotes/dashes,
 * drop zero-width chars. Returns normalized string plus mapping arrays.
 */
export function normalizeWithMap(text: string): NormResult {
  const starts: number[] = [];
  const ends: number[] = [];
  let norm = '';

  // Process per grapheme cluster (base + combining marks)
  const clusters = Array.from(text.matchAll(/\P{M}\p{M}*/gu));

  for (const match of clusters) {
    const cluster = match[0];
    const start = match.index!;
    const end = start + cluster.length;

    // NFKC normalize the cluster
    let normalized = cluster.normalize('NFKC');

    // Lowercase
    normalized = normalized.toLowerCase();

    // Map curly quotes to straight
    normalized = normalized.replace(/[\u2018\u2019]/g, "'");
    normalized = normalized.replace(/[\u201C\u201D]/g, '"');

    // Map all dashes to hyphen-minus
    normalized = normalized.replace(/[\u2010-\u2015\u2212]/g, '-');

    // Drop zero-width chars
    normalized = normalized.replace(/[\u200B-\u200D\uFEFF]/g, '');

    // Collapse multiple spaces to one
    if (/\s/.test(normalized)) {
      normalized = ' ';
    }

    // Skip empty results
    if (normalized.length === 0) continue;

    // Collapse consecutive spaces
    if (normalized === ' ' && norm.endsWith(' ')) {
      continue;
    }

    for (let i = 0; i < normalized.length; i++) {
      starts.push(start);
      ends.push(end);
    }

    norm += normalized;
  }

  return { norm, starts, ends };
}

/**
 * Normalize a quote: normalize and trim
 */
export function normalizeQuote(quote: string): string {
  const { norm } = normalizeWithMap(quote);
  return norm.trim();
}

/**
 * Find a quote in the original text. Returns offsets in the original text.
 */
export function findQuote(
  text: string,
  quote: string
): { start: number; end: number } | null {
  const normQuote = normalizeQuote(quote);

  if (normQuote.length < MIN_QUOTE_LENGTH) {
    return null;
  }

  const { norm, starts, ends } = normalizeWithMap(text);

  const idx = norm.indexOf(normQuote);
  if (idx === -1) return null;

  return {
    start: starts[idx],
    end: ends[idx + normQuote.length - 1],
  };
}
