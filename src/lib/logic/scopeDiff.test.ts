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

    const covered = diffScope(agreed, later);

    const coveredItem = covered.find((d) => d.field === 'style');
    expect(coveredItem?.kind).toBe('covered');
  });

  it('marks answers to Missing/Unclear as answered, new features as new, deferred as deferred, and includes field titles', () => {
    const agreed: AuditItem[] = [
      { id: 'timeline', field: 'timeline', title: 'Timeline', label: 'Unclear', value: 'Quickly', quote: 'quickly', source: 'request' },
      { id: 'contact', field: 'contact', title: 'Contact or booking', label: 'Missing', source: 'checklist' },
      { id: 'menu', field: 'other', title: 'Menu', label: 'Confirmed', value: 'Menu', quote: 'Menu', source: 'request' },
    ];

    const later: ExtractResponse = {
      projectType: 'website',
      items: [
        { id: 't', category: 'date', field: 'timeline', text: 'June 15', quote: 'June 15', unclear: false },
        { id: 'c', category: 'feature', field: 'contact', text: 'Contact form', quote: 'contact form', unclear: false },
        { id: 'ig', category: 'feature', field: 'other', text: 'Instagram feed', quote: 'Instagram feed', unclear: false },
        { id: 'hi', category: 'feature', field: 'other', text: 'Hindi version', quote: 'Hindi version', unclear: false },
      ],
    };

    const diff = diffScope(agreed, later, 'June 15, contact form, Instagram feed, Hindi version can wait.');

    expect(diff.find((d) => d.field === 'timeline')).toMatchObject({ kind: 'answered', title: 'Timeline' });
    expect(diff.find((d) => d.field === 'contact')).toMatchObject({ kind: 'answered', title: 'Contact or booking' });
    expect(diff.find((d) => d.title === 'Instagram feed')).toMatchObject({ kind: 'new', title: 'Instagram feed' });
    expect(diff.find((d) => d.title === 'Hindi version')).toMatchObject({ kind: 'deferred', title: 'Hindi version' });
  });
});
