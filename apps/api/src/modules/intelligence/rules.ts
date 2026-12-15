import type { Decision } from '@fixgrid/database';
import { z } from 'zod';

export const policySchema = z
  .object({
    FIXGRID_REPAIR_RATIO: z.coerce.number().positive().lt(1).default(0.4),
    FIXGRID_REPLACE_RATIO: z.coerce.number().positive().max(1).default(0.7),
    FIXGRID_MIN_LIFE_MONTHS: z.coerce.number().int().min(1).max(240).default(12),
    FIXGRID_MIN_WARRANTY_DAYS: z.coerce.number().int().min(0).max(3650).default(30),
  })
  .refine(
    (p) => p.FIXGRID_REPAIR_RATIO < p.FIXGRID_REPLACE_RATIO,
    'Repair threshold must be below replacement threshold.',
  );

export type Policy = z.infer<typeof policySchema>;
export type Evidence = {
  repairCost: number;
  replacementCost: number | null;
  feasible: boolean;
  currentQuote: boolean;
  partsAvailable: boolean;
  expectedLifeMonths: number | null;
  warrantyDays: number;
};

export function decide(evidence: Evidence, policy: Policy) {
  const {
    repairCost,
    replacementCost,
    feasible,
    currentQuote,
    partsAvailable,
    expectedLifeMonths,
    warrantyDays,
  } = evidence;
  const ratio = replacementCost && replacementCost > 0 ? repairCost / replacementCost : null;
  const {
    FIXGRID_REPAIR_RATIO: low,
    FIXGRID_REPLACE_RATIO: high,
    FIXGRID_MIN_LIFE_MONTHS: life,
    FIXGRID_MIN_WARRANTY_DAYS: cover,
  } = policy;
  let decision: Decision;
  if (ratio === null || !currentQuote || !feasible) decision = 'INSUFFICIENT_INFORMATION';
  else if (ratio >= high) decision = 'REPLACEMENT_WORTH_CONSIDERING';
  else if (
    ratio <= low &&
    partsAvailable &&
    expectedLifeMonths !== null &&
    expectedLifeMonths >= life &&
    warrantyDays >= cover
  )
    decision = 'REPAIR_RECOMMENDED';
  else decision = 'COMPARE_OPTIONS';

  const pct = (value: number) => Number((value * 100).toFixed(2)) + '%';
  const factors = [
    ratio === null
      ? 'A positive replacement estimate is needed.'
      : 'The estimate is ' +
        pct(ratio) +
        ' of your replacement cost. The configured cost thresholds are ' +
        pct(low) +
        ' and ' +
        pct(high) +
        '.',
    currentQuote
      ? 'The quote is open or approved. Confirm the final cost with the shop.'
      : 'Request an updated quote before relying on this comparison.',
    feasible
      ? 'The shop recorded a diagnosis and proposed a repair.'
      : 'Repair feasibility is unconfirmed.',
    partsAvailable
      ? 'All required parts are accounted for at evaluation time.'
      : 'Required parts are not all available or compatible.',
    expectedLifeMonths === null
      ? 'The shop did not estimate post-repair life.'
      : 'The shop estimates ' +
        expectedLifeMonths +
        ' months of use after repair. The configured minimum is ' +
        life +
        ' months.',
    (warrantyDays
      ? 'The quote offers ' + warrantyDays + ' days of coverage.'
      : 'The quote offers no warranty.') +
      ' The configured minimum is ' +
      cover +
      ' days.',
  ];
  return { decision, ratio, factors };
}
