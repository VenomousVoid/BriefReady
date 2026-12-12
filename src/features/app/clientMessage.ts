import type { AuditItem, Question } from '../../types';
import { restore } from '../dhruv/privacyAdapter';

export function buildClientMessage(questions: Question[], tokenMap: Record<string, string>): string {
  const lines = [
    'Hi! Thanks for the project request.',
    '',
    'A few questions to help clarify the scope:',
    '',
  ];
  questions.forEach((question, index) => {
    const number = index + 1;
    lines.push(`${number}. ${restore(question.text, tokenMap)}`);
    question.options.forEach((option, optionIndex) => {
      lines.push(`   ${String.fromCharCode(97 + optionIndex)}) ${restore(option, tokenMap)}`);
    });
    const otherLetter = String.fromCharCode(97 + question.options.length);
    const notSureLetter = String.fromCharCode(98 + question.options.length);
    lines.push(`   ${otherLetter}) Other — reply as “${number}${otherLetter}: your detail”`);
    lines.push(`   ${notSureLetter}) Not sure`);
    lines.push('');
  });
  const firstOtherLetter = questions[0]
    ? String.fromCharCode(97 + questions[0].options.length)
    : undefined;
  lines.push(`Reply like: 1b, 2a.${firstOtherLetter ? ` For Other, use 1${firstOtherLetter}: your detail.` : ''}`);
  return lines.join('\n');
}

export type ItemChangeTag = 'New' | 'Updated';

export function computeItemChanges(
  previousItems: AuditItem[],
  nextItems: AuditItem[],
): Record<string, ItemChangeTag> {
  const changes: Record<string, ItemChangeTag> = {};
  const previousByField = new Map<string, AuditItem>();
  const previousById = new Map<string, AuditItem>();

  for (const item of previousItems) {
    previousById.set(item.id, item);
    if (item.field !== 'other') {
      previousByField.set(item.field, item);
    }
  }

  for (const item of nextItems) {
    const prev = item.field !== 'other'
      ? previousByField.get(item.field)
      : previousById.get(item.id);

    if (!prev) {
      changes[item.id] = 'New';
      continue;
    }

    if (
      prev.label !== item.label ||
      prev.value !== item.value ||
      prev.quote !== item.quote ||
      prev.source !== item.source
    ) {
      changes[item.id] = 'Updated';
    }
  }

  return changes;
}
