import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { estimateArrears } from '../arrears';
import { calculatePay } from '../calculatePay';
import { compareMonths, nextMonth } from '../dates';
import { fixtureRequirements, fixtureRules } from '../fixtures/fixtureRules';
import { adaptInput, money, month2027, moneyNumbers, payInputArb, rulesVariantArb, scopeArb } from '../fixtures/arbitraries';
import { ngwee } from '../money';
import { parseDecimal } from '../decimal';
import type { Month, PayChange, PayResult, StatutoryRule } from '../types';

// fast-check prints the seed and the shrunk counterexample when a property fails.
const RUNS = { numRuns: 300 };

/** A scenario: a month, a worker category and a valid pay input for them. */
const scenario = month2027.chain((month) => scopeArb.chain((scope) => payInputArb(month, scope).map((input) => ({ month, scope, input }))));

function calc(input: Parameters<typeof calculatePay>[0], rules: StatutoryRule[], month: Month): PayResult {
  const r = calculatePay(input, rules, month, { requirements: fixtureRequirements });
  if (!r.ok) throw new Error(`unexpected errors: ${JSON.stringify(r.errors)}`);
  return r.value;
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

describe('property 1: net pay plus every employee deduction taken equals gross pay (holiday pay included)', () => {
  it('holds for random pay, with every rule present', () => {
    fc.assert(
      fc.property(scenario, ({ month, input }) => {
        const r = calc(input, fixtureRules, month);
        const employeeShares = sum(r.contributions.map((c) => c.employee.amount ?? 0));
        const employeeFees = sum(r.fixedFees.filter((f) => f.party === 'employee').map((f) => f.amount));
        const others = sum(r.otherDeductions.map((o) => o.deducted));
        const advances = sum(r.advances.map((a) => a.deducted));
        expect(r.netPay).not.toBeNull();
        expect(r.netPay! + employeeShares + employeeFees + others + advances).toBe(r.gross);
        expect(r.employeeStatutoryTotal).toBe(employeeShares + employeeFees);
      }),
      RUNS,
    );
  });

  it('gross is basic plus other pay plus holiday pay, and holiday pay is included', () => {
    fc.assert(
      fc.property(scenario, ({ month, input }) => {
        const r = calc(input, fixtureRules, month);
        const other = sum((input.otherPay ?? []).map((p) => p.amount));
        const holiday = sum(r.holidayPay.map((h) => h.amount));
        expect(r.gross).toBe(input.basic + other + holiday);
      }),
      RUNS,
    );
  });

  it('holds with rules removed or unverified: when net pay is known it balances, and when it is not, nothing is deducted', () => {
    fc.assert(
      fc.property(scenario, rulesVariantArb, ({ month, input }, rules) => {
        const r = calc(adaptInput(input, rules), rules, month);
        const others = sum(r.otherDeductions.map((o) => o.deducted));
        const advances = sum(r.advances.map((a) => a.deducted));
        if (r.netPay === null) {
          expect(others + advances).toBe(0);
          for (const a of r.advances) expect(a.carriedForward).toBe(a.outstanding);
        } else {
          expect(r.employeeStatutoryTotal).not.toBeNull();
          expect(r.netPay + r.employeeStatutoryTotal! + others + advances).toBe(r.gross);
        }
        for (const o of r.otherDeductions) expect(o.deducted + o.excess).toBe(o.requested);
        for (const a of r.advances) expect(a.deducted + a.carriedForward).toBe(a.outstanding);
      }),
      RUNS,
    );
  });

  it('employer total cost is gross plus the employer shares and fees, when known', () => {
    fc.assert(
      fc.property(scenario, rulesVariantArb, ({ month, input }, rules) => {
        const r = calc(adaptInput(input, rules), rules, month);
        if (r.employerTotalCost !== null) {
          expect(r.employerShareTotal).not.toBeNull();
          expect(r.employerTotalCost).toBe(r.gross + r.employerShareTotal!);
        }
      }),
      RUNS,
    );
  });
});

describe('property 2: no negative money anywhere in a result', () => {
  const expectAllMoney = (result: unknown) => {
    for (const n of moneyNumbers(result)) {
      expect(Number.isSafeInteger(n.value), n.path).toBe(true);
      expect(n.value >= 0, `${n.path} = ${n.value}`).toBe(true);
    }
  };

  it('holds for every pay result, complete or with null figures', () => {
    fc.assert(
      fc.property(scenario, rulesVariantArb, ({ month, input }, rules) => {
        expectAllMoney(calc(adaptInput(input, rules), rules, month));
      }),
      RUNS,
    );
  });

  it('holds for every arrears estimate', () => {
    const changes = fc
      .uniqueArray(fc.integer({ min: 0, max: 23 }), { minLength: 1, maxLength: 3 })
      .chain((offsets) =>
        fc.tuple(...offsets.map((o) => money(5_000_000).map((basic): PayChange => ({ from: monthFrom2026(o), basic })))),
      );
    fc.assert(
      fc.property(changes, fc.integer({ min: 0, max: 23 }), rulesVariantArb, (history, span, rules) => {
        const first = [...history].sort((a, b) => compareMonths(a.from, b.from))[0]!.from;
        let to = first;
        for (let i = 0; i < span; i++) to = nextMonth(to);
        const r = estimateArrears(history, rules, first, to, { employerType: 'household', workerType: 'regular' }, { requirements: fixtureRequirements });
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        for (const n of moneyNumbers(r.value)) expect(n.value >= 0 && Number.isSafeInteger(n.value), n.path).toBe(true);
      }),
      RUNS,
    );
  });
});

function monthFrom2026(offset: number): Month {
  return { year: 2026 + Math.floor(offset / 12), month: (offset % 12) + 1 };
}

describe('property 7: rounding is consistent to the ngwee', () => {
  // The oracle works out the exact fraction base x units / scale with bigint division and a remainder test,
  // a different route from the engine's one-line formula. A half rounds up.
  const oracle = (base: bigint, units: bigint, scale: bigint): bigint => {
    const numerator = base * units;
    const q = numerator / scale;
    const r = numerator % scale;
    return 2n * r >= scale ? q + 1n : q;
  };

  const decimalArb = fc.oneof(
    fc.tuple(fc.integer({ min: 0, max: 1_000_000 }), fc.constantFrom(1, 2, 3, 4, 5, 6)).map(([u, places]) => {
      const scaled = Math.min(u, 10 ** places);
      return (scaled / 10 ** places).toFixed(places);
    }),
    fc.constantFrom('0', '1', '0.5', '0.25', '0.125', '0.05', '0.0625', '0.375', '0.000001', '0.999999'),
  );

  const rule = (id: string, party: 'employee' | 'employer', rate: string): StatutoryRule => ({
    id, name: 'Prop contribution', kind: 'contribution', party, rate, calculationBasis: 'basic',
    appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] }, effectiveFrom: '2027-01-01',
    sourceUrl: 'https://example.invalid/prop', verified: true, verifiedAt: '2026-12-01', verifiedBy: 'Prop reviewer',
  });

  it('every contribution share equals the exact value rounded half up, for random bases and rates', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 40 }), decimalArb, decimalArb, (basic, eeRate, erRate) => {
        const rules = [rule('p-ee', 'employee', eeRate), rule('p-er', 'employer', erRate)];
        const r = calculatePay({ employerType: 'household', workerType: 'regular', basic: ngwee(basic) }, rules, { year: 2027, month: 3 }, { requirements: [] });
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        const line = r.value.contributions[0]!;
        const ee = parseDecimal(eeRate)!;
        const er = parseDecimal(erRate)!;
        expect(BigInt(line.employee.amount!)).toBe(oracle(BigInt(basic), ee.units, ee.scale));
        expect(BigInt(line.employer.amount!)).toBe(oracle(BigInt(basic), er.units, er.scale));
      }),
      { numRuns: 500 },
    );
  });

  it('is within half a ngwee of the exact value, and exact halves round up', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 40 }), decimalArb, (basic, rate) => {
        const r = calculatePay({ employerType: 'household', workerType: 'regular', basic: ngwee(basic) }, [rule('p-ee', 'employee', rate)], { year: 2027, month: 3 }, { requirements: [] });
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        const share = BigInt(r.value.contributions[0]!.employee.amount!);
        const d = parseDecimal(rate)!;
        // |share - exact| <= 1/2   <=>   |2 x share x scale - 2 x base x units| <= scale
        const diff = 2n * share * d.scale - 2n * BigInt(basic) * d.units;
        expect(diff <= d.scale && -diff <= d.scale).toBe(true);
        if (2n * BigInt(basic) * d.units % (2n * d.scale) === d.scale) expect(diff).toBe(d.scale); // an exact half went up
      }),
      { numRuns: 500 },
    );
  });

  it('half cases round up: an odd basic at 50% always rounds up', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 38 }).map((n) => 2 * n + 1), (basic) => {
        const r = calculatePay({ employerType: 'household', workerType: 'regular', basic: ngwee(basic) }, [rule('p-ee', 'employee', '0.5')], { year: 2027, month: 3 }, { requirements: [] });
        if (!r.ok) throw new Error('unexpected');
        expect(r.value.contributions[0]!.employee.amount).toBe((basic + 1) / 2);
      }),
      RUNS,
    );
  });

  it('a larger basic never gives a smaller share', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 40 }), fc.integer({ min: 0, max: 2 ** 20 }), decimalArb, (basic, extra, rate) => {
        const share = (b: number) => {
          const r = calculatePay({ employerType: 'household', workerType: 'regular', basic: ngwee(b) }, [rule('p-ee', 'employee', rate)], { year: 2027, month: 3 }, { requirements: [] });
          if (!r.ok) throw new Error('unexpected');
          return r.value.contributions[0]!.employee.amount!;
        };
        expect(share(basic + extra)).toBeGreaterThanOrEqual(share(basic));
      }),
      RUNS,
    );
  });

  it('totals are exact sums of the rounded lines, never rounded again', () => {
    fc.assert(
      fc.property(scenario, ({ month, input }) => {
        const r = calc(input, fixtureRules, month);
        const employer = sum(r.contributions.map((c) => c.employer.amount!)) + sum(r.fixedFees.filter((f) => f.party === 'employer').map((f) => f.amount));
        expect(r.employerShareTotal).toBe(employer);
      }),
      RUNS,
    );
  });

  it('holiday pay equals the exact expression rounded once', () => {
    const hours = fc.constantFrom('1', '8', '7.5', '0.25', '12', '24', '3.33');
    fc.assert(
      fc.property(fc.oneof(fc.constant(0), fc.integer({ min: 5000, max: 100_000_000 })), hours, (basic, h) => {
        const r = calculatePay(
          { employerType: 'household', workerType: 'regular', basic: ngwee(basic), holidaysWorked: [{ ruleId: 'fx-holiday-a-2027', hoursWorked: h }] },
          fixtureRules,
          { year: 2027, month: 2 },
          { requirements: fixtureRequirements },
        );
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        const hd = parseDecimal(h)!;
        // basic x 12 x hours x 2 / (52 x 48), exact; a half rounds up
        const numerator = BigInt(basic) * 12n * hd.units * 2n;
        const denominator = 52n * 48n * hd.scale;
        const q = numerator / denominator;
        const expected = 2n * (numerator % denominator) >= denominator ? q + 1n : q;
        expect(BigInt(r.value.holidayPay[0]!.amount)).toBe(expected);
      }),
      { numRuns: 500 },
    );
  });
});
