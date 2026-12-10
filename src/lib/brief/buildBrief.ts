import type { AuditItem } from '../../types';

export function buildBrief(items: AuditItem[]): string {
  const confirmed = items.filter((item) => item.label === 'Confirmed' && item.value?.trim());
  const toBeConfirmed = items.filter((item) =>
    item.label === 'Unclear' || item.label === 'Missing' ||
    (item.label === 'Confirmed' && !item.value?.trim()));
  const assumptions = items.filter((item) => item.label === 'Assumed');

  const lines = [
    'Draft, not a contract',
    '',
    'Confirmed',
    ...(confirmed.length
      ? confirmed.map((item) => `- ${item.title}: ${item.value}`)
      : ['- None yet']),
    '',
    'To be confirmed',
    ...(toBeConfirmed.length
      ? toBeConfirmed.map((item) => `- ${item.title}: To be confirmed`)
      : ['- None']),
    '',
    'Assumptions',
    ...(assumptions.length
      ? assumptions.map((item) => `- ${item.title}: ${item.value?.trim() || 'To be confirmed'}`)
      : ['- None']),
  ];

  return lines.join('\n');
}
