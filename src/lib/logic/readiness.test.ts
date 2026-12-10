import { describe, it, expect } from 'vitest';
import { readiness } from './readiness';
import { audit } from './audit';
import { extractResponse } from '../../fixtures/cafe';

describe('readiness', () => {
  it('calculates score from settled vs total', () => {
    const items = audit(extractResponse);
    const result = readiness(items);

    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.total).toBe(items.length);
    expect(result.settled).toBeLessThan(result.total);
  });

  it('identifies blockers', () => {
    const items = audit(extractResponse);
    const result = readiness(items);

    // Blockers should be Unclear or Missing items
    for (const blocker of result.blockers) {
      expect(['Unclear', 'Missing']).toContain(blocker.label);
    }
  });

  it('sorts blockers by impact', () => {
    const items = audit(extractResponse);
    const result = readiness(items);

    // High-impact blockers (price=2 or time=2) should come first
    if (result.blockers.length > 1) {
      const payments = result.blockers.find((b) => b.field === 'payments');
      const hosting = result.blockers.find((b) => b.field === 'hosting');
      
      if (payments && hosting) {
        const paymentsIdx = result.blockers.indexOf(payments);
        const hostingIdx = result.blockers.indexOf(hosting);
        // payments (price=2, time=2) should come before hosting (price=1, time=0)
        expect(paymentsIdx).toBeLessThan(hostingIdx);
      }
    }
  });

  it('counts Confirmed and Assumed as settled', () => {
    const items = [
      {
        id: '1',
        field: 'style',
        title: 'Style',
        label: 'Confirmed' as const,
        value: 'Modern',
        quote: 'modern',
        source: 'request' as const,
      },
      {
        id: '2',
        field: 'budget',
        title: 'Budget',
        label: 'Assumed' as const,
        source: 'checklist' as const,
      },
      {
        id: '3',
        field: 'timeline',
        title: 'Timeline',
        label: 'Missing' as const,
        source: 'checklist' as const,
      },
    ];

    const result = readiness(items);
    expect(result.settled).toBe(2);
    expect(result.total).toBe(3);
  });
});
