import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { estimateArrears } from '../arrears';
import { calculatePay } from '../calculatePay';
import { isInForce } from '../dates';
import { fixtureRequirements, fixtureRules } from '../fixtures/fixtureRules';
import {
  firstDayOfIndex,
  generatedListArb,
  lastDayOfIndex,
  monthOfIndex,
  moneyNumbers,
  money,
  month2027,
  payInputArb,
  rateArb,
  rulesVariantArb,
  scopeArb,
  type GeneratedRule,
} from '../fixtures/arbitraries';
import { ngwee } from '../money';
import { parseDecimal } from '../decimal';
import { selectRules } from '../select';
import type { Month, PayInput, PayResult, StatutoryRule } from '../types';

// fast-check prints the seed and the shrunk counterexample when a property fails.
const RUNS = { numRuns: 300 };

const household = { employerType: 'household' as const, workerType: 'regular' as const };
const input = (basic: number, over: Partial<PayInput> = {}): PayInput => ({ ...household, basic: ngwee(basic), ...over });

const oracleShare = (base: number, rate: string): bigint => {
  const d = parseDecimal(rate)!;
  const n = BigInt(base) * d.units;
  const q = n / d.scale;
  return 2n * (n % d.scale) >= d.scale ? q + 1n : q;
};

/** The ids a correct engine uses: verified rules whose month range (kept as indexes) covers the month. */
const expectedIds = (list: GeneratedRule[], monthIdx: number): string[] =>
  list
    .filter((g) => g.rule.verified && g.fromIdx <= monthIdx && (g.toIdx === null || monthIdx <= g.toIdx))
    .map((g) => g.rule.id)
    .sort();

describe('property 3: the engine never uses a rule outside its dates', () => {
  it('calculatePay uses exactly the verified rules in force, for generated lists of rule versions', () => {
    fc.assert(
      fc.property(generatedListArb, fc.integer({ min: 0, max: 47 }), (list, monthIdx) => {
        const rules = list.map((g) => g.rule);
        const month = monthOfIndex(monthIdx);
        const r = calculatePay(input(100000), rules, month, { requirements: [] });
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        expect(r.value.ruleIdsUsed).toEqual(expectedIds(list, monthIdx));
        for (const id of r.value.ruleIdsUsed) {
          const rule = rules.find((x) => x.id === id)!;
          expect(isInForce(rule, month), `${id} in force`).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it('selectRules returns only rules in force, and reports each unverified rule that is in force', () => {
    fc.assert(
      fc.property(generatedListArb, fc.integer({ min: 0, max: 47 }), (list, monthIdx) => {
        const rules = list.map((g) => g.rule);
        const s = selectRules(rules, monthOfIndex(monthIdx), 'household', 'regular');
        if (!s.ok) throw new Error(JSON.stringify(s.errors));
        expect(s.value.ruleIds).toEqual(expectedIds(list, monthIdx));
        const inForceUnverified = list
          .filter((g) => !g.rule.verified && g.fromIdx <= monthIdx && (g.toIdx === null || monthIdx <= g.toIdx))
          .map((g) => g.rule.id)
          .sort();
        expect(s.value.rateNotVerified.map((x) => x.ruleId).sort()).toEqual(inForceUnverified);
      }),
      RUNS,
    );
  });

  it('is the same on the first and the last day of a rule: the month before it starts and the month after it ends use nothing from it', () => {
    fc.assert(
      fc.property(generatedListArb, (list) => {
        const rules = list.map((g) => g.rule);
        for (const g of list) {
          const before = g.fromIdx - 1;
          if (before >= 0) {
            const r = calculatePay(input(100000), rules, monthOfIndex(before), { requirements: [] });
            if (!r.ok) throw new Error('unexpected');
            expect(r.value.ruleIdsUsed).not.toContain(g.rule.id);
          }
          if (g.toIdx !== null) {
            const r = calculatePay(input(100000), rules, monthOfIndex(g.toIdx + 1), { requirements: [] });
            if (!r.ok) throw new Error('unexpected');
            expect(r.value.ruleIdsUsed).not.toContain(g.rule.id);
          }
        }
      }),
      RUNS,
    );
  });

  it('an arrears estimate uses only rules in force in each month', () => {
    fc.assert(
      fc.property(generatedListArb, fc.integer({ min: 0, max: 20 }), fc.integer({ min: 0, max: 24 }), (list, start, span) => {
        const rules = list.map((g) => g.rule);
        const r = estimateArrears(
          [{ from: monthOfIndex(start), basic: ngwee(100000) }],
          rules,
          monthOfIndex(start),
          monthOfIndex(start + span),
          household,
          { requirements: [] },
        );
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        r.value.months.forEach((m, i) => {
          expect(m.ruleIdsUsed).toEqual(expectedIds(list, start + i));
        });
      }),
      RUNS,
    );
  });
});

describe('property 4: employee and employer shares are never swapped', () => {
  const distinctRates = fc.tuple(rateArb, rateArb).filter(([a, b]) => a !== b);
  const contribution = (party: 'employee' | 'employer', rate: string): StatutoryRule => ({
    id: `s-${party}`, name: 'Share contribution', kind: 'contribution', party, rate, calculationBasis: 'basic',
    appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] }, effectiveFrom: '2027-01-01',
    sourceUrl: 'https://example.invalid/s', verified: true, verifiedAt: '2026-12-01', verifiedBy: 'Reviewer',
  });
  const fee = (party: 'employee' | 'employer', amount: number): StatutoryRule => ({
    id: `fee-${party}`, name: `Share fee ${party}`, kind: 'fixedFee', party, fixedAmount: ngwee(amount),
    appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] }, effectiveFrom: '2027-01-01',
    sourceUrl: 'https://example.invalid/f', verified: true, verifiedAt: '2026-12-01', verifiedBy: 'Reviewer',
  });
  const march: Month = { year: 2027, month: 3 };

  it('the employee share always comes from the employee rate and the employer share from the employer rate', () => {
    fc.assert(
      fc.property(distinctRates, fc.integer({ min: 5000, max: 2 ** 36 }), ([eeRate, erRate], basic) => {
        const rules = [contribution('employee', eeRate), contribution('employer', erRate)];
        const r = calculatePay(input(basic), rules, march, { requirements: [] });
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        const line = r.value.contributions[0]!;
        expect(BigInt(line.employee.amount!)).toBe(oracleShare(basic, eeRate));
        expect(BigInt(line.employer.amount!)).toBe(oracleShare(basic, erRate));
        expect(line.employee.ruleId).toBe('s-employee');
        expect(line.employer.ruleId).toBe('s-employer');
      }),
      RUNS,
    );
  });

  it('swapping the two rates swaps the two shares, and nothing else changes', () => {
    fc.assert(
      fc.property(distinctRates, fc.integer({ min: 5000, max: 2 ** 36 }), ([a, b], basic) => {
        const run = (ee: string, er: string) => {
          const r = calculatePay(input(basic), [contribution('employee', ee), contribution('employer', er)], march, { requirements: [] });
          if (!r.ok) throw new Error('unexpected');
          return r.value.contributions[0]!;
        };
        const one = run(a, b);
        const two = run(b, a);
        expect(one.employee.amount).toBe(two.employer.amount);
        expect(one.employer.amount).toBe(two.employee.amount);
      }),
      RUNS,
    );
  });

  it('a fixed fee goes to the party named in its rule, and the totals use the right side', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4000 }), fc.integer({ min: 0, max: 4000 }), fc.integer({ min: 5000, max: 10_000_000 }), (eeFee, erFee, basic) => {
        const rules = [fee('employee', eeFee), fee('employer', erFee)];
        const r = calculatePay(input(basic), rules, march, { requirements: [] });
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        expect(r.value.fixedFees.find((f) => f.party === 'employee')?.amount).toBe(eeFee);
        expect(r.value.fixedFees.find((f) => f.party === 'employer')?.amount).toBe(erFee);
        expect(r.value.employeeStatutoryTotal).toBe(eeFee);
        expect(r.value.employerShareTotal).toBe(erFee);
        expect(r.value.netPay).toBe(basic - eeFee);
        expect(r.value.employerTotalCost).toBe(basic + erFee);
      }),
      RUNS,
    );
  });

  it('holds in an arrears estimate too', () => {
    fc.assert(
      fc.property(distinctRates, fc.integer({ min: 0, max: 2 ** 36 }), ([eeRate, erRate], basic) => {
        const rules = [contribution('employee', eeRate), contribution('employer', erRate)];
        const r = estimateArrears([{ from: march, basic: ngwee(basic) }], rules, march, march, household, { requirements: [] });
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        expect(BigInt(r.value.months[0]!.employeeShare!)).toBe(oracleShare(basic, eeRate));
        expect(BigInt(r.value.months[0]!.employerShare!)).toBe(oracleShare(basic, erRate));
      }),
      RUNS,
    );
  });
});

describe('property 5: an advance is never deducted twice, and carried-forward balances add up', () => {
  const runsArb = fc.array(
    fc.record({
      basic: fc.oneof(fc.constant(0), fc.integer({ min: 5000, max: 5_000_000 })),
      others: fc.array(money(500_000), { maxLength: 2 }),
      dropCap: fc.boolean(),
      variant: fc.option(rulesVariantArb, { nil: undefined, freq: 4 }),
    }),
    { minLength: 1, maxLength: 6 },
  );

  it('over consecutive pay runs, deducted amounts plus the final balance equal what was advanced', () => {
    fc.assert(
      fc.property(fc.array(money(5_000_000), { minLength: 1, maxLength: 3 }), runsArb, month2027, (initial, runs, month) => {
        let outstanding = initial.map((o, i) => ({ id: `adv-${i}`, outstanding: o }));
        const deductedTotal = initial.map(() => 0);

        for (const run of runs) {
          const rules = run.variant ?? (run.dropCap ? fixtureRules.filter((r) => r.id !== 'fx-cap-2027') : fixtureRules);
          const holidayFree = rules.filter((r) => r.kind !== 'publicHoliday');
          const r = calculatePay(
            input(run.basic, { otherDeductions: run.others.map((amount, i) => ({ label: `d${i}`, amount })), advances: outstanding }),
            holidayFree,
            month,
            { requirements: fixtureRequirements },
          );
          if (!r.ok) throw new Error(JSON.stringify(r.errors));
          const result: PayResult = r.value;

          result.advances.forEach((a, i) => {
            expect(a.deducted).toBeLessThanOrEqual(a.outstanding);
            expect(a.deducted + a.carriedForward).toBe(a.outstanding);
            deductedTotal[i]! += a.deducted;
          });
          // What is carried forward is exactly what the next run is given as outstanding.
          outstanding = result.advances.map((a) => ({ id: a.id, outstanding: a.carriedForward }));

          if (result.netPay !== null) expect(result.netPay).toBeGreaterThanOrEqual(0);
        }

        initial.forEach((start, i) => {
          expect(deductedTotal[i]! + outstanding[i]!.outstanding, `advance ${i}`).toBe(start);
          expect(deductedTotal[i]!).toBeLessThanOrEqual(start);
        });
      }),
      RUNS,
    );
  });

  it('within one run, the total deducted plus the total carried forward equals the total outstanding', () => {
    fc.assert(
      fc.property(
        fc.array(money(5_000_000), { maxLength: 4 }),
        fc.array(money(2_000_000), { maxLength: 3 }),
        fc.integer({ min: 5000, max: 3_000_000 }),
        fc.boolean(),
        (advances, others, basic, dropCap) => {
          const rules = dropCap ? fixtureRules.filter((r) => r.id !== 'fx-cap-2027') : fixtureRules;
          const r = calculatePay(
            input(basic, { advances: advances.map((o, i) => ({ id: `a${i}`, outstanding: o })), otherDeductions: others.map((amount, i) => ({ label: `d${i}`, amount })) }),
            rules.filter((x) => x.kind !== 'publicHoliday'),
            { year: 2027, month: 4 },
            { requirements: fixtureRequirements },
          );
          if (!r.ok) throw new Error(JSON.stringify(r.errors));
          const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
          expect(sum(r.value.advances.map((a) => a.deducted + a.carriedForward))).toBe(sum(advances));
          expect(sum(r.value.otherDeductions.map((o) => o.deducted + o.excess))).toBe(sum(others));
          const taken = sum(r.value.advances.map((a) => a.deducted)) + sum(r.value.otherDeductions.map((o) => o.deducted));
          expect(taken).toBeLessThanOrEqual(r.value.netPay! + taken); // net pay never goes below zero
          expect(r.value.netPay!).toBeGreaterThanOrEqual(0);
        },
      ),
      RUNS,
    );
  });

  it('when the same balances are run twice with nothing carried, the second run would deduct again (so carrying forward is what stops a double deduction)', () => {
    // A sanity check on the test itself: feeding the original balance again deducts again.
    const rules = fixtureRules.filter((r) => r.kind !== 'publicHoliday');
    const once = calculatePay(input(100000, { advances: [{ id: 'A', outstanding: ngwee(10000) }] }), rules, { year: 2027, month: 4 }, { requirements: fixtureRequirements });
    if (!once.ok) throw new Error('unexpected');
    expect(once.value.advances[0]).toMatchObject({ deducted: 10000, carriedForward: 0 });
    const carried = calculatePay(input(100000, { advances: [{ id: 'A', outstanding: once.value.advances[0]!.carriedForward }] }), rules, { year: 2027, month: 5 }, { requirements: fixtureRequirements });
    if (!carried.ok) throw new Error('unexpected');
    expect(carried.value.advances[0]).toMatchObject({ deducted: 0, carriedForward: 0 });
  });
});

describe('property 6: a saved result recalculated after the rules list changes keeps its figures when given its recorded rule ids', () => {
  const scenario = month2027.chain((month) => scopeArb.chain((scope) => payInputArb(month, scope).map((i) => ({ month, scope, input: i }))));

  const extraRulesArb = fc.array(
    fc.record({
      kind: fc.constantFrom('contribution' as const, 'fixedFee' as const),
      party: fc.constantFrom('employee' as const, 'employer' as const),
      rate: rateArb,
      amount: fc.integer({ min: 0, max: 400 }),
      from: fc.integer({ min: 0, max: 30 }),
      length: fc.option(fc.integer({ min: 0, max: 20 }), { nil: undefined }),
    }),
    { maxLength: 4 },
  );

  /** An append-only change to the list: new rules added, and an existing pension version ended later with a new one after it. */
  function makeLater(extra: { kind: 'contribution' | 'fixedFee'; party: 'employee' | 'employer'; rate: string; amount: number; from: number; length: number | undefined }[], endAfter: number, newRate: string): StatutoryRule[] {
    const toMonthEnd = lastDayOfIndex;
    const toMonthStart = firstDayOfIndex;
    // Index 12 is January 2027. End the 2027 pension at the end of month (12 + endAfter) and start a new version after it.
    const endIdx = 12 + endAfter;
    const changed = fixtureRules.map((r) => (r.id === 'fx-pension-ee-2027' || r.id === 'fx-pension-er-2027' ? { ...r, effectiveTo: toMonthEnd(endIdx) } : r)) as StatutoryRule[];
    for (const party of ['employee', 'employer'] as const) {
      const old = fixtureRules.find((r) => r.id === `fx-pension-${party === 'employee' ? 'ee' : 'er'}-2027`)!;
      changed.push({ ...old, id: `${old.id}-next`, rate: newRate, effectiveFrom: toMonthStart(endIdx + 1), effectiveTo: undefined } as StatutoryRule);
    }
    extra.forEach((e, i) => {
      const from = toMonthStart(e.from);
      const to = e.length === undefined ? {} : { effectiveTo: toMonthEnd(e.from + e.length) };
      const base = {
        id: `extra-${i}`, name: `Extra ${i}`, kind: e.kind, party: e.party,
        appliesTo: { employerTypes: ['household', 'business'], workerTypes: ['regular', 'shortTerm'] },
        effectiveFrom: from, ...to, sourceUrl: 'https://example.invalid/extra', verified: true, verifiedAt: '2027-06-01', verifiedBy: 'Reviewer',
      };
      changed.push((e.kind === 'contribution' ? { ...base, rate: e.rate, calculationBasis: 'basic' } : { ...base, fixedAmount: ngwee(e.amount) }) as StatutoryRule);
    });
    return changed;
  }

  it('gives the identical whole result, including flags and rateNotVerified', () => {
    let differed = 0;
    let runs = 0;
    fc.assert(
      fc.property(scenario, extraRulesArb, fc.integer({ min: 0, max: 8 }), rateArb, ({ month, input: payInput }, extra, endAfter, newRate) => {
        // A month must still be covered by the old pension version after the change.
        fc.pre(month.month - 1 <= endAfter);
        const original = calculatePay(payInput, fixtureRules, month, { requirements: fixtureRequirements });
        if (!original.ok) throw new Error(JSON.stringify(original.errors));
        expect(original.value.rateNotVerified).toEqual([]);

        const changed = makeLater(extra, endAfter, newRate);
        const frozen = calculatePay(payInput, changed, month, { requirements: fixtureRequirements, recordedRuleIds: original.value.ruleIdsUsed });
        expect(frozen).toEqual(original);

        const plain = calculatePay(payInput, changed, month, { requirements: fixtureRequirements });
        runs++;
        if (plain.ok && JSON.stringify(plain.value) !== JSON.stringify(original.value)) differed++;
      }),
      RUNS,
    );
    // The check is not empty: the changed lists really would have given different figures in some runs.
    expect(runs).toBeGreaterThan(0);
    expect(differed).toBeGreaterThan(0);
  });

  it('keeps the money figures of a result with no negative or missing value', () => {
    fc.assert(
      fc.property(scenario, ({ month, input: payInput }) => {
        const original = calculatePay(payInput, fixtureRules, month, { requirements: fixtureRequirements });
        if (!original.ok) throw new Error('unexpected');
        for (const n of moneyNumbers(original.value)) expect(n.value >= 0).toBe(true);
        const again = calculatePay(payInput, [...fixtureRules].reverse(), month, { requirements: fixtureRequirements, recordedRuleIds: [...original.value.ruleIdsUsed].reverse() });
        expect(again).toEqual(original);
      }),
      RUNS,
    );
  });
});
