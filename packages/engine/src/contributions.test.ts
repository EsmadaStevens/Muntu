import { describe, expect, it } from 'vitest';
import { calculateContributions, statutoryTotals } from './contributions';
import { fixtureRequirements, fixtureRules, unverifiedFixtureRule } from './fixtures/fixtureRules';
import { ngwee } from './money';
import { selectFromValidated } from './select';
import type { ContributionLine, FeeLine, Month, RuleRequirement, StatutoryRule, WorkerType } from './types';

const june2027: Month = { year: 2027, month: 6 };

function run(
  basic: number,
  gross: number = basic,
  opts: {
    rules?: StatutoryRule[];
    requirements?: RuleRequirement[];
    month?: Month;
    employerType?: 'household' | 'business';
    workerType?: WorkerType;
  } = {},
) {
  const selection = selectFromValidated(
    opts.rules ?? fixtureRules,
    opts.month ?? june2027,
    { employerType: opts.employerType ?? 'household', workerType: opts.workerType ?? 'regular' },
    opts.requirements ?? fixtureRequirements,
  );
  const r = calculateContributions(selection, { basic: ngwee(basic), gross: ngwee(gross) });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return { ...r.value, selection };
}

const line = (lines: ContributionLine[], name: string) => lines.find((l) => l.name === name)!;
const fee = (fees: FeeLine[], name: string) => fees.find((f) => f.name === name);

describe('worked example: K1,000.00 basic, mid-2027, household regular', () => {
  // Fixture pension: employee 5%, employer 10% of basic, ceiling K2,000.00.
  //   employee: 100000 x 0.05 = 5000 (K50.00)    employer: 100000 x 0.10 = 10000 (K100.00)
  // Fixture levy on gross: employee 1%, employer 2%.
  //   employee: 100000 x 0.01 = 1000 (K10.00)    employer: 100000 x 0.02 = 2000 (K20.00)
  // Fixed fees: employee K10.00 (1000), employer K25.00 (2500).
  const { contributions, fixedFees } = run(100000);

  it('splits the pension between employee and employer', () => {
    const p = line(contributions, 'Fixture pension');
    expect(p.employee).toEqual({ ruleId: 'fx-pension-ee-2027', base: 100000, amount: 5000 });
    expect(p.employer).toEqual({ ruleId: 'fx-pension-er-2027', base: 100000, amount: 10000 });
  });

  it('splits the levy between employee and employer', () => {
    const l = line(contributions, 'Fixture levy');
    expect(l.employee).toEqual({ ruleId: 'fx-levy-ee-2027', base: 100000, amount: 1000 });
    expect(l.employer).toEqual({ ruleId: 'fx-levy-er-2027', base: 100000, amount: 2000 });
  });

  it('applies the fixed fees to the party named in each rule', () => {
    expect(fee(fixedFees, 'Fixture employee fee')).toEqual({
      name: 'Fixture employee fee', party: 'employee', ruleId: 'fx-fee-ee-2027', amount: 1000,
    });
    expect(fee(fixedFees, 'Fixture employer fee')?.party).toBe('employer');
    expect(fee(fixedFees, 'Fixture employer fee')?.amount).toBe(2500);
  });

  it('groups lines by name, in a fixed order', () => {
    expect(contributions.map((c) => c.name)).toEqual(['Fixture levy', 'Fixture pension']);
    expect(fixedFees.map((f) => f.name)).toEqual(['Fixture employee fee', 'Fixture employer fee']);
  });
});

describe('employee and employer are never swapped', () => {
  it('the employee share uses the employee rate (5%) and the employer share the employer rate (10%)', () => {
    const p = line(run(100000).contributions, 'Fixture pension');
    expect(p.employee.amount).toBe(5000);
    expect(p.employer.amount).toBe(10000);
    expect(p.employee.amount).not.toBe(p.employer.amount);
  });

  it('follows the rules if the rates are exchanged', () => {
    const swappedRates = fixtureRules.map((r) => {
      if (r.id === 'fx-pension-ee-2027') return { ...r, rate: '0.10' };
      if (r.id === 'fx-pension-er-2027') return { ...r, rate: '0.05' };
      return r;
    }) as StatutoryRule[];
    const p = line(run(100000, 100000, { rules: swappedRates }).contributions, 'Fixture pension');
    expect(p.employee.amount).toBe(10000);
    expect(p.employer.amount).toBe(5000);
  });

  it('fees: the employee fee goes to the employee and the employer fee to the employer', () => {
    const { fixedFees } = run(100000);
    expect(fixedFees.filter((f) => f.party === 'employee').map((f) => f.amount)).toEqual([1000]);
    expect(fixedFees.filter((f) => f.party === 'employer').map((f) => f.amount)).toEqual([2500]);
  });
});

describe('ceiling', () => {
  // Basic K3,000.00 (300000). The pension ceiling is K2,000.00 (200000), so the base is 200000.
  //   employee: 200000 x 0.05 = 10000    employer: 200000 x 0.10 = 20000
  // The levy has no ceiling and is on gross: 300000 x 0.01 = 3000, 300000 x 0.02 = 6000.
  const { contributions } = run(300000);

  it('limits the base to the ceiling and reports the limited base', () => {
    const p = line(contributions, 'Fixture pension');
    expect(p.employee).toMatchObject({ base: 200000, amount: 10000 });
    expect(p.employer).toMatchObject({ base: 200000, amount: 20000 });
  });

  it('leaves a contribution with no ceiling alone', () => {
    const l = line(contributions, 'Fixture levy');
    expect(l.employee).toMatchObject({ base: 300000, amount: 3000 });
    expect(l.employer).toMatchObject({ base: 300000, amount: 6000 });
  });

  it('is exact at the ceiling: pay equal to the ceiling is not limited', () => {
    const p = line(run(200000).contributions, 'Fixture pension');
    expect(p.employee).toMatchObject({ base: 200000, amount: 10000 });
  });

  it('one ngwee above the ceiling gives the same answer as the ceiling', () => {
    const at = line(run(200000).contributions, 'Fixture pension');
    const above = line(run(200001).contributions, 'Fixture pension');
    expect(above.employee.amount).toBe(at.employee.amount);
    expect(above.employer.amount).toBe(at.employer.amount);
  });

  it('uses the older ceiling for the older version (K1,500.00 in 2026)', () => {
    const { contributions: c } = run(300000, 300000, { month: { year: 2026, month: 6 }, requirements: [] });
    // employee 4%: 150000 x 0.04 = 6000    employer 8%: 150000 x 0.08 = 12000
    const p = line(c, 'Fixture pension');
    expect(p.employee).toMatchObject({ ruleId: 'fx-pension-ee-2026', base: 150000, amount: 6000 });
    expect(p.employer).toMatchObject({ ruleId: 'fx-pension-er-2026', base: 150000, amount: 12000 });
  });
});

describe('calculation basis', () => {
  // Basic K1,000.00 plus K300.00 transport: gross 130000.
  // The pension is on basic: 100000. The levy is on gross: 130000 x 0.01 = 1300 and x 0.02 = 2600.
  const { contributions } = run(100000, 130000);

  it('a basic-basis rule ignores other pay', () => {
    expect(line(contributions, 'Fixture pension').employee).toMatchObject({ base: 100000, amount: 5000 });
  });

  it('a gross-basis rule includes other pay and holiday pay', () => {
    expect(line(contributions, 'Fixture levy').employee).toMatchObject({ base: 130000, amount: 1300 });
    expect(line(contributions, 'Fixture levy').employer).toMatchObject({ base: 130000, amount: 2600 });
  });
});

describe('zero pay', () => {
  const { contributions, fixedFees, employeeFeeSkippedZeroPay } = run(0);

  it('every contribution is zero, with the rule recorded', () => {
    for (const c of contributions) {
      expect(c.employee.amount).toBe(0);
      expect(c.employer.amount).toBe(0);
      expect(c.employee.ruleId).not.toBeNull();
    }
  });

  // R7.7: employer-party fees still apply at zero gross pay. Employee-party fees are not charged.
  it('still charges the employer fee, because the worker is still employed', () => {
    expect(fixedFees).toEqual([
      { name: 'Fixture employer fee', party: 'employer', ruleId: 'fx-fee-er-2027', amount: 2500 },
    ]);
  });

  it('does not charge the employee fee, and says it was skipped', () => {
    expect(fixedFees.some((f) => f.party === 'employee')).toBe(false);
    expect(employeeFeeSkippedZeroPay).toBe(true);
  });

  it('records the skipped employee fee rule, because it decided to charge nothing', () => {
    expect(run(0).skippedFeeRuleIds).toEqual(['fx-fee-ee-2027']);
    expect(run(1).skippedFeeRuleIds).toEqual([]);
  });

  it('one ngwee of pay brings the employee fee back, and the flag goes off', () => {
    const one = run(1);
    expect(one.fixedFees.map((f) => f.party)).toEqual(['employee', 'employer']);
    expect(one.employeeFeeSkippedZeroPay).toBe(false);
  });

  it('does not set the flag when there is no verified employee fee in force', () => {
    const noEmployeeFee = run(0, 0, { rules: fixtureRules.filter((r) => r.id !== 'fx-fee-ee-2027'), requirements: [] });
    expect(noEmployeeFee.employeeFeeSkippedZeroPay).toBe(false);
    const unverified = run(0, 0, {
      rules: fixtureRules.map((r) => (r.id === 'fx-fee-ee-2027' ? { ...r, verified: false } : r)) as StatutoryRule[],
      requirements: [],
    });
    expect(unverified.employeeFeeSkippedZeroPay).toBe(false);
  });

  it('a zero-pay month with no employer fee in force has no fees at all', () => {
    const v = run(0, 0, { rules: fixtureRules.filter((r) => r.id !== 'fx-fee-er-2027'), requirements: [] });
    expect(v.fixedFees).toEqual([]);
  });
});

describe('rounding to the ngwee (half up, once)', () => {
  // Fixture pension, employee 5%, employer 10%.
  it.each([
    [10, 1, 1], // 0.5 rounds up to 1;           1.0 is 1
    [30, 2, 3], // 1.5 rounds up to 2;           3.0 is 3
    [50, 3, 5], // 2.5 rounds up to 3;           5.0 is 5
    [7, 0, 1], //  0.35 rounds down to 0;       0.7 rounds up to 1
    [9, 0, 1], //  0.45 rounds down to 0;       0.9 rounds up to 1
    [11, 1, 1], // 0.55 rounds up to 1;         1.1 rounds down to 1
  ])('basic %i ngwee gives employee %i and employer %i', (basic, employee, employer) => {
    const p = line(run(basic, basic, { requirements: [] }).contributions, 'Fixture pension');
    expect(p.employee.amount).toBe(employee);
    expect(p.employer.amount).toBe(employer);
  });
});

describe('a share that cannot be calculated is null, never a guess', () => {
  it('one party unverified gives null for that party only', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-pension-er-2027' ? { ...r, verified: false } : r)) as StatutoryRule[];
    const { contributions, selection } = run(100000, 100000, { rules });
    const p = line(contributions, 'Fixture pension');
    expect(p.employee.amount).toBe(5000);
    expect(p.employer).toEqual({ ruleId: null, base: null, amount: null });
    expect(selection.rateNotVerified.map((r) => r.ruleId)).toEqual(['fx-pension-er-2027']);
  });

  it('a required rule that is missing gives null for that party', () => {
    const rules = fixtureRules.filter((r) => r.id !== 'fx-levy-ee-2027');
    const { contributions } = run(100000, 100000, { rules });
    const l = line(contributions, 'Fixture levy');
    expect(l.employee.amount).toBeNull();
    expect(l.employer.amount).toBe(2000);
  });

  it('a contribution with every rule missing still appears, with null shares', () => {
    const rules = fixtureRules.filter((r) => r.name !== 'Fixture levy');
    const l = line(run(100000, 100000, { rules }).contributions, 'Fixture levy');
    expect(l.employee.amount).toBeNull();
    expect(l.employer.amount).toBeNull();
  });

  it('a party with no rule at all and none required has nothing to pay: amount 0, no rule', () => {
    const rules = fixtureRules.filter((r) => r.id !== 'fx-pension-er-2027');
    const requirements = fixtureRequirements.filter((r) => !(r.name === 'Fixture pension' && r.party === 'employer'));
    const p = line(run(100000, 100000, { rules, requirements }).contributions, 'Fixture pension');
    expect(p.employer).toEqual({ ruleId: null, base: null, amount: 0 });
  });

  it('an unverified rule is never used for a figure', () => {
    const { contributions } = run(100000, 100000, { rules: [...fixtureRules, unverifiedFixtureRule] });
    expect(contributions.some((c) => c.name === 'Fixture unverified levy' && c.employee.amount !== null)).toBe(false);
  });

  it('a fixed fee that is unverified produces no line', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-fee-ee-2027' ? { ...r, verified: false } : r)) as StatutoryRule[];
    const { fixedFees } = run(100000, 100000, { rules });
    expect(fee(fixedFees, 'Fixture employee fee')).toBeUndefined();
    expect(fee(fixedFees, 'Fixture employer fee')).toBeDefined();
  });
});

describe('fixed fees do not depend on pay', () => {
  it('are the same at K1.00 and K50,000.00', () => {
    expect(run(100).fixedFees.map((f) => f.amount)).toEqual([1000, 2500]);
    expect(run(5_000_000).fixedFees.map((f) => f.amount)).toEqual([1000, 2500]);
  });
});

describe('other categories', () => {
  it('a business regular worker gets the business levy on basic, and no PAYE is applied', () => {
    // 100000 x 0.02 = 2000 (employee), 100000 x 0.03 = 3000 (employer)
    const { contributions, fixedFees } = run(100000, 100000, { employerType: 'business' });
    expect(contributions.map((c) => c.name)).toEqual(['Fixture business levy']);
    expect(contributions[0]?.employee.amount).toBe(2000);
    expect(contributions[0]?.employer.amount).toBe(3000);
    expect(fixedFees).toEqual([]);
  });

  it('a household short-term worker also pays the short-term employer fee', () => {
    const { fixedFees } = run(100000, 100000, { workerType: 'shortTerm' });
    expect(fee(fixedFees, 'Fixture short-term fee')).toMatchObject({ party: 'employer', amount: 500 });
  });
});

describe('statutoryTotals', () => {
  it('adds the shares and fees for each party', () => {
    const { contributions, fixedFees, selection } = run(100000);
    // employee: 5000 + 1000 + 1000 (fee) = 7000      employer: 10000 + 2000 + 2500 (fee) = 14500
    const t = statutoryTotals(contributions, fixedFees, selection.rateNotVerified);
    expect(t).toEqual({ ok: true, value: { employee: 7000, employer: 14500 } });
  });

  it('is null for a party when any of its figures is unknown, and the other party is unaffected', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-levy-ee-2027' ? { ...r, verified: false } : r)) as StatutoryRule[];
    const { contributions, fixedFees, selection } = run(100000, 100000, { rules });
    const t = statutoryTotals(contributions, fixedFees, selection.rateNotVerified);
    expect(t).toEqual({ ok: true, value: { employee: null, employer: 14500 } });
  });

  it('is null for the employee when an employee fee is unverified', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-fee-ee-2027' ? { ...r, verified: false } : r)) as StatutoryRule[];
    const { contributions, fixedFees, selection } = run(100000, 100000, { rules });
    const t = statutoryTotals(contributions, fixedFees, selection.rateNotVerified);
    expect(t).toEqual({ ok: true, value: { employee: null, employer: 14500 } });
  });

  it('is zero when nothing applies', () => {
    expect(statutoryTotals([], [], [])).toEqual({ ok: true, value: { employee: 0, employer: 0 } });
  });

  it('at zero gross pay, an unknown employee fee does not make the employee total null (R7.7)', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-fee-ee-2027' ? { ...r, verified: false } : r)) as StatutoryRule[];
    const { contributions, fixedFees, selection } = run(0, 0, { rules });
    expect(statutoryTotals(contributions, fixedFees, selection.rateNotVerified, { grossIsZero: true })).toEqual({
      ok: true,
      value: { employee: 0, employer: 2500 },
    });
    // Without the zero-pay option the same figures are unknown.
    expect(statutoryTotals(contributions, fixedFees, selection.rateNotVerified).ok).toBe(true);
    const normal = statutoryTotals(contributions, fixedFees, selection.rateNotVerified);
    expect(normal.ok && normal.value.employee).toBeNull();
  });

  it('at zero gross pay, an unknown employee contribution still makes the employee total null', () => {
    const rules = fixtureRules.filter((r) => r.id !== 'fx-levy-ee-2027');
    const { contributions, fixedFees, selection } = run(0, 0, { rules });
    const t = statutoryTotals(contributions, fixedFees, selection.rateNotVerified, { grossIsZero: true });
    expect(t.ok && t.value.employee).toBeNull();
  });

  it('at zero gross pay, an unknown employer fee still makes the employer total null', () => {
    const rules = fixtureRules.filter((r) => r.id !== 'fx-fee-er-2027');
    const { contributions, fixedFees, selection } = run(0, 0, { rules });
    const t = statutoryTotals(contributions, fixedFees, selection.rateNotVerified, { grossIsZero: true });
    expect(t.ok && t.value.employer).toBeNull();
  });
});

describe('results are plain data', () => {
  it('survive a JSON round trip, with and without unknown shares', () => {
    const full = run(100000).contributions;
    expect(JSON.parse(JSON.stringify(full))).toEqual(full);
    const partial = run(100000, 100000, { rules: fixtureRules.filter((r) => r.name !== 'Fixture levy') }).contributions;
    expect(JSON.parse(JSON.stringify(partial))).toEqual(partial);
  });

  it('share no objects, so changing one result cannot change another', () => {
    const rules = fixtureRules.filter((r) => r.party !== 'employer' || r.kind !== 'contribution');
    const requirements = fixtureRequirements.filter((r) => r.kind !== 'contribution' || r.party !== 'employer');
    const { contributions } = run(100000, 100000, { rules, requirements });
    const [a, b] = contributions;
    expect(a!.employer).toEqual({ ruleId: null, base: null, amount: 0 });
    expect(a!.employer).not.toBe(b!.employer);
  });
});
