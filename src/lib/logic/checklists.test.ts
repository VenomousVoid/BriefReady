import { describe, it, expect } from 'vitest';
import { CHECKLISTS } from './checklists';
import { VAGUE, matchVague } from './vagueWords';

describe('checklists', () => {
  it('has unique ids per project type', () => {
    for (const [, fields] of Object.entries(CHECKLISTS)) {
      const ids = fields.map((f) => f.id);
      const unique = new Set(ids);
      expect(unique.size).toBe(ids.length);
    }
  });

  it('has at least 2 options per field', () => {
    for (const [, fields] of Object.entries(CHECKLISTS)) {
      for (const field of fields) {
        expect(field.options.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('every vague word field exists in website checklist', () => {
    const websiteFields = new Set(CHECKLISTS.website.map((f) => f.id));
    for (const vague of VAGUE) {
      expect(websiteFields.has(vague.field)).toBe(true);
    }
  });
});

describe('matchVague', () => {
  it('matches modern', () => {
    const result = matchVague('I want a modern website');
    expect(result?.id).toBe('modern');
    expect(result?.field).toBe('style');
  });

  it('matches ASAP', () => {
    const result = matchVague('Need it ASAP');
    expect(result?.id).toBe('quick');
    expect(result?.field).toBe('timeline');
  });

  it('matches keep it simple', () => {
    const result = matchVague('keep it simple');
    expect(result?.id).toBe('simple');
    expect(result?.field).toBe('style');
    expect(result?.ask).toBe('What should be simple?');
  });

  it('matches Budget is flexible', () => {
    const result = matchVague('Budget is flexible.');
    expect(result?.id).toBe('flexible-budget');
    expect(result?.field).toBe('budget');
  });

  it('matches flexible budget', () => {
    const result = matchVague('I have a flexible budget');
    expect(result?.id).toBe('flexible-budget');
  });

  it('does not match Menu and gallery needed', () => {
    const result = matchVague('Menu and gallery needed');
    expect(result).toBeUndefined();
  });
});
