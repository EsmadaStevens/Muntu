import { parseDecimal } from './decimal';
import { engineError, fail, ok, type Result } from './errors';
import { toMoney } from './money';
import { roundHalfUp } from './rounding';
import type {
  ContributionLine,
  FeeLine,
  Money,
  Party,
  RateNotVerified,
  Selection,
  Share,
  StatutoryRule,
} from './types';

/** The two amounts a contribution can be calculated on. `gross` includes holiday pay. */
export interface PayBases {
  basic: Money;
  gross: Money;
}

// Fresh objects each time, so no two results share (and could mutate) the same share.
const notApplicable = (): Share => ({ ruleId: null, base: null, amount: 0 as Money });
const unknownShare = (): Share => ({ ruleId: null, base: null, amount: null });

function shareFor(rule: StatutoryRule, bases: PayBases): Result<Share> {
  const rate = rule.rate === undefined ? null : parseDecimal(rule.rate);
  if (rate === null) {
    return fail([engineError('invalidDecimal', rule.id, `Rule "${rule.id}" has no usable rate.`)]);
  }
  const chosen = rule.calculationBasis === 'gross' ? bases.gross : bases.basic;
  const base = rule.ceiling !== undefined && rule.ceiling < chosen ? rule.ceiling : chosen;
  // One exact product, rounded once (R3.2).
  const amount = toMoney(roundHalfUp(BigInt(base) * rate.units, rate.scale), `contributions.${rule.name}.${rule.party}`);
  if (!amount.ok) return amount;
  return ok({ ruleId: rule.id, base, amount: amount.value });
}

/**
 * Contributions and fixed fees for one month.
 *
 * Each contribution rule applies a rate to the worker's basic pay or gross pay (as the rule says),
 * limited by its ceiling, rounded once. Lines are grouped by rule name. The employee share reads
 * only the employee-party rule and the employer share only the employer-party rule, so they can
 * never be swapped. A party whose rule is missing or unverified has a `null` share.
 *
 * Fixed fees apply their `fixedAmount` to their party and do not depend on pay, except that a
 * month with no gross pay has no fixed fees.
 */
export function calculateContributions(
  selection: Selection,
  bases: PayBases,
): Result<{ contributions: ContributionLine[]; fixedFees: FeeLine[] }> {
  const unknown = (kind: RateNotVerified['kind'], name: string, party: Party) =>
    selection.rateNotVerified.some((r) => r.kind === kind && r.name === name && r.party === party);

  const contributionRules = selection.rules.filter((r) => r.kind === 'contribution');
  const names = new Set<string>(contributionRules.map((r) => r.name));
  for (const r of selection.rateNotVerified) if (r.kind === 'contribution') names.add(r.name);

  const contributions: ContributionLine[] = [];
  for (const name of [...names].sort()) {
    const line: ContributionLine = { name, employee: notApplicable(), employer: notApplicable() };
    for (const party of ['employee', 'employer'] as const) {
      const rule = contributionRules.find((r) => r.name === name && r.party === party);
      if (rule) {
        const share = shareFor(rule, bases);
        if (!share.ok) return share;
        line[party] = share.value;
      } else if (unknown('contribution', name, party)) {
        line[party] = unknownShare();
      }
    }
    contributions.push(line);
  }

  const fixedFees: FeeLine[] = [];
  if (bases.gross > 0) {
    for (const rule of selection.rules.filter((r) => r.kind === 'fixedFee')) {
      if (rule.party === undefined || rule.fixedAmount === undefined) continue;
      fixedFees.push({ name: rule.name, party: rule.party, ruleId: rule.id, amount: rule.fixedAmount });
    }
    fixedFees.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  return ok({ contributions, fixedFees });
}

/**
 * The total each party pays in contributions and fixed fees, or `null` when any figure that
 * belongs in that total is unknown (a rule is missing or unverified).
 */
export function statutoryTotals(
  contributions: readonly ContributionLine[],
  fixedFees: readonly FeeLine[],
  rateNotVerified: readonly RateNotVerified[],
): Result<{ employee: Money | null; employer: Money | null }> {
  const totals: { employee: Money | null; employer: Money | null } = { employee: null, employer: null };
  for (const party of ['employee', 'employer'] as const) {
    const isUnknown = rateNotVerified.some(
      (r) => (r.kind === 'contribution' || r.kind === 'fixedFee') && r.party === party,
    );
    if (isUnknown) continue;
    let sum = 0n;
    for (const line of contributions) sum += BigInt(line[party].amount ?? 0);
    for (const fee of fixedFees) if (fee.party === party) sum += BigInt(fee.amount);
    const total = toMoney(sum, `statutoryTotals.${party}`);
    if (!total.ok) return total;
    totals[party] = total.value;
  }
  return ok(totals);
}
