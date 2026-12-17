import type { VagueWord } from './logicTypes';

export const STYLE_OPTIONS = [
  'Minimal and light',
  'Dark and premium',
  'Bold and colourful',
  'Monochrome',
];

export const TIMELINE_OPTIONS = [
  'Within 1 week (rush pricing)',
  '2-3 weeks',
  'About a month',
];

export const BUDGET_OPTIONS = [
  'A fixed amount',
  'A range',
  'Not sure yet',
];

const WB_START = '(?<![\\p{L}\\p{M}\\p{N}_])';
const WB_END = '(?![\\p{L}\\p{M}\\p{N}_])';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wbPhraseRegex(phrases: readonly string[], flags = 'iu'): RegExp {
  const alternatives = [...phrases]
    .sort((a, b) => b.length - a.length)
    .map((phrase) =>
      phrase
        .normalize('NFC')
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .map(escapeRegExp)
        .join('\\s+'),
    );
  return new RegExp(`${WB_START}(?:${alternatives.join('|')})${WB_END}`, flags);
}

export const VAGUE_PHRASE_ALIASES = {
  timeline: [
    'quickly',
    'asap',
    'as soon as possible',
    'urgent',
    'urgnt',
    'jaldi',
    'jldi',
    'jaldee',
    'jaldi se',
    'jldi se',
    'jaldee se',
    'turant',
    'turnt',
    'abhi ke abhi',
    'abhi k abhi',
    'जल्दी',
    'जल्दी से',
    'तुरंत',
    'अभी के अभी',
  ],
  style: [
    'modern',
    'modern type',
    'moderntype',
    'mast sa',
    'mast saa',
    'sundar sa',
    'sundar saa',
    'professional sa',
    'professional saa',
    'clean sa',
    'clean saa',
    'ekdum modern',
    'ekdam modern',
    'एकदम मॉडर्न',
    'मॉडर्न',
    'मस्त सा',
    'सुंदर सा',
  ],
  simple: [
    'simple',
    'simpal',
    'simple rakhna',
    'simple rkhna',
    'thoda simple',
    'thoda sa simple',
    'ekdum simple',
    'ekdam simple',
    'basic',
    'basik',
    'सिंपल',
    'सिम्पल',
    'थोड़ा सिंपल',
    'एकदम सिंपल',
  ],
  budget: [
    'flexible budget',
    'budget flexible',
    'budget is flexible',
    'budget flexible hai',
    'budget flexible h',
    'budget ki tension nahi',
    'budget ki tension nhi',
    'budget ki koi tension nahi',
    'budget ki koi tension nhi',
    'jo bhi lagega',
    'jo b lagega',
    'dekh lenge',
    'dekh lege',
    'dkh lenge',
    'kam budget',
    'kum budget',
    'low budget',
    'बजट फ्लेक्सिबल है',
    'बजट की टेंशन नहीं',
    'जो भी लगेगा',
    'देख लेंगे',
    'कम बजट',
  ],
} as const;

export const VAGUE: VagueWord[] = [
  {
    id: 'modern',
    re: wbPhraseRegex(VAGUE_PHRASE_ALIASES.style),
    field: 'style',
  },
  {
    id: 'quick',
    re: wbPhraseRegex(VAGUE_PHRASE_ALIASES.timeline),
    field: 'timeline',
  },
  {
    id: 'simple',
    re: wbPhraseRegex(VAGUE_PHRASE_ALIASES.simple),
    field: 'style',
    ask: 'What should be simple?',
    options: ['Few pages', 'Minimal design', 'Easy for me to update myself'],
  },
  {
    id: 'flexible-budget',
    re: wbPhraseRegex(VAGUE_PHRASE_ALIASES.budget),
    field: 'budget',
  },
];

export function matchVague(text: string): VagueWord | undefined {
  const normalized = text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!normalized) return undefined;
  return VAGUE.find((v) => v.re.test(normalized));
}
