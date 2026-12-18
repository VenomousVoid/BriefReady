import { describe, it, expect } from 'vitest';
import { mergeClientAnswers } from './mergeClientAnswers';
import type { AuditItem, Question } from '../../types';
import type { ClientAnswer, ShareQuestion } from '../../types/contracts';

describe('mergeClientAnswers', () => {
  it('should merge multiple answers in one pass and be idempotent', () => {
    // Arrange: 5 questions in the snapshot
    const auditItems: AuditItem[] = [
      {
        id: 'item-deliverables',
        field: 'deliverables',
        title: 'Deliverables',
        label: 'Unclear',
        value: undefined,
        source: 'checklist',
      },
      {
        id: 'item-hosting',
        field: 'hosting',
        title: 'Hosting',
        label: 'Missing',
        value: undefined,
        source: 'checklist',
      },
      {
        id: 'item-budget',
        field: 'budget',
        title: 'Budget',
        label: 'Unclear',
        value: undefined,
        source: 'checklist',
      },
      {
        id: 'item-timeline',
        field: 'timeline',
        title: 'Timeline',
        label: 'Missing',
        value: undefined,
        source: 'checklist',
      },
      {
        id: 'item-removed',
        field: 'removed-field',
        title: 'Removed field',
        label: 'Missing',
        value: undefined,
        source: 'checklist',
      },
    ];

    const questions: Question[] = [
      {
        id: 'item-deliverables',
        fieldId: 'deliverables',
        text: 'What deliverables do you need?',
        options: ['Landing page', 'Full website'],
        tier: 'must',
      },
      {
        id: 'item-hosting',
        fieldId: 'hosting',
        text: 'Do you have hosting?',
        options: ['Yes', 'No'],
        tier: 'should',
      },
      {
        id: 'item-budget',
        fieldId: 'budget',
        text: 'What is your budget?',
        options: ['Under $500', '$500-$1000'],
        tier: 'assume',
      },
      {
        id: 'item-timeline',
        fieldId: 'timeline',
        text: 'When do you need it?',
        options: [],
        tier: 'must',
      },
    ];

    const storedQuestions: ShareQuestion[] = [
      {
        id: 'item-deliverables',
        text: 'What deliverables do you need?',
        options: [
          { id: 'Landing page', label: 'Landing page' },
          { id: 'Full website', label: 'Full website' },
          { id: 'other', label: 'Other' },
          { id: 'not-sure', label: 'Not sure' },
        ],
      },
      {
        id: 'item-hosting',
        text: 'Do you have hosting?',
        options: [
          { id: 'Yes', label: 'Yes' },
          { id: 'No', label: 'No' },
          { id: 'other', label: 'Other' },
          { id: 'not-sure', label: 'Not sure' },
        ],
      },
      {
        id: 'item-budget',
        text: 'What is your budget?',
        options: [
          { id: 'Under $500', label: 'Under $500' },
          { id: '$500-$1000', label: '$500-$1000' },
          { id: 'other', label: 'Other' },
          { id: 'not-sure', label: 'Not sure' },
        ],
      },
      {
        id: 'item-timeline',
        text: 'When do you need it?',
        options: [
          { id: 'other', label: 'Other' },
          { id: 'not-sure', label: 'Not sure' },
        ],
      },
      {
        id: 'item-removed',
        text: 'This question no longer exists',
        options: [
          { id: 'Yes', label: 'Yes' },
          { id: 'other', label: 'Other' },
          { id: 'not-sure', label: 'Not sure' },
        ],
      },
    ];

    const clientAnswers: ClientAnswer[] = [
      // 1. Option selected -> Confirmed
      { questionId: 'item-deliverables', optionId: 'Full website' },
      // 2. Other with text -> Confirmed
      { questionId: 'item-hosting', otherText: 'I will arrange hosting myself' },
      // 3. Not sure -> stays open
      { questionId: 'item-budget', notSure: true },
      // 4. Other with concrete date -> Confirmed (timeline)
      { questionId: 'item-timeline', otherText: '2 weeks' },
      // 5. Answer for removed field -> skipped
      { questionId: 'item-removed', optionId: 'Yes' },
    ];

    // Act: First pass
    const result1 = mergeClientAnswers(auditItems, questions, storedQuestions, clientAnswers);

    // Assert: Counts
    expect(result1.mergedCount).toBe(3); // deliverables, hosting, timeline
    expect(result1.leftOpenCount).toBe(1); // budget (not sure)
    expect(result1.skippedCount).toBe(1); // removed field

    // Assert: deliverables is Confirmed with option label
    const deliverables = result1.updatedItems.find((item) => item.field === 'deliverables');
    expect(deliverables).toEqual({
      id: 'item-deliverables',
      field: 'deliverables',
      title: 'Deliverables',
      label: 'Confirmed',
      value: 'Full website',
      source: 'user',
      deferred: false,
    });

    // Assert: hosting is Confirmed with otherText
    const hosting = result1.updatedItems.find((item) => item.field === 'hosting');
    expect(hosting).toEqual({
      id: 'item-hosting',
      field: 'hosting',
      title: 'Hosting',
      label: 'Confirmed',
      value: 'I will arrange hosting myself',
      source: 'user',
      deferred: false,
    });

    // Assert: budget stays Unclear (not sure)
    const budget = result1.updatedItems.find((item) => item.field === 'budget');
    expect(budget?.label).toBe('Unclear');
    expect(budget?.value).toBeUndefined();

    // Assert: timeline is Confirmed
    const timeline = result1.updatedItems.find((item) => item.field === 'timeline');
    expect(timeline?.label).toBe('Confirmed');
    expect(timeline?.value).toBe('2 weeks');

    // Assert: removed field stays Missing
    const removed = result1.updatedItems.find((item) => item.field === 'removed-field');
    expect(removed?.label).toBe('Missing');
    expect(removed?.value).toBeUndefined();

    // Assert: Input not mutated
    expect(auditItems[0].label).toBe('Unclear');
    expect(auditItems[0].value).toBeUndefined();

    // Assert: Idempotent - second call gives same result
    const result2 = mergeClientAnswers(result1.updatedItems, questions, storedQuestions, clientAnswers);
    expect(result2.updatedItems).toEqual(result1.updatedItems);
    expect(result2.mergedCount).toBe(0); // All already Confirmed
    expect(result2.leftOpenCount).toBe(1); // budget still open
    expect(result2.skippedCount).toBe(1); // removed still skipped
  });
});
