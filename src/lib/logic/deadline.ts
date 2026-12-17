import type { AuditItem } from '../../types';
import { matchVague } from './vagueWords';

const WB_START = '(?<![\\p{L}\\p{M}\\p{N}_])';
const WB_END = '(?![\\p{L}\\p{M}\\p{N}_])';

function toAsciiDigits(text: string): string {
  return text.replace(/[\u0966-\u096F]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x0966 + 48),
  );
}

function wb(pattern: string, flags = 'iu'): RegExp {
  return new RegExp(`${WB_START}(?:${pattern})${WB_END}`, flags);
}

const ISO_DATE_RE = wb('\\d{4}-\\d{1,2}-\\d{1,2}');
const SLASH_OR_DASH_DATE_RE = wb('\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?');
const MONTH_NAME =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|नवंबर|दिसंबर|दिसम्बर)';
const MONTH_DAY_RE = wb(`${MONTH_NAME}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?(?:\\s*(?:tak|ko|तक|को))?`);
const DAY_MONTH_RE = wb(`\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_NAME}(?:,?\\s*\\d{4})?(?:\\s*(?:tak|ko|तक|को))?`);
const TARGET_MONTH_RE = wb(`(?:in|by|before|until|till|end\\s+of|mid|early|late)\\s+${MONTH_NAME}`);
const RELATIVE_SPECIFIC_DATE_RE = wb(
  'today|tomorrow|(?:this|next|by|on)\\s+(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)|end\\s+of\\s+(?:this\\s+|next\\s+)?(?:week|month|quarter|year)',
);
const DURATION_RE = wb(
  '(?:\\d+(?:\\s*[-–to]+\\s*\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|a|about\\s+a)\\s+(?:hours?|hrs?|days?|weeks?|wks?|months?|mos?)',
);

const AMBIGUOUS_DAY_RE = wb('kal|kl|parso|parson|कल|परसों|परसो');
const AGLE_HAFTE_RE = wb('agle\\s+h[ae]fte|अगले\\s+(?:हफ्ते|हफ़्ते|सप्ताह)');
const IS_HAFTE_RE = wb('iss?\\s+h[ae]fte|इस\\s+(?:हफ्ते|हफ़्ते|सप्ताह)');
const AGLE_MAHINE_RE = wb('agle\\s+mahine|agle\\s+mhine|अगले\\s+(?:महीने|माह)');

const HINDI_NUMBERS: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  tin: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhah: 6,
  chhe: 6,
  che: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  nau: 9,
  das: 10,
  pandrah: 15,
  bees: 20,
  tees: 30,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पाँच: 5,
  पांच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  पंद्रह: 15,
  बीस: 20,
  तीस: 30,
};

const NUMBER_TOKEN = `(?:\\d+|${Object.keys(HINDI_NUMBERS).join('|')})`;
const DIN_MEIN_RE = wb(`(${NUMBER_TOKEN})\\s+(?:din|दिन)(?:\\s+(?:mein|me|mai|tak|में|तक))?`);
const HAFTE_MEIN_RE = wb(`(${NUMBER_TOKEN})\\s+(?:hafte|hfte|hafta|सप्ताह|हफ्ते|हफ़्ते)(?:\\s+(?:mein|me|mai|tak|में|तक))?`);

export interface HinglishRelativeDateSuggestion {
  phrase: string;
  suggestedDate: string; // YYYY-MM-DD
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

function addMonthsClamped(base: Date, months: number): Date {
  const targetYear = base.getFullYear();
  const targetMonth = base.getMonth() + months;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  return new Date(targetYear, targetMonth, Math.min(base.getDate(), lastDayOfTargetMonth));
}

function parseNumberToken(raw: string): number | null {
  const lower = raw.normalize('NFC').toLowerCase();
  if (/^\d+$/.test(lower)) {
    const val = Number.parseInt(lower, 10);
    return val > 0 ? val : null;
  }
  return HINDI_NUMBERS[lower] ?? null;
}

/**
 * Parses ONLY the fixed set of Hinglish/Devanagari relative phrases into a suggested target date
 * based on `today`. Ambiguous terms like "kal" and "parso" never produce a date.
 */
export function parseHinglishRelativeDate(
  text: string | undefined,
  today: Date = new Date(),
): HinglishRelativeDateSuggestion | undefined {
  const normalized = toAsciiDigits((text ?? '').normalize('NFC')).replace(/\s+/g, ' ').trim();
  if (!normalized) return undefined;

  // Never auto-parse "kal" or "parso"
  if (AMBIGUOUS_DAY_RE.test(normalized) && !DIN_MEIN_RE.test(normalized) && !HAFTE_MEIN_RE.test(normalized)) {
    return undefined;
  }

  const dinMatch = DIN_MEIN_RE.exec(normalized);
  if (dinMatch) {
    const count = parseNumberToken(dinMatch[1]);
    if (count !== null) {
      return {
        phrase: dinMatch[0],
        suggestedDate: formatIsoDate(addDays(today, count)),
      };
    }
  }

  const hafteMatch = HAFTE_MEIN_RE.exec(normalized);
  if (hafteMatch) {
    const count = parseNumberToken(hafteMatch[1]);
    if (count !== null) {
      return {
        phrase: hafteMatch[0],
        suggestedDate: formatIsoDate(addDays(today, count * 7)),
      };
    }
  }

  const agleHafteMatch = AGLE_HAFTE_RE.exec(normalized);
  if (agleHafteMatch) {
    return {
      phrase: agleHafteMatch[0],
      suggestedDate: formatIsoDate(addDays(today, 7)),
    };
  }

  const isHafteMatch = IS_HAFTE_RE.exec(normalized);
  if (isHafteMatch) {
    const dayOfWeek = today.getDay(); // 0=Sun..6=Sat
    const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
    return {
      phrase: isHafteMatch[0],
      suggestedDate: formatIsoDate(addDays(today, daysUntilSunday)),
    };
  }

  const agleMahineMatch = AGLE_MAHINE_RE.exec(normalized);
  if (agleMahineMatch) {
    return {
      phrase: agleMahineMatch[0],
      suggestedDate: formatIsoDate(addMonthsClamped(today, 1)),
    };
  }

  return undefined;
}

/**
 * Resolves a day-only reply phrase like "15 tak chahiye" or "15 tarikh ko" into an upcoming YYYY-MM-DD date.
 */
export function parseDayOfMonthReplyDate(
  text: string | undefined,
  today: Date = new Date(),
): { date: string; quote: string } | undefined {
  const original = (text ?? '').normalize('NFC');
  const ascii = toAsciiDigits(original);
  const re = wb('(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:tarikh|tareekh|तारीख)?\\s*(?:tak|ko|तक|को)(?:\\s+(?:chahiye|chaie|चाहिए|tak))?');
  const match = re.exec(ascii);
  if (!match) return undefined;

  const day = Number.parseInt(match[1], 10);
  if (day < 1 || day > 31) return undefined;

  const currentMonthLastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const targetThisMonth = day <= currentMonthLastDay && day >= today.getDate();
  const targetYear = today.getFullYear();
  const targetMonth = targetThisMonth ? today.getMonth() : today.getMonth() + 1;
  const maxDayInTarget = new Date(targetYear, targetMonth + 1, 0).getDate();
  const resolved = new Date(targetYear, targetMonth, Math.min(day, maxDayInTarget));

  const quote = original.slice(match.index, match.index + match[0].length);
  return {
    date: formatIsoDate(resolved),
    quote,
  };
}

export function hasConfirmedDateOrDuration(text: string | undefined): boolean {
  const trimmed = toAsciiDigits((text?.trim() ?? '').normalize('NFC'));
  if (!trimmed) return false;

  if (
    ISO_DATE_RE.test(trimmed) ||
    SLASH_OR_DASH_DATE_RE.test(trimmed) ||
    MONTH_DAY_RE.test(trimmed) ||
    DAY_MONTH_RE.test(trimmed) ||
    TARGET_MONTH_RE.test(trimmed) ||
    RELATIVE_SPECIFIC_DATE_RE.test(trimmed) ||
    DURATION_RE.test(trimmed)
  ) {
    return true;
  }

  // Relative Hinglish phrases ("agle hafte", "is hafte", "agle mahine", "X din mein", "X hafte mein")
  // and ambiguous words ("kal", "parso") NEVER auto-confirm a deadline on their own.
  if (matchVague(trimmed)?.field === 'timeline') {
    return false;
  }

  return false;
}

export function isTimelineItemConfirmed(item: Pick<AuditItem, 'field' | 'label' | 'value' | 'quote' | 'deferred'>): boolean {
  if (item.field !== 'timeline') return false;
  if (item.deferred) return false;
  if (item.label !== 'Confirmed') return false;
  return hasConfirmedDateOrDuration(item.value ?? item.quote);
}
