import { describe, expect, it } from 'vitest';
import { MAX_ARREARS_MONTHS, estimateArrears } from './arrears';
import { fixtureRules } from './fixtures/fixtureRules';
import { ngwee } from './money';
import { ARREARS_NOTICE, type ArrearsResult, type Month, type PayChange, type RuleRequirement, type Scope, type StatutoryRule } from './types';

const household: Scope = { employerType: 'household', workerType: 'regular' };
const m = (year: number, month: number): Month => ({ year, month });
const change = (from: Month, basic: number, otherPay?: { name: string; amount: number }[]): PayChange =>
  ({ from, basic: ngwee(basic), ...(otherPay ? { otherPay: otherPay.map((p) => ({ name: p.name, amount: ngwee(p.amount) })) } : {}) });

// Only the pension is required, so the months before the levy rules exist are complete.
const pensionOnly: RuleRequirement[] = (['employee', 'employer'] as const).map((party) => ({
  kind: 'contribution' as const,
  name: 'Fixture pension',
  party,
  appliesTo: { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] },
}));

function estimate(
  history: PayChange[],
  from: Month,
  to: Month,
  opts: { rules?: StatutoryRule[]; requirements?: RuleRequirement[]; scope?: Scope } = {},
): ArrearsResult {
  const r = estimateArrears(history, opts.rules ?? fixtureRules, from, to, opts.scope ?? household, { requirements: opts.requirements ?? pensionOnly });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const errorsOf = (r: ReturnType<typeof estimateArrears>) => (r.ok ? [] : r.errors);

describe('worked example: "K1,000.00 from March 2026", March 2026 to February 2027', () => {
  // Pension 2026 (to Dec 2026): employee 4%, employer 8% of basic 100000 = 4000 and 8000 a month. 10 months.
  //   employee 40000, employer 80000.
  // 2027 (Jan, Feb): pension 5% / 10% = 5000 / 10000, plus the levy on gross 1% / 2% = 1000 / 2000.
  //   per month employee 6000, employer 12000. Two months: employee 12000, employer 24000.
  // Totals: employee 52000, employer 104000, combined 156000.
  const r = estimate([change(m(2026, 3), 100000)], m(2026, 3), m(2027, 2));

  it('has one entry for each month, with the pay used', () => {
    expect(r.months).toHaveLength(12);
    expect(r.months[0]).toMatchObject({ month: m(2026, 3), basic: 100000, gross: 100000 });
    expect(r.months[11]).toMatchObject({ month: m(2027, 2), basic: 100000, gross: 100000 });
  });

  it('works out each month from the rules in force then', () => {
    expect(r.months[0]).toMatchObject({ employeeShare: 4000, employerShare: 8000, ruleIdsUsed: ['fx-pension-ee-2026', 'fx-pension-er-2026'] });
    expect(r.months[9]).toMatchObject({ month: m(2026, 12), employeeShare: 4000, employerShare: 8000 });
    expect(r.months[10]).toMatchObject({
      month: m(2027, 1),
      employeeShare: 6000,
      employerShare: 12000,
      ruleIdsUsed: ['fx-levy-ee-2027', 'fx-levy-er-2027', 'fx-pension-ee-2027', 'fx-pension-er-2027'],
    });
  });

  it('adds the employee and employer totals separately, and a combined total', () => {
    expect(r.estimatedExposure).toEqual({ employee: 52000, employer: 104000, combined: 156000, incomplete: false });
  });

  it('is named an estimated exposure and says NAPSA makes the final assessment', () => {
    expect(r.notice).toBe('NAPSA makes the final assessment.');
    expect(r.notice).toBe(ARREARS_NOTICE);
    expect(Object.keys(r).sort()).toEqual(['estimatedExposure', 'months', 'notice', 'penaltiesCalculated']);
  });

  it('never calculates a penalty', () => {
    expect(r.penaltiesCalculated).toBe(false);
    expect(JSON.stringify(r).toLowerCase()).not.toMatch(/penalt.*[1-9]/);
  });

  it('has no complete month with a rateNotVerified entry', () => {
    expect(r.months.every((x) => x.rateNotVerified.length === 0)).toBe(true);
  });
});

describe('pay changes during the history', () => {
  // "K1,000 from March 2026, K1,500 from January 2027". Jan and Feb 2027 use 150000.
  //   pension 5% / 10% of 150000 = 7500 / 15000. levy 1% / 2% of 150000 = 1500 / 3000. Per month 9000 / 18000.
  //   2026: 10 x (4000, 8000) = 40000 / 80000.  2027: 18000 / 36000.  Totals 58000 / 116000.
  const r = estimate([change(m(2026, 3), 100000), change(m(2027, 1), 150000)], m(2026, 3), m(2027, 2));

  it('uses the latest change on or before each month', () => {
    expect(r.months[9]).toMatchObject({ month: m(2026, 12), basic: 100000 });
    expect(r.months[10]).toMatchObject({ month: m(2027, 1), basic: 150000, employeeShare: 9000, employerShare: 18000 });
  });

  it('totals the months', () => {
    expect(r.estimatedExposure).toEqual({ employee: 58000, employer: 116000, combined: 174000, incomplete: false });
  });

  it('does not depend on the order of the history', () => {
    const swapped = estimate([change(m(2027, 1), 150000), change(m(2026, 3), 100000)], m(2026, 3), m(2027, 2));
    expect(swapped).toEqual(r);
  });

  it('a change that starts before the range still applies to it', () => {
    const later = estimate([change(m(2020, 1), 100000)], m(2026, 12), m(2026, 12));
    expect(later.months[0]).toMatchObject({ basic: 100000, employeeShare: 4000 });
  });

  it('other pay raises gross but not a basic-basis contribution: K1,000 + K300 transport', () => {
    // pension on basic 100000: 5000 / 10000. levy on gross 130000: 1300 / 2600.
    const o = estimate([change(m(2027, 1), 100000, [{ name: 'transport', amount: 30000 }])], m(2027, 1), m(2027, 1));
    expect(o.months[0]).toMatchObject({ basic: 100000, gross: 130000, employeeShare: 6300, employerShare: 12600 });
  });
});

describe('ceiling', () => {
  it('limits the 2026 pension base to K1,500.00: 150000 x 4% = 6000 and x 8% = 12000', () => {
    const r = estimate([change(m(2026, 3), 200000)], m(2026, 3), m(2026, 3));
    expect(r.months[0]).toMatchObject({ employeeShare: 6000, employerShare: 12000 });
  });
});

describe('a rule that ends during the history', () => {
  it('uses the new version after the old one ends', () => {
    const r = estimate([change(m(2026, 11), 100000)], m(2026, 11), m(2027, 1));
    expect(r.months.map((x) => x.employeeShare)).toEqual([4000, 4000, 6000]);
  });

  it('with no version after it ends, the later months are unknown and the totals are incomplete', () => {
    const noPension2027 = fixtureRules.filter((x) => x.id !== 'fx-pension-ee-2027' && x.id !== 'fx-pension-er-2027');
    const r = estimate([change(m(2026, 11), 100000)], m(2026, 11), m(2027, 2), { rules: noPension2027 });
    expect(r.months.map((x) => x.employeeShare)).toEqual([4000, 4000, null, null]);
    expect(r.months.map((x) => x.employerShare)).toEqual([8000, 8000, null, null]);
    expect(r.months[2]?.rateNotVerified).toEqual([
      { kind: 'contribution', name: 'Fixture pension', party: 'employee', reason: 'missing', ruleId: null },
      { kind: 'contribution', name: 'Fixture pension', party: 'employer', reason: 'missing', ruleId: null },
    ]);
    expect(r.estimatedExposure).toEqual({ employee: 8000, employer: 16000, combined: 24000, incomplete: true });
  });
});

describe('a month with no verified rule is never guessed', () => {
  it('before any rule exists, every month is null and the totals are zero and incomplete', () => {
    const r = estimate([change(m(2023, 3), 100000)], m(2023, 3), m(2023, 5));
    expect(r.months.map((x) => x.employeeShare)).toEqual([null, null, null]);
    expect(r.estimatedExposure).toEqual({ employee: 0, employer: 0, combined: 0, incomplete: true });
    expect(r.months.every((x) => x.ruleIdsUsed.length === 0)).toBe(true);
  });

  it('an unverified party gives null for that party only, and names the rule', () => {
    const rules = fixtureRules.map((x) => (x.id === 'fx-pension-er-2027' ? { ...x, verified: false } : x)) as StatutoryRule[];
    const r = estimate([change(m(2027, 1), 100000)], m(2027, 1), m(2027, 2), { rules });
    expect(r.months[0]?.employeeShare).toBe(6000);
    expect(r.months[0]?.employerShare).toBeNull();
    expect(r.months[0]?.rateNotVerified).toEqual([
      { kind: 'contribution', name: 'Fixture pension', party: 'employer', reason: 'unverified', ruleId: 'fx-pension-er-2027' },
    ]);
    expect(r.estimatedExposure).toEqual({ employee: 12000, employer: 0, combined: 12000, incomplete: true });
  });

  it('months with a figure still count when other months do not', () => {
    const r = estimate([change(m(2025, 11), 100000)], m(2025, 11), m(2026, 2));
    // Nov and Dec 2025 have no rule. Jan and Feb 2026 use the 2026 pension: 4000 / 8000.
    expect(r.months.map((x) => x.employeeShare)).toEqual([null, null, 4000, 4000]);
    expect(r.estimatedExposure).toEqual({ employee: 8000, employer: 16000, combined: 24000, incomplete: true });
  });
});

describe('what an arrears estimate leaves out', () => {
  it('has no fixed fees, holiday pay, advances, deductions or net pay', () => {
    const text = JSON.stringify(estimate([change(m(2027, 1), 100000)], m(2027, 1), m(2027, 1)));
    for (const word of ['fixedFees', 'holidayPay', 'advance', 'otherDeductions', 'netPay', 'employerTotalCost']) {
      expect(text).not.toContain(word);
    }
  });

  it('lists only contribution problems in each month', () => {
    const r = estimate([change(m(2027, 1), 100000)], m(2027, 1), m(2027, 1), { rules: [...fixtureRules, { ...fixtureRules.find((x) => x.id === 'fx-minwage-2027')!, id: 'fx-mw-unverified', name: 'Other minimum', verified: false, effectiveFrom: '2027-01-01' }] });
    expect(r.months[0]?.rateNotVerified).toEqual([]);
  });
});

describe('range and history errors', () => {
  const hist = [change(m(2026, 3), 100000)];
  const run = (from: Month, to: Month, history = hist) => estimateArrears(history, fixtureRules, from, to, household, { requirements: pensionOnly });

  it('rejects a start month before the first pay entry, and says so', () => {
    const e = errorsOf(run(m(2026, 2), m(2026, 6)));
    expect(e.map((x) => x.code)).toEqual(['rangeInvalid']);
    expect(e[0]?.message).toContain('2026-02');
    expect(e[0]?.message).toContain('2026-03');
  });

  it('rejects an end month before the start month', () => {
    expect(errorsOf(run(m(2026, 6), m(2026, 5))).map((x) => x.code)).toEqual(['rangeInvalid']);
  });

  it('accepts one month, with from equal to to', () => {
    expect(estimate(hist, m(2026, 6), m(2026, 6)).months).toHaveLength(1);
  });

  it('accepts 600 months and rejects 601', () => {
    const long = [change(m(1990, 1), 100000)];
    const exact = estimateArrears(long, fixtureRules, m(1990, 1), m(2039, 12), household, { requirements: [] });
    expect(exact.ok).toBe(true);
    if (exact.ok) expect(exact.value.months).toHaveLength(MAX_ARREARS_MONTHS);
    expect(errorsOf(estimateArrears(long, fixtureRules, m(1990, 1), m(2040, 1), household, { requirements: [] })).map((x) => x.code)).toEqual(['rangeTooLong']);
  });

  it('rejects a duplicate starting month and an empty history', () => {
    expect(errorsOf(run(m(2026, 3), m(2026, 4), [change(m(2026, 3), 1), change(m(2026, 3), 2)])).map((x) => x.code)).toEqual(['historyInvalid']);
    expect(errorsOf(run(m(2026, 3), m(2026, 4), [])).map((x) => x.code)).toEqual(['historyInvalid']);
  });

  it('rejects negative pay, bad months, a bad category and bad rules together', () => {
    const r = estimateArrears(
      [{ from: m(2026, 3), basic: -5 as never }],
      [{ ...fixtureRules[0]!, rate: '9' }] as StatutoryRule[],
      m(2026, 13),
      m(2026, 5),
      { employerType: 'x', workerType: 'regular' } as never,
      { requirements: [] },
    );
    expect(errorsOf(r).map((x) => x.code).sort()).toEqual(['invalidChoice', 'invalidMonth', 'negativeMoney', 'rateOutOfRange']);
    expect('value' in r).toBe(false);
  });

  it('rejects recorded rule ids, which do not apply to arrears', () => {
    const r = estimateArrears(hist, fixtureRules, m(2026, 3), m(2026, 4), household, { requirements: [], recordedRuleIds: ['x'] } as never);
    expect(errorsOf(r).map((x) => x.path)).toContain('options.recordedRuleIds');
  });
});

describe('purity', () => {
  it('does not change its inputs, repeats exactly, and returns plain JSON', () => {
    const history = [change(m(2026, 3), 100000), change(m(2027, 1), 150000)];
    const before = JSON.stringify([history, fixtureRules]);
    const a = estimate(history, m(2026, 3), m(2027, 2));
    const b = estimate(history, m(2026, 3), m(2027, 2));
    expect(JSON.stringify([history, fixtureRules])).toBe(before);
    expect(a).toEqual(b);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });

  it('agrees with calculatePay for the same month (they share the same code)', async () => {
    const { calculatePay } = await import('./calculatePay');
    const pay = calculatePay(
      { employerType: 'household', workerType: 'regular', basic: ngwee(100000) },
      fixtureRules,
      m(2027, 1),
      { requirements: pensionOnly },
    );
    const arrears = estimate([change(m(2027, 1), 100000)], m(2027, 1), m(2027, 1));
    if (!pay.ok) throw new Error('unexpected');
    expect(arrears.months[0]?.contributions).toEqual(pay.value.contributions);
  });
});
