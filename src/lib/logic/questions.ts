import type { AuditItem, Question, Tier } from '../../types';
import { CHECKLISTS } from './checklists';
import { isTimelineItemConfirmed, parseHinglishRelativeDate } from './deadline';
import { matchVague } from './vagueWords';

const MAX_MUST_QUESTIONS = 5;

export const QUESTION_TIER_LABELS: Record<Tier, string> = {
  must: 'Must ask',
  should: 'Should ask',
  assume: 'Can assume',
};

/**
 * Build questions from Missing and Unclear items.
 * Deadline (timeline) is required: if there is no confirmed date or duration
 * (including if timeline is Assumed or missing), always ask.
 */
export function buildQuestions(items: AuditItem[], today: Date = new Date()): Question[] {
  const questions: Question[] = [];
  let hasTimelineQuestion = false;
  const hasConfirmedDeadline = items.some((item) => isTimelineItemConfirmed(item));

  for (const item of items) {
    const isRequiredTimeline = item.field === 'timeline' && !isTimelineItemConfirmed(item);

    if (!isRequiredTimeline && item.label !== 'Missing' && item.label !== 'Unclear') {
      continue;
    }
    if (item.field === 'timeline' && !isRequiredTimeline) {
      continue;
    }

    // Find the checklist field or vague word
    let ask: string | undefined;
    let options: string[] | undefined;
    let assume: string | undefined;
    let price = 0;
    let time = 0;

    // Check if it's a vague word match
    const vague = item.value
      ? matchVague(item.value + ' ' + (item.quote || ''))
      : undefined;

    if (vague?.ask && vague.options) {
      ask = vague.ask;
      options = vague.options;
    }

    // Look up the field in checklists (try all project types)
    for (const checklist of Object.values(CHECKLISTS)) {
      const field = checklist.find((f) => f.id === item.field);
      if (field) {
        if (!ask) ask = field.ask;
        if (!options) options = field.options;
        // Never allow an assumption for deadline
        assume = item.field === 'timeline' ? undefined : field.assume;
        price = field.price;
        time = field.time;
        break;
      }
    }

    // Skip if we don't have ask/options
    if (!ask || !options) {
      continue;
    }

    const relativeTimeline = item.field === 'timeline'
      ? parseHinglishRelativeDate(`${item.value ?? ''} ${item.quote ?? ''}`, today)
      : undefined;

    // Determine tier
    let tier: Tier;
    if (item.field === 'timeline') {
      tier = 'must';
      hasTimelineQuestion = true;
    } else if (assume && price < 2 && time < 2) {
      tier = 'assume';
    } else if (price + time >= 3) {
      tier = 'must';
    } else {
      tier = 'should';
    }

    questions.push({
      id: item.id,
      fieldId: item.field,
      text: ask,
      options,
      tier,
      ...(assume ? { assumption: assume } : {}),
      ...(relativeTimeline
        ? {
            suggestedDate: relativeTimeline.suggestedDate,
            suggestedDateLabel: relativeTimeline.phrase,
          }
        : {}),
    });
  }

  if (items.length > 0 && !hasConfirmedDeadline && !hasTimelineQuestion) {
    const timelineField = CHECKLISTS.website.find((f) => f.id === 'timeline');
    if (timelineField) {
      questions.push({
        id: 'timeline',
        fieldId: 'timeline',
        text: timelineField.ask,
        options: timelineField.options,
        tier: 'must',
      });
    }
  }

  // Limit 'must' questions to MAX_MUST_QUESTIONS
  const mustQuestions = questions.filter((q) => q.tier === 'must');
  const shouldQuestions = questions.filter((q) => q.tier === 'should');
  const assumeQuestions = questions.filter((q) => q.tier === 'assume');

  // Sort must by price+time descending
  mustQuestions.sort((a, b) => {
    const aScore = getFieldScore(a.fieldId);
    const bScore = getFieldScore(b.fieldId);
    return bScore - aScore;
  });

  // If too many 'must', downgrade extras to 'should' (never downgrade timeline if possible)
  if (mustQuestions.length > MAX_MUST_QUESTIONS) {
    const extras = mustQuestions.splice(MAX_MUST_QUESTIONS);
    for (const q of extras) {
      q.tier = 'should';
      shouldQuestions.push(q);
    }
  }

  // Sort should by price+time descending
  shouldQuestions.sort((a, b) => {
    const aScore = getFieldScore(a.fieldId);
    const bScore = getFieldScore(b.fieldId);
    return bScore - aScore;
  });

  return [...mustQuestions, ...shouldQuestions, ...assumeQuestions];
}

function getFieldScore(fieldId: string): number {
  for (const checklist of Object.values(CHECKLISTS)) {
    const field = checklist.find((f) => f.id === fieldId);
    if (field) {
      return field.price + field.time;
    }
  }
  return 0;
}
