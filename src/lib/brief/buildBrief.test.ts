import { describe, expect, it } from 'vitest';
import type { AuditItem } from '../../types';
import { buildBrief } from './buildBrief';

describe('buildBrief', () => {
  it('keeps actual values of Unclear items marked to confirm and excludes them from Confirmed', () => {
    const items: AuditItem[] = [
      {
        id: 'confirmed',
        field: 'deliverable',
        title: 'Deliverable',
        label: 'Confirmed',
        value: 'A cafe website',
        quote: 'Need a cafe website',
        source: 'request',
      },
      {
        id: 'menu',
        field: 'menu',
        title: 'Menu',
        label: 'Confirmed',
        value: 'Menu',
        quote: 'Menu',
        source: 'request',
      },
      {
        id: 'unclear-timeline',
        field: 'timeline',
        title: 'Timeline',
        label: 'Unclear',
        value: 'Ready by next week',
        quote: 'next week',
        source: 'request',
      },
      {
        id: 'unclear-budget',
        field: 'budget',
        title: 'Budget',
        label: 'Unclear',
        value: 'Budget is flexible',
        quote: 'Budget is flexible',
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
      {
        id: 'deferred-hindi',
        field: 'other',
        title: 'Hindi version',
        label: 'Unclear',
        value: 'Hindi version later',
        quote: 'Hindi version later',
        source: 'client_reply',
        deferred: true,
      },
    ];

    const brief = buildBrief(items);
    const confirmedFacts = brief.split('To be confirmed')[0];

    expect(brief).toContain('Draft, not a contract');
    expect(confirmedFacts).toContain('Deliverable: A cafe website');
    expect(confirmedFacts).toContain('- Menu\n');
    expect(confirmedFacts).not.toContain('Menu: Menu');
    expect(confirmedFacts).not.toContain('Ready by next week');
    expect(confirmedFacts).not.toContain('Budget is flexible');
    expect(brief).toContain('Timeline: Ready by next week (to confirm)');
    expect(brief).toContain('Budget: Budget is flexible (to confirm)');
    expect(brief).toContain('Hosting: To be confirmed');
    expect(brief).toContain('Assumptions\n- Responsive layout: Mobile-friendly layout');
    expect(brief).not.toContain('Hindi version');
    expect(brief).not.toContain('Need a cafe website');

    const briefWithQuotes = buildBrief(items, { includeQuotes: true });
    expect(briefWithQuotes).toContain('Need a cafe website');
    expect(briefWithQuotes).toContain('next week');
  });

  it('copies edited brief text instead of generated text and preserves edits across a new client reply', async () => {
    const { parseReply } = await import('../logic/parseReply');
    const {
      clearBriefEdits,
      getActiveBriefText,
      hasNewBriefInformation,
      keepBriefEdits,
      saveBriefEdits,
    } = await import('./buildBrief');

    const initialItems: AuditItem[] = [
      {
        id: 'website',
        field: 'website',
        title: 'Website',
        label: 'Confirmed',
        value: 'Cafe site for Rohan',
        quote: 'cafe site',
        source: 'request',
      },
      {
        id: 'budget',
        field: 'budget',
        title: 'Budget',
        label: 'Missing',
        source: 'checklist',
      },
    ];
    const generatedBefore = buildBrief(initialItems);
    const editedText = 'Custom brief for Rohan\n- Cafe website\n- Budget TBD';

    const copiedTexts: string[] = [];
    const copyActiveBrief = (text: string) => {
      copiedTexts.push(text);
    };

    let editState = saveBriefEdits(editedText, generatedBefore);
    expect(getActiveBriefText(generatedBefore, editState.editedBrief)).toBe(editedText);
    copyActiveBrief(getActiveBriefText(generatedBefore, editState.editedBrief));
    expect(copiedTexts[0]).toBe(editedText);
    expect(hasNewBriefInformation(editState, generatedBefore)).toBe(false);

    // Simulate a new client reply answering the budget question
    const reply = parseReply(
      '1a',
      [{ id: 'q-budget', fieldId: 'budget', text: 'Budget?', options: ['$2,000'], tier: 'must' }],
      initialItems,
    );
    const generatedAfterReply = buildBrief(reply.updatedItems);
    expect(generatedAfterReply).toContain('Budget: $2,000');

    // Edits survive the reply and Copy brief still copies the exact edited text
    expect(editState.editedBrief).toBe(editedText);
    expect(hasNewBriefInformation(editState, generatedAfterReply)).toBe(true);
    expect(getActiveBriefText(generatedAfterReply, editState.editedBrief)).toBe(editedText);

    // Keeping edits dismisses the notice while preserving the edited text
    editState = keepBriefEdits(editState, generatedAfterReply);
    expect(hasNewBriefInformation(editState, generatedAfterReply)).toBe(false);
    expect(getActiveBriefText(generatedAfterReply, editState.editedBrief)).toBe(editedText);

    // Replacing/resetting clears edits so the updated generated brief is copied
    editState = clearBriefEdits();
    expect(getActiveBriefText(generatedAfterReply, editState.editedBrief)).toBe(generatedAfterReply);
  });
});
