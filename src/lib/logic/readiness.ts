import type { AuditItem } from '../../types';
import { CHECKLISTS } from './checklists';

const WEIGHT_PRICE_2 = 10;
const WEIGHT_TIME_2 = 8;
const WEIGHT_PRICE_1 = 5;
const WEIGHT_TIME_1 = 3;
const WEIGHT_OTHER = 1;

export interface ReadinessResult {
  score: number;
  settled: number;
  total: number;
  blockers: AuditItem[];
}

/**
 * Calculate readiness score from audit items
 */
export function readiness(items: AuditItem[]): ReadinessResult {
  let settledWeight = 0;
  let totalWeight = 0;
  const blockers: AuditItem[] = [];

  // Build a lookup for price/time weights
  const fieldWeights = new Map<string, { price: number; time: number }>();
  for (const checklist of Object.values(CHECKLISTS)) {
    for (const field of checklist) {
      fieldWeights.set(field.id, { price: field.price, time: field.time });
    }
  }

  const activeItems = items.filter((item) => !item.deferred);

  for (const item of activeItems) {
    const weights = fieldWeights.get(item.field);
    const price = weights?.price ?? 0;
    const time = weights?.time ?? 0;

    let weight = WEIGHT_OTHER;
    if (price === 2) weight = Math.max(weight, WEIGHT_PRICE_2);
    else if (price === 1) weight = Math.max(weight, WEIGHT_PRICE_1);
    if (time === 2) weight = Math.max(weight, WEIGHT_TIME_2);
    else if (time === 1) weight = Math.max(weight, WEIGHT_TIME_1);

    totalWeight += weight;

    const isSettled = item.label === 'Confirmed' || item.label === 'Assumed';
    if (isSettled) {
      settledWeight += weight;
    } else {
      blockers.push(item);
    }
  }

  // Sort blockers: price/time 2 first, then others
  blockers.sort((a, b) => {
    const aWeights = fieldWeights.get(a.field);
    const bWeights = fieldWeights.get(b.field);
    const aImpact = Math.max(aWeights?.price ?? 0, aWeights?.time ?? 0);
    const bImpact = Math.max(bWeights?.price ?? 0, bWeights?.time ?? 0);
    return bImpact - aImpact;
  });

  const score = totalWeight > 0 ? Math.round((settledWeight / totalWeight) * 100) : 0;
  const settled = activeItems.filter((i) => i.label === 'Confirmed' || i.label === 'Assumed').length;

  return {
    score,
    settled,
    total: activeItems.length,
    blockers,
  };
}
