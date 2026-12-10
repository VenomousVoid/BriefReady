import { describe, it, expect } from 'vitest';
import { diffScope } from './scopeDiff';
import type { AuditItem, ExtractResponse } from '../../types';

describe('scopeDiff', () => {
  it('detects new fields', () => {
    const agreed: AuditItem[] = [
      {
        id: 'style',
        field: 'style',
        title: 'Style',
        label: 'Confirmed',
        value: 'Modern',
        quote: 'modern',
        source: 'request',
      },
    ];

    const later: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'style',
          category: 'constraint',
          field: 'style',
          text: 'Modern',
          quote: 'modern',
          unclear: false,
        },
        {
          id: 'payments',
          category: 'feature',
          field: 'payments',
          text: 'Accept payments',
          quote: 'accept payments',
          unclear: false,
        },
      ],
    };

    const diff = diffScope(agreed, later);

    const newItem = diff.find((d) => d.kind === 'new');
    expect(newItem?.field).toBe('payments');
  });

  it('detects changed values', () => {
    const agreed: AuditItem[] = [
      {
        id: 'style',
        field: 'style',
        title: 'Style',
        label: 'Confirmed',
        value: 'Modern',
        quote: 'modern',
        source: 'request',
      },
    ];

    const later: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'style',
          category: 'constraint',
          field: 'style',
          text: 'Minimal',
          quote: 'minimal',
          unclear: false,
        },
      ],
    };

    const diff = diffScope(agreed, later);

    const changed = diff.find((d) => d.kind === 'changed');
    expect(changed?.field).toBe('style');
    expect(changed?.previous).toBe('Modern');
  });

  it('detects covered (unchanged) values', () => {
    const agreed: AuditItem[] = [
      {
        id: 'style',
        field: 'style',
        title: 'Style',
        label: 'Confirmed',
        value: 'Modern website',
        quote: 'modern',
        source: 'request',
      },
    ];

    const later: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'style',
          category: 'constraint',
          field: 'style',
          text: 'MODERN   WEBSITE',
          quote: 'MODERN   WEBSITE',
          unclear: false,
        },
      ],
    };

    const diff = diffScope(agreed, later);

    const covered = diff.find((d) => d.kind === 'covered');
    expect(covered?.field).toBe('style');
  });

  it('normalizes values before comparing', () => {
    const agreed: AuditItem[] = [
      {
        id: 'style',
        field: 'style',
        title: 'Style',
        label: 'Confirmed',
        value: 'café   style',
        quote: 'café',
        source: 'request',
      },
    ];

    const later: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'style',
          category: 'constraint',
          field: 'style',
          text: 'CAFÉ STYLE',
          quote: 'CAFÉ STYLE',
          unclear: false,
        },
      ],
    };

    const diff = diffScope(agreed, later);

    const covered = diff.find((d) => d.field === 'style');
    expect(covered?.kind).toBe('covered');
  });
});
