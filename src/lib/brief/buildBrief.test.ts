import { describe, expect, it } from 'vitest';
import type { AuditItem } from '../../types';
import { buildBrief } from './buildBrief';

describe('buildBrief', () => {
  it('includes only confirmed values as facts and separates assumptions', () => {
    const items: AuditItem[] = [
      {
        id: 'confirmed',
        field: 'deliverable',
        title: 'Deliverable',
        label: 'Confirmed',
        value: 'A cafe website',
        source: 'request',
      },
      {
        id: 'unclear',
        field: 'timeline',
        title: 'Timeline',
        label: 'Unclear',
        value: 'Ready by next week',
        source: 'request',
      },
      {
        id: 'missing',
        field: 'hosting',
        title: 'Hosting',
        label: 'Missing',
        value: 'Cloud hosting',
        source: 'checklist',
      },
      {
        id: 'assumed',
        field: 'responsive',
        title: 'Responsive layout',
        label: 'Assumed',
        value: 'Mobile-friendly layout',
        source: 'user',
      },
    ];

    const brief = buildBrief(items);
    const confirmedFacts = brief.split('To be confirmed')[0];

    expect(brief).toContain('Draft, not a contract');
    expect(confirmedFacts).toContain('Deliverable: A cafe website');
    expect(confirmedFacts).not.toContain('Ready by next week');
    expect(brief).toContain('Timeline: To be confirmed');
    expect(brief).toContain('Hosting: To be confirmed');
    expect(brief).toContain('Assumptions\n- Responsive layout: Mobile-friendly layout');
  });
});
