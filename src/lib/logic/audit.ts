import type { ExtractResponse, AuditItem } from '../../types';
import { CHECKLISTS } from './checklists';
import { matchVague } from './vagueWords';

/**
 * Convert ExtractResponse into AuditItems, labeling each as Confirmed/Unclear/Missing
 */
export function audit(response: ExtractResponse): AuditItem[] {
  const result: AuditItem[] = [];
  const checklist = CHECKLISTS[response.projectType];
  const usedFieldIds = new Set<string>();

  // Process extracted items
  for (const item of response.items) {
    usedFieldIds.add(item.field);

    const isVague = matchVague(item.text + ' ' + item.quote) !== undefined;
    const label = item.unclear || isVague ? 'Unclear' : 'Confirmed';

    const field = checklist.find((f) => f.id === item.field);
    const title = field ? field.title : item.text;

    result.push({
      id: item.id,
      field: item.field,
      title,
      label,
      value: item.text,
      quote: item.quote,
      source: 'request',
    });
  }

  // Add missing checklist fields
  for (const field of checklist) {
    if (!usedFieldIds.has(field.id)) {
      result.push({
        id: field.id,
        field: field.id,
        title: field.title,
        label: 'Missing',
        source: 'checklist',
      });
    }
  }

  return result;
}
