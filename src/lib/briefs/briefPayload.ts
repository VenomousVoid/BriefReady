import type { ItemChangeTag } from '../../features/app/clientMessage';
import { mask } from '../../features/dhruv/privacyAdapter';
import type { TodoTask } from '../brief/buildPlan';
import type { ScopeDiffItem } from '../logic/scopeDiff';
import type { AuditItem, ExtractResponse, ProjectType, Question } from '../../types';
import { serializeTokenMap } from './tokenMapStorage';
import { BriefVersionSchema, type BriefVersion } from '../../types/contracts';

const TOKEN_FIND_RE = /\[\[[A-Z_]+_\d+\]\]/g;

export interface SavedBriefPayload {
  title: string;
  project_type: ProjectType;
  masked_request: string;
  masked_replies: string[];
  extract_response: ExtractResponse;
  audit_items: AuditItem[];
  versions?: BriefVersion[];
  questions: Question[];
  agreed_items: AuditItem[];
  scope_changes: ScopeDiffItem[];
  item_changes: Record<string, ItemChangeTag>;
  draft_answers: Record<string, string>;
  other_drafts: Record<string, string>;
  manual_notes: string;
  manual_fallback: boolean;
  mask_amounts: boolean;
  todo_tasks?: TodoTask[] | null;
  dismissed_todo_source_ids?: string[];
}

export interface SavedBriefRecord extends SavedBriefPayload {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface BuildBriefSaveInput {
  rawText: string;
  maskedReplies: string[];
  extractResponse: ExtractResponse;
  auditItems: AuditItem[];
  versions?: BriefVersion[];
  questions: Question[];
  agreedItems: AuditItem[];
  scopeChanges: ScopeDiffItem[];
  itemChanges: Record<string, ItemChangeTag>;
  draftAnswers: Record<string, string>;
  otherDrafts: Record<string, string>;
  manualNotes: string;
  manualFallback: boolean;
  maskAmounts: boolean;
  customValues: string[];
  tokenMap: Record<string, string>;
  todoTasks?: TodoTask[] | null;
  dismissedTodoSourceIds?: string[];
}

export function extractTokensFromValue(input: unknown): string[] {
  const found = new Set<string>();

  function visit(node: unknown) {
    if (typeof node === 'string') {
      const matches = node.match(TOKEN_FIND_RE);
      if (matches) {
        for (const token of matches) {
          found.add(token);
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (node && typeof node === 'object') {
      for (const val of Object.values(node as Record<string, unknown>)) {
        visit(val);
      }
    }
  }

  visit(input);
  return [...found];
}

export function findMissingTokens(
  input: unknown,
  tokenMap: Record<string, string>,
): string[] {
  return extractTokensFromValue(input).filter((token) => !(token in tokenMap));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceRemainingKnownValues(
  text: string,
  tokenMap: Record<string, string>,
): string {
  const entries = Object.entries(tokenMap)
    .filter(([, value]) => typeof value === 'string' && value.trim().length >= 2)
    .sort((a, b) => b[1].length - a[1].length);

  let next = text;
  for (const [token, rawValue] of entries) {
    const value = rawValue.trim();
    if (!value) continue;
    // Skip PERSON values here because maskText already handles non-ambiguous full/part PERSON matching.
    if (token.startsWith('[[PERSON_')) {
      const fullRegex = new RegExp(`\\b${escapeRegExp(value)}\\b`, 'gi');
      next = next.replace(fullRegex, token);
      continue;
    }
    const exactRegex = new RegExp(escapeRegExp(value), 'g');
    next = next.replace(exactRegex, token);
  }
  return next;
}

export function reMaskText(
  text: string,
  maskAmounts: boolean,
  customValues: string[],
  workingTokenMap: Record<string, string>,
  existingTokens: string[],
): string {
  if (!text) return text;

  const currentTokens = [
    ...new Set([...existingTokens, ...extractTokensFromValue(text), ...Object.keys(workingTokenMap)]),
  ];
  const result = mask(text, maskAmounts, customValues, workingTokenMap, currentTokens);

  for (const [token, value] of Object.entries(result.tokenMap)) {
    if (typeof value === 'string' && value.length > 0) {
      workingTokenMap[token] = value;
    }
  }

  return replaceRemainingKnownValues(result.maskedText, workingTokenMap);
}

function reMaskAuditItem(
  item: AuditItem,
  maskAmounts: boolean,
  customValues: string[],
  workingTokenMap: Record<string, string>,
  existingTokens: string[],
): AuditItem {
  return {
    ...item,
    title: reMaskText(item.title, maskAmounts, customValues, workingTokenMap, existingTokens),
    ...(item.value !== undefined
      ? { value: reMaskText(item.value, maskAmounts, customValues, workingTokenMap, existingTokens) }
      : {}),
    ...(item.quote !== undefined
      ? { quote: reMaskText(item.quote, maskAmounts, customValues, workingTokenMap, existingTokens) }
      : {}),
    ...(item.previousValue !== undefined
      ? {
          previousValue: reMaskText(
            item.previousValue,
            maskAmounts,
            customValues,
            workingTokenMap,
            existingTokens,
          ),
        }
      : {}),
  };
}

function reMaskQuestion(
  question: Question,
  maskAmounts: boolean,
  customValues: string[],
  workingTokenMap: Record<string, string>,
  existingTokens: string[],
): Question {
  return {
    ...question,
    text: reMaskText(question.text, maskAmounts, customValues, workingTokenMap, existingTokens),
    options: question.options.map((opt) =>
      reMaskText(opt, maskAmounts, customValues, workingTokenMap, existingTokens),
    ),
    ...(question.assumption !== undefined
      ? {
          assumption: reMaskText(
            question.assumption,
            maskAmounts,
            customValues,
            workingTokenMap,
            existingTokens,
          ),
        }
      : {}),
    ...(question.answer !== undefined
      ? {
          answer: reMaskText(
            question.answer,
            maskAmounts,
            customValues,
            workingTokenMap,
            existingTokens,
          ),
        }
      : {}),
  };
}

function reMaskScopeDiff(
  diff: ScopeDiffItem,
  maskAmounts: boolean,
  customValues: string[],
  workingTokenMap: Record<string, string>,
  existingTokens: string[],
): ScopeDiffItem {
  return {
    ...diff,
    title: reMaskText(diff.title, maskAmounts, customValues, workingTokenMap, existingTokens),
    quote: reMaskText(diff.quote, maskAmounts, customValues, workingTokenMap, existingTokens),
    ...(diff.previous !== undefined
      ? {
          previous: reMaskText(
            diff.previous,
            maskAmounts,
            customValues,
            workingTokenMap,
            existingTokens,
          ),
        }
      : {}),
  };
}

function reMaskRecord(
  record: Record<string, string>,
  maskAmounts: boolean,
  customValues: string[],
  workingTokenMap: Record<string, string>,
  existingTokens: string[],
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    next[key] = reMaskText(value, maskAmounts, customValues, workingTokenMap, existingTokens);
  }
  return next;
}

export function deriveBriefTitle(
  maskedRequest: string,
  extractResponse: ExtractResponse,
  auditItems: AuditItem[],
): string {
  const deliverable = extractResponse.items.find(
    (item) => item.category === 'deliverable' && item.text.trim(),
  );
  if (deliverable) {
    return deliverable.text.trim().slice(0, 80);
  }

  const confirmedFirst = auditItems.find(
    (item) => item.label === 'Confirmed' && item.value?.trim(),
  );
  if (confirmedFirst?.value) {
    return confirmedFirst.value.trim().slice(0, 80);
  }

  const firstLine = maskedRequest
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (firstLine) {
    return firstLine.length > 72 ? `${firstLine.slice(0, 69).trimEnd()}...` : firstLine;
  }

  const fallbackByType: Record<ProjectType, string> = {
    website: 'Website brief',
    app: 'App brief',
    logo: 'Logo brief',
    generic: 'Untitled brief',
  };
  return fallbackByType[extractResponse.projectType] ?? 'Untitled brief';
}

export function buildBriefSavePayload(
  input: BuildBriefSaveInput,
): { payload: SavedBriefPayload; tokenMap: Record<string, string> } {
  const workingTokenMap = serializeTokenMap(input.tokenMap);
  const existingTokens = extractTokensFromValue([
    Object.keys(workingTokenMap),
    input.rawText,
    input.maskedReplies,
    input.extractResponse,
    input.auditItems,
    input.versions ?? [],
    input.questions,
    input.agreedItems,
    input.scopeChanges,
    input.draftAnswers,
    input.otherDrafts,
    input.manualNotes,
    input.todoTasks,
  ]);

  const remask = (text: string) =>
    reMaskText(text, input.maskAmounts, input.customValues, workingTokenMap, existingTokens);

  const maskedRequest = remask(input.rawText);
  const maskedReplies = input.maskedReplies.map((reply) => remask(reply));
  const extractResponse: ExtractResponse = {
    projectType: input.extractResponse.projectType,
    items: input.extractResponse.items.map((item) => ({
      ...item,
      text: remask(item.text),
      quote: remask(item.quote),
    })),
  };
  const auditItems = input.auditItems.map((item) =>
    reMaskAuditItem(item, input.maskAmounts, input.customValues, workingTokenMap, existingTokens),
  );
  const versions = (input.versions ?? []).map((version) => BriefVersionSchema.parse({
    ...version,
    items: version.items.map((item) => ({
      ...item,
      text: remask(item.text),
      quote: remask(item.quote),
    })),
  }));
  const agreedItems = input.agreedItems.map((item) =>
    reMaskAuditItem(item, input.maskAmounts, input.customValues, workingTokenMap, existingTokens),
  );
  const questions = input.questions.map((question) =>
    reMaskQuestion(
      question,
      input.maskAmounts,
      input.customValues,
      workingTokenMap,
      existingTokens,
    ),
  );
  const scopeChanges = input.scopeChanges.map((diff) =>
    reMaskScopeDiff(diff, input.maskAmounts, input.customValues, workingTokenMap, existingTokens),
  );
  const draftAnswers = reMaskRecord(
    input.draftAnswers,
    input.maskAmounts,
    input.customValues,
    workingTokenMap,
    existingTokens,
  );
  const otherDrafts = reMaskRecord(
    input.otherDrafts,
    input.maskAmounts,
    input.customValues,
    workingTokenMap,
    existingTokens,
  );
  const manualNotes = remask(input.manualNotes);
  const title = remask(deriveBriefTitle(maskedRequest, extractResponse, auditItems));
  const todoTasks: TodoTask[] | null = Array.isArray(input.todoTasks)
    ? input.todoTasks.map((task) => ({
        id: task.id,
        ...(task.sourceItemId ? { sourceItemId: task.sourceItemId } : {}),
        text: remask(task.text),
        done: Boolean(task.done),
      }))
    : null;
  const dismissedTodoSourceIds = Array.isArray(input.dismissedTodoSourceIds)
    ? [...input.dismissedTodoSourceIds]
    : [];

  return {
    payload: {
      title,
      project_type: extractResponse.projectType,
      masked_request: maskedRequest,
      masked_replies: maskedReplies,
      extract_response: extractResponse,
      audit_items: auditItems,
      versions,
      questions,
      agreed_items: agreedItems,
      scope_changes: scopeChanges,
      item_changes: { ...input.itemChanges },
      draft_answers: draftAnswers,
      other_drafts: otherDrafts,
      manual_notes: manualNotes,
      manual_fallback: input.manualFallback,
      mask_amounts: input.maskAmounts,
      todo_tasks: todoTasks,
      dismissed_todo_source_ids: dismissedTodoSourceIds,
    },
    tokenMap: workingTokenMap,
  };
}
