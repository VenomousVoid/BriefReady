import { mask } from '../../features/dhruv/privacyAdapter';
import type { AuditItem, ExtractResponse, Label, Question } from '../../types';
import {
  hasConfirmedDateOrDuration,
  parseDayOfMonthReplyDate,
} from './deadline';
import {
  findFieldTitle,
  isContactDetailItem,
  isDeferredItem,
  normalizeExtractedResponse,
} from './itemClassification';
import { normalizeQuote } from './normalize';
import { matchVague } from './vagueWords';
import { verifyQuotes } from './verifyQuotes';

const WB_START = '(?<![\\p{L}\\p{M}\\p{N}_])';
const WB_END = '(?![\\p{L}\\p{M}\\p{N}_])';

function wb(pattern: string, flags = 'iu'): RegExp {
  return new RegExp(`${WB_START}(?:${pattern})${WB_END}`, flags);
}

function toAsciiDigits(text: string): string {
  return text.replace(/[\u0966-\u096F]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x0966 + 48),
  );
}

const BOOKING_OR_FORM_RE = wb('form|booking|appointment|reservation|schedule|calendar');

const UNRESOLVED_OR_NOT_SURE_RE = wb(
  'not\\s+sure|do\\s+not\\s+know|don[\'’]?t\\s+know|pata\\s+(?:nahi|nhi)|pta\\s+(?:nahi|nhi)|nahi\\s+pata|nhi\\s+pata|maloom\\s+(?:nahi|nhi)|malum\\s+(?:nahi|nhi)|baad\\s+(?:mein|me|mai)\\s+(?:batata|batati|bataunga|bataungi|bataoonga|bataoongi|dekhenge|dekhunga)|soch\\s+(?:ke|kar)\\s+(?:batata|bataunga|bataungi)|पता\\s+नहीं|मालूम\\s+नहीं|बाद\\s+में\\s+(?:बताता|बताती|बताऊँगा|बताऊंगा)',
);

const AFFIRMATIVE_RE = wb(
  'haan\\s+theek\\s+hai|ha\\s+theek\\s+hai|haan\\s+ji|ha\\s+ji|haanji|hanji|theek\\s+hai|thik\\s+hai|theek\\s+h|haan|han|ha|bilkul|zaroor|jaroor|हाँ\\s+ठीक\\s+है|हाँ\\s+जी|हा\\s+जी|ठीक\\s+है|हाँ|हां|जी\\s+हाँ',
);

const NEGATIVE_RE = wb(
  'nhi\\s+chahiye|nahi\\s+chahiye|zaroorat\\s+(?:nahi|nhi)|rehne\\s+do|nahi|nhi|नहीं\\s+चाहिए|नहीं',
);

const ENGLISH_MONTH_NAME =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const HINDI_MONTH_NAME =
  '(?:जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|नवंबर|दिसंबर|दिसम्बर)';

const CONCRETE_TIMELINE_SNIPPET_RE = wb(
  `\\d{4}-\\d{1,2}-\\d{1,2}` +
  `|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?` +
  `|${HINDI_MONTH_NAME}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?(?:\\s*(?:tak|ko|तक|को))?` +
  `|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${HINDI_MONTH_NAME}(?:,?\\s*\\d{4})?(?:\\s*(?:tak|ko|तक|को))?` +
  `|${ENGLISH_MONTH_NAME}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?\\s*(?:tak|ko|तक|को)` +
  `|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${ENGLISH_MONTH_NAME}(?:,?\\s*\\d{4})?\\s*(?:tak|ko|तक|को)`,
);

const BUDGET_AMOUNT_RE = new RegExp(
  `${WB_START}(?:(?:budget|बजट)[ \\t]*[:=-]?[ \\t]*)?` +
  `((?:₹|\\$|${WB_START}(?:Rs\\.?|INR|USD|rupees?|rupaye|रुपये|रुपए))[ \\t]*\\d+(?:,\\d+)*(?:\\.\\d+)?(?:[ \\t]*(?:lakhs?|crores?|hazaar|hajar|hazar|लाख|करोड़|हज़ार|हजार|k|m)${WB_END})?` +
  `|\\d+(?:,\\d+)*(?:\\.\\d+)?(?:[ \\t]*[-–to]+[ \\t]*\\d+(?:,\\d+)*(?:\\.\\d+)?)?(?:[ \\t]*[km]${WB_END}|(?:[ \\t]*(?:lakhs?|crores?|hazaar|hajar|hazar|लाख|करोड़|हज़ार|हजार)${WB_END})(?:[ \\t]*(?:rs\\.?|inr|rupees?|rupaye|रुपये|रुपए)${WB_END})?|[ \\t]*(?:rs\\.?|inr|rupees?|rupaye|रुपये|रुपए)${WB_END}))`,
  'iu',
);

function collectExistingTokens(replyText: string, auditItems: AuditItem[]): string[] {
  const tokens = new Set<string>();
  const tokenRe = /\[\[[A-Z_]+_\d+\]\]/g;
  for (const match of replyText.matchAll(tokenRe)) {
    tokens.add(match[0]);
  }
  for (const item of auditItems) {
    for (const source of [item.title, item.value, item.quote]) {
      if (!source) continue;
      for (const match of source.matchAll(tokenRe)) {
        tokens.add(match[0]);
      }
    }
  }
  return [...tokens];
}

function findAffirmativeOption(question: Question): string | undefined {
  const exactYes = question.options.find((opt) => opt.trim().toLowerCase() === 'yes');
  if (exactYes) return exactYes;
  const yesOptions = question.options.filter((opt) => /^yes\b/i.test(opt.trim()));
  if (yesOptions.length === 1) return yesOptions[0];
  if (yesOptions.length > 1 || findNegativeOption(question)) {
    return undefined;
  }
  if (question.assumption && question.fieldId !== 'timeline' && !/^no\b/i.test(question.assumption.trim())) {
    return question.assumption;
  }
  if (question.fieldId === 'timeline' && question.suggestedDate && hasConfirmedDateOrDuration(question.suggestedDate)) {
    return question.suggestedDate;
  }
  return undefined;
}

function findNegativeOption(question: Question): string | undefined {
  const exactNo = question.options.find((opt) => opt.trim().toLowerCase() === 'no');
  if (exactNo) return exactNo;
  const neither = question.options.find((opt) => opt.trim().toLowerCase() === 'neither');
  if (neither) return neither;
  const noPrefix = question.options.filter((opt) => /^no\b/i.test(opt.trim()));
  if (noPrefix.length === 1) return noPrefix[0];
  return undefined;
}

/**
 * Parse client reply text and match answers to questions
 * Replies are always masked with the browser masking engine before parsing.
 * Returns updated audit items with new answers
 */
export function parseReply(
  replyText: string,
  questions: Question[],
  currentAuditItems: AuditItem[],
  today: Date = new Date(),
): { updatedItems: AuditItem[]; answeredQuestions: Question[] } {
  const existingTokens = collectExistingTokens(replyText, currentAuditItems);
  const maskedReply = mask(replyText, false, [], {}, existingTokens).maskedText;

  const answeredQuestions: Question[] = [];
  const updatedItems = [...currentAuditItems];
  const indexedAnswers = new Map<number, { optionIndex: number; detail: string; quote: string }>();

  // Match explicit numbered choices like "1b", "2a", "1. b", "1 option b"
  const numberedAnswer = /(?:^|[^\p{L}\p{N}_])(\d+)\s*(?:[.)]\s*)?(?:option\s*)?([a-z])(?=$|[^\p{L}\p{N}_])/giu;
  const matches = [...maskedReply.matchAll(numberedAnswer)];

  for (const [index, match] of matches.entries()) {
    const questionIndex = Number(match[1]) - 1;
    const optionIndex = match[2].toLowerCase().charCodeAt(0) - 97;
    const start = match.index ?? 0;
    const code = match[0].match(/\d+\s*(?:[.)]\s*)?(?:option\s*)?[a-z]/i)?.[0] ?? match[0];
    const codeEnd = start + match[0].length;
    const nextStart = matches[index + 1]?.index ?? maskedReply.indexOf('\n', codeEnd);
    const detailEnd = nextStart < 0 ? maskedReply.length : nextStart;
    const detail = maskedReply.slice(codeEnd, detailEnd)
      .replace(/^[\s:=—-]+/u, '')
      .replace(/[,\s;]+$/u, '')
      .trim();
    if (questionIndex >= 0 && !indexedAnswers.has(questionIndex)) {
      indexedAnswers.set(questionIndex, { optionIndex, detail, quote: code.trim() });
    }
  }

  // Match unnumbered Hinglish/English letter picks like "option B", "b wala", "ऑप्शन b"
  const unnumberedLetterRe = wb(
    '(?:option|ऑप्शन)\\s*([a-z])|([a-z])\\s*(?:waal[aei]?|wal[aei]?|वाला|वाली)',
    'giu',
  );
  for (const match of maskedReply.matchAll(unnumberedLetterRe)) {
    // Skip if this occurrence was already captured inside a numbered match (e.g. "1 option b")
    const beforeSnippet = maskedReply.slice(Math.max(0, (match.index ?? 0) - 4), match.index ?? 0);
    if (/\d+\s*(?:[.)]\s*)?$/.test(beforeSnippet)) continue;

    const letter = (match[1] ?? match[2] ?? '').toLowerCase();
    if (!letter) continue;
    const optionIndex = letter.charCodeAt(0) - 97;
    const nextUnassigned = questions.findIndex((_, idx) => !indexedAnswers.has(idx));
    if (nextUnassigned !== -1) {
      indexedAnswers.set(nextUnassigned, {
        optionIndex,
        detail: '',
        quote: match[0].trim(),
      });
    }
  }

  const affirmativeQuestions = questions.filter((q, idx) => !indexedAnswers.has(idx) && findAffirmativeOption(q) !== undefined);
  const negativeQuestions = questions.filter((q, idx) => !indexedAnswers.has(idx) && findNegativeOption(q) !== undefined);

  const hasUnresolvedPhrase = UNRESOLVED_OR_NOT_SURE_RE.test(maskedReply);
  const asciiReply = toAsciiDigits(maskedReply.normalize('NFC'));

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
      // 1. Exact option text match
      for (const option of question.options) {
        if (option.toLowerCase().includes('not sure')) continue;
        const escaped = option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const match = new RegExp(
          `(^|[^\\p{L}\\p{M}\\p{N}_])(${escaped})(?=$|[^\\p{L}\\p{M}\\p{N}_])`,
          'iu',
        ).exec(maskedReply);
        if (match) {
          answer = option;
          quote = match[2];
          break;
        }
      }

      // 2. Timeline Hinglish / concrete date replies (e.g. "15 tak chahiye", "15 jan tak", "ha ji" on suggestedDate)
      if (!answer && question.fieldId === 'timeline' && !hasUnresolvedPhrase) {
        const dayOnly = parseDayOfMonthReplyDate(maskedReply, today);
        if (dayOnly) {
          answer = dayOnly.date;
          quote = dayOnly.quote;
        } else {
          const concreteMatch = CONCRETE_TIMELINE_SNIPPET_RE.exec(asciiReply);
          if (concreteMatch) {
            const snippet = maskedReply.slice(concreteMatch.index, concreteMatch.index + concreteMatch[0].length);
            if (hasConfirmedDateOrDuration(snippet)) {
              answer = snippet;
              quote = snippet;
            }
          }
        }
      }

      // 3. Budget amount replies (e.g. "budget 55 hazaar")
      if (!answer && question.fieldId === 'budget' && !hasUnresolvedPhrase) {
        const budgetMatch = BUDGET_AMOUNT_RE.exec(asciiReply);
        if (budgetMatch) {
          const fullQuote = maskedReply.slice(budgetMatch.index, budgetMatch.index + budgetMatch[0].length).trim();
          const offset = budgetMatch[0].indexOf(budgetMatch[1]);
          const amountText = maskedReply.slice(
            budgetMatch.index + offset,
            budgetMatch.index + offset + budgetMatch[1].length,
          ).trim();
          if (matchVague(fullQuote)?.field !== 'budget') {
            answer = amountText;
            quote = fullQuote;
          }
        }
      }

      // 4. Affirmative / Negative Hinglish replies when unambiguous ("haan theek hai", "ha ji", "nahi", "nhi chahiye")
      if (!answer && !hasUnresolvedPhrase) {
        const negMatch = NEGATIVE_RE.exec(maskedReply);
        const posMatch = AFFIRMATIVE_RE.exec(maskedReply);

        if (negMatch && negativeQuestions.length === 1 && negativeQuestions[0].id === question.id) {
          const negativeOption = findNegativeOption(question);
          if (negativeOption) {
            answer = negativeOption;
            quote = negMatch[0].trim();
          }
        } else if (
          posMatch &&
          !negMatch &&
          affirmativeQuestions.length === 1 &&
          affirmativeQuestions[0].id === question.id
        ) {
          const affirmativeOption = findAffirmativeOption(question);
          if (affirmativeOption) {
            answer = affirmativeOption;
            quote = posMatch[0].trim();
          }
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
