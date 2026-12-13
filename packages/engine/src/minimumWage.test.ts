import { describe, expect, it } from 'vitest';
import { fixtureRules, unverifiedFixtureRule } from './fixtures/fixtureRules';
import { checkMinimumWage } from './minimumWage';
import type { Month, MinimumWageResult, Scope, StatutoryRule } from './types';

const june2027: Month = { year: 2027, month: 6 };
const household: Scope = { employerType: 'household', workerType: 'regular' };

// The 2027 fixture minimum wage: basic K1,500.00 (150000) and transport K300.00 (30000). Total K1,800.00 (180000).
function check(
  components: Record<string, number>,
  opts: { rules?: StatutoryRule[]; month?: Month; scope?: Scope } = {},
): MinimumWageResult {
  const r = checkMinimumWage({ components: components as never }, opts.rules ?? fixtureRules, opts.month ?? june2027, opts.scope ?? household);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

const withMinWage = (patch: Partial<StatutoryRule>) =>
  fixtureRules.map((r) => (r.id === 'fx-minwage-2027' ? { ...r, ...patch } : r)) as StatutoryRule[];

describe('pass', () => {
  it('passes when every component and the total meet the minimum', () => {
    expect(check({ basic: 150000, transport: 30000 })).toEqual({ status: 'pass', ruleId: 'fx-minwage-2027' });
  });

  it('passes when pay is above the minimum', () => {
    expect(check({ basic: 400000, transport: 50000 }).status).toBe('pass');
  });

  it('passes exactly at the boundary, and fails by exactly one ngwee below it', () => {
    expect(check({ basic: 150000, transport: 30000 }).status).toBe('pass');
    expect(check({ basic: 149999, transport: 30000 })).toEqual({
      status: 'shortfall',
      ruleId: 'fx-minwage-2027',
      components: [{ name: 'basic', minimum: 150000, paid: 149999, shortfall: 1 }],
      total: { minimum: 180000, paid: 179999, shortfall: 1 },
    });
  });

  it('records the rule it used', () => {
    expect((check({ basic: 150000, transport: 30000 }) as { ruleId: string }).ruleId).toBe('fx-minwage-2027');
  });
});

describe('shortfall', () => {
  it('in one component only: the other component is above its minimum and the total is met', () => {
    // basic 140000 is K100.00 short of 150000. Transport 50000 is above 30000. Total 190000 meets 180000.
    expect(check({ basic: 140000, transport: 50000 })).toEqual({
      status: 'shortfall',
      ruleId: 'fx-minwage-2027',
      components: [{ name: 'basic', minimum: 150000, paid: 140000, shortfall: 10000 }],
      total: { minimum: 180000, paid: 190000, shortfall: 0 },
    });
  });

  it('in both components', () => {
    // basic 100000 is 50000 short. Transport 20000 is 10000 short. Total 120000 is 60000 short of 180000.
    expect(check({ basic: 100000, transport: 20000 })).toEqual({
      status: 'shortfall',
      ruleId: 'fx-minwage-2027',
      components: [
        { name: 'basic', minimum: 150000, paid: 100000, shortfall: 50000 },
        { name: 'transport', minimum: 30000, paid: 20000, shortfall: 10000 },
      ],
      total: { minimum: 180000, paid: 120000, shortfall: 60000 },
    });
  });

  it('in the total only: every component is met but the rule has a higher fixed total of K2,000.00', () => {
    const rules = withMinWage({ fixedAmount: 200000 as never });
    // Components 150000 + 30000 = 180000, which is 20000 short of the fixed total 200000.
    expect(check({ basic: 150000, transport: 30000 }, { rules })).toEqual({
      status: 'shortfall',
      ruleId: 'fx-minwage-2027',
      components: [],
      total: { minimum: 200000, paid: 180000, shortfall: 20000 },
    });
  });

  it('the total minimum is the fixed amount when the rule has one, and the sum of the components otherwise', () => {
    const fixed = check({ basic: 0 }, { rules: withMinWage({ fixedAmount: 123456 as never }) });
    expect(fixed.status === 'shortfall' && fixed.total.minimum).toBe(123456);
    const summed = check({ basic: 0 });
    expect(summed.status === 'shortfall' && summed.total.minimum).toBe(180000);
  });

  it('a rule that has only a fixed amount and no components', () => {
    const rules = withMinWage({ components: undefined, fixedAmount: 180000 as never });
    expect(check({ anything: 180000 }, { rules }).status).toBe('pass');
    expect(check({ anything: 179999 }, { rules })).toMatchObject({ status: 'shortfall', components: [], total: { shortfall: 1 } });
  });

  it('zero pay is short by the whole minimum', () => {
    expect(check({})).toMatchObject({
      status: 'shortfall',
      total: { minimum: 180000, paid: 0, shortfall: 180000 },
      components: [
        { name: 'basic', paid: 0, shortfall: 150000 },
        { name: 'transport', paid: 0, shortfall: 30000 },
      ],
    });
  });
});

describe('components the rule does not list, and components the pay does not have', () => {
  it('an unlisted pay component counts towards the total only', () => {
    // basic 150000 met, transport 0 (missing) is 30000 short, housing 40000 is unlisted. Total paid 190000 meets 180000.
    expect(check({ basic: 150000, housing: 40000 })).toEqual({
      status: 'shortfall',
      ruleId: 'fx-minwage-2027',
      components: [{ name: 'transport', minimum: 30000, paid: 0, shortfall: 30000 }],
      total: { minimum: 180000, paid: 190000, shortfall: 0 },
    });
  });

  it('an unlisted component cannot make up for a short listed component', () => {
    expect(check({ basic: 100000, transport: 30000, housing: 500000 }).status).toBe('shortfall');
  });

  it('a listed component missing from the pay counts as zero', () => {
    const r = check({ basic: 150000 });
    expect(r).toMatchObject({ status: 'shortfall', components: [{ name: 'transport', paid: 0, shortfall: 30000 }] });
  });
});

describe('no verified minimum-wage rule: rateNotVerified, never a pass', () => {
  const pays: Record<string, number>[] = [{}, { basic: 0 }, { basic: 150000, transport: 30000 }, { basic: 1_000_000_000, transport: 1_000_000_000 }];
  const neverPass = (r: MinimumWageResult) => expect(r.status).toBe('rateNotVerified');

  it('missing: the rules list has no minimum-wage rule at all', () => {
    for (const pay of pays) {
      const r = check(pay, { rules: fixtureRules.filter((x) => x.kind !== 'minimumWage') });
      neverPass(r);
      expect(r).toEqual({ status: 'rateNotVerified', ruleName: 'Minimum wage', reason: 'missing', ruleId: null });
    }
  });

  it('missing: an empty rules list', () => {
    for (const pay of pays) neverPass(check(pay, { rules: [] }));
  });

  it('missing: the month is before any minimum-wage rule starts, and the report names the rule', () => {
    for (const pay of pays) {
      const r = check(pay, { month: { year: 2025, month: 6 } });
      neverPass(r);
      expect(r).toEqual({ status: 'rateNotVerified', ruleName: 'Fixture minimum wage', reason: 'missing', ruleId: null });
    }
  });

  it('missing: the rule has ended', () => {
    const ended = withMinWage({ effectiveTo: '2027-03-31' });
    for (const pay of pays) neverPass(check(pay, { rules: ended }));
  });

  it('missing: the rule applies to another category (short-term worker, business employer)', () => {
    for (const pay of pays) {
      neverPass(check(pay, { scope: { employerType: 'household', workerType: 'shortTerm' } }));
      neverPass(check(pay, { scope: { employerType: 'business', workerType: 'regular' } }));
    }
  });

  it('unverified: the rule is in force but not verified, and it is named with its id', () => {
    const unverified = withMinWage({ verified: false });
    for (const pay of pays) {
      const r = check(pay, { rules: unverified });
      neverPass(r);
      expect(r).toEqual({ status: 'rateNotVerified', ruleName: 'Fixture minimum wage', reason: 'unverified', ruleId: 'fx-minwage-2027' });
    }
  });

  it('gives no shortfall figures when there is no verified rule', () => {
    const r = check({ basic: 1 }, { rules: [] });
    expect('components' in r).toBe(false);
    expect('total' in r).toBe(false);
  });

  it('an unverified rule for another category does not matter', () => {
    expect(check({ basic: 150000, transport: 30000 }, { rules: [...fixtureRules, unverifiedFixtureRule] }).status).toBe('pass');
  });
});

describe('rule versions', () => {
  it('uses the older minimum before the new rule starts (2026: basic 140000, transport 25000)', () => {
    const dec2026 = { year: 2026, month: 12 };
    expect(check({ basic: 140000, transport: 25000 }, { month: dec2026 })).toEqual({ status: 'pass', ruleId: 'fx-minwage-2026' });
    expect(check({ basic: 140000, transport: 25000 }, { month: { year: 2027, month: 1 } }).status).toBe('shortfall');
  });
});

describe('bad input', () => {
  it('rejects negative, fractional and non-numeric components, a bad month and a bad category together', () => {
    const r = checkMinimumWage(
      { components: { basic: -1, transport: 2.5 } as never },
      fixtureRules,
      { year: 2027, month: 13 },
      { employerType: 'charity', workerType: 'regular' } as never,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code).sort()).toEqual(['invalidChoice', 'invalidMonth', 'negativeMoney', 'notWholeNumber']);
    expect('value' in r).toBe(false);
  });

  it('rejects an invalid rules list', () => {
    const r = checkMinimumWage({ components: {} }, [{ ...fixtureRules[0]!, rate: '9' }] as StatutoryRule[], june2027, household);
    expect(r.ok).toBe(false);
  });
});

describe('purity', () => {
  it('does not change its inputs, is repeatable, and returns plain JSON', () => {
    const pay = { components: { basic: 100000, transport: 20000 } as never };
    const before = JSON.stringify([pay, fixtureRules]);
    const a = checkMinimumWage(pay, fixtureRules, june2027, household);
    const b = checkMinimumWage(pay, fixtureRules, june2027, household);
    expect(JSON.stringify([pay, fixtureRules])).toBe(before);
    expect(a).toEqual(b);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });
});
