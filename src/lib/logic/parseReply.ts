import type { Question, AuditItem } from '../../types';

/**
 * Parse client reply text and match answers to questions
 * Returns updated audit items with new answers
 */
export function parseReply(
  replyText: string,
  questions: Question[],
  currentAuditItems: AuditItem[]
): { updatedItems: AuditItem[]; answeredQuestions: Question[] } {
  const lines = replyText.toLowerCase().split('\n').map((l) => l.trim());
  const answeredQuestions: Question[] = [];
  const updatedItems = [...currentAuditItems];

  // Simple pattern matching for answers
  for (const question of questions) {
    // Look for answers in the reply
    for (const option of question.options) {
      const optionLower = option.toLowerCase();
      const found = lines.some((line) => line.includes(optionLower));

      if (found) {
        // Update the question with the answer
        answeredQuestions.push({ ...question, answer: option });

        // Update corresponding audit item by field
        const itemIndex = updatedItems.findIndex((item) => item.field === question.fieldId);
        if (itemIndex !== -1) {
          updatedItems[itemIndex] = {
            ...updatedItems[itemIndex],
            label: 'Confirmed',
            value: option,
            source: 'client_reply',
          };
        } else {
          // Create new audit item if it doesn't exist
          updatedItems.push({
            id: question.id,
            field: question.fieldId,
            title: question.text,
            label: 'Confirmed',
            value: option,
            source: 'client_reply',
          });
        }
        break;
      }
    }
  }

  return { updatedItems, answeredQuestions };
}
