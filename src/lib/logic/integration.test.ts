import { describe, it, expect } from 'vitest';
import { normalizeWithMap, findQuote } from './normalize';
import { verifyQuotes } from './verifyQuotes';
import { audit } from './audit';
import { buildQuestions } from './questions';
import { readiness } from './readiness';
import { diffScope } from './scopeDiff';
import { CHECKLISTS } from './checklists';
import { VAGUE, matchVague } from './vagueWords';
import { parseExtract } from './schemas';
import { extractResponse, masked } from '../../fixtures/cafe';

describe('integration', () => {
  it('all modules export expected functions', () => {
    expect(normalizeWithMap).toBeDefined();
    expect(findQuote).toBeDefined();
    expect(verifyQuotes).toBeDefined();
    expect(audit).toBeDefined();
    expect(buildQuestions).toBeDefined();
    expect(readiness).toBeDefined();
    expect(diffScope).toBeDefined();
    expect(CHECKLISTS).toBeDefined();
    expect(VAGUE).toBeDefined();
    expect(matchVague).toBeDefined();
    expect(parseExtract).toBeDefined();
  });

  it('runs the full pipeline manually', () => {
    // Verify quotes
    const verified = verifyQuotes(extractResponse, masked);
    expect(verified.items.length).toBeGreaterThan(0);

    // Audit
    const auditItems = audit(verified);
    expect(auditItems.length).toBeGreaterThan(0);

    // Questions
    const questions = buildQuestions(auditItems);
    expect(questions.length).toBeGreaterThan(0);

    // Readiness
    const readinessResult = readiness(auditItems);
    expect(readinessResult.score).toBeGreaterThanOrEqual(0);
    expect(readinessResult.score).toBeLessThanOrEqual(100);

    // Scope diff
    const confirmedItems = auditItems.filter((i) => i.label === 'Confirmed');
    const diff = diffScope(confirmedItems, verified);
    expect(diff.length).toBeGreaterThanOrEqual(0);
  });

  it('validates all checklist types exist', () => {
    expect(CHECKLISTS.website).toBeDefined();
    expect(CHECKLISTS.app).toBeDefined();
    expect(CHECKLISTS.logo).toBeDefined();
    expect(CHECKLISTS.generic).toBeDefined();
  });

  it('validates parseExtract handles valid data', () => {
    const result = parseExtract(extractResponse);
    expect(result).not.toBeNull();
    expect(result?.projectType).toBe('website');
  });

  it('validates parseExtract rejects invalid data', () => {
    const result = parseExtract({ invalid: 'data' });
    expect(result).toBeNull();
  });
});
