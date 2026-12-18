/**
 * Pure function to merge all client answers in one pass.
 * Returns new audit items and answered questions without mutating inputs.
 */

import type { AuditItem, Question } from '../../types';
import type { ClientAnswer, ShareQuestion } from '../../types/contracts';
import { hasConfirmedDateOrDuration } from '../logic/deadline';

export interface MergeResult {
  updatedItems: AuditItem[];
  answeredQuestions: Question[];
  mergedCount: number;
  leftOpenCount: number;
  skippedCount: number;
}

/**
 * Merges all client answers into the brief state in a single pass.
 * 
 * @param auditItems - Current audit items (not mutated)
 * @param questions - Current questions (not mutated)
 * @param storedQuestions - Question snapshot from the link (with stable ids)
 * @param clientAnswers - Answers from the client
 * @returns New state with merged answers
 */
export function mergeClientAnswers(
  auditItems: AuditItem[],
  questions: Question[],
  storedQuestions: ShareQuestion[],
  clientAnswers: ClientAnswer[],
): MergeResult {
  // Build lookup maps
  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const answerMap = new Map(clientAnswers.map((a) => [a.questionId, a]));
  const storedQuestionMap = new Map(storedQuestions.map((sq) => [sq.id, sq]));

  let mergedCount = 0;
  let leftOpenCount = 0;
  let skippedCount = 0;

  // Count skipped answers (answers for questions no longer in the brief)
  for (const answer of clientAnswers) {
    const question = questionMap.get(answer.questionId);
    if (!question) {
      skippedCount++;
    }
  }

  // Build new audit items in one pass
  const updatedItems: AuditItem[] = auditItems.map((item) => {
    // Find if there's a question for this field
    const question = questions.find((q) => q.fieldId === item.field);
    if (!question) return item;

    // Find if client answered this question
    const answer = answerMap.get(question.id);
    if (!answer) return item;

    const storedQuestion = storedQuestionMap.get(question.id);
    if (!storedQuestion) {
      return item;
    }

    // "Not sure" -> stays open
    if (answer.notSure) {
      leftOpenCount++;
      return item;
    }

    let confirmedValue: string | undefined;

    // "Other" with text -> confirm with that text
    if (answer.otherText) {
      confirmedValue = answer.otherText.trim();
    }
    // Option selected -> find the label from stored snapshot
    else if (answer.optionId) {
      // Check if it's the synthetic "other" or "not-sure" option
      if (answer.optionId === 'not-sure') {
        leftOpenCount++;
        return item;
      }
      
      // Find the option label from the stored snapshot
      const option = storedQuestion.options.find((opt) => opt.id === answer.optionId);
      if (option) {
        // For 'other' option, check if there's otherText (shouldn't happen but be defensive)
        if (option.id === 'other' && !answer.otherText) {
          leftOpenCount++;
          return item;
        }
        confirmedValue = option.label;
      }
    }

    // If no valid value, leave open
    if (!confirmedValue) {
      leftOpenCount++;
      return item;
    }

    // For timeline, validate it has a concrete date/duration
    if (question.fieldId === 'timeline' && !hasConfirmedDateOrDuration(confirmedValue)) {
      leftOpenCount++;
      return item;
    }

    // If already Confirmed with the same value, don't count as merged (idempotency)
    if (item.label === 'Confirmed' && item.value === confirmedValue) {
      return item;
    }

    // Confirm the item
    mergedCount++;
    return {
      id: item.id,
      field: item.field,
      title: item.title,
      label: 'Confirmed' as const,
      value: confirmedValue,
      source: 'user' as const,
      deferred: false,
      ...(item.quote ? { quote: item.quote } : {}),
    };
  });

  // Build answered questions list (questions that got Confirmed)
  const answeredQuestions: Question[] = [];
  for (const question of questions) {
    const answer = answerMap.get(question.id);
    if (!answer) continue;

    const storedQuestion = storedQuestionMap.get(question.id);
    if (!storedQuestion) continue;

    // Skip "Not sure"
    if (answer.notSure) continue;

    let confirmedValue: string | undefined;
    if (answer.otherText) {
      confirmedValue = answer.otherText.trim();
    } else if (answer.optionId && answer.optionId !== 'other' && answer.optionId !== 'not-sure') {
      const option = storedQuestion.options.find((opt) => opt.id === answer.optionId);
      if (option) {
        confirmedValue = option.label;
      }
    }

    if (!confirmedValue) continue;
    if (question.fieldId === 'timeline' && !hasConfirmedDateOrDuration(confirmedValue)) continue;

    answeredQuestions.push({
      ...question,
      answer: confirmedValue,
    });
  }

  return {
    updatedItems,
    answeredQuestions,
    mergedCount,
    leftOpenCount,
    skippedCount,
  };
}
