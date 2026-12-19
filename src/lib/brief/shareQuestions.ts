import type { Question } from '../../types';
import type { ShareQuestion } from '../../types/contracts';

export type ShareOption = ShareQuestion['options'][number];

export const OTHER_OPTION_ID = 'other';
export const OTHER_OPTION_LABEL = 'Other';
export const NOT_SURE_OPTION_ID = 'not-sure';
export const NOT_SURE_OPTION_LABEL = 'Not sure';

export function normalizeOptionLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isOtherOption(option: ShareOption): boolean {
  const normalizedId = option.id.trim().toLowerCase();
  const normalizedLabel = normalizeOptionLabel(option.label);
  return normalizedId === OTHER_OPTION_ID || normalizedLabel === 'other';
}

export function isNotSureOption(option: ShareOption): boolean {
  const normalizedId = option.id.trim().toLowerCase();
  const normalizedLabel = normalizeOptionLabel(option.label);
  return (
    normalizedId === NOT_SURE_OPTION_ID ||
    normalizedId === 'notsure' ||
    normalizedId === 'not_sure' ||
    normalizedLabel === 'not sure'
  );
}

/**
 * Normalizes ShareQuestion options so that:
 * - regular options are deduplicated by option id and normalized label (first wins)
 * - exactly one "Other" and one "Not sure" exist, always last, in that order
 */
export function normalizeShareOptions(options: ShareQuestion['options']): ShareQuestion['options'] {
  const regularOptions: ShareOption[] = [];
  const seenIds = new Set<string>([OTHER_OPTION_ID, NOT_SURE_OPTION_ID]);
  const seenLabels = new Set<string>(['other', 'not sure']);

  for (const option of options) {
    const id = option.id.trim();
    const label = option.label.trim();
    const normalizedLabel = normalizeOptionLabel(label);

    if (!id || !normalizedLabel) {
      continue;
    }

    if (isOtherOption({ id, label }) || isNotSureOption({ id, label })) {
      continue;
    }

    if (seenIds.has(id) || seenLabels.has(normalizedLabel)) {
      continue;
    }

    seenIds.add(id);
    seenLabels.add(normalizedLabel);
    regularOptions.push({ id, label });
  }

  return [
    ...regularOptions,
    { id: OTHER_OPTION_ID, label: OTHER_OPTION_LABEL },
    { id: NOT_SURE_OPTION_ID, label: NOT_SURE_OPTION_LABEL },
  ];
}

export function buildShareQuestion(
  question: Pick<Question, 'id' | 'text' | 'options'>,
): ShareQuestion {
  return {
    id: question.id,
    text: question.text,
    options: normalizeShareOptions(
      question.options.map((opt) => ({ id: opt, label: opt })),
    ),
  };
}

export function buildShareQuestions(
  questions: Array<Pick<Question, 'id' | 'text' | 'options'>>,
): ShareQuestion[] {
  return questions.map(buildShareQuestion);
}
