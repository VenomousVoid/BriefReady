import { describe, it, expect } from 'vitest';
import { buildQuestions } from './questions';
import { audit } from './audit';
import { extractResponse } from '../../fixtures/cafe';

describe('buildQuestions', () => {
  it('creates questions for Missing and Unclear items', () => {
    const items = audit(extractResponse);
    const questions = buildQuestions(items);

    // Should have questions for all Missing and Unclear items
    expect(questions.length).toBeGreaterThan(0);

    // All questions should have required fields
    for (const q of questions) {
      expect(q.id).toBeDefined();
      expect(q.fieldId).toBeDefined();
      expect(q.text).toBeDefined();
      expect(q.options.length).toBeGreaterThan(0);
      expect(['must', 'should', 'assume']).toContain(q.tier);
    }
  });

  it('limits must questions to 5', () => {
    // Create many high-priority items
    const manyItems = Array.from({ length: 10 }, (_, i) => ({
      id: `item-${i}`,
      field: 'payments', // price=2, time=2
      title: 'Payments',
      label: 'Missing' as const,
      source: 'checklist' as const,
    }));

    const questions = buildQuestions(manyItems);
    const mustQuestions = questions.filter((q) => q.tier === 'must');
    expect(mustQuestions.length).toBeLessThanOrEqual(5);
  });

  it('sorts by price+time within each tier', () => {
    const items = [
      {
        id: 'low',
        field: 'hosting', // price=1, time=0
        title: 'Hosting',
        label: 'Missing' as const,
        source: 'checklist' as const,
      },
      {
        id: 'high',
        field: 'payments', // price=2, time=2
        title: 'Payments',
        label: 'Missing' as const,
        source: 'checklist' as const,
      },
    ];

    const questions = buildQuestions(items);
    const mustQuestions = questions.filter((q) => q.tier === 'must');

    // High-priority should come first
    if (mustQuestions.length > 0) {
      expect(mustQuestions[0].fieldId).toBe('payments');
    }
  });

  it('assigns assume tier correctly', () => {
    const items = [
      {
        id: 'payments',
        field: 'payments',
        title: 'Payments',
        label: 'Missing' as const,
        source: 'checklist' as const,
      },
    ];

    const questions = buildQuestions(items);
    const paymentsQ = questions.find((q) => q.fieldId === 'payments');
    
    // payments has assume and price<2 and time<2 is false (price=2, time=2)
    // so it should be 'must' (price+time >= 3)
    expect(paymentsQ?.tier).toBe('must');
  });
});
