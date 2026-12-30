import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkMinimumWage, ngwee } from '@muntu/engine';
import type { StatutoryRule } from '@muntu/engine';
import { zmRules, zmSeparateAllowances } from '@rules/zm';
import { describe, expect, it } from 'vitest';
import { describeMinimumWageCheck, type CheckInput } from './minimumWageCheck';

const HOUSEHOLD_REGULAR = { employerTypes: ['household'], workerTypes: ['regular'] } as StatutoryRule['appliesTo'];

function wageRule(patch: Partial<StatutoryRule> = {}): StatutoryRule {
  return {
    id: 'test-wage-2026',
    name: 'Sample minimum wage',
    kind: 'minimumWage',
    components: [{ name: 'basic', minimum: ngwee(100000) }],
    appliesTo: HOUSEHOLD_REGULAR,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
    sourceUrl: 'https://www.parliament.gov.zm/sample',
    verified: true,
    verifiedAt: '2026-12-01',
    verifiedBy: 'A. Person',
    ...patch,
  };
}

const input = (patch: Partial<CheckInput> = {}): CheckInput => ({
  rules: [wageRule()],
  month: '2026-06-01',
  workerType: 'regular',
  components: { basic: 100000 },
  ...patch,
});

describe('empty', () => {
  it('is empty when the pay is null', () => {
    expect(describeMinimumWageCheck(input({ components: null }))).toEqual({ kind: 'empty' });
  });
  it.each([
    [{ basic: Number.NaN }],
    [{ basic: -1 }],
    [{ basic: 1.5 }],
    [{ basic: Number.MAX_SAFE_INTEGER + 1 }],
    [{ basic: 100000, transport: -5 }],
    [{ basic: 100000, housing: 0.5 }],
    [{ basic: Number.POSITIVE_INFINITY }],
  ])('is empty for invalid pay %j, and the engine is not called', (components) => {
    let calls = 0;
    const view = describeMinimumWageCheck(input({ components }), {
      check: (...a) => {
        calls += 1;
        return checkMinimumWage(...a);
      },
    });
    expect(view).toEqual({ kind: 'empty' });
    expect(calls).toBe(0);
  });
  it('calls the engine once for valid pay', () => {
    let calls = 0;
    describeMinimumWageCheck(input(), {
      check: (...a) => {
        calls += 1;
        return checkMinimumWage(...a);
      },
    });
    expect(calls).toBe(1);
  });
});

describe('notVerified', () => {
  it('unverified: a rule is in force but a person has not checked it, and it names the rule', () => {
    const rules = [wageRule({ verified: false, verifiedAt: undefined, verifiedBy: undefined })];
    expect(describeMinimumWageCheck(input({ rules }))).toEqual({
      kind: 'notVerified',
      reason: 'unverified',
      ruleName: 'Sample minimum wage',
    });
  });
  it('unverified even when the pay is far above the minimum', () => {
    const rules = [wageRule({ verified: false, verifiedAt: undefined, verifiedBy: undefined })];
    expect(describeMinimumWageCheck(input({ rules, components: { basic: 99999999 } })).kind).toBe('notVerified');
  });
  it('unverified even when the pay is far below the minimum (no shortfall is shown)', () => {
    const rules = [wageRule({ verified: false, verifiedAt: undefined, verifiedBy: undefined })];
    expect(describeMinimumWageCheck(input({ rules, components: { basic: 1 } })).kind).toBe('notVerified');
  });
  it('missing: no rule at all', () => {
    expect(describeMinimumWageCheck(input({ rules: [] }))).toMatchObject({ kind: 'notVerified', reason: 'missing' });
  });
  it('missing: the rule is for another month', () => {
    expect(describeMinimumWageCheck(input({ month: '2027-01-01' }))).toMatchObject({ kind: 'notVerified', reason: 'missing' });
    expect(describeMinimumWageCheck(input({ month: '2025-12-01' }))).toMatchObject({ kind: 'notVerified', reason: 'missing' });
  });
  it('missing: a short-term worker, when the rule is for regular workers', () => {
    expect(describeMinimumWageCheck(input({ workerType: 'shortTerm' }))).toMatchObject({ kind: 'notVerified', reason: 'missing' });
  });
});

describe('pass', () => {
  it('passes at the minimum, with the date of the rules', () => {
    expect(describeMinimumWageCheck(input())).toEqual({ kind: 'pass', rulesDated: '2026-01-01' });
  });
  it('passes above the minimum', () => {
    expect(describeMinimumWageCheck(input({ components: { basic: 250000 } })).kind).toBe('pass');
  });
  it('uses the date of the rule that applies when there are two versions', () => {
    const rules = [
      wageRule({ id: 'v1', effectiveTo: '2026-06-30' }),
      wageRule({ id: 'v2', effectiveFrom: '2026-07-01', effectiveTo: '2026-12-31', components: [{ name: 'basic', minimum: ngwee(120000) }] }),
    ];
    expect(describeMinimumWageCheck(input({ rules, month: '2026-08-01', components: { basic: 120000 } }))).toEqual({
      kind: 'pass',
      rulesDated: '2026-07-01',
    });
  });
  it('accepts any day of the month', () => {
    expect(describeMinimumWageCheck(input({ month: '2026-06-15' })).kind).toBe('pass');
  });
});

describe('shortfall', () => {
  it('lists the short component and the total', () => {
    expect(describeMinimumWageCheck(input({ components: { basic: 90000 } }))).toEqual({
      kind: 'shortfall',
      rulesDated: '2026-01-01',
      components: [{ name: 'basic', minimum: 100000, paid: 90000, shortfall: 10000 }],
      total: { minimum: 100000, paid: 90000, shortfall: 10000 },
    });
  });
  it('treats a component missing from the pay as zero', () => {
    const view = describeMinimumWageCheck(input({ components: { transport: 5000 } }));
    expect(view.kind).toBe('shortfall');
    if (view.kind === 'shortfall') expect(view.components).toEqual([{ name: 'basic', minimum: 100000, paid: 0, shortfall: 100000 }]);
  });
  it('counts allowances towards the total as the engine defines', () => {
    // Basic is short on its own, but basic plus allowances meets the total minimum.
    const view = describeMinimumWageCheck(input({ components: { basic: 90000, transport: 20000 } }));
    expect(view).toEqual({
      kind: 'shortfall',
      rulesDated: '2026-01-01',
      components: [{ name: 'basic', minimum: 100000, paid: 90000, shortfall: 10000 }],
      total: { minimum: 100000, paid: 110000, shortfall: 0 },
    });
  });
  it('allowances raise the total paid, so a rule with no component minimum for them can pass', () => {
    const rules = [wageRule({ components: undefined, fixedAmount: ngwee(100000) })];
    expect(describeMinimumWageCheck(input({ rules, components: { basic: 70000, transport: 30000 } })).kind).toBe('pass');
  });
  it('lists each short component when a rule has several', () => {
    const rules = [
      wageRule({ components: [{ name: 'basic', minimum: ngwee(100000) }, { name: 'transport', minimum: ngwee(20000) }] }),
    ];
    const view = describeMinimumWageCheck(input({ rules, components: { basic: 80000, transport: 5000 } }));
    expect(view).toMatchObject({
      kind: 'shortfall',
      components: [
        { name: 'basic', shortfall: 20000 },
        { name: 'transport', shortfall: 15000 },
      ],
      total: { minimum: 120000, paid: 85000, shortfall: 35000 },
    });
  });
});

describe('the view never builds a verdict itself', () => {
  it('has no comparison of pay with a minimum in its source', () => {
    const text = readFileSync(join(__dirname, 'minimumWageCheck.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(text).not.toMatch(/[<>]=?\s*(minimum|paid|total)/);
    expect(text).toMatch(/checkMinimumWage/);
  });
  it('an engine failure is never a pass', () => {
    const view = describeMinimumWageCheck(input(), {
      check: () => ({ ok: false, errors: [{ code: 'moneyOverflow', path: 'x', message: 'x' }] }),
    });
    expect(view.kind).toBe('notVerified');
  });
});

describe('with the real rules/zm.ts', () => {
  const months: string[] = [];
  for (let y = 2019; y <= 2028; y += 1) for (let m = 1; m <= 12; m += 1) months.push(`${y}-${String(m).padStart(2, '0')}-01`);
  const pays = [{ basic: 0 }, { basic: 1 }, { basic: 109999 }, { basic: 110000 }, { basic: 5000000 }, { basic: 110000, transport: 10000 }];

  const inForce = (month: string, workerType: 'regular' | 'shortTerm') =>
    zmRules.filter(
      (r) =>
        r.kind === 'minimumWage' &&
        r.appliesTo.employerTypes.includes('household') &&
        r.appliesTo.workerTypes.includes(workerType) &&
        r.effectiveFrom <= month &&
        (r.effectiveTo === undefined || r.effectiveTo >= month),
    );

  it('shows a pass or a shortfall only when a verified rule is in force (read from the verified flag)', () => {
    let checked = 0;
    for (const month of months) {
      for (const workerType of ['regular', 'shortTerm'] as const) {
        const rules = inForce(month, workerType);
        const hasVerified = rules.some((r) => r.verified);
        for (const components of pays) {
          const view = describeMinimumWageCheck({ rules: zmRules, month, workerType, components });
          checked += 1;
          if (hasVerified) {
            expect(['pass', 'shortfall'], `${month} ${workerType}`).toContain(view.kind);
          } else {
            expect(view.kind, `${month} ${workerType} ${JSON.stringify(components)}`).toBe('notVerified');
            if (view.kind === 'notVerified') expect(view.reason).toBe(rules.length > 0 ? 'unverified' : 'missing');
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('the real rule is in force for a household regular worker in December 2026', () => {
    expect(inForce('2026-12-01', 'regular').length).toBe(1);
  });
});

describe('transport (SI 49 paragraph 6): required only when the worker lives beyond 3 km and the employer provides none', () => {
  const base = { rules: zmRules, month: '2026-12-01', workerType: 'regular' as const, separateAllowances: zmSeparateAllowances };
  const check = (answer: 'yes' | 'no' | 'unsure' | undefined, components: CheckInput['components']) =>
    describeMinimumWageCheck({ ...base, components, ...(answer === undefined ? {} : { transportAnswer: answer }) });
  const PASS = { kind: 'pass', rulesDated: '2024-01-01' };

  describe('no', () => {
    it('needs basic of K1,100 only, and shows no note about transport', () => {
      expect(check('no', { basic: 110000 })).toEqual(PASS);
      expect(check('no', { basic: 130000 })).toEqual(PASS);
    });
    it('is a shortfall under K1,100 basic, naming only basic', () => {
      const v = check('no', { basic: 109999, transport: 50000 });
      expect(v).toMatchObject({ kind: 'shortfall', components: [{ name: 'basic', shortfall: 1 }] });
      expect(v).not.toHaveProperty('transportUnsure');
    });
  });

  describe('not sure (the default)', () => {
    it('is the answer when none is given', () => {
      expect(check(undefined, { basic: 110000 })).toEqual(check('unsure', { basic: 110000 }));
    });
    it('passes at K1,100 basic with the caution about when K200 transport is due, while transport paid is under K200', () => {
      expect(check('unsure', { basic: 110000 })).toEqual({ ...PASS, transportUnsure: true });
      expect(check('unsure', { basic: 110000, transport: 19999 })).toEqual({ ...PASS, transportUnsure: true });
    });
    it('shows no caution when K200 transport is already paid', () => {
      expect(check('unsure', { basic: 110000, transport: 20000 })).toEqual(PASS);
    });
    it('is a shortfall under K1,100 basic, with the caution too', () => {
      expect(check('unsure', { basic: 100000 })).toMatchObject({ kind: 'shortfall', transportUnsure: true });
    });
  });

  describe('yes', () => {
    it('basic K1,100 and transport K200 passes with no note', () => {
      expect(check('yes', { basic: 110000, transport: 20000 })).toEqual(PASS);
    });
    it('no transport but a total of K1,300 is a pass with the caution to show transport separately', () => {
      expect(check('yes', { basic: 130000 })).toEqual({ ...PASS, separate: ['transport'] });
      expect(check('yes', { basic: 120000, transport: 10000 })).toEqual({ ...PASS, separate: ['transport'] });
    });
    it('is a transport shortfall when the total is under K1,300', () => {
      const v = check('yes', { basic: 110000, transport: 10000 });
      expect(v).toMatchObject({ kind: 'shortfall', components: [{ name: 'transport', minimum: 20000, paid: 10000, shortfall: 10000 }], total: { minimum: 130000, paid: 120000, shortfall: 10000 } });
      expect(check('yes', { basic: 110000 })).toMatchObject({ kind: 'shortfall', components: [{ name: 'transport', shortfall: 20000 }] });
    });
    it('marks the one-line case: basic met, only transport short, total under K1,300', () => {
      expect(check('yes', { basic: 110000 })).toMatchObject({ kind: 'shortfall', transportDue: { allowance: 20000 }, total: { minimum: 130000, shortfall: 20000 } });
      expect(check('yes', { basic: 120000 })).toMatchObject({ kind: 'shortfall', transportDue: { allowance: 20000 }, total: { shortfall: 10000 } });
      expect(check('yes', { basic: 110000, transport: 10000 })).toMatchObject({ transportDue: { allowance: 20000 }, total: { shortfall: 10000 } });
    });
    it('keeps the per-part lines when basic itself is under K1,100', () => {
      expect(check('yes', { basic: 100000 })).not.toHaveProperty('transportDue');
      expect(check('yes', { basic: 100000, transport: 20000 })).not.toHaveProperty('transportDue');
      expect(check('no', { basic: 100000 })).not.toHaveProperty('transportDue');
      expect(check('unsure', { basic: 100000 })).not.toHaveProperty('transportDue');
    });
    it('is a basic shortfall under K1,100, even when the total is enough', () => {
      const v = check('yes', { basic: 100000, transport: 40000 });
      expect(v).toMatchObject({ kind: 'shortfall', components: [{ name: 'basic', shortfall: 10000 }], total: { shortfall: 0 } });
    });
    it('never turns a basic shortfall into the caution', () => {
      expect(check('yes', { basic: 109999, transport: 20001 }).kind).toBe('shortfall');
    });
  });

  it('has no note for a "rate not verified" view, and does not change the rules it was given', () => {
    const unverified = zmRules.map((r) => (r.kind === 'minimumWage' ? ({ ...r, verified: false, verifiedAt: undefined, verifiedBy: undefined } as StatutoryRule) : r));
    expect(describeMinimumWageCheck({ ...base, rules: unverified, components: { basic: 110000 }, transportAnswer: 'yes' }).kind).toBe('notVerified');
    check('yes', { basic: 110000, transport: 20000 });
    expect(zmRules.find((r) => r.kind === 'minimumWage')!.components).toEqual([{ name: 'basic', minimum: 110000 }]);
  });
});
