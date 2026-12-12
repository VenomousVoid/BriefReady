import type { ExtractedItem, ExtractResponse } from '../../types';
import { CHECKLISTS } from './checklists';
import { findQuote } from './normalize';

const CONTACT_TOKEN_RE = /\[\[(?:PHONE|EMAIL)_\d+\]\]/;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE_RE = /(?<!\d)(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)|\+\d{1,3}[\s-]?\(?\d{1,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}\b/;
const CONTACT_PHRASE_RE = /\b(?:call|phone|mobile|cell|whatsapp|email|e-mail|reach)\b.*\b(?:on|at|number|is|:)\b|\b(?:new|phone|contact|mobile|whatsapp)\s+(?:number|no\.?)\b/i;
const NON_CONTACT_FEATURE_RE = /\b(?:login|log\s*in|sign[- ]?in|password|auth|authentication|verification|otp|newsletter|notification|notifications|marketing)\b/i;

const RESPONSIBILITY_RE = /\b(?:will|shall)\s+(?:approve|review|sign\s*off|provide|send|share|supply|handle|manage|write|upload|deliver|maintain|update|own)\b|\b(?:responsible\s+for|in\s+charge\s+of|approval\s+(?:from|by)|sign[- ]?off\s+(?:from|by)|to\s+approve|approves|reviews)\b/i;

const DEFER_RE = /\b(?:can\s+wait|could\s+wait|will\s+wait|wait\s+(?:until|till|for)|for\s+later|do\s+(?:it|this|that)\s+later|add\s+(?:it|this|that)?\s*later|maybe\s+later|phase\s*2|next\s+phase|later\s+phase|second\s+phase|v2|not\s+now|skip\s+for\s+now|hold\s+off|postpone|defer(?:red)?)\b/i;
const TRAILING_LATER_RE = /\blater\b[.!?]*$/i;
const DEADLINE_LATER_RE = /\b(?:not|no)\s+later\s+than\b|\bor\s+later\b|\blater\s+(?:this|next)\s+(?:week|month|year)\b|\blater\s+in\b/i;

export function findFieldTitle(fieldId: string): string | undefined {
  for (const checklist of Object.values(CHECKLISTS)) {
    const field = checklist.find((candidate) => candidate.id === fieldId);
    if (field) return field.title;
  }
  return undefined;
}

export function isContactDetailItem(item: Pick<ExtractedItem, 'text' | 'quote' | 'field'>): boolean {
  const combined = `${item.text} ${item.quote}`.trim();
  if (!combined) return false;
  if (NON_CONTACT_FEATURE_RE.test(combined)) return false;

  if (CONTACT_TOKEN_RE.test(combined) || EMAIL_RE.test(combined) || PHONE_RE.test(combined)) {
    return true;
  }
  return CONTACT_PHRASE_RE.test(combined);
}

export function isResponsibilityItem(item: Pick<ExtractedItem, 'text' | 'quote' | 'field' | 'category'>): boolean {
  if (isContactDetailItem(item)) return false;
  const combined = `${item.text} ${item.quote}`.trim();
  if (!combined) return false;
  return RESPONSIBILITY_RE.test(combined);
}

function extractClauseAroundQuote(contextText: string, quote: string): string {
  const found = findQuote(contextText, quote);
  if (!found) return '';

  let start = found.start;
  while (start > 0 && !/[.!?\n;,]/.test(contextText[start - 1])) {
    start -= 1;
  }
  let end = found.end;
  while (end < contextText.length && !/[.!?\n;,]/.test(contextText[end])) {
    end += 1;
  }
  let clause = contextText.slice(start, end);
  // Also narrow on " and " / " but " if the quote doesn't itself contain them
  if (!/\band\b|\bbut\b/i.test(quote)) {
    const parts = clause.split(/\b(?:and|but)\b/i);
    const matching = parts.find((part) => findQuote(part, quote) !== null);
    if (matching) {
      clause = matching;
    }
  }
  return clause.trim();
}

export function isDeferredText(text: string, field = 'other'): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (DEADLINE_LATER_RE.test(trimmed) && !DEFER_RE.test(trimmed)) {
    return false;
  }
  if (DEFER_RE.test(trimmed)) return true;
  if (field !== 'timeline' && TRAILING_LATER_RE.test(trimmed)) {
    return true;
  }
  return false;
}

export function isDeferredItem(
  item: Pick<ExtractedItem, 'text' | 'quote' | 'field'>,
  contextText?: string,
): boolean {
  if (isDeferredText(item.text, item.field) || isDeferredText(item.quote, item.field)) {
    return true;
  }
  if (contextText && item.quote.trim()) {
    const clause = extractClauseAroundQuote(contextText, item.quote);
    if (clause && isDeferredText(clause, item.field)) {
      return true;
    }
  }
  return false;
}

const CONTENT_OWNERSHIP_RE = /\b(?:text|copy|copywriting|content|words|photos|images|pictures|assets|provide|providing|supply|write|writing|create|creating|send|sending)\b/i;
const FEATURE_NOT_CONTENT_RE = /\b(?:menu|gallery|portfolio|testimonial|testimonials|faq|blog|catalog|catalogue|instagram|feed|slider|carousel|map|video|calendar)\b/i;
const OWNERSHIP_VERB_RE = /\b(?:provide|providing|supply|write|writing|copywriting|create|creating|send|sending|ready|have\s+all)\b/i;

export function isContentFieldMatch(item: Pick<ExtractedItem, 'text' | 'quote' | 'field'>): boolean {
  const combined = `${item.text} ${item.quote}`.trim();
  if (!combined) return false;
  if (FEATURE_NOT_CONTENT_RE.test(combined) && !OWNERSHIP_VERB_RE.test(combined)) {
    return false;
  }
  return CONTENT_OWNERSHIP_RE.test(combined);
}

export function normalizeExtractedItem(item: ExtractedItem): ExtractedItem {
  if (isContactDetailItem(item)) {
    return {
      ...item,
      field: 'contact',
      category: item.category === 'deliverable' ? 'deliverable' : 'constraint',
    };
  }
  if (isResponsibilityItem(item)) {
    return {
      ...item,
      category: 'responsibility',
      field: item.field === 'contact' ? 'other' : item.field,
    };
  }
  if (item.field === 'content' && !isContentFieldMatch(item)) {
    return {
      ...item,
      field: 'other',
    };
  }
  return item;
}

export function normalizeExtractedResponse(response: ExtractResponse): ExtractResponse {
  return {
    ...response,
    items: response.items.map(normalizeExtractedItem),
  };
}
