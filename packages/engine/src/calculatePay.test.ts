import { describe, expect, it } from 'vitest';
import { calculatePay } from './calculatePay';
import { fixtureRequirements, fixtureRules, unverifiedFixtureRule } from './fixtures/fixtureRules';
import { ngwee } from './money';
import type { Month, PayInput, PayResult, RuleRequirement, StatutoryRule } from './types';

const feb2027: Month = { year: 2027, month: 2 };
const june2027: Month = { year: 2027, month: 6 };

function makeInput(over: Record<string, unknown> = {}): PayInput {
  return { employerType: 'household', workerType: 'regular', basic: ngwee(100000), ...over } as PayInput;
}

function pay(
  over: Record<string, unknown> = {},
  opts: { rules?: StatutoryRule[]; month?: Month; requirements?: RuleRequirement[] } = {},
): PayResult {
  const r = calculatePay(makeInput(over), opts.rules ?? fixtureRules, opts.month ?? june2027, {
    requirements: opts.requirements ?? fixtureRequirements,
  });
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.code} ${e.path}: ${e.message}`).join('\n'));
  return r.value;
}

const without = (...ids: string[]) => fixtureRules.filter((r) => !ids.includes(r.id));
const unverify = (id: string) => fixtureRules.map((r) => (r.id === id ? { ...r, verified: false } : r)) as StatutoryRule[];

// The worked example. February 2027, household regular worker.
//   basic K2,600.00 = 260000, transport K300.00 = 30000, one holiday worked (Fixture holiday A, 8 hours).
//   Holiday pay = 260000 x 12 x 8 x 2 / (52 x 48) = 20000.            Gross = 260000 + 30000 + 20000 = 310000.
//   Pension on basic, ceiling 200000: base 200000.  Employee 5% = 10000.  Employer 10% = 20000.
//   Levy on gross 310000.                           Employee 1% = 3100.   Employer 2% = 6200.
//   Fixed fees:                                     Employee 1000.        Employer 2500.
//   Employee statutory = 10000 + 3100 + 1000 = 14100.   Employer statutory = 20000 + 6200 + 2500 = 28700.
//   Net after statutory = 310000 - 14100 = 295900.
//   Cap = 40% of gross = 124000.  Loan 10000 deducted.  Advance A1 50000 deducted (cap left 114000).
//   Net pay = 295900 - 10000 - 50000 = 235900.        Employer total cost = 310000 + 28700 = 338700.
const worked = {
  basic: ngwee(260000),
  otherPay: [{ name: 'transport', amount: ngwee(30000) }],
  holidaysWorked: [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }],
  otherDeductions: [{ label: 'Loan', amount: ngwee(10000) }],
  advances: [{ id: 'A1', outstanding: ngwee(50000) }],
};

describe('worked example', () => {
  const r = pay(worked, { month: feb2027 });

  it('calculates every line', () => {
    expect(r).toEqual({
      month: { year: 2027, month: 2 },
      employerType: 'household',
      workerType: 'regular',
      basic: 260000,
      otherPay: [{ name: 'transport', amount: 30000 }],
      holidayPay: [{ ruleId: 'fx-holiday-a-2027', name: 'Fixture holiday A', date: '2027-02-10', hoursWorked: '8', amount: 20000 }],
      gross: 310000,
      contributions: [
        {
          name: 'Fixture levy',
          employee: { ruleId: 'fx-levy-ee-2027', base: 310000, amount: 3100 },
          employer: { ruleId: 'fx-levy-er-2027', base: 310000, amount: 6200 },
        },
        {
          name: 'Fixture pension',
          employee: { ruleId: 'fx-pension-ee-2027', base: 200000, amount: 10000 },
          employer: { ruleId: 'fx-pension-er-2027', base: 200000, amount: 20000 },
        },
      ],
      fixedFees: [
        { name: 'Fixture employee fee', party: 'employee', ruleId: 'fx-fee-ee-2027', amount: 1000 },
        { name: 'Fixture employer fee', party: 'employer', ruleId: 'fx-fee-er-2027', amount: 2500 },
      ],
      otherDeductions: [{ label: 'Loan', requested: 10000, deducted: 10000, excess: 0 }],
      advances: [{ id: 'A1', outstanding: 50000, deducted: 50000, carriedForward: 0 }],
      deductionCap: { ruleId: 'fx-cap-2027', amount: 124000 },
      flags: { deductionCapExceeded: false, netPayFloorReached: false, deductionLimitNotVerified: false, employeeFeeSkippedZeroPay: false },
      employeeStatutoryTotal: 14100,
      netPay: 235900,
      employerShareTotal: 28700,
      employerTotalCost: 338700,
      rateNotVerified: [],
      ruleIdsUsed: [
        'fx-cap-2027',
        'fx-fee-ee-2027',
        'fx-fee-er-2027',
        'fx-holiday-a-2027',
        'fx-holidaypay-2027',
        'fx-levy-ee-2027',
        'fx-levy-er-2027',
        'fx-pension-ee-2027',
        'fx-pension-er-2027',
      ],
    });
  });

  it('net pay plus everything taken from the employee equals gross pay', () => {
    expect(r.netPay! + r.employeeStatutoryTotal! + 10000 + 50000).toBe(r.gross);
  });

  it('employer total cost is gross plus the employer shares and fees', () => {
    expect(r.employerTotalCost).toBe(r.gross + r.employerShareTotal!);
  });
});

describe('a simple month', () => {
  // Basic K1,000.00 = 100000, mid-2027, nothing else.
  //   Pension 5% / 10% = 5000 / 10000.  Levy 1% / 2% = 1000 / 2000.  Fees 1000 / 2500.
  //   Employee: 5000 + 1000 + 1000 = 7000.  Employer: 10000 + 2000 + 2500 = 14500.
  //   Net = 100000 - 7000 = 93000.  Employer cost = 100000 + 14500 = 114500.
  const r = pay();

  it('has the figures worked out by hand', () => {
    expect(r.gross).toBe(100000);
    expect(r.employeeStatutoryTotal).toBe(7000);
    expect(r.netPay).toBe(93000);
    expect(r.employerShareTotal).toBe(14500);
    expect(r.employerTotalCost).toBe(114500);
    expect(r.rateNotVerified).toEqual([]);
  });

  it('shows the cap rule with no deductions asked for', () => {
    expect(r.deductionCap).toEqual({ ruleId: 'fx-cap-2027', amount: 40000 });
    expect(r.otherDeductions).toEqual([]);
    expect(r.advances).toEqual([]);
  });
});

describe('zero pay', () => {
  const r = pay({ basic: ngwee(0) });

  // R7.7. The employer fee (K25.00 = 2500) still applies because the worker is employed. It does not
  // depend on pay and does not touch net pay. The employee fee (1000) is not charged.
  it('returns zero for every figure that depends on pay', () => {
    expect(r.gross).toBe(0);
    expect(r.netPay).toBe(0);
    expect(r.employeeStatutoryTotal).toBe(0);
    for (const c of r.contributions) {
      expect(c.employee.amount).toBe(0);
      expect(c.employer.amount).toBe(0);
    }
  });

  it('still charges the employer fee: employer cost is the fee alone', () => {
    expect(r.fixedFees).toEqual([{ name: 'Fixture employer fee', party: 'employer', ruleId: 'fx-fee-er-2027', amount: 2500 }]);
    expect(r.employerShareTotal).toBe(2500);
    expect(r.employerTotalCost).toBe(2500);
  });

  it('does not charge the employee fee, and flags it as skipped', () => {
    expect(r.fixedFees.some((f) => f.party === 'employee')).toBe(false);
    expect(r.flags.employeeFeeSkippedZeroPay).toBe(true);
    // The employee fee rule decided to charge nothing this month, so it counts as used.
    expect(r.ruleIdsUsed).toContain('fx-fee-ee-2027');
    expect(r.ruleIdsUsed).toContain('fx-fee-er-2027');
  });

  it('the flag is off in a month with pay', () => {
    expect(pay({ basic: ngwee(10000) }).flags.employeeFeeSkippedZeroPay).toBe(false);
  });

  it('an employee fee that is missing or unverified is still reported but does not make net pay null at zero pay', () => {
    for (const rules of [without('fx-fee-ee-2027'), unverify('fx-fee-ee-2027')]) {
      const z = pay({ basic: ngwee(0) }, { rules });
      expect(z.netPay).toBe(0);
      expect(z.employeeStatutoryTotal).toBe(0);
      expect(z.rateNotVerified.map((x) => x.name)).toEqual(['Fixture employee fee']);
      expect(z.flags.employeeFeeSkippedZeroPay).toBe(false); // nothing verified was skipped
    }
  });

  it('but an employee fee that is unverified still makes net pay null once there is pay', () => {
    expect(pay({ basic: ngwee(100000) }, { rules: unverify('fx-fee-ee-2027') }).netPay).toBeNull();
  });

  it('a missing employer fee at zero pay still makes employer cost null', () => {
    expect(pay({ basic: ngwee(0) }, { rules: without('fx-fee-er-2027') }).employerTotalCost).toBeNull();
  });

  it('a missing employee contribution at zero pay still makes net pay null', () => {
    expect(pay({ basic: ngwee(0) }, { rules: without('fx-levy-ee-2027') }).netPay).toBeNull();
  });

  it('net pay never depends on the employer fee: it is zero with or without it', () => {
    expect(pay({ basic: ngwee(0) }, { rules: without('fx-fee-er-2027'), requirements: [] }).netPay).toBe(0);
  });

  it('carries advances forward in full', () => {
    const withAdvance = pay({ basic: ngwee(0), advances: [{ id: 'A', outstanding: ngwee(500) }] });
    expect(withAdvance.advances).toEqual([{ id: 'A', outstanding: 500, deducted: 0, carriedForward: 500 }]);
    expect(withAdvance.netPay).toBe(0);
  });
});

describe('rules that change during the history', () => {
  // December 2026 uses the 2026 pension (4% / 8%). January 2027 uses the 2027 pension (5% / 10%).
  it('picks the right version for each month', () => {
    const dec = pay({}, { month: { year: 2026, month: 12 }, requirements: [] });
    const jan = pay({}, { month: { year: 2027, month: 1 }, requirements: [] });
    const pension = (r: PayResult) => r.contributions.find((c) => c.name === 'Fixture pension')!;
    expect(pension(dec).employee).toEqual({ ruleId: 'fx-pension-ee-2026', base: 100000, amount: 4000 });
    expect(pension(dec).employer.amount).toBe(8000);
    expect(pension(jan).employee).toEqual({ ruleId: 'fx-pension-ee-2027', base: 100000, amount: 5000 });
    expect(pension(jan).employer.amount).toBe(10000);
  });
});

describe('a missing or unverified rule gives null, never a guess', () => {
  it('a required employee contribution is missing: net pay is null, the employer side is unaffected', () => {
    const r = pay({}, { rules: without('fx-levy-ee-2027') });
    expect(r.contributions.find((c) => c.name === 'Fixture levy')!.employee.amount).toBeNull();
    expect(r.employeeStatutoryTotal).toBeNull();
    expect(r.netPay).toBeNull();
    expect(r.employerTotalCost).toBe(114500);
    expect(r.rateNotVerified).toEqual([
      { kind: 'contribution', name: 'Fixture levy', party: 'employee', reason: 'missing', ruleId: null },
    ]);
  });

  it('a required employer contribution is unverified: employer cost is null, net pay is unaffected', () => {
    const r = pay({}, { rules: unverify('fx-pension-er-2027') });
    expect(r.employerShareTotal).toBeNull();
    expect(r.employerTotalCost).toBeNull();
    expect(r.netPay).toBe(93000);
    expect(r.rateNotVerified).toEqual([
      { kind: 'contribution', name: 'Fixture pension', party: 'employer', reason: 'unverified', ruleId: 'fx-pension-er-2027' },
    ]);
    expect(r.ruleIdsUsed).not.toContain('fx-pension-er-2027');
  });

  it('a fixed fee that is missing makes that party\'s total null', () => {
    const r = pay({}, { rules: without('fx-fee-er-2027') });
    expect(r.employerTotalCost).toBeNull();
    expect(r.netPay).toBe(93000);
    expect(r.rateNotVerified.map((x) => x.name)).toEqual(['Fixture employer fee']);
  });

  it('with net pay unknown, nothing is deducted and advances carry forward in full', () => {
    const r = pay(
      { otherDeductions: [{ label: 'Loan', amount: ngwee(5000) }], advances: [{ id: 'A', outstanding: ngwee(7000) }] },
      { rules: without('fx-levy-ee-2027') },
    );
    expect(r.netPay).toBeNull();
    expect(r.otherDeductions).toEqual([{ label: 'Loan', requested: 5000, deducted: 0, excess: 5000 }]);
    expect(r.advances).toEqual([{ id: 'A', outstanding: 7000, deducted: 0, carriedForward: 7000 }]);
  });

  it('an unverified rule that is not required is still reported, and never used', () => {
    const r = pay({}, { rules: [...fixtureRules, unverifiedFixtureRule] });
    expect(r.rateNotVerified.map((x) => x.ruleId)).toEqual(['fx-unverified-ee-2027']);
    expect(r.ruleIdsUsed).not.toContain('fx-unverified-ee-2027');
    expect(r.employeeStatutoryTotal).toBeNull();
    expect(r.netPay).toBeNull();
  });

  it('a month before any rule exists has every required figure null', () => {
    const r = pay({}, { month: { year: 2020, month: 1 } });
    expect(r.netPay).toBeNull();
    expect(r.employerTotalCost).toBeNull();
    // Six rules are required for a household regular worker: pension and levy for each party, and one fee for each party.
    expect(r.rateNotVerified.map((x) => `${x.name}/${x.party}`).sort()).toEqual([
      'Fixture employee fee/employee',
      'Fixture employer fee/employer',
      'Fixture levy/employee',
      'Fixture levy/employer',
      'Fixture pension/employee',
      'Fixture pension/employer',
    ]);
    expect(r.rateNotVerified.every((x) => x.reason === 'missing')).toBe(true);
    expect(r.gross).toBe(100000);
  });
});

describe('a holiday worked with no verified holiday-pay rule: flagged, adds nothing', () => {
  const holiday = { basic: ngwee(260000), otherPay: [{ name: 'transport', amount: ngwee(30000) }], holidaysWorked: [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }] };

  it('missing: gross is basic plus other pay only, and the rule is named', () => {
    const r = pay(holiday, { month: feb2027, rules: without('fx-holidaypay-2027') });
    expect(r.holidayPay).toEqual([]);
    expect(r.gross).toBe(290000);
    expect(r.rateNotVerified).toEqual([
      { kind: 'holidayPay', name: 'Holiday pay', party: null, reason: 'missing', ruleId: null },
    ]);
    expect(r.ruleIdsUsed).not.toContain('fx-holidaypay-2027');
    expect(r.ruleIdsUsed).not.toContain('fx-holiday-a-2027');
    expect(r.netPay).not.toBeNull(); // the other figures are still calculated
  });

  it('unverified: gross is basic plus other pay only, and the rule is named', () => {
    const r = pay(holiday, { month: feb2027, rules: unverify('fx-holidaypay-2027') });
    expect(r.holidayPay).toEqual([]);
    expect(r.gross).toBe(290000);
    expect(r.rateNotVerified).toEqual([
      { kind: 'holidayPay', name: 'Fixture holiday pay', party: null, reason: 'unverified', ruleId: 'fx-holidaypay-2027' },
    ]);
    expect(r.ruleIdsUsed).not.toContain('fx-holidaypay-2027');
  });

  it('an unverified public holiday adds nothing and is flagged', () => {
    const r = pay(holiday, { month: feb2027, rules: unverify('fx-holiday-a-2027') });
    expect(r.holidayPay).toEqual([]);
    expect(r.gross).toBe(290000);
    expect(r.rateNotVerified.map((x) => `${x.kind}:${x.name}:${x.reason}`)).toEqual(['publicHoliday:Fixture holiday A:unverified']);
  });

  it('is not flagged at all when no holiday was worked', () => {
    for (const rules of [without('fx-holidaypay-2027'), unverify('fx-holidaypay-2027'), unverify('fx-holiday-a-2027')]) {
      const r = pay({ basic: ngwee(260000) }, { month: feb2027, rules });
      expect(r.rateNotVerified).toEqual([]);
    }
  });
});

describe('the deduction cap', () => {
  it('other deductions that exceed the cap: deducted up to the cap, excess returned, advance carried', () => {
    // Cap 124000. Loan 200000 -> 124000 deducted, 76000 excess. Advance gets nothing.
    // Net = 295900 - 124000 = 171900.
    const r = pay({ ...worked, otherDeductions: [{ label: 'Loan', amount: ngwee(200000) }] }, { month: feb2027 });
    expect(r.otherDeductions).toEqual([{ label: 'Loan', requested: 200000, deducted: 124000, excess: 76000 }]);
    expect(r.advances).toEqual([{ id: 'A1', outstanding: 50000, deducted: 0, carriedForward: 50000 }]);
    expect(r.flags.deductionCapExceeded).toBe(true);
    expect(r.netPay).toBe(171900);
  });

  it('with no cap rule and none required: limited only by the net-pay floor, and flagged', () => {
    // Net after statutory 295900. Loan 10000 -> room 285900. Advance 400000 -> deducted 285900, carried 114100. Net pay 0.
    const r = pay({ ...worked, advances: [{ id: 'A1', outstanding: ngwee(400000) }] }, { month: feb2027, rules: without('fx-cap-2027') });
    expect(r.deductionCap).toBeNull();
    expect(r.advances).toEqual([{ id: 'A1', outstanding: 400000, deducted: 285900, carriedForward: 114100 }]);
    expect(r.netPay).toBe(0);
    expect(r.flags).toEqual({ deductionCapExceeded: false, netPayFloorReached: true, deductionLimitNotVerified: true, employeeFeeSkippedZeroPay: false });
    expect(r.ruleIdsUsed).not.toContain('fx-cap-2027');
  });

  it('an unverified cap that is not required is reported, not used, and the limit is flagged as not verified', () => {
    const r = pay(worked, { month: feb2027, rules: unverify('fx-cap-2027') });
    expect(r.deductionCap).toBeNull();
    expect(r.flags.deductionLimitNotVerified).toBe(true);
    expect(r.rateNotVerified).toEqual([
      { kind: 'maxDeduction', name: 'Fixture deduction cap', party: null, reason: 'unverified', ruleId: 'fx-cap-2027' },
    ]);
    expect(r.advances[0]).toMatchObject({ deducted: 50000 });
  });

  describe('when the cap is required (R9.11)', () => {
    const capRequired: RuleRequirement = {
      kind: 'maxDeduction',
      name: 'Fixture deduction cap',
      appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] },
    };
    const requirements = [...fixtureRequirements, capRequired];

    it('missing: nothing is deducted and every balance carries forward', () => {
      const r = pay(worked, { month: feb2027, rules: without('fx-cap-2027'), requirements });
      expect(r.otherDeductions).toEqual([{ label: 'Loan', requested: 10000, deducted: 0, excess: 10000 }]);
      expect(r.advances).toEqual([{ id: 'A1', outstanding: 50000, deducted: 0, carriedForward: 50000 }]);
      expect(r.netPay).toBe(295900);
      expect(r.flags.deductionLimitNotVerified).toBe(true);
      expect(r.rateNotVerified).toEqual([
        { kind: 'maxDeduction', name: 'Fixture deduction cap', party: null, reason: 'missing', ruleId: null },
      ]);
    });

    it('unverified: the same, and it is reported as unverified', () => {
      const r = pay(worked, { month: feb2027, rules: unverify('fx-cap-2027'), requirements });
      expect(r.advances[0]).toMatchObject({ deducted: 0, carriedForward: 50000 });
      expect(r.rateNotVerified.map((x) => x.reason)).toEqual(['unverified']);
    });

    it('present and verified: it is applied as usual', () => {
      expect(pay(worked, { month: feb2027, requirements }).deductionCap?.amount).toBe(124000);
    });
  });
});

describe('statutory items above gross pay', () => {
  // Basic 500: pension 5% = 25, levy 1% = 5, employee fee 1000. Employee total 1030 is more than gross 500.
  it('is an input error, because net pay cannot be negative and statutory items are not reduced', () => {
    const r = calculatePay(makeInput({ basic: ngwee(500) }), fixtureRules, june2027, { requirements: fixtureRequirements });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toEqual(['statutoryExceedsGross']);
  });
});

describe('other employer types and worker categories', () => {
  it('a business regular worker: the business levy on basic, and no PAYE band is ever applied', () => {
    // 100000 x 2% = 2000 employee, x 3% = 3000 employer. Net 98000. Employer cost 103000.
    const r = pay({ employerType: 'business' });
    expect(r.contributions.map((c) => c.name)).toEqual(['Fixture business levy']);
    expect(r.netPay).toBe(98000);
    expect(r.employerTotalCost).toBe(103000);
    expect(r.ruleIdsUsed).toEqual(['fx-business-ee-2027', 'fx-business-er-2027']);
    expect(r.ruleIdsUsed).not.toContain('fx-paye-2027');
  });

  it('a household short-term worker also pays the short-term fee (employer, 500)', () => {
    const r = pay({ workerType: 'shortTerm' });
    expect(r.fixedFees.map((f) => f.name)).toEqual(['Fixture employee fee', 'Fixture employer fee', 'Fixture short-term fee']);
    expect(r.employerTotalCost).toBe(100000 + 14500 + 500);
  });
});

describe('rule ids used', () => {
  it('are sorted, unique, and never include minimum-wage rules', () => {
    const r = pay(worked, { month: feb2027 });
    expect(r.ruleIdsUsed).toEqual([...new Set(r.ruleIdsUsed)].sort());
    expect(r.ruleIdsUsed.some((id) => id.includes('minwage'))).toBe(false);
  });

  it('an unverified minimum-wage rule in force does not appear in a pay result', () => {
    const r = pay({}, { rules: unverify('fx-minwage-2027') });
    expect(r.rateNotVerified).toEqual([]);
  });
});

describe('bad input', () => {
  it('returns every error together, and no result', () => {
    const r = calculatePay(
      makeInput({ basic: -5, advances: [{ id: 'A', outstanding: -1 }] }),
      [{ ...fixtureRules[0]!, rate: '5' }] as StatutoryRule[],
      { year: 2027, month: 13 },
      { requirements: [] },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.map((e) => e.code).sort()).toEqual(['invalidMonth', 'negativeMoney', 'negativeMoney', 'rateOutOfRange']);
    }
    expect('value' in r).toBe(false);
  });

  it('rejects a holiday that is not in the month', () => {
    const r = calculatePay(makeInput({ holidaysWorked: [{ ruleId: 'fx-holiday-b-2027' }] }), fixtureRules, feb2027, { requirements: fixtureRequirements });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe('holidayNotInMonth');
  });

  it('rejects options without a requirements list', () => {
    const r = calculatePay(makeInput(), fixtureRules, june2027, {} as never);
    expect(r.ok).toBe(false);
  });
});

describe('purity', () => {
  const deepFreeze = <T>(o: T): T => {
    if (o && typeof o === 'object') {
      Object.freeze(o);
      for (const v of Object.values(o)) deepFreeze(v);
    }
    return o;
  };

  it('does not change its inputs: frozen inputs give the same answer as unfrozen ones', () => {
    const input = JSON.parse(JSON.stringify(makeInput(worked)));
    const rules = JSON.parse(JSON.stringify(fixtureRules));
    const options = { requirements: JSON.parse(JSON.stringify(fixtureRequirements)) };
    const free = calculatePay(input, rules, feb2027, options);
    const frozen = calculatePay(deepFreeze(input), deepFreeze(rules), deepFreeze({ ...feb2027 }), deepFreeze(options));
    expect(frozen).toEqual(free);
    expect(free.ok).toBe(true);
  });

  it('gives identical output for the same input, every time', () => {
    const results = [1, 2, 3].map(() => JSON.stringify(pay(worked, { month: feb2027 })));
    expect(new Set(results).size).toBe(1);
  });

  it('returns plain JSON that survives a round trip', () => {
    const r = pay(worked, { month: feb2027 });
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('shares no objects with its input, so changing the result cannot change the input', () => {
    const input = makeInput(worked);
    const r = calculatePay(input, fixtureRules, feb2027, { requirements: fixtureRequirements });
    if (!r.ok) throw new Error('unexpected');
    r.value.otherPay[0]!.amount = 1 as never;
    expect(input.otherPay![0]!.amount).toBe(30000);
  });
});
