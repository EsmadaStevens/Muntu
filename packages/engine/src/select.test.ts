import { describe, expect, it } from 'vitest';
import { isInForce } from './dates';
import { fixtureRequirements, fixtureRules, unverifiedFixtureRule } from './fixtures/fixtureRules';
import { selectRules } from './select';
import type { EmployerType, Month, RuleRequirement, Selection, StatutoryRule, WorkerType } from './types';

function select(
  month: Month,
  employerType: EmployerType = 'household',
  workerType: WorkerType = 'regular',
  rules: StatutoryRule[] = fixtureRules,
  requirements: RuleRequirement[] = fixtureRequirements,
): Selection {
  const r = selectRules(rules, month, employerType, workerType, requirements);
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.path}: ${e.message}`).join('\n'));
  return r.value;
}

const june2027 = { year: 2027, month: 6 };

describe('selectRules: rules in force', () => {
  it('returns the verified rules for a household regular worker in mid-2027', () => {
    const s = select(june2027);
    expect(s.ruleIds).toEqual(
      [
        'fx-cap-2027',
        'fx-fee-ee-2027',
        'fx-fee-er-2027',
        'fx-holidaypay-2027',
        'fx-levy-ee-2027',
        'fx-levy-er-2027',
        'fx-minwage-2027',
        'fx-pension-ee-2027',
        'fx-pension-er-2027',
      ].sort(),
    );
    expect(s.rateNotVerified).toEqual([]);
  });

  it('lists the rules and their ids in the same result, sorted and unique', () => {
    const s = select(june2027);
    expect(s.ruleIds).toEqual([...new Set(s.rules.map((r) => r.id))].sort());
  });

  it('picks the older version before a rule changes and the newer one after', () => {
    const dec2026 = select({ year: 2026, month: 12 }, 'household', 'regular', fixtureRules, []);
    const jan2027 = select({ year: 2027, month: 1 }, 'household', 'regular', fixtureRules, []);
    expect(dec2026.ruleIds).toContain('fx-pension-ee-2026');
    expect(dec2026.ruleIds).not.toContain('fx-pension-ee-2027');
    expect(jan2027.ruleIds).toContain('fx-pension-ee-2027');
    expect(jan2027.ruleIds).not.toContain('fx-pension-ee-2026');
  });

  it('never returns a rule outside its dates, for every month over six years', () => {
    for (let year = 2024; year <= 2029; year++) {
      for (let month = 1; month <= 12; month++) {
        const m = { year, month };
        for (const [employerType, workerType] of [
          ['household', 'regular'],
          ['household', 'shortTerm'],
          ['business', 'regular'],
        ] as const) {
          for (const rule of select(m, employerType, workerType, fixtureRules, []).rules) {
            expect(isInForce(rule, m), `${rule.id} in ${year}-${month}`).toBe(true);
          }
        }
      }
    }
  });

  it('returns nothing before any rule starts', () => {
    expect(select({ year: 2020, month: 1 }, 'household', 'regular', fixtureRules, []).rules).toEqual([]);
  });

  it('does not change its inputs', () => {
    const before = JSON.parse(JSON.stringify(fixtureRules));
    select(june2027);
    expect(fixtureRules).toEqual(before);
  });
});

describe('selectRules: employer type and worker category', () => {
  it('gives a household regular worker no short-term or business rules', () => {
    const ids = select(june2027).ruleIds;
    expect(ids).not.toContain('fx-shortterm-fee-2027');
    expect(ids).not.toContain('fx-business-ee-2027');
    expect(ids).not.toContain('fx-paye-2027');
  });

  it('gives a short-term worker the short-term fee and not the regular-only rules', () => {
    const ids = select(june2027, 'household', 'shortTerm').ruleIds;
    expect(ids).toContain('fx-shortterm-fee-2027');
    expect(ids).toContain('fx-pension-ee-2027');
    expect(ids).not.toContain('fx-holidaypay-2027');
    expect(ids).not.toContain('fx-minwage-2027');
  });

  it('gives a business its own rules and none of the household ones', () => {
    const s = select(june2027, 'business', 'regular');
    expect(s.ruleIds).toEqual(['fx-business-ee-2027', 'fx-business-er-2027', 'fx-paye-2027']);
    expect(s.rateNotVerified).toEqual([]);
  });

  it('ignores requirements that are for another category', () => {
    // The fixture requirements include a short-term fee and business levy. Neither is asked of a household regular worker.
    const s = select(june2027, 'household', 'regular', fixtureRules.filter((r) => r.id !== 'fx-shortterm-fee-2027'));
    expect(s.rateNotVerified).toEqual([]);
  });
});

describe('selectRules: unverified rules', () => {
  const withUnverified = [...fixtureRules, unverifiedFixtureRule];

  it('reports an in-force unverified rule and does not use it', () => {
    const s = select(june2027, 'household', 'regular', withUnverified);
    expect(s.ruleIds).not.toContain('fx-unverified-ee-2027');
    expect(s.rules.some((r) => r.id === 'fx-unverified-ee-2027')).toBe(false);
    expect(s.rateNotVerified).toEqual([
      {
        kind: 'contribution',
        name: 'Fixture unverified levy',
        party: 'employee',
        reason: 'unverified',
        ruleId: 'fx-unverified-ee-2027',
      },
    ]);
  });

  it('reports it even when it is not in the requirements (DD5)', () => {
    const s = select(june2027, 'household', 'regular', withUnverified, []);
    expect(s.rateNotVerified.map((r) => r.ruleId)).toEqual(['fx-unverified-ee-2027']);
  });

  it('says "unverified", not "missing", for a required rule whose only version is unverified, without repeating it', () => {
    const requirement: RuleRequirement = {
      kind: 'contribution',
      name: 'Fixture unverified levy',
      party: 'employee',
      appliesTo: { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] },
    };
    const s = select(june2027, 'household', 'regular', withUnverified, [...fixtureRequirements, requirement]);
    const mine = s.rateNotVerified.filter((r) => r.name === 'Fixture unverified levy');
    expect(mine).toHaveLength(1);
    expect(mine[0]?.reason).toBe('unverified');
  });

  it('does not report an unverified rule that is outside its dates', () => {
    const s = select({ year: 2026, month: 6 }, 'household', 'regular', withUnverified, []);
    expect(s.rateNotVerified).toEqual([]);
  });

  it('does not report an unverified payeBands rule, because v1 ignores PAYE bands', () => {
    const rules = fixtureRules.map((r) => (r.kind === 'payeBands' ? { ...r, verified: false } : r)) as StatutoryRule[];
    const s = select(june2027, 'business', 'regular', rules);
    expect(s.rateNotVerified).toEqual([]);
    expect(s.ruleIds).not.toContain('fx-paye-2027');
  });
});

describe('selectRules: missing rules', () => {
  it('marks a required rule with no version in force as missing, with its name and party', () => {
    const s = select({ year: 2026, month: 6 });
    const missing = s.rateNotVerified.filter((r) => r.reason === 'missing');
    expect(missing.map((r) => `${r.name}/${r.party}`).sort()).toEqual([
      'Fixture employee fee/employee',
      'Fixture employer fee/employer',
      'Fixture levy/employee',
      'Fixture levy/employer',
    ]);
    expect(missing.every((r) => r.ruleId === null)).toBe(true);
  });

  it('marks a required rule missing after its last version ends', () => {
    const ended = fixtureRules.map((r) => (r.id === 'fx-levy-er-2027' ? { ...r, effectiveTo: '2027-06-30' } : r)) as StatutoryRule[];
    expect(select({ year: 2027, month: 6 }, 'household', 'regular', ended).rateNotVerified).toEqual([]);
    const july = select({ year: 2027, month: 7 }, 'household', 'regular', ended);
    expect(july.rateNotVerified).toEqual([
      { kind: 'contribution', name: 'Fixture levy', party: 'employer', reason: 'missing', ruleId: null },
    ]);
  });

  it('marks only the missing party when the other party has a rule', () => {
    const noEmployer = fixtureRules.filter((r) => r.id !== 'fx-pension-er-2027');
    const s = select(june2027, 'household', 'regular', noEmployer);
    expect(s.rateNotVerified).toEqual([
      { kind: 'contribution', name: 'Fixture pension', party: 'employer', reason: 'missing', ruleId: null },
    ]);
  });

  it('reports nothing missing when there are no requirements', () => {
    expect(select({ year: 2020, month: 1 }, 'household', 'regular', fixtureRules, []).rateNotVerified).toEqual([]);
  });
});

describe('selectRules: public holidays', () => {
  it('returns a holiday rule only for the month its date falls in', () => {
    expect(select({ year: 2027, month: 2 }).ruleIds).toContain('fx-holiday-a-2027');
    expect(select({ year: 2027, month: 3 }).ruleIds).not.toContain('fx-holiday-a-2027');
    expect(select({ year: 2027, month: 5 }).ruleIds).toContain('fx-holiday-b-2027');
  });

  it('reports an unverified holiday in its own month only', () => {
    const rules = fixtureRules.map((r) => (r.id === 'fx-holiday-a-2027' ? { ...r, verified: false } : r)) as StatutoryRule[];
    const feb = select({ year: 2027, month: 2 }, 'household', 'regular', rules);
    expect(feb.rateNotVerified.map((r) => r.ruleId)).toEqual(['fx-holiday-a-2027']);
    expect(feb.ruleIds).not.toContain('fx-holiday-a-2027');
    expect(select({ year: 2027, month: 3 }, 'household', 'regular', rules).rateNotVerified).toEqual([]);
  });

  it('does not return a holiday whose list is not in force for the month', () => {
    expect(select({ year: 2028, month: 2 }).ruleIds).not.toContain('fx-holiday-a-2027');
  });
});

describe('selectRules: bad input', () => {
  it('rejects an invalid rules list and returns the errors', () => {
    const bad = [{ ...fixtureRules[0]!, rate: '5' }];
    const r = selectRules(bad as StatutoryRule[], june2027, 'household', 'regular');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe('rateOutOfRange');
  });

  it('rejects a bad month and a bad category together with the rules errors', () => {
    const r = selectRules(fixtureRules, { year: 2027, month: 13 }, 'charity' as EmployerType, 'regular');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code).sort()).toEqual(['invalidChoice', 'invalidMonth']);
  });
});
