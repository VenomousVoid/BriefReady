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

export const VAGUE: VagueWord[] = [
  {
    id: 'modern',
    re: /\bmodern\b/i,
    field: 'style',
  },
  {
    id: 'quick',
    re: /\b(quickly|asap|as soon as possible)\b/i,
    field: 'timeline',
  },
  {
    id: 'simple',
    re: /\bsimple\b/i,
    field: 'style',
    ask: 'What should be simple?',
    options: ['Few pages', 'Minimal design', 'Easy for me to update myself'],
  },
  {
    id: 'flexible-budget',
    re: /flexible budget|budget (is )?flexible/i,
    field: 'budget',
  },
];

export function matchVague(text: string): VagueWord | undefined {
  return VAGUE.find((v) => v.re.test(text));
}
