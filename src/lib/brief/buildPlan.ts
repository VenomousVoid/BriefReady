import type { AuditItem, ExtractResponse, Label, ProjectType, Question } from '../../types';
import { isTimelineItemConfirmed } from '../logic/deadline';
import { isContactDetailItem, isDeferredItem } from '../logic/itemClassification';
import { normalizeQuote } from '../logic/normalize';
import { buildQuestions } from '../logic/questions';

export interface TodoTask {
  id: string;
  sourceItemId?: string;
  text: string;
  done: boolean;
}

export interface AssumedSummaryItem {
  id: string;
  title: string;
  value: string;
}

const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  website: 'Website project',
  app: 'App project',
  logo: 'Logo design project',
  generic: 'Project',
};

const PROJECT_TYPE_SHORT_LABELS: Record<ProjectType, string> = {
  website: 'Website',
  app: 'App',
  logo: 'Logo',
  generic: 'General',
};

export interface DashboardBriefSummary {
  projectTypeLabel: string;
  featuresSummary: string;
  deadlineLabel: string;
  subtitle: string;
}

const FIELD_TASK_TEMPLATES: Record<string, (value: string, item: AuditItem) => string> = {
  website: (val) => `Build website: ${val}`,
  deliverables: (val) => `Deliver: ${val}`,
  pages: (val) => `Set up pages: ${val}`,
  content: (val) => `Content (text and images): ${val}`,
  hosting: (val) => `Set up domain and hosting: ${val}`,
  contact: (val, item) =>
    isContactDetailItem({ text: val, quote: item.quote ?? '', field: item.field })
      ? `Save client contact details: ${val}`
      : `Set up contact or booking: ${val}`,
  payments: (val) => `Set up online payments: ${val}`,
  style: (val) => `Apply style: ${val}`,
  timeline: (val) => `Deliver by confirmed deadline: ${val}`,
  budget: (val) => `Work within confirmed budget: ${val}`,
  platform: (val) => `Build for platform: ${val}`,
  login: (val) => `Set up user accounts: ${val}`,
  admin: (val) => `Set up content updates: ${val}`,
  usage: (val) => `Prepare logo for usage: ${val}`,
  concepts: (val) => `Create design concepts: ${val}`,
  files: (val) => `Prepare file formats: ${val}`,
  revisions: (val) => `Include revisions: ${val}`,
};

function isSameText(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return normalizeQuote(a) === normalizeQuote(b);
}

export function getConfirmedItems(items: AuditItem[]): AuditItem[] {
  return items.filter((item) => !item.deferred && item.label === 'Confirmed');
}

export function getAssumedItems(items: AuditItem[]): AssumedSummaryItem[] {
  return items
    .filter((item) => !item.deferred && item.label === 'Assumed')
    .map((item) => ({
      id: item.id,
      title: item.title,
      value: item.value?.trim() || 'Assumed',
    }));
}

export function getConfirmedDeadline(items: AuditItem[]): string {
  const deadlineItem = items.find((item) => isTimelineItemConfirmed(item));
  return deadlineItem?.value?.trim() || deadlineItem?.quote?.trim() || '';
}

export function hasConfirmedDeadline(items: AuditItem[]): boolean {
  return items.some((item) => isTimelineItemConfirmed(item));
}

/**
 * Returns questions that are truly open: not answered, not settled by "Client confirmed this",
 * not settled by "Use assumption", not deferred, and the corresponding audit item is still Missing or Unclear.
 * This is the single source of truth for "N questions left" count, question cards, and link snapshots.
 */
export function getOpenQuestions(questions: Question[], auditItems: AuditItem[]): Question[] {
  const deadlineConfirmed = hasConfirmedDeadline(auditItems);
  return questions.filter((question) => {
    // Question already answered (by "Client confirmed this" button)
    if (question.answer) {
      return false;
    }

    if (question.fieldId === 'timeline') {
      return !deadlineConfirmed;
    }

    const item = auditItems.find((candidate) => candidate.field === question.fieldId);
    
    // Question has no corresponding audit item, or item is deferred, or already Confirmed/Assumed
    return Boolean(
      item &&
        !item.deferred &&
        (item.label === 'Missing' || item.label === 'Unclear'),
    );
  });
}

/** @deprecated Use getOpenQuestions instead. Kept for backward compatibility. */
export function getPendingQuestions(questions: Question[], auditItems: AuditItem[]): Question[] {
  return getOpenQuestions(questions, auditItems);
}

export function hasPendingBriefWork(questions: Question[], auditItems: AuditItem[]): boolean {
  return !hasConfirmedDeadline(auditItems) || getPendingQuestions(questions, auditItems).length > 0;
}

export function buildDashboardBriefSummary(
  projectType: ProjectType,
  auditItems: AuditItem[],
  extractResponse: ExtractResponse | null,
  tokenMap: Record<string, string>,
  restoreFn: (value: string, map: Record<string, string>) => string,
): DashboardBriefSummary {
  const restoredAuditItems = auditItems.map((item) => ({
    ...item,
    title: restoreFn(item.title, tokenMap),
    value: item.value === undefined ? undefined : restoreFn(item.value, tokenMap),
    quote: item.quote === undefined ? undefined : restoreFn(item.quote, tokenMap),
  }));

  const featureCandidates: string[] = [];
  const seen = new Set<string>();

  const pushFeature = (raw: string | undefined) => {
    const trimmed = raw?.trim();
    if (!trimmed) return;
    const key = normalizeQuote(trimmed);
    if (!key || seen.has(key)) return;
    seen.add(key);
    featureCandidates.push(trimmed);
  };

  for (const item of extractResponse?.items ?? []) {
    if ((item.category === 'deliverable' || item.category === 'feature') && !isDeferredItem(item)) {
      pushFeature(restoreFn(item.text, tokenMap));
    }
  }

  for (const item of restoredAuditItems) {
    if (
      !item.deferred &&
      item.label === 'Confirmed' &&
      item.field !== 'timeline' &&
      item.field !== 'budget'
    ) {
      pushFeature(item.value?.trim() || item.title);
    }
  }

  const projectTypeLabel = PROJECT_TYPE_SHORT_LABELS[projectType] ?? 'General';
  const topFeatures = featureCandidates.slice(0, 3);
  const featuresSummary = topFeatures.length > 0
    ? `${topFeatures.join(', ')}${featureCandidates.length > 3 ? ` (+${featureCandidates.length - 3} more)` : ''}`
    : 'No main features yet';
  const deadline = getConfirmedDeadline(restoredAuditItems);
  const deadlineLabel = deadline ? `Deadline: ${deadline}` : 'No confirmed deadline';

  return {
    projectTypeLabel,
    featuresSummary,
    deadlineLabel,
    subtitle: `${projectTypeLabel} · ${featuresSummary} · ${deadlineLabel}`,
  };
}

export function buildProjectDescription(
  projectType: ProjectType,
  items: AuditItem[],
): string {
  const confirmed = getConfirmedItems(items);
  const assumed = getAssumedItems(items);
  const deadline = getConfirmedDeadline(items);

  if (confirmed.length === 0) {
    return `${PROJECT_TYPE_LABELS[projectType]} with no confirmed requirements yet.`;
  }

  const primary = confirmed.find(
    (item) => item.field === 'website' || item.field === 'deliverables',
  );
  const primaryValue = primary?.value?.trim();

  const headerSentence = primaryValue
    ? `${PROJECT_TYPE_LABELS[projectType]}: ${primaryValue}.`
    : `${PROJECT_TYPE_LABELS[projectType]} based on confirmed client details.`;

  const detailClauses: string[] = [];
  for (const item of confirmed) {
    if (primary && item.id === primary.id) continue;
    if (item.field === 'timeline') continue;
    const val = item.value?.trim();
    if (!val) {
      detailClauses.push(item.title);
    } else if (isSameText(item.title, val)) {
      detailClauses.push(item.title);
    } else {
      detailClauses.push(`${item.title} (${val})`);
    }
  }

  const sentences = [headerSentence];

  if (detailClauses.length > 0) {
    sentences.push(`Confirmed scope: ${detailClauses.join(', ')}.`);
  }

  if (deadline) {
    sentences.push(`Confirmed deadline: ${deadline}.`);
  }

  if (assumed.length > 0) {
    sentences.push(
      `${assumed.length} ${assumed.length === 1 ? 'item is' : 'items are'} listed separately as Assumed.`,
    );
  }

  return sentences.join(' ');
}

export function buildTodoTasks(items: AuditItem[]): TodoTask[] {
  const confirmed = getConfirmedItems(items);

  return confirmed.map((item, index) => {
    const val = item.value?.trim();
    const template = FIELD_TASK_TEMPLATES[item.field];
    let text: string;

    if (template && val) {
      text = template(val, item);
    } else if (!val || isSameText(item.title, val)) {
      text = item.title;
    } else {
      text = `${item.title}: ${val}`;
    }

    return {
      id: `todo-${item.id}-${index + 1}`,
      sourceItemId: item.id,
      text,
      done: false,
    };
  });
}

export function syncTodoTasks(
  existingTasks: TodoTask[] | null,
  items: AuditItem[],
  dismissedSourceIds: string[] = [],
): TodoTask[] {
  const generated = buildTodoTasks(items);
  const dismissed = new Set(dismissedSourceIds);
  if (!existingTasks) {
    return generated.filter((task) => !task.sourceItemId || !dismissed.has(task.sourceItemId));
  }

  const generatedBySourceId = new Map<string, TodoTask>();
  for (const task of generated) {
    if (task.sourceItemId) {
      generatedBySourceId.set(task.sourceItemId, task);
    }
  }

  const nextTasks: TodoTask[] = [];
  const seenSourceIds = new Set<string>();

  for (const existing of existingTasks) {
    if (!existing.sourceItemId) {
      nextTasks.push(existing);
      continue;
    }
    if (generatedBySourceId.has(existing.sourceItemId) && !dismissed.has(existing.sourceItemId)) {
      seenSourceIds.add(existing.sourceItemId);
      nextTasks.push(existing);
    }
  }

  for (const task of generated) {
    if (
      task.sourceItemId &&
      !seenSourceIds.has(task.sourceItemId) &&
      !dismissed.has(task.sourceItemId)
    ) {
      nextTasks.push(task);
    }
  }

  return nextTasks;
}

export function applyAssumptionToAuditItems(
  items: AuditItem[],
  question: Question,
): AuditItem[] {
  if (!question.assumption || question.fieldId === 'timeline') return items;
  return items.map((item) => {
    if (item.field !== question.fieldId) return item;
    if (item.label === 'Assumed') return item;
    return {
      ...item,
      previousLabel: item.label,
      ...(item.value !== undefined ? { previousValue: item.value } : {}),
      previousSource: item.source,
      label: 'Assumed',
      value: question.assumption,
      source: 'user',
    };
  });
}

export function undoAssumptionInState(
  items: AuditItem[],
  questions: Question[],
  targetItemId: string,
): { auditItems: AuditItem[]; questions: Question[] } {
  const target = items.find((item) => item.id === targetItemId);
  if (!target || target.label !== 'Assumed') {
    return { auditItems: items, questions };
  }

  const hasRecordedPrevious = target.previousLabel !== undefined;
  const fallbackLabel: Label = target.quote?.trim() ? 'Unclear' : 'Missing';
  const restoredLabel = target.previousLabel ?? fallbackLabel;
  const restoredValue = hasRecordedPrevious
    ? target.previousValue
    : (target.quote?.trim() ? target.quote : undefined);
  const restoredSource =
    target.previousSource ?? (target.quote?.trim() ? 'request' : 'checklist');

  const nextItems = items.map((item) => {
    if (item.id !== targetItemId) return item;
    return {
      id: item.id,
      field: item.field,
      title: item.title,
      label: restoredLabel,
      source: restoredSource,
      ...(restoredValue !== undefined ? { value: restoredValue } : {}),
      ...(item.quote !== undefined ? { quote: item.quote } : {}),
      ...(item.deferred !== undefined ? { deferred: item.deferred } : {}),
    };
  });

  let foundQuestion = false;
  let nextQuestions = questions.map((question) => {
    if (question.fieldId !== target.field) return question;
    foundQuestion = true;
    if (question.answer === undefined) return question;
    const { answer: _removed, ...rest } = question;
    return rest;
  });

  if (!foundQuestion) {
    const rebuilt = buildQuestions(nextItems).find((q) => q.fieldId === target.field);
    if (rebuilt) {
      nextQuestions = [...nextQuestions, rebuilt];
    }
  }

  return {
    auditItems: nextItems,
    questions: nextQuestions,
  };
}
