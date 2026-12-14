// TEST HELPERS ONLY: fast-check generators for the property tests. Not exported from `src/index.ts`.

import fc from 'fast-check';
import { lastDay, monthOf } from '../dates';
import { ngwee } from '../money';
import type { EmployerType, Money, Month, PayInput, StatutoryRule, WorkerType } from '../types';
import { fixtureRules } from './fixtureRules';

export const money = (max: number): fc.Arbitrary<Money> => fc.integer({ min: 0, max }).map(ngwee);

/** Months of 2027, when every fixture rule is in force. */
export const month2027: fc.Arbitrary<Month> = fc.integer({ min: 1, max: 12 }).map((month) => ({ year: 2027, month }));

export const scopeArb: fc.Arbitrary<{ employerType: EmployerType; workerType: WorkerType }> = fc.constantFrom(
  { employerType: 'household' as const, workerType: 'regular' as const },
  { employerType: 'household' as const, workerType: 'shortTerm' as const },
  { employerType: 'business' as const, workerType: 'regular' as const },
);

/** Ids of the fixture holiday rules whose date falls in this month. */
export function holidayIdsIn(month: Month): string[] {
  return fixtureRules
    .filter((r) => r.kind === 'publicHoliday' && r.date !== undefined && monthOf(r.date).month === month.month && monthOf(r.date).year === month.year)
    .map((r) => r.id);
}

/** A valid pay input for the month. Basic pay is zero or at least K50.00, so statutory items never exceed it. */
export function payInputArb(month: Month, scope: { employerType: EmployerType; workerType: WorkerType }): fc.Arbitrary<PayInput> {
  const holidays = scope.employerType === 'household' && scope.workerType === 'regular' ? holidayIdsIn(month) : [];
  return fc
    .record({
      basic: fc.oneof({ weight: 1, arbitrary: fc.constant(ngwee(0)) }, { weight: 6, arbitrary: fc.integer({ min: 5000, max: 20_000_000 }).map(ngwee) }),
      otherPay: fc.subarray(['transport', 'housing', 'meals']).chain((names) =>
        fc.tuple(...names.map((name) => money(2_000_000).map((amount) => ({ name, amount })))),
      ),
      holidaysWorked: fc.array(
        fc.record({ hoursWorked: fc.constantFrom(undefined, '8', '4', '7.5', '0.25', '12', '24', '1.05') }),
        { maxLength: holidays.length, minLength: 0 },
      ),
      otherDeductions: fc.array(
        fc.record({ label: fc.constantFrom('Loan', 'Uniform', 'Fine'), amount: money(3_000_000) }),
        { maxLength: 3 },
      ),
      advances: fc.array(money(5_000_000), { maxLength: 3 }),
    })
    .map(({ basic, otherPay, holidaysWorked, otherDeductions, advances }) => ({
      employerType: scope.employerType,
      workerType: scope.workerType,
      basic,
      // Zero pay means no pay at all. A tiny gross (under the employee's fixed fee) is a valid error case, tested elsewhere.
      otherPay: basic === 0 ? [] : otherPay,
      holidaysWorked: holidaysWorked.map((h, i) => ({ ruleId: holidays[i]!, ...(h.hoursWorked ? { hoursWorked: h.hoursWorked } : {}) })),
      otherDeductions,
      advances: advances.map((outstanding, i) => ({ id: `adv-${i}`, outstanding })),
    }));
}

const CHANGEABLE = [
  'fx-cap-2027',
  'fx-holidaypay-2027',
  'fx-levy-ee-2027',
  'fx-levy-er-2027',
  'fx-pension-ee-2027',
  'fx-pension-er-2027',
  'fx-fee-ee-2027',
  'fx-fee-er-2027',
  'fx-holiday-a-2027',
  'fx-holiday-b-2027',
];

/** The fixture rules with a few removed or made unverified, so results sometimes have `null` figures. */
export const rulesVariantArb: fc.Arbitrary<StatutoryRule[]> = fc
  .record({
    remove: fc.subarray(CHANGEABLE, { maxLength: 2 }),
    unverify: fc.subarray(CHANGEABLE, { maxLength: 2 }),
  })
  .map(({ remove, unverify }) =>
    fixtureRules
      .filter((r) => !remove.includes(r.id))
      .map((r) => (unverify.includes(r.id) ? { ...r, verified: false } : r)) as StatutoryRule[],
  );

/** Every number found in a result, with its path. The `month` objects hold calendar numbers, not money. */
export function moneyNumbers(value: unknown, path = ''): { path: string; value: number }[] {
  if (typeof value === 'number') return [{ path, value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => moneyNumbers(v, `${path}[${i}]`));
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => (k === 'month' ? [] : moneyNumbers(v, path ? `${path}.${k}` : k)));
  }
  return [];
}

/** Drop any worked holiday whose rule is not in this list, so the input stays valid for a list with rules removed. */
export function adaptInput(input: PayInput, rules: readonly StatutoryRule[]): PayInput {
  const ids = new Set(rules.filter((r) => r.kind === 'publicHoliday').map((r) => r.id));
  return { ...input, holidaysWorked: (input.holidaysWorked ?? []).filter((h) => ids.has(h.ruleId)) };
}
// ---- Generated rule lists: sequential versions of rules, with month-aligned dates ----

/** Month index 0 is January 2026. */
export const monthOfIndex = (idx: number): Month => ({ year: 2026 + Math.floor(idx / 12), month: (idx % 12) + 1 });
const pad2 = (n: number) => String(n).padStart(2, '0');
export const firstDayOfIndex = (idx: number): string => `${monthOfIndex(idx).year}-${pad2(monthOfIndex(idx).month)}-01`;
export const lastDayOfIndex = (idx: number): string => lastDay(monthOfIndex(idx));

/** A decimal rate from 0 to 1 with four places. */
export const rateArb: fc.Arbitrary<string> = fc.integer({ min: 0, max: 10000 }).map((n) => (n / 10000).toFixed(4));

/** A rate up to 20%, so that several employee shares together stay well below gross pay. */
export const smallRateArb: fc.Arbitrary<string> = fc.integer({ min: 0, max: 2000 }).map((n) => (n / 10000).toFixed(4));

/** A generated rule and the months it covers, kept as plain indexes so an oracle can check the engine without the engine's date code. */
export interface GeneratedRule {
  rule: StatutoryRule;
  fromIdx: number;
  /** The last month covered, or `null` for no end date. */
  toIdx: number | null;
}

const EVERYONE = { employerTypes: ['household', 'business'] as EmployerType[], workerTypes: ['regular', 'shortTerm'] as WorkerType[] };

/** Several sequential versions of one contribution rule (one name and party), possibly with gaps, not overlapping. */
export function contributionSeries(name: string, party: 'employee' | 'employer'): fc.Arbitrary<GeneratedRule[]> {
  return fc
    .record({
      start: fc.integer({ min: 0, max: 14 }),
      versions: fc.array(
        fc.record({ length: fc.integer({ min: 1, max: 10 }), gap: fc.integer({ min: 0, max: 3 }), rate: smallRateArb, verified: fc.boolean(), open: fc.boolean() }),
        { minLength: 1, maxLength: 4 },
      ),
    })
    .map(({ start, versions }) => {
      const out: GeneratedRule[] = [];
      let cursor = start;
      versions.forEach((v, i) => {
        const last = i === versions.length - 1;
        const open = last && v.open;
        const toIdx = open ? null : cursor + v.length - 1;
        const rule: StatutoryRule = {
          id: `${name}-${party}-${i}`,
          name,
          kind: 'contribution',
          party,
          rate: v.rate,
          calculationBasis: 'basic',
          appliesTo: EVERYONE,
          effectiveFrom: firstDayOfIndex(cursor),
          ...(toIdx === null ? {} : { effectiveTo: lastDayOfIndex(toIdx) }),
          sourceUrl: 'https://example.invalid/generated',
          verified: v.verified,
          ...(v.verified ? { verifiedAt: '2026-01-01', verifiedBy: 'Generated reviewer' } : {}),
        };
        out.push({ rule, fromIdx: cursor, toIdx });
        cursor = (toIdx ?? cursor) + 1 + v.gap;
      });
      return out;
    });
}

/** A generated rules list of three contribution series: two names for the employee and one for the employer. */
export const generatedListArb: fc.Arbitrary<GeneratedRule[]> = fc
  .tuple(contributionSeries('Gen A', 'employee'), contributionSeries('Gen A', 'employer'), contributionSeries('Gen B', 'employee'))
  .map((series) => series.flat());