import { describe, expect, it } from 'vitest';
import type { AuditItem, ExtractResponse, Question } from '../../types';
import {
  buildDashboardBriefSummary,
  buildProjectDescription,
  buildTodoTasks,
  getAssumedItems,
  getConfirmedDeadline,
  getPendingQuestions,
  hasConfirmedDeadline,
  hasPendingBriefWork,
  syncTodoTasks,
} from './buildPlan';

describe('buildPlan fixed templates', () => {
  const sampleItems: AuditItem[] = [
    {
      id: 'website',
      field: 'website',
      title: 'Website',
      label: 'Confirmed',
      value: 'Modern cafe site with menu',
      quote: 'cafe site with menu',
      source: 'request',
    },
    {
      id: 'pages',
      field: 'pages',
      title: 'Pages',
      label: 'Confirmed',
      value: '5 pages',
      quote: '5 pages',
      source: 'request',
    },
    {
      id: 'timeline',
      field: 'timeline',
      title: 'Timeline',
      label: 'Confirmed',
      value: '2026-12-20',
      source: 'user',
    },
    {
      id: 'content',
      field: 'content',
      title: 'Text and images',
      label: 'Assumed',
      value: 'Client provides all text and photos',
      source: 'user',
    },
    {
      id: 'budget',
      field: 'budget',
      title: 'Budget',
      label: 'Missing',
      source: 'checklist',
    },
    {
      id: 'style',
      field: 'style',
      title: 'Style',
      label: 'Unclear',
      value: 'Modern',
      source: 'request',
    },
    {
      id: 'deferred-item',
      field: 'other',
      title: 'Hindi version',
      label: 'Confirmed',
      value: 'Hindi version later',
      source: 'request',
      deferred: true,
    },
  ];

  it('builds project description solely from confirmed data and notes assumed items separately', () => {
    const desc = buildProjectDescription('website', sampleItems);

    expect(desc).toContain('Website project: Modern cafe site with menu.');
    expect(desc).toContain('Confirmed scope: Pages (5 pages).');
    expect(desc).toContain('Confirmed deadline: 2026-12-20.');
    expect(desc).toContain('1 item is listed separately as Assumed.');
    expect(desc).not.toContain('Budget');
    expect(desc).not.toContain('Modern (');
    expect(desc).not.toContain('Hindi version');
  });

  it('generates TODO tasks strictly from non-deferred Confirmed items', () => {
    const tasks = buildTodoTasks(sampleItems);

    expect(tasks.map((t) => t.text)).toEqual([
      'Build website: Modern cafe site with menu',
      'Set up pages: 5 pages',
      'Deliver by confirmed deadline: 2026-12-20',
    ]);
    expect(tasks.every((t) => t.done === false)).toBe(true);
    expect(tasks.some((t) => t.text.includes('Text and images'))).toBe(false);
    expect(tasks.some((t) => t.text.includes('Budget'))).toBe(false);
    expect(tasks.some((t) => t.text.includes('Hindi'))).toBe(false);
  });

  it('returns Assumed items separately and extracts confirmed deadline', () => {
    expect(getAssumedItems(sampleItems)).toEqual([
      {
        id: 'content',
        title: 'Text and images',
        value: 'Client provides all text and photos',
      },
    ]);
    expect(getConfirmedDeadline(sampleItems)).toBe('2026-12-20');
  });

  it('preserves user task edits and respects dismissedSourceIds when syncing', () => {
    const initial = syncTodoTasks(null, sampleItems);
    const edited = [
      { ...initial[0], done: true, text: 'Custom website task' },
      { id: 'custom-1', text: 'Call client for photos', done: false },
    ];
    const dismissed = ['pages', 'timeline'];

    const next = syncTodoTasks(edited, sampleItems, dismissed);
    expect(next).toEqual([
      { ...initial[0], done: true, text: 'Custom website task' },
      { id: 'custom-1', text: 'Call client for photos', done: false },
    ]);

    const withNewConfirmed = syncTodoTasks(
      next,
      [
        ...sampleItems,
        { id: 'hosting', field: 'hosting', title: 'Hosting', label: 'Confirmed', value: 'Both', source: 'user' },
      ],
      dismissed,
    );
    expect(withNewConfirmed.map((t) => t.text)).toEqual([
      'Custom website task',
      'Call client for photos',
      'Set up domain and hosting: Both',
    ]);
  });

  it('detects pending questions and missing deadlines across saved briefs', () => {
    const questions: Question[] = [
      { id: 'timeline', fieldId: 'timeline', text: 'When do you need this?', options: ['2-3 weeks'], tier: 'must' },
      { id: 'budget', fieldId: 'budget', text: 'What is your budget?', options: ['Under $1000'], tier: 'must' },
    ];

    expect(hasConfirmedDeadline(sampleItems)).toBe(true);
    expect(getPendingQuestions(questions, sampleItems).map((q) => q.fieldId)).toEqual(['budget']);
    expect(hasPendingBriefWork(questions, sampleItems)).toBe(true);

    const resolvedItems = sampleItems.map((item) =>
      item.field === 'budget' ? { ...item, label: 'Confirmed' as const, value: '$2,500' } : item,
    );
    expect(getPendingQuestions(questions, resolvedItems)).toEqual([]);
    expect(hasPendingBriefWork(questions, resolvedItems)).toBe(false);

    // Even with an empty questions array, a missing deadline marks the brief as having pending work
    const noDeadlineItems = resolvedItems.filter((item) => item.field !== 'timeline');
    expect(hasPendingBriefWork([], noDeadlineItems)).toBe(true);
  });

  it('builds a restored dashboard brief summary with project type, main features, and deadline', () => {
    const extractResponse: ExtractResponse = {
      projectType: 'website',
      items: [
        { id: '1', category: 'deliverable', field: 'website', text: '[[CUSTOM_1]] menu site', quote: 'menu', unclear: false },
        { id: '2', category: 'feature', field: 'contact', text: 'Table booking', quote: 'booking', unclear: false },
        { id: '3', category: 'feature', field: 'payments', text: 'Online payments', quote: 'payments', unclear: false },
        { id: '4', category: 'feature', field: 'admin', text: 'CMS updates', quote: 'CMS', unclear: false },
      ],
    };

    const summary = buildDashboardBriefSummary(
      'website',
      sampleItems,
      extractResponse,
      { '[[CUSTOM_1]]': 'Sunrise Cafe' },
      (value, map) => Object.entries(map).reduce((acc, [token, raw]) => acc.replaceAll(token, raw), value),
    );

    expect(summary.projectTypeLabel).toBe('Website');
    expect(summary.featuresSummary).toBe('Sunrise Cafe menu site, Table booking, Online payments (+3 more)');
    expect(summary.deadlineLabel).toBe('Deadline: 2026-12-20');
    expect(summary.subtitle).toBe(
      'Website · Sunrise Cafe menu site, Table booking, Online payments (+3 more) · Deadline: 2026-12-20',
    );
  });
});
