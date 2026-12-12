import { describe, expect, it } from 'vitest';
import { calculateHolidayPay } from './holiday';
import { fixtureRequirements, fixtureRules } from './fixtures/fixtureRules';
import { ngwee } from './money';
import { selectFromValidated } from './select';
import type { Month, PayInput, StatutoryRule, WorkerType } from './types';

const feb2027: Month = { year: 2027, month: 2 }; // Fixture holiday A is on 2027-02-10
const may2027: Month = { year: 2027, month: 5 }; // Fixture holiday B is on 2027-05-20

function run(
  basic: number,
  holidaysWorked: PayInput['holidaysWorked'],
  opts: { rules?: StatutoryRule[]; month?: Month; workerType?: WorkerType } = {},
) {
  const rules = opts.rules ?? fixtureRules;
  const month = opts.month ?? feb2027;
  const scope = { employerType: 'household' as const, workerType: opts.workerType ?? ('regular' as const) };
  const selection = selectFromValidated(rules, month, scope, fixtureRequirements);
  return calculateHolidayPay({ rules, selection, scope, month, basic: ngwee(basic), holidaysWorked });
}

function value(r: ReturnType<typeof run>) {
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const withoutRule = (id: string) => fixtureRules.filter((r) => r.id !== id);
const unverify = (id: string) => fixtureRules.map((r) => (r.id === id ? { ...r, verified: false } : r)) as StatutoryRule[];

describe('worked example (fixture: 48 hours a week, multiplier 2)', () => {
  // Basic K2,600.00 = 260000 ngwee.  Hourly rate = 260000 x 12 / (52 x 48) = 3,120,000 / 2,496 = 1250 (K12.50).
  // 8 hours worked x 2 = 1250 x 8 x 2 = 20000 (K200.00).
  it('pays K200.00 for 8 hours on a holiday', () => {
    const v = value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }]));
    expect(v.lines).toEqual([
      { ruleId: 'fx-holiday-a-2027', name: 'Fixture holiday A', date: '2027-02-10', hoursWorked: '8', amount: 20000 },
    ]);
    expect(v.rateNotVerified).toEqual([]);
    expect(v.ruleIdsUsed).toEqual(['fx-holiday-a-2027', 'fx-holidaypay-2027']);
  });

  it('pays for fractional hours: 7.5 hours = 1250 x 7.5 x 2 = 18750', () => {
    expect(value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '7.5' }])).lines[0]?.amount).toBe(18750);
  });

  it('uses the multiplier from the rule: with 1.5, 8 hours = 1250 x 8 x 1.5 = 15000', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-holidaypay-2027' ? { ...r, multiplier: '1.5' } : r)) as StatutoryRule[];
    expect(value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }], { rules })).lines[0]?.amount).toBe(15000);
  });

  it('uses the hours per week from the rule: with 40 hours, hourly = 260000 x 12 / 2080 = 1500, so 8 hours x 2 = 24000', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-holidaypay-2027' ? { ...r, hoursPerWeek: 40 } : r)) as StatutoryRule[];
    expect(value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }], { rules })).lines[0]?.amount).toBe(24000);
  });

  it('with a multiplier of 0 adds nothing but still records the line', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-holidaypay-2027' ? { ...r, multiplier: '0' } : r)) as StatutoryRule[];
    expect(value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }], { rules })).lines[0]?.amount).toBe(0);
  });

  it('pays nothing for zero basic pay', () => {
    expect(value(run(0, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }])).lines[0]?.amount).toBe(0);
  });
});

describe('one exact expression, rounded once (the hourly rate is never rounded)', () => {
  // Basic K1,000.00 = 100000. Exact hourly rate = 100000 x 12 / 2496 = 480.769...
  // One expression: 100000 x 12 x 8 x 2 / 2496 = 19,200,000 / 2,496 = 7692.307... -> 7692.
  // If the hourly rate were rounded first, 481 x 8 x 2 = 7696. That is wrong by 4 ngwee.
  it('gives 7692, not 7696', () => {
    const amount = value(run(100000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }])).lines[0]?.amount;
    expect(amount).toBe(7692);
    expect(amount).not.toBe(Math.round(100000 * 12 / 2496) * 8 * 2);
  });

  it('rounds a half up: basic 50 ngwee, 8 hours, multiplier 2 -> 50 x 12 x 16 / 2496 = 3.846 -> 4', () => {
    expect(value(run(50, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }])).lines[0]?.amount).toBe(4);
  });

  it('never returns an hourly rate', () => {
    const v = value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }]));
    expect(JSON.stringify(v).toLowerCase()).not.toContain('hourly');
    expect(Object.keys(v.lines[0]!).sort()).toEqual(['amount', 'date', 'hoursWorked', 'name', 'ruleId']);
  });
});

describe('hours', () => {
  it('uses the standard day hours from the rule when none are given', () => {
    const v = value(run(260000, [{ ruleId: 'fx-holiday-a-2027' }]));
    expect(v.lines[0]).toMatchObject({ hoursWorked: '8', amount: 20000 });
  });

  it('is an input error when no hours are given and the rule has no standard day hours', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-holidaypay-2027' ? { ...r, standardDayHours: undefined } : r)) as StatutoryRule[];
    const r = run(260000, [{ ruleId: 'fx-holiday-a-2027' }], { rules });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe('emptyValue');
  });
});

describe('two holidays in one month', () => {
  const extra: StatutoryRule = {
    ...fixtureRules.find((r) => r.id === 'fx-holiday-a-2027')!,
    id: 'fx-holiday-e-2027',
    name: 'Fixture holiday E',
    date: '2027-02-25',
  };
  const rules = [...fixtureRules, extra];

  it('pays each one and sorts the lines by date', () => {
    const v = value(
      run(260000, [{ ruleId: 'fx-holiday-e-2027', hoursWorked: '8' }, { ruleId: 'fx-holiday-a-2027', hoursWorked: '4' }], { rules }),
    );
    expect(v.lines.map((l) => [l.date, l.amount])).toEqual([['2027-02-10', 10000], ['2027-02-25', 20000]]);
    expect(v.ruleIdsUsed).toEqual(['fx-holiday-a-2027', 'fx-holiday-e-2027', 'fx-holidaypay-2027']);
  });
});

describe('a holiday worked with no verified holiday-pay rule: flagged, adds nothing', () => {
  const worked = [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }];

  it('missing: no holidayPay rule in the list', () => {
    const v = value(run(260000, worked, { rules: withoutRule('fx-holidaypay-2027') }));
    expect(v.lines).toEqual([]);
    expect(v.ruleIdsUsed).toEqual([]);
    expect(v.rateNotVerified).toEqual([
      { kind: 'holidayPay', name: 'Holiday pay', party: null, reason: 'missing', ruleId: null },
    ]);
  });

  it('missing: the rule exists but has ended, and the flag uses its name', () => {
    const ended = fixtureRules.map((r) => (r.id === 'fx-holidaypay-2027' ? { ...r, effectiveTo: '2027-01-31' } : r)) as StatutoryRule[];
    const v = value(run(260000, worked, { rules: ended }));
    expect(v.lines).toEqual([]);
    expect(v.rateNotVerified).toEqual([
      { kind: 'holidayPay', name: 'Fixture holiday pay', party: null, reason: 'missing', ruleId: null },
    ]);
  });

  it('unverified: the rule is in force but not verified, and it is never used', () => {
    const v = value(run(260000, worked, { rules: unverify('fx-holidaypay-2027') }));
    expect(v.lines).toEqual([]);
    expect(v.ruleIdsUsed).toEqual([]);
    expect(v.rateNotVerified).toEqual([
      { kind: 'holidayPay', name: 'Fixture holiday pay', party: null, reason: 'unverified', ruleId: 'fx-holidaypay-2027' },
    ]);
  });

  it('the holiday-pay rule is only flagged when a holiday was worked', () => {
    for (const rules of [withoutRule('fx-holidaypay-2027'), unverify('fx-holidaypay-2027')]) {
      expect(value(run(260000, [], { rules }))).toEqual({ lines: [], rateNotVerified: [], ruleIdsUsed: [] });
      expect(value(run(260000, undefined, { rules }))).toEqual({ lines: [], rateNotVerified: [], ruleIdsUsed: [] });
    }
  });

  it('a holiday in a month that has no holiday rule at all is still an input error, not a silent zero', () => {
    const r = run(260000, worked, { rules: withoutRule('fx-holiday-a-2027') });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe('unknownRuleId');
  });
});

describe('an unverified public holiday', () => {
  it('adds nothing for it, and reports it', () => {
    const v = value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }], { rules: unverify('fx-holiday-a-2027') }));
    expect(v.lines).toEqual([]);
    expect(v.ruleIdsUsed).toEqual([]);
    expect(v.rateNotVerified).toEqual([
      { kind: 'publicHoliday', name: 'Fixture holiday A', party: null, reason: 'unverified', ruleId: 'fx-holiday-a-2027' },
    ]);
  });

  it('still pays the other holiday', () => {
    const extra: StatutoryRule = {
      ...fixtureRules.find((r) => r.id === 'fx-holiday-a-2027')!, id: 'fx-holiday-e-2027', name: 'Fixture holiday E', date: '2027-02-25',
    };
    const rules = [...unverify('fx-holiday-a-2027'), extra];
    const v = value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }, { ruleId: 'fx-holiday-e-2027', hoursWorked: '8' }], { rules }));
    expect(v.lines.map((l) => l.ruleId)).toEqual(['fx-holiday-e-2027']);
    expect(v.rateNotVerified.map((r) => r.ruleId)).toEqual(['fx-holiday-a-2027']);
  });
});

describe('input errors', () => {
  const codeOf = (r: ReturnType<typeof run>) => (r.ok ? 'ok' : r.errors.map((e) => e.code).join(','));

  it('an id that is not in the rules list', () => {
    expect(codeOf(run(260000, [{ ruleId: 'nope' }]))).toBe('unknownRuleId');
  });

  it('an id that is a rule but not a public holiday', () => {
    expect(codeOf(run(260000, [{ ruleId: 'fx-cap-2027' }]))).toBe('unknownRuleId');
  });

  it('a holiday whose date is in another month', () => {
    const r = run(260000, [{ ruleId: 'fx-holiday-b-2027' }], { month: feb2027 });
    expect(codeOf(r)).toBe('holidayNotInMonth');
    if (!r.ok) expect(r.errors[0]?.message).toContain('2027-05-20');
  });

  it('a holiday from a list that is not in force that year', () => {
    expect(codeOf(run(260000, [{ ruleId: 'fx-holiday-a-2027' }], { month: { year: 2028, month: 2 } }))).toBe('holidayNotInMonth');
  });

  it('a holiday that does not apply to this worker category', () => {
    expect(codeOf(run(260000, [{ ruleId: 'fx-holiday-a-2027' }], { workerType: 'shortTerm' }))).toBe('unknownRuleId');
  });

  it('reports every bad holiday, not just the first', () => {
    const r = run(260000, [{ ruleId: 'nope' }, { ruleId: 'fx-holiday-b-2027' }]);
    expect(codeOf(r)).toBe('unknownRuleId,holidayNotInMonth');
  });

  it('the other month works: holiday B in May', () => {
    expect(value(run(260000, [{ ruleId: 'fx-holiday-b-2027', hoursWorked: '8' }], { month: may2027 })).lines[0]?.amount).toBe(20000);
  });
});

describe('results are plain data', () => {
  it('survive a JSON round trip', () => {
    const v = value(run(260000, [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }]));
    expect(JSON.parse(JSON.stringify(v))).toEqual(v);
  });

  it('does not change its inputs', () => {
    const before = JSON.parse(JSON.stringify(fixtureRules));
    const worked = [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }];
    run(260000, worked);
    expect(fixtureRules).toEqual(before);
    expect(worked).toEqual([{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }]);
  });
});
