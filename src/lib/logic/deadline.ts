import type { AuditItem } from '../../types';
import { matchVague } from './vagueWords';

const ISO_DATE_RE = /\b\d{4}-\d{1,2}-\d{1,2}\b/;
const SLASH_OR_DASH_DATE_RE = /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/;
const MONTH_NAME =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const MONTH_DAY_RE = new RegExp(`\\b${MONTH_NAME}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?\\b`, 'i');
const DAY_MONTH_RE = new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_NAME}(?:,?\\s*\\d{4})?\\b`, 'i');
const TARGET_MONTH_RE = new RegExp(`\\b(?:in|by|before|until|till|end\\s+of|mid|early|late)\\s+${MONTH_NAME}\\b`, 'i');
const RELATIVE_SPECIFIC_DATE_RE =
  /\b(?:today|tomorrow|(?:this|next|by|on)\s+(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)|end\s+of\s+(?:this\s+|next\s+)?(?:week|month|quarter|year))\b/i;
const DURATION_RE =
  /\b(?:\d+(?:\s*[-–to]+\s*\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|a|about\s+a)\s+(?:hours?|hrs?|days?|weeks?|wks?|months?|mos?)\b/i;

export function hasConfirmedDateOrDuration(text: string | undefined): boolean {
  const trimmed = text?.trim() ?? '';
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

  // Explicitly ensure vague words without concrete dates/durations return false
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
