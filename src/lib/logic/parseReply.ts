import type { AuditItem, ExtractResponse, Label, Question } from '../../types';
import { CHECKLISTS } from './checklists';
import { normalizeQuote } from './normalize';
import { matchVague } from './vagueWords';
import { verifyQuotes } from './verifyQuotes';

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
    answeredQuestions.push({ ...question, answer });
    const itemIndex = updatedItems.findIndex((item) => item.field === question.fieldId);
    if (itemIndex !== -1) {
      updatedItems[itemIndex] = {
        ...updatedItems[itemIndex],
        label: 'Confirmed',
        value: answer,
        quote,
        source: 'client_reply',
      };
    } else {
      updatedItems.push({
        id: question.id,
        field: question.fieldId,
        title: question.text,
        label: 'Confirmed',
        value: answer,
        quote,
        source: 'client_reply',
      });
    }
  }

  return { updatedItems, answeredQuestions };
}

function findFieldTitle(fieldId: string): string | undefined {
  for (const checklist of Object.values(CHECKLISTS)) {
    const field = checklist.find((candidate) => candidate.id === fieldId);
    if (field) return field.title;
  }
  return undefined;
}

/**
 * Merge quote-verified items extracted from a free-text client reply into the checklist.
 * Failed quote checks stay Unclear and never confirm an item.
 */
export function mergeReplyItems(
  currentAuditItems: AuditItem[],
  replyExtract: ExtractResponse,
  replyMaskedText?: string,
  questions: Question[] = [],
): { updatedItems: AuditItem[]; answeredQuestions: Question[] } {
  const verified = replyMaskedText === undefined
    ? replyExtract
    : verifyQuotes(replyExtract, replyMaskedText);
  const updatedItems = [...currentAuditItems];
  const confirmedByField = new Map<string, string>();

  for (const [index, item] of verified.items.entries()) {
    const hasQuote = item.quote.trim().length > 0;
    const isVague = matchVague(`${item.text} ${item.quote}`) !== undefined;
    const nextLabel: Label = !hasQuote || item.unclear || isVague ? 'Unclear' : 'Confirmed';

    const existingIndex = item.field !== 'other'
      ? updatedItems.findIndex((candidate) => candidate.field === item.field)
      : updatedItems.findIndex((candidate) =>
        candidate.id === item.id ||
        normalizeQuote(candidate.title) === normalizeQuote(item.text),
      );

    if (existingIndex !== -1) {
      const existing = updatedItems[existingIndex];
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
        };
        confirmedByField.set(existing.field, item.text);
      } else if (existing.label === 'Missing' || existing.label === 'Unclear') {
        updatedItems[existingIndex] = {
          ...existing,
          label: 'Unclear',
          value: item.text,
          quote: item.quote,
          source: 'client_reply',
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
    });
    if (nextLabel === 'Confirmed') {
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
