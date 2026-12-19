import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AuditItem } from '../../types';
import { DetailsPage } from '../../features/app/DetailsPage';
import { compareBriefVersions, createBriefVersion } from './scopeHistory';

describe('scope history reply journey', () => {
  it('creates a reply version and compares it with the agreed version as New, Changed, and Already covered', () => {
    const initialItems: AuditItem[] = [
      { id: 'website', field: 'website', title: 'Website', label: 'Confirmed', value: 'Cafe website', quote: 'Need a cafe website', source: 'request' },
      { id: 'style', field: 'style', title: 'Style', label: 'Confirmed', value: 'Light style', quote: 'Light style', source: 'request' },
      { id: 'pages', field: 'pages', title: 'Pages', label: 'Confirmed', value: '3 pages', quote: '3 pages', source: 'request' },
    ];
    const replyItems: AuditItem[] = [
      initialItems[0],
      { ...initialItems[1], value: 'Dark style', quote: 'Dark style', source: 'client_reply' },
      initialItems[2],
      { id: 'booking', field: 'other', title: 'Online booking', label: 'Confirmed', value: 'Online booking', quote: 'online booking', source: 'client_reply' },
    ];
    const initial = {
      ...createBriefVersion('brief-1', initialItems, null, 1, 'initial'),
      agreed: true,
    };
    const reply = createBriefVersion('brief-1', replyItems, null, 2, 'reply', initial);
    const changes = compareBriefVersions(initial, reply);

    expect(reply.versionNumber).toBe(2);
    expect(changes.map((change) => change.kind)).toEqual([
      'covered',
      'changed',
      'covered',
      'new',
    ]);

    const markup = renderToStaticMarkup(createElement(DetailsPage, {
      rawText: 'Need a cafe website.',
      visibleAuditItems: replyItems,
      auditItems: replyItems,
      tokenMap: {},
      readinessResult: { score: 100, settled: 3, total: 3, blockers: [] },
      flags: [],
      extractResponse: { projectType: 'website', items: [] },
      scopeChanges: [],
      versions: [initial, reply],
      onOpenReply: () => {},
      onViewTodo: () => {},
    }));

    expect(markup).toContain('Add client reply');
    expect(markup).toContain('Compared with agreed version 1');
    expect(markup).toContain('New scope');
    expect(markup).toContain('Changed');
    expect(markup).toContain('Already covered');
  });
});
