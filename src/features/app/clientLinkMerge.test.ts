import { describe, expect, it } from 'vitest';
import { appendClientLinkVersion } from './clientLinkMerge';
import type { AuditItem } from '../../types';
import type { ExtractResponse } from '../../types';

describe('client link merge versions', () => {
  it('creates only one version when the same link is merged twice', () => {
    const items: AuditItem[] = [
      { id: 'budget', field: 'budget', title: 'Budget', label: 'Confirmed', value: '$500', source: 'client_reply' },
    ];
    const extract: ExtractResponse = {
      projectType: 'generic',
      items: [],
    };

    const first = appendClientLinkVersion([], 'brief-1', items, extract, 'link-1');
    const second = appendClientLinkVersion(
      first.versions,
      'brief-1',
      items,
      extract,
      'link-1',
    );

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.versions).toHaveLength(2);
    expect(second.versions[1].id).toBe(first.versions[1].id);
  });
});
