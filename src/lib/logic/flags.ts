export type FlagKind = 'open_ended' | 'contradiction';

export interface Flag {
  kind: FlagKind;
  quote: string | string[];
  why: string;
}

interface ContradictionRule {
  pattern1: RegExp;
  pattern2: RegExp;
  why: string;
}

const WB_START = '(?<![\\p{L}\\p{M}\\p{N}_])';
const WB_END = '(?![\\p{L}\\p{M}\\p{N}_])';

function wbRe(pattern: string, flags = 'iu'): RegExp {
  return new RegExp(`${WB_START}(?:${pattern})${WB_END}`, flags);
}

const OPEN_ENDED_RULES: Array<{ re: RegExp; why: string }> = [
  { re: wbRe('etc\\.?|wagairah|wagerah|waghera|vagerah|vagairah|wgairah|वगैरह|वगेरह|इत्यादि'), why: 'Open-ended list (etc)' },
  { re: wbRe('and\\s+more|aur\\s+(?:bhi|bhee|b)|और\\s+भी'), why: 'Open-ended list (and more)' },
  {
    re: wbRe('unlimited\\s+(?:revisions?|changes?|badlav|edits?)|अनलिमिटेड\\s+(?:बदलाव|चेंजेस|रिवीजन)|jitne\\s+chahiye|jitna\\s+chahiye|jitni\\s+chahiye|जितने\\s+चाहिए|जितना\\s+चाहिए'),
    why: 'Unlimited revisions or changes',
  },
  {
    re: wbRe(
      'like\\s+[\\p{L}\\p{M}\\p{N}_-]+\\s+but\\s+simple' +
      '|jaisa\\s+[\\p{L}\\p{M}\\p{N}_-]+\\s+(?:lekin|par|magar|but)\\s+(?:simple|simpal|सिंपल)' +
      '|[\\p{L}\\p{M}\\p{N}_-]+\\s+jaisa\\s+(?:lekin|par|magar|but)\\s+(?:simple|simpal|सिंपल)' +
      '|(?:जैसा\\s+[\\p{L}\\p{M}\\p{N}_-]+|[\\p{L}\\p{M}\\p{N}_-]+\\s+जैसा)\\s+(?:लेकिन|पर|मगर)\\s+(?:सिंपल|सिम्पल|simple)',
    ),
    why: 'Vague comparison',
  },
];

const CONTRADICTION_RULES: ContradictionRule[] = [
  {
    pattern1: wbRe('one\\s+page|single\\s+page|ek\\s+page|एक\\s+पेज'),
    pattern2: wbRe('blog|login|shop|store|booking|ब्लॉग|लॉगिन|दुकान|बुकिंग'),
    why: 'One page contradicts multi-page features',
  },
  {
    pattern1: wbRe('no\\s+login|login\\s+(?:nahi|nhi)|bina\\s+login|लॉगिन\\s+नहीं|बिना\\s+लॉगिन'),
    pattern2: wbRe('sign\\s+in|accounts?|अकाउंट'),
    why: 'No login contradicts authentication requirement',
  },
];

/**
 * Find open-ended or contradictory phrases in masked text
 */
export function findFlags(maskedText: string): Flag[] {
  const normalized = maskedText.normalize('NFC');
  const flags: Flag[] = [];

  // Check open-ended patterns
  for (const rule of OPEN_ENDED_RULES) {
    const match = normalized.match(rule.re);
    if (match) {
      flags.push({
        kind: 'open_ended',
        quote: match[0],
        why: rule.why,
      });
    }
  }

  // Check contradiction patterns
  for (const rule of CONTRADICTION_RULES) {
    const match1 = normalized.match(rule.pattern1);
    const match2 = normalized.match(rule.pattern2);

    if (match1 && match2) {
      flags.push({
        kind: 'contradiction',
        quote: [match1[0], match2[0]],
        why: rule.why,
      });
    }
  }

  return flags;
}
