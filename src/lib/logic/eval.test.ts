import { describe, expect, it } from 'vitest';
import { EVAL_CASES, type EvalCase } from './evalCases';
import { verifyQuotesDetailed } from './verifyQuotes';
import { audit } from './audit';

export interface EvalSummary {
  totalItems: number;
  calledClear: number;
  survived: number;
  downgraded: number;
}

export function evalSummary(cases: EvalCase[]): EvalSummary {
  let totalItems = 0;
  let calledClear = 0;
  let survived = 0;
  let downgraded = 0;

  for (const evalCase of cases) {
    totalItems += evalCase.response.items.length;

    for (const item of evalCase.response.items) {
      if (!item.unclear) {
        calledClear += 1;
      }
    }

    const { response, downgradedIds } = verifyQuotesDetailed(
      evalCase.response,
      evalCase.masked
    );

    downgraded += downgradedIds.length;

    for (const item of response.items) {
      if (!item.unclear) {
        survived += 1;
      }
    }
  }

  return { totalItems, calledClear, survived, downgraded };
}

describe('evaluation cases', () => {
  for (const evalCase of EVAL_CASES) {
    describe(evalCase.name, () => {
      it('verifier catches expected bad quotes and audit labels correctly', () => {
        const { response, failedIds } = verifyQuotesDetailed(
          evalCase.response,
          evalCase.masked
        );

        // Check that expected items failed
        for (const expectedId of evalCase.expectFailed) {
          expect(failedIds).toContain(expectedId);
        }

        // Run audit and check labels
        const auditItems = audit(response);

        for (const auditItem of auditItems) {
          const expectedLabel = evalCase.expectLabels[auditItem.id];
          if (expectedLabel !== undefined) {
            expect(auditItem.label).toBe(expectedLabel);
          }
        }
      });
    });
  }

  it('evalSummary counts clear items before and after verification', () => {
    const summary = evalSummary(EVAL_CASES);

    // Cafe case has 7 items marked clear (unclear:false), 2 should be downgraded
    expect(summary.calledClear).toBe(7);
    expect(summary.downgraded).toBe(2);
    expect(summary.survived).toBe(5);
    expect(summary.totalItems).toBe(8);
  });
});
