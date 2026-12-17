import { describe, it, expect } from 'vitest';
import { audit } from './audit';
import { buildQuestions } from './questions';
import {
  BUDGET_OPTIONS,
  STYLE_OPTIONS,
  TIMELINE_OPTIONS,
  matchVague,
} from './vagueWords';
import { extractResponse } from '../../fixtures/cafe';

describe('audit', () => {
  it('processes cafe fixture correctly', () => {
    const items = audit(extractResponse);

    // 'modern-website' contains "modern" which is vague
    const website = items.find((i) => i.id === 'modern-website');
    expect(website?.label).toBe('Unclear');
    expect(website?.source).toBe('request');

    // menu and gallery don't match vague words
    const menu = items.find((i) => i.id === 'menu');
    expect(menu?.label).toBe('Confirmed');

    const gallery = items.find((i) => i.id === 'gallery');
    expect(gallery?.label).toBe('Confirmed');

    // 'simple' should be unclear due to matchVague
    const simple = items.find((i) => i.id === 'simple');
    expect(simple?.label).toBe('Unclear');

    // 'flexible-budget' should be unclear due to matchVague
    const budget = items.find((i) => i.id === 'flexible-budget');
    expect(budget?.label).toBe('Unclear');

    // timeline is already marked unclear by model
    const timeline = items.find((i) => i.id === 'timeline');
    expect(timeline?.label).toBe('Unclear');

    // Missing checklist fields
    const pages = items.find((i) => i.id === 'pages');
    expect(pages?.label).toBe('Missing');
    expect(pages?.source).toBe('checklist');

    const content = items.find((i) => i.id === 'content');
    expect(content?.label).toBe('Missing');

    const hosting = items.find((i) => i.id === 'hosting');
    expect(hosting?.label).toBe('Missing');

    const contact = items.find((i) => i.id === 'contact');
    expect(contact?.label).toBe('Missing');

    const payments = items.find((i) => i.id === 'payments');
    expect(payments?.label).toBe('Missing');
  });

  it('treats phone/email lines as contact details (not responsibility) and approvals as responsibilities (not contact)', () => {
    const items = audit({
      projectType: 'website',
      items: [
        {
          id: 'phone-line',
          category: 'responsibility',
          field: 'other',
          text: 'Call [[PERSON_1]] on [[PHONE_1]]',
          quote: 'Call [[PERSON_1]] on [[PHONE_1]]',
          unclear: false,
        },
        {
          id: 'approval-line',
          category: 'feature',
          field: 'contact',
          text: '[[PERSON_1]] will approve the designs',
          quote: '[[PERSON_1]] will approve the designs',
          unclear: false,
        },
      ],
    });

    const phone = items.find((i) => i.id === 'phone-line');
    expect(phone?.field).toBe('contact');
    expect(phone?.title).toBe('Contact or booking');

    const approval = items.find((i) => i.id === 'approval-line');
    expect(approval?.field).toBe('other');
    expect(approval?.label).toBe('Confirmed');
  });

  it('marks deferred items ("can wait", "later") as deferred and never Confirmed', () => {
    const items = audit({
      projectType: 'website',
      items: [
        {
          id: 'hindi',
          category: 'feature',
          field: 'other',
          text: 'Hindi version can wait',
          quote: 'Hindi version can wait',
          unclear: false,
        },
      ],
    });

    const hindi = items.find((i) => i.id === 'hindi');
    expect(hindi?.deferred).toBe(true);
    expect(hindi?.label).not.toBe('Confirmed');
  });

  it('does not use Text and images as the title for Menu or Gallery even if extracted under field content', () => {
    const items = audit({
      projectType: 'website',
      items: [
        { id: 'menu', category: 'feature', field: 'content', text: 'Menu', quote: 'Menu', unclear: false },
        { id: 'gallery', category: 'feature', field: 'content', text: 'Gallery', quote: 'gallery', unclear: false },
      ],
    });

    const menu = items.find((i) => i.id === 'menu');
    const gallery = items.find((i) => i.id === 'gallery');
    expect(menu?.field).toBe('other');
    expect(menu?.title).toBe('Menu');
    expect(gallery?.field).toBe('other');
    expect(gallery?.title).toBe('Gallery');

    const contentField = items.find((i) => i.field === 'content');
    expect(contentField?.title).toBe('Text and images');
    expect(contentField?.label).toBe('Missing');
  });

  it('matches all Hinglish and Devanagari vague-word phrase families and maps them to existing option sets', () => {
    for (const phrase of ['jaldi', 'jldi', 'jaldee', 'jaldi se', 'turant', 'abhi ke abhi', 'urgent', 'asap', 'जल्दी']) {
      expect(matchVague(phrase)?.field).toBe('timeline');
    }

    for (const phrase of ['modern type', 'mast sa', 'sundar sa', 'professional sa', 'clean sa', 'एकदम मॉडर्न']) {
      expect(matchVague(phrase)?.field).toBe('style');
    }

    for (const phrase of ['simple rakhna', 'thoda simple', 'ekdum simple', 'basic', 'सिंपल']) {
      const matched = matchVague(phrase);
      expect(matched?.field).toBe('style');
      expect(matched?.options).toEqual(['Few pages', 'Minimal design', 'Easy for me to update myself']);
    }

    for (const phrase of ['budget flexible hai', 'budget ki tension nahi', 'jo bhi lagega', 'dekh lenge', 'kam budget']) {
      expect(matchVague(phrase)?.field).toBe('budget');
    }

    const items = audit({
      projectType: 'website',
      items: [
        { id: 'tl', category: 'date', field: 'timeline', text: 'Jldi se chahiye', quote: 'jaldee se chahiye', unclear: false },
        { id: 'st', category: 'constraint', field: 'style', text: 'Sundar sa style', quote: 'sundar sa rakhna', unclear: false },
        { id: 'bg', category: 'constraint', field: 'budget', text: 'Jo bhi lagega', quote: 'jo bhi lagega dekh lenge', unclear: false },
      ],
    });
    expect(items.find((i) => i.id === 'tl')?.label).toBe('Unclear');
    expect(items.find((i) => i.id === 'st')?.label).toBe('Unclear');
    expect(items.find((i) => i.id === 'bg')?.label).toBe('Unclear');

    const questions = buildQuestions(items);
    expect(questions.find((q) => q.fieldId === 'timeline')?.options).toEqual(TIMELINE_OPTIONS);
    expect(questions.find((q) => q.fieldId === 'style')?.options).toEqual(STYLE_OPTIONS);
    expect(questions.find((q) => q.fieldId === 'budget')?.options).toEqual(BUDGET_OPTIONS);
  });
});
