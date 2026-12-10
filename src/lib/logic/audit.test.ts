import { describe, it, expect } from 'vitest';
import { audit } from './audit';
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
});
