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

const OPEN_ENDED_RULES: Array<{ re: RegExp; why: string }> = [
  { re: /\betc\b\.?/i, why: 'Open-ended list (etc)' },
  { re: /\band more\b/i, why: 'Open-ended list (and more)' },
  { re: /unlimited (revisions|changes)/i, why: 'Unlimited revisions or changes' },
  { re: /like [a-z]+ but simple/i, why: 'Vague comparison' },
];

const CONTRADICTION_RULES: ContradictionRule[] = [
  {
    pattern1: /\b(one page|single page)\b/i,
    pattern2: /\b(blog|login|shop|store|booking)\b/i,
    why: 'One page contradicts multi-page features',
  },
  {
    pattern1: /\bno login\b/i,
    pattern2: /\b(sign in|accounts)\b/i,
    why: 'No login contradicts authentication requirement',
  },
];

/**
 * Find open-ended or contradictory phrases in masked text
 */
export function findFlags(maskedText: string): Flag[] {
  const flags: Flag[] = [];

  // Check open-ended patterns
  for (const rule of OPEN_ENDED_RULES) {
    const match = maskedText.match(rule.re);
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
    const match1 = maskedText.match(rule.pattern1);
    const match2 = maskedText.match(rule.pattern2);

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
