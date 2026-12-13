import type { AuditItem, ExtractResponse, Label, Question } from '../../types';
import { hasConfirmedDateOrDuration } from './deadline';
import {
  findFieldTitle,
  isContactDetailItem,
  isDeferredItem,
  normalizeExtractedResponse,
} from './itemClassification';
import { normalizeQuote } from './normalize';
import { matchVague } from './vagueWords';
import { verifyQuotes } from './verifyQuotes';

const BOOKING_OR_FORM_RE = /\b(?:form|booking|appointment|reservation|schedule|calendar)\b/i;

/**
 * Parse client reply text and match answers to questions
 * Returns updated audit items with new answers
 */
export function parseReply(
  replyText: string,
  questions: Question[],
  currentAuditItems: AuditItem[]
): { updatedItems: AuditItem[]; answeredQuestions: Question[] } {
  const answeredQuestions: Question[] = [];
  const updatedItems = [...currentAuditItems];
  const indexedAnswers = new Map<number, { optionIndex: number; detail: string; quote: string }>();
  const numberedAnswer = /(?:^|[^\p{L}\p{N}_])(\d+)\s*([a-z])(?=$|[^\p{L}\p{N}_])/giu;
  const matches = [...replyText.matchAll(numberedAnswer)];

  for (const [index, match] of matches.entries()) {
    const questionIndex = Number(match[1]) - 1;
    const optionIndex = match[2].toLowerCase().charCodeAt(0) - 97;
    const start = match.index ?? 0;
    const code = match[0].match(/\d+\s*[a-z]/i)?.[0] ?? match[0];
    const codeEnd = start + match[0].length;
    const nextStart = matches[index + 1]?.index ?? replyText.indexOf('\n', codeEnd);
    const detailEnd = nextStart < 0 ? replyText.length : nextStart;
    const detail = replyText.slice(codeEnd, detailEnd)
      .replace(/^[\s:=—-]+/u, '')
      .replace(/[,\s;]+$/u, '')
      .trim();
    if (questionIndex >= 0 && !indexedAnswers.has(questionIndex)) {
      indexedAnswers.set(questionIndex, { optionIndex, detail, quote: code.trim() });
    }
  }

  for (const [questionIndex, question] of questions.entries()) {
    const indexed = indexedAnswers.get(questionIndex);
    let answer: string | undefined;
    let quote: string | undefined;
    if (indexed) {
      if (indexed.optionIndex < question.options.length) {
        const option = question.options[indexed.optionIndex];
        if (!option.toLowerCase().includes('not sure')) {
          answer = option;
          quote = indexed.quote;
        }
      } else if (indexed.optionIndex === question.options.length && indexed.detail) {
        answer = `Other: ${indexed.detail}`;
        quote = indexed.detail;
      }
    } else {
      for (const option of question.options) {
        if (option.toLowerCase().includes('not sure')) continue;
        const escaped = option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const match = new RegExp(
          `(^|[^\\p{L}\\p{N}_])(${escaped})(?=$|[^\\p{L}\\p{N}_])`,
          'iu'
        ).exec(replyText);
        if (match) {
          answer = option;
          quote = match[2];
          break;
        }
      }
    }

    if (!answer || !quote) continue;
    if (question.fieldId === 'timeline' && !hasConfirmedDateOrDuration(answer)) {
      continue;
    }
    answeredQuestions.push({ ...question, answer });
    const itemIndex = updatedItems.findIndex((item) => item.field === question.fieldId);
    if (itemIndex !== -1) {
      updatedItems[itemIndex] = {
        ...updatedItems[itemIndex],
        label: 'Confirmed',
        value: answer,
        quote,
        source: 'client_reply',
        deferred: false,
      };
    } else {
      updatedItems.push({
        id: question.id,
        field: question.fieldId,
        title: findFieldTitle(question.fieldId) ?? question.text,
        label: 'Confirmed',
        value: answer,
        quote,
        source: 'client_reply',
      });
    }
  }

  return { updatedItems, answeredQuestions };
}

/**
 * Merge quote-verified items extracted from a free-text client reply into the checklist.
 * Failed quote checks stay Unclear and never confirm an item.
 * Deferred items ("can wait", "later") are marked deferred and never treated as wanted.
 */
export function mergeReplyItems(
  currentAuditItems: AuditItem[],
  replyExtract: ExtractResponse,
  replyMaskedText?: string,
  questions: Question[] = [],
): { updatedItems: AuditItem[]; answeredQuestions: Question[] } {
  const verified = normalizeExtractedResponse(
    replyMaskedText === undefined
      ? replyExtract
      : verifyQuotes(replyExtract, replyMaskedText),
  );
  const updatedItems = [...currentAuditItems];
  const confirmedByField = new Map<string, string>();

  for (const [index, item] of verified.items.entries()) {
    const deferred = isDeferredItem(item, replyMaskedText);
    const hasQuote = item.quote.trim().length > 0;
    const isVague = matchVague(`${item.text} ${item.quote}`) !== undefined;
    const missingTimelinePrecision =
      item.field === 'timeline' &&
      !hasConfirmedDateOrDuration(`${item.text} ${item.quote}`);
    const nextLabel: Label =
      deferred || !hasQuote || item.unclear || isVague || missingTimelinePrecision
        ? 'Unclear'
        : 'Confirmed';

    const existingIndex = item.field !== 'other'
      ? updatedItems.findIndex((candidate) => candidate.field === item.field)
      : updatedItems.findIndex((candidate) =>
        candidate.field === 'other' &&
        (candidate.id === item.id || normalizeQuote(candidate.title) === normalizeQuote(item.text)),
      );

    if (existingIndex !== -1) {
      const existing = updatedItems[existingIndex];

      // A new phone/email contact detail must not overwrite a booking/form feature or unrelated field
      if (
        isContactDetailItem(item) &&
        (
          existing.field !== 'contact' ||
          (
            existing.label === 'Confirmed' &&
            existing.value &&
            BOOKING_OR_FORM_RE.test(existing.value) &&
            !isContactDetailItem({ text: existing.value, quote: existing.quote ?? '', field: existing.field })
          )
        )
      ) {
        updatedItems.push({
          id: item.id || `reply-contact-${index + 1}`,
          field: 'other',
          title: 'Contact details',
          label: nextLabel,
          value: item.text,
          quote: item.quote,
          source: 'client_reply',
          ...(deferred ? { deferred: true } : {}),
        });
        continue;
      }

      if (deferred) {
        updatedItems[existingIndex] = {
          ...existing,
          label: existing.label === 'Missing' ? 'Missing' : 'Unclear',
          value: item.text,
          quote: item.quote,
          source: 'client_reply',
          deferred: true,
        };
        continue;
      }

      if (existing.source === 'client_reply' && existing.label === 'Confirmed' && nextLabel !== 'Confirmed') {
        continue;
      }
      if (nextLabel === 'Confirmed') {
        updatedItems[existingIndex] = {
          ...existing,
          label: 'Confirmed',
          value: item.text,
          quote: item.quote,
          source: 'client_reply',
          deferred: false,
        };
        confirmedByField.set(existing.field, item.text);
      } else if (existing.label === 'Missing' || existing.label === 'Unclear') {
        updatedItems[existingIndex] = {
          ...existing,
          label: 'Unclear',
          value: item.text,
          quote: item.quote,
          source: 'client_reply',
          deferred: false,
        };
      }
      continue;
    }

    const title = findFieldTitle(item.field) ?? item.text;
    updatedItems.push({
      id: item.id || `reply-${item.field}-${index + 1}`,
      field: item.field,
      title,
      label: nextLabel,
      value: item.text,
      quote: item.quote,
      source: 'client_reply',
      ...(deferred ? { deferred: true } : {}),
    });
    if (!deferred && nextLabel === 'Confirmed') {
      confirmedByField.set(item.field, item.text);
    }
  }

  const answeredQuestions: Question[] = [];
  for (const question of questions) {
    const answer = confirmedByField.get(question.fieldId);
    if (answer) {
      answeredQuestions.push({ ...question, answer });
    }
  }

  return { updatedItems, answeredQuestions };
}
