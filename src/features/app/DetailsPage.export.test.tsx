import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { AuditItem } from '../../types';

const triggerHtmlDownloadMock = vi.hoisted(() => vi.fn());

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: <T,>(initial: T) => [initial, vi.fn()],
    useEffect: () => {},
  };
});

vi.mock('../../lib/brief/exportTodoHtml', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/brief/exportTodoHtml')>();
  return { ...actual, triggerHtmlDownload: triggerHtmlDownloadMock };
});

import { DetailsPage } from './DetailsPage';
import { createBriefVersion } from '../../lib/briefs/scopeHistory';

function findExportButton(node: ReactNode): ReactElement<{ onClick?: () => void }> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findExportButton(child);
      if (match) return match;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(node)) return null;
  if (
    node.type === 'button' &&
    node.props.children === 'Export change request'
  ) {
    return node;
  }
  return findExportButton(node.props.children);
}

describe('change-request export', () => {
  it('escapes script tags and quotes from client text', () => {
    const original: AuditItem = {
      id: 'style',
      field: 'style',
      title: 'Style',
      label: 'Confirmed',
      value: 'Light',
      quote: 'Light',
      source: 'request',
    };
    const replied: AuditItem = {
      ...original,
      value: `Dark <script>alert("x")</script>`,
      quote: `Client said "<script>alert('x')</script>"`,
      source: 'client_reply',
    };
    const agreed = {
      ...createBriefVersion('brief-1', [original], null, 1, 'initial'),
      agreed: true,
    };
    const current = createBriefVersion('brief-1', [replied], null, 2, 'reply', agreed);
    const tree = DetailsPage({
      rawText: 'Build a website',
      visibleAuditItems: [replied],
      auditItems: [replied],
      tokenMap: {},
      readinessResult: { score: 100, settled: 1, total: 1, blockers: [] },
      flags: [],
      extractResponse: { projectType: 'website', items: [] },
      scopeChanges: [],
      versions: [agreed, current],
      onViewTodo: () => {},
    });
    const button = findExportButton(tree);

    expect(button).not.toBeNull();
    button?.props.onClick?.();

    expect(triggerHtmlDownloadMock.mock.calls[0]?.[0]).toBe('change-request.html');
    const html = triggerHtmlDownloadMock.mock.calls[0]?.[1] as string;
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;&#x2F;script&gt;');
    expect(html).toContain('&quot;&lt;script&gt;alert(&#39;x&#39;)&lt;&#x2F;script&gt;&quot;');
    expect(html).not.toContain('<script>');
  });
});
