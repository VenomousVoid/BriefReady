import { describe, expect, it } from 'vitest';
import { shouldShowDetails } from './flowRouting';

const loadedBrief = {
  hasAnalysis: true,
  questionsLoaded: true,
  questionCount: 1,
  pendingQuestionCount: 0,
  briefComplete: false,
  mergeInProgress: false,
};

describe('analysis routing after reload', () => {
  it('keeps open questions on the analysis page', () => {
    expect(shouldShowDetails({ ...loadedBrief, pendingQuestionCount: 1 })).toBe(false);
  });

  it('routes to Details when all loaded questions are settled', () => {
    expect(shouldShowDetails(loadedBrief)).toBe(true);
  });

  it('does not treat an empty or not-yet-loaded question list as settled', () => {
    expect(shouldShowDetails({
      ...loadedBrief,
      questionCount: 0,
      pendingQuestionCount: 0,
    })).toBe(false);
    expect(shouldShowDetails({
      ...loadedBrief,
      questionsLoaded: false,
      pendingQuestionCount: 0,
    })).toBe(false);
  });

  it('waits for a merge to finish before routing to Details', () => {
    expect(shouldShowDetails({ ...loadedBrief, mergeInProgress: true })).toBe(false);
  });

  it('allows a loaded, complete brief with no questions to open Details', () => {
    expect(shouldShowDetails({
      ...loadedBrief,
      questionCount: 0,
      briefComplete: true,
    })).toBe(true);
  });
});
