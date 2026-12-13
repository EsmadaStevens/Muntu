import { describe, expect, it } from 'vitest';
import { calculatePay } from './calculatePay';
import { fixtureRequirements, fixtureRules, unverifiedFixtureRule } from './fixtures/fixtureRules';
import { ngwee } from './money';
import type { Month, PayInput, PayResult, StatutoryRule } from './types';

const feb2027: Month = { year: 2027, month: 2 };
const june2027: Month = { year: 2027, month: 6 };

const baseInput = (over: Record<string, unknown> = {}) =>
  ({ employerType: 'household', workerType: 'regular', basic: ngwee(260000), ...over }) as PayInput;

const worked = baseInput({
  otherPay: [{ name: 'transport', amount: ngwee(30000) }],
  holidaysWorked: [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }],
  otherDeductions: [{ label: 'Loan', amount: ngwee(10000) }],
  advances: [{ id: 'A1', outstanding: ngwee(50000) }],
});

function calc(input: PayInput, rules: StatutoryRule[], month: Month, recordedRuleIds?: string[]) {
  return calculatePay(input, rules, month, { requirements: fixtureRequirements, ...(recordedRuleIds ? { recordedRuleIds } : {}) });
}

function value(r: ReturnType<typeof calc>): PayResult {
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

/** A later rules list: the old rules are kept (append-only), and new ones are added. */
const surcharge: StatutoryRule = {
  id: 'fx-surcharge-ee-2027', name: 'Fixture surcharge', kind: 'contribution', party: 'employee',
  rate: '0.03', calculationBasis: 'basic', appliesTo: { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] },
  effectiveFrom: '2027-01-01', sourceUrl: 'https://example.invalid/fixture/surcharge', verified: true,
  verifiedAt: '2027-03-01', verifiedBy: 'Fixture reviewer',
};
const laterRules: StatutoryRule[] = [...fixtureRules, surcharge];

describe('frozen recalculation: a saved payslip keeps its figures', () => {
  const original = value(calc(worked, fixtureRules, feb2027));

  it('recalculating with the recorded rule ids gives the same result after the rules list gains a rule', () => {
    const frozen = value(calc(worked, laterRules, feb2027, original.ruleIdsUsed));
    expect(frozen).toEqual(original);
  });

  it('a plain recalculation on the changed list does give different figures, so the check can fail', () => {
    const plain = value(calc(worked, laterRules, feb2027));
    expect(plain.ruleIdsUsed).toContain('fx-surcharge-ee-2027');
    expect(plain.netPay).not.toBe(original.netPay);
    expect(plain.employeeStatutoryTotal).not.toBe(original.employeeStatutoryTotal);
  });

  it('also holds when old versions have been ended and new versions added after the month', () => {
    // The 2027 pension is ended on 2027-03-31 and a new version starts on 2027-04-01 at other rates.
    const later = fixtureRules.map((r) => (r.id.startsWith('fx-pension-') && r.id.endsWith('2027') ? { ...r, effectiveTo: '2027-03-31' } : r)) as StatutoryRule[];
    later.push(
      { ...fixtureRules.find((r) => r.id === 'fx-pension-ee-2027')!, id: 'fx-pension-ee-2027b', rate: '0.20', effectiveFrom: '2027-04-01', effectiveTo: undefined },
      { ...fixtureRules.find((r) => r.id === 'fx-pension-er-2027')!, id: 'fx-pension-er-2027b', rate: '0.30', effectiveFrom: '2027-04-01', effectiveTo: undefined },
    );
    expect(value(calc(worked, later, feb2027, original.ruleIdsUsed))).toEqual(original);
    expect(value(calc(worked, later, feb2027))).toEqual(original); // the old version is still in force in February
    const june = value(calc(baseInput(), later, june2027));
    expect(june.contributions.find((c) => c.name === 'Fixture pension')?.employee.ruleId).toBe('fx-pension-ee-2027b');
  });

  it('a rule added to the list is not used even though it is verified and in force', () => {
    const frozen = value(calc(worked, laterRules, feb2027, original.ruleIdsUsed));
    expect(frozen.ruleIdsUsed).not.toContain('fx-surcharge-ee-2027');
    expect(frozen.contributions.map((c) => c.name)).not.toContain('Fixture surcharge');
  });

  it('also holds for a simple month, zero pay, a short-term worker, a business and an older rule version', () => {
    const cases: [PayInput, Month][] = [
      [baseInput({ basic: ngwee(100000) }), june2027],
      [baseInput({ basic: ngwee(0) }), june2027],
      [baseInput({ basic: ngwee(100000), workerType: 'shortTerm' }), june2027],
      [baseInput({ basic: ngwee(100000), employerType: 'business' }), june2027],
      [baseInput({ basic: ngwee(100000) }), { year: 2026, month: 12 }],
    ];
    for (const [input, month] of cases) {
      const reqs = month.year === 2026 ? { requirements: [] } : { requirements: fixtureRequirements };
      const first = calculatePay(input, fixtureRules, month, reqs);
      if (!first.ok) throw new Error(JSON.stringify(first.errors));
      const again = calculatePay(input, laterRules, month, { ...reqs, recordedRuleIds: first.value.ruleIdsUsed });
      expect(again).toEqual(first);
    }
  });

  // ruleIdsUsed is every rule that decided part of the result, including a decision to charge nothing.
  // So a complete result is reproduced whole: figures, flags and rateNotVerified.
  it('reproduces the whole result for zero pay, where the employee fee decided to charge nothing', () => {
    const zero = baseInput({ basic: ngwee(0) });
    const first = value(calc(zero, fixtureRules, june2027));
    expect(first.flags.employeeFeeSkippedZeroPay).toBe(true);
    expect(first.rateNotVerified).toEqual([]);
    expect(first.ruleIdsUsed).toContain('fx-fee-ee-2027');

    const again = value(calc(zero, laterRules, june2027, first.ruleIdsUsed));
    expect(again).toEqual(first);
    expect(again.flags).toEqual(first.flags);
    expect(again.rateNotVerified).toEqual([]);
  });

  it('reproduces the whole result for every complete scenario, zero pay included', () => {
    const scenarios: [string, PayInput, Month][] = [
      ['zero pay, household regular', baseInput({ basic: ngwee(0) }), june2027],
      ['zero pay with a holiday worked', baseInput({ basic: ngwee(0), holidaysWorked: [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }] }), feb2027],
      ['zero pay, short-term worker', baseInput({ basic: ngwee(0), workerType: 'shortTerm' }), june2027],
      ['zero pay, business', baseInput({ basic: ngwee(0), employerType: 'business' }), june2027],
      ['zero pay with an advance', baseInput({ basic: ngwee(0), advances: [{ id: 'A', outstanding: ngwee(900) }] }), june2027],
      ['pay with a cap and no deductions', baseInput({ basic: ngwee(100000) }), june2027],
      ['ceiling hit', baseInput({ basic: ngwee(900000) }), june2027],
      ['full worked example', worked, feb2027],
    ];
    for (const [label, input, month] of scenarios) {
      const first = value(calc(input, fixtureRules, month));
      expect(first.rateNotVerified, label).toEqual([]);
      const again = value(calc(input, laterRules, month, first.ruleIdsUsed));
      expect(again, label).toEqual(first);
    }
  });

  it('keeps the cap out of a recalculation when the original had no cap rule', () => {
    const noCap = fixtureRules.filter((r) => r.id !== 'fx-cap-2027');
    const first = value(calc(worked, noCap, feb2027));
    expect(first.deductionCap).toBeNull();
    const again = value(calc(worked, fixtureRules, feb2027, first.ruleIdsUsed)); // the cap rule was added later
    expect(again).toEqual(first);
    expect(again.flags.deductionLimitNotVerified).toBe(true);
  });

  it('does not depend on the order of the recorded ids, or on repeats', () => {
    const shuffled = [...original.ruleIdsUsed].reverse().concat(original.ruleIdsUsed.slice(0, 2));
    expect(value(calc(worked, laterRules, feb2027, shuffled))).toEqual(original);
  });
});

describe('frozen recalculation: it never falls back to another rule', () => {
  const ids = value(calc(baseInput({ basic: ngwee(100000) }), fixtureRules, june2027)).ruleIdsUsed;

  it('a recorded id that is not in the rules list is an error that names it', () => {
    const r = calc(baseInput({ basic: ngwee(100000) }), fixtureRules.filter((x) => x.id !== 'fx-levy-ee-2027'), june2027, ids);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.map((e) => e.code)).toEqual(['recordedRuleMissing']);
      expect(r.errors[0]?.message).toContain('fx-levy-ee-2027');
      expect(r.errors[0]?.path).toMatch(/^options\.recordedRuleIds\[\d+\]$/);
    }
  });

  it('a recorded rule that is no longer in force for the month is an error', () => {
    const ended = fixtureRules.map((x) => (x.id === 'fx-levy-ee-2027' ? { ...x, effectiveTo: '2027-05-31' } : x)) as StatutoryRule[];
    const r = calc(baseInput({ basic: ngwee(100000) }), ended, june2027, ids);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toEqual(['recordedRuleNotInForce']);
  });

  it('does not use a newer version in its place, even when one exists', () => {
    const ended = fixtureRules.map((x) => (x.id === 'fx-pension-ee-2027' ? { ...x, effectiveTo: '2027-05-31' } : x)) as StatutoryRule[];
    ended.push({ ...fixtureRules.find((x) => x.id === 'fx-pension-ee-2027')!, id: 'fx-pension-ee-2027b', effectiveFrom: '2027-06-01', effectiveTo: undefined });
    const r = calc(baseInput({ basic: ngwee(100000) }), ended, june2027, ids);
    expect(r.ok).toBe(false);
  });

  it('a recorded rule from another month is an error', () => {
    const r = calc(baseInput({ basic: ngwee(100000) }), fixtureRules, { year: 2026, month: 12 }, ids);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.every((e) => e.code === 'recordedRuleNotInForce')).toBe(true);
  });

  it('a recorded rule for another worker category is an error', () => {
    const r = calc(baseInput({ basic: ngwee(100000), employerType: 'business' }), fixtureRules, june2027, ids);
    expect(r.ok).toBe(false);
  });

  it('a recorded holiday whose date is in another month is an error', () => {
    const r = calc(baseInput({ basic: ngwee(100000) }), fixtureRules, june2027, [...ids, 'fx-holiday-a-2027']);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe('recordedRuleNotInForce');
  });

  it('reports every bad recorded id, not just the first', () => {
    const r = calc(baseInput({ basic: ngwee(100000) }), fixtureRules, june2027, ['nope-1', 'nope-2', 'fx-pension-ee-2026']);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toEqual(['recordedRuleMissing', 'recordedRuleMissing', 'recordedRuleNotInForce']);
  });
});

describe('frozen recalculation: what the recorded set leaves out', () => {
  it('an empty recorded list uses no rules: every required figure is missing and net pay is null', () => {
    const r = value(calc(baseInput({ basic: ngwee(100000) }), fixtureRules, june2027, []));
    expect(r.ruleIdsUsed).toEqual([]);
    expect(r.netPay).toBeNull();
    expect(r.employerTotalCost).toBeNull();
    expect(r.rateNotVerified.every((x) => x.reason === 'missing')).toBe(true);
  });

  it('a recorded rule that is no longer verified is reported and not used', () => {
    const ids = value(calc(baseInput({ basic: ngwee(100000) }), fixtureRules, june2027)).ruleIdsUsed;
    const edited = fixtureRules.map((x) => (x.id === 'fx-levy-er-2027' ? { ...x, verified: false } : x)) as StatutoryRule[];
    const r = value(calc(baseInput({ basic: ngwee(100000) }), edited, june2027, ids));
    expect(r.rateNotVerified).toEqual([
      { kind: 'contribution', name: 'Fixture levy', party: 'employer', reason: 'unverified', ruleId: 'fx-levy-er-2027' },
    ]);
    expect(r.employerTotalCost).toBeNull();
  });

  it('an unverified rule that was never recorded is not reported', () => {
    const ids = value(calc(baseInput({ basic: ngwee(100000) }), fixtureRules, june2027)).ruleIdsUsed;
    const r = value(calc(baseInput({ basic: ngwee(100000) }), [...fixtureRules, unverifiedFixtureRule], june2027, ids));
    expect(r.rateNotVerified).toEqual([]);
  });

  it('rejects recorded ids that are not a list of non-empty ids', () => {
    const r = calculatePay(baseInput(), fixtureRules, june2027, { requirements: [], recordedRuleIds: 'x' as never });
    expect(r.ok).toBe(false);
  });
});
