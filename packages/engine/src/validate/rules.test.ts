import { describe, expect, it } from 'vitest';
import { validateRules } from './rules';
import type { StatutoryRule } from '../types';

// Small valid rules, one per kind, used only in these tests. The shared fixture rules
// come later (Task 6). All rates and amounts here are made up.
const base = {
  appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] },
  effectiveFrom: '2027-01-01',
  sourceUrl: 'https://example.invalid/test',
  verified: false,
} as const;

function rule(over: Record<string, unknown>): StatutoryRule {
  return { ...base, ...over } as unknown as StatutoryRule;
}

const valid: Record<string, StatutoryRule> = {
  contribution: rule({ id: 'c1', name: 'Test contribution', kind: 'contribution', party: 'employee', rate: '0.05', calculationBasis: 'basic' }),
  fixedFee: rule({ id: 'f1', name: 'Test fee', kind: 'fixedFee', party: 'employer', fixedAmount: 1000 }),
  minimumWage: rule({ id: 'm1', name: 'Test minimum', kind: 'minimumWage', components: [{ name: 'basic', minimum: 100000 }] }),
  payeBands: rule({ id: 'p1', name: 'Test bands', kind: 'payeBands', bands: [{ from: 0, to: 100000, rate: '0.1' }] }),
  publicHoliday: rule({ id: 'h1', name: 'Test holiday', kind: 'publicHoliday', date: '2027-03-12', effectiveTo: '2027-12-31' }),
  holidayPay: rule({ id: 'hp1', name: 'Test holiday pay', kind: 'holidayPay', multiplier: '2', hoursPerWeek: 48 }),
  maxDeduction: rule({ id: 'x1', name: 'Test cap', kind: 'maxDeduction', rate: '0.4', calculationBasis: 'gross' }),
};

function errorsOf(rules: unknown) {
  const r = validateRules(rules);
  return r.ok ? [] : r.errors;
}

function codesOf(rules: unknown) {
  return errorsOf(rules).map((e) => e.code);
}

describe('validateRules: accepts good data', () => {
  it('accepts one valid rule of every kind', () => {
    const r = validateRules(Object.values(valid));
    expect(r.ok).toBe(true);
  });

  it('accepts an empty list', () => {
    expect(validateRules([]).ok).toBe(true);
  });

  it('returns the same rules and does not change them', () => {
    const list = Object.values(valid);
    const copy = JSON.parse(JSON.stringify(list));
    const r = validateRules(list);
    expect(list).toEqual(copy);
    if (r.ok) expect(r.value).toBe(list);
  });

  it.each(['0', '1', '0.5', '0.000001', '1.000000'])('accepts the rate %s', (rate) => {
    const r = validateRules([{ ...valid.contribution!, rate }]);
    expect(r.ok).toBe(true);
  });
});

describe('validateRules: shape', () => {
  it('rejects something that is not a list', () => {
    expect(codesOf({})).toEqual(['ruleFieldMissing']);
    expect(codesOf(null)).toEqual(['ruleFieldMissing']);
  });

  it('rejects an item that is not a record', () => {
    expect(codesOf([5])).toEqual(['ruleFieldMissing']);
    expect(codesOf([null])).toEqual(['ruleFieldMissing']);
  });

  it('rejects a duplicate id and names both places', () => {
    const e = errorsOf([valid.contribution, { ...valid.fixedFee, id: 'c1' }]);
    expect(e.map((x) => x.code)).toEqual(['duplicateRuleId']);
    expect(e[0]?.message).toContain('"c1"');
    expect(e[0]?.path).toBe('rules[1].id');
  });

  it('rejects an unknown kind', () => {
    expect(codesOf([{ ...valid.contribution, kind: 'bonus' }])).toContain('ruleFieldMissing');
  });

  it('rejects an empty name, id or source URL', () => {
    expect(errorsOf([{ ...valid.contribution, name: '' }]).map((e) => e.path)).toContain('rules[0].name');
    expect(errorsOf([{ ...valid.contribution, id: '' }]).map((e) => e.path)).toContain('rules[0].id');
    expect(errorsOf([{ ...valid.contribution, sourceUrl: '  ' }]).map((e) => e.path)).toContain('rules[0].sourceUrl');
  });

  it('rejects a missing verified flag', () => {
    const { verified: _verified, ...rest } = valid.contribution as unknown as Record<string, unknown>;
    expect(errorsOf([rest]).map((e) => e.path)).toContain('rules[0].verified');
  });

  it('rejects an empty or missing appliesTo', () => {
    expect(errorsOf([{ ...valid.contribution, appliesTo: { employerTypes: [], workerTypes: ['regular'] } }]).map((e) => e.path)).toContain(
      'rules[0].appliesTo.employerTypes',
    );
    expect(errorsOf([{ ...valid.contribution, appliesTo: { employerTypes: ['household'], workerTypes: [] } }]).map((e) => e.path)).toContain(
      'rules[0].appliesTo.workerTypes',
    );
    expect(errorsOf([{ ...valid.contribution, appliesTo: undefined }]).map((e) => e.path)).toContain('rules[0].appliesTo');
    expect(codesOf([{ ...valid.contribution, appliesTo: { employerTypes: ['charity'], workerTypes: ['regular'] } }])).toContain('ruleFieldMissing');
  });
});

describe('validateRules: dates (D1)', () => {
  it('rejects an end date before the start date', () => {
    const e = errorsOf([{ ...valid.contribution, effectiveFrom: '2027-06-01', effectiveTo: '2027-03-31' }]);
    expect(e.map((x) => x.code)).toEqual(['ruleDatesInvalid']);
  });

  it('rejects a date that is not a real date', () => {
    expect(codesOf([{ ...valid.contribution, effectiveFrom: '2027-02-30' }])).toEqual(['invalidDate']);
    expect(codesOf([{ ...valid.contribution, effectiveTo: 'soon' }])).toEqual(['invalidDate']);
  });

  it.each(Object.keys(valid))('rejects a %s rule that starts mid-month', (kind) => {
    const rules = [{ ...valid[kind]!, effectiveFrom: '2027-01-15', effectiveTo: kind === 'publicHoliday' ? '2027-12-31' : undefined }];
    expect(codesOf(rules)).toContain('ruleDatesNotMonthAligned');
  });

  it.each(Object.keys(valid))('rejects a %s rule that ends mid-month', (kind) => {
    const rules = [{ ...valid[kind]!, effectiveTo: '2027-06-15' }];
    expect(codesOf(rules)).toContain('ruleDatesNotMonthAligned');
  });

  it('accepts the last day of February in a leap year and a normal year', () => {
    expect(validateRules([{ ...valid.contribution, effectiveTo: '2028-02-29' }]).ok).toBe(true);
    expect(validateRules([{ ...valid.contribution, effectiveTo: '2027-02-28' }]).ok).toBe(true);
    expect(codesOf([{ ...valid.contribution, effectiveTo: '2027-02-27' }])).toEqual(['ruleDatesNotMonthAligned']);
  });

  it('accepts a one-month rule', () => {
    expect(validateRules([{ ...valid.contribution, effectiveFrom: '2027-03-01', effectiveTo: '2027-03-31' }]).ok).toBe(true);
  });

  it('names the date and what is wrong, in plain English', () => {
    const e = errorsOf([{ ...valid.contribution, effectiveFrom: '2027-01-15' }]);
    expect(e[0]?.message).toBe(
      'Rule "c1" (Test contribution) starts on 2027-01-15. A rule must start on the first day of a month.',
    );
  });
});

describe('validateRules: rates and numbers', () => {
  it.each([
    ['above 1', '1.5', 'rateOutOfRange'],
    ['just above 1', '1.000001', 'rateOutOfRange'],
    ['negative', '-0.1', 'invalidDecimal'],
    ['a number, not a string', 0.05, 'invalidDecimal'],
    ['an exponent', '5e-2', 'invalidDecimal'],
    ['empty', '', 'invalidDecimal'],
    ['too many places', '0.1234567', 'invalidDecimal'],
  ])('rejects a rate that is %s', (_label, rate, code) => {
    const e = errorsOf([{ ...valid.contribution, rate }]);
    expect(e.map((x) => x.code)).toEqual([code]);
    expect(e[0]?.path).toBe('rules[0].rate');
  });

  it('puts the bad rate in the message', () => {
    const e = errorsOf([{ ...valid.contribution, rate: '1.5' }]);
    expect(e[0]?.message).toContain('"1.5"');
    expect(e[0]?.message).toContain('0 to 1');
  });

  it('rejects a bad rate on a band', () => {
    const e = errorsOf([{ ...valid.payeBands, bands: [{ from: 0, to: 100, rate: '2' }] }]);
    expect(e.map((x) => x.code)).toEqual(['rateOutOfRange']);
  });

  it('rejects a negative multiplier and accepts 0 and decimals', () => {
    expect(codesOf([{ ...valid.holidayPay, multiplier: '-1' }])).toEqual(['invalidDecimal']);
    expect(validateRules([{ ...valid.holidayPay, multiplier: '0' }]).ok).toBe(true);
    expect(validateRules([{ ...valid.holidayPay, multiplier: '1.5' }]).ok).toBe(true);
    expect(validateRules([{ ...valid.holidayPay, multiplier: '3' }]).ok).toBe(true); // above 1 is allowed
  });

  it.each([0, 1.5, -48, 169, '48'])('rejects hours per week of %s', (hoursPerWeek) => {
    expect(codesOf([{ ...valid.holidayPay, hoursPerWeek }])).toEqual(['valueOutOfRange']);
  });

  it('checks standard day hours', () => {
    expect(validateRules([{ ...valid.holidayPay, standardDayHours: '8' }]).ok).toBe(true);
    expect(codesOf([{ ...valid.holidayPay, standardDayHours: '25' }])).toEqual(['valueOutOfRange']);
    expect(codesOf([{ ...valid.holidayPay, standardDayHours: '0' }])).toEqual(['valueOutOfRange']);
    expect(codesOf([{ ...valid.holidayPay, standardDayHours: 'eight' }])).toEqual(['invalidDecimal']);
  });

  it('rejects a negative or fractional fixed amount and ceiling', () => {
    expect(codesOf([{ ...valid.fixedFee, fixedAmount: -1 }])).toEqual(['negativeMoney']);
    expect(codesOf([{ ...valid.fixedFee, fixedAmount: 10.5 }])).toEqual(['notWholeNumber']);
    expect(codesOf([{ ...valid.contribution, ceiling: -5 }])).toEqual(['negativeMoney']);
    expect(validateRules([{ ...valid.contribution, ceiling: 0 }]).ok).toBe(true);
  });

  it('rejects duplicate component names and bad component minimums', () => {
    const comps = [
      { name: 'basic', minimum: 100 },
      { name: 'basic', minimum: 200 },
    ];
    expect(codesOf([{ ...valid.minimumWage, components: comps }])).toEqual(['duplicateValue']);
    expect(codesOf([{ ...valid.minimumWage, components: [{ name: 'basic', minimum: -1 }] }])).toEqual(['negativeMoney']);
  });

  it('rejects a band that ends before it starts', () => {
    expect(codesOf([{ ...valid.payeBands, bands: [{ from: 500, to: 100, rate: '0.1' }] }])).toEqual(['valueOutOfRange']);
  });
});

describe('validateRules: verification', () => {
  it('accepts a verified rule that says when and by whom', () => {
    const r = [{ ...valid.contribution, verified: true, verifiedAt: '2027-01-05', verifiedBy: 'Test Reviewer' }];
    expect(validateRules(r).ok).toBe(true);
  });

  it('rejects a verified rule with no verifiedAt', () => {
    const e = errorsOf([{ ...valid.contribution, verified: true, verifiedBy: 'Test Reviewer' }]);
    expect(e.map((x) => x.path)).toEqual(['rules[0].verifiedAt']);
  });

  it('rejects a verified rule with no verifiedBy', () => {
    const e = errorsOf([{ ...valid.contribution, verified: true, verifiedAt: '2027-01-05' }]);
    expect(e.map((x) => x.path)).toEqual(['rules[0].verifiedBy']);
  });

  it('rejects a verified rule with an invalid verifiedAt', () => {
    const e = errorsOf([{ ...valid.contribution, verified: true, verifiedAt: 'today', verifiedBy: 'A' }]);
    expect(e.map((x) => x.path)).toEqual(['rules[0].verifiedAt']);
  });

  it('does not ask an unverified rule for verifiedAt or verifiedBy', () => {
    expect(validateRules([valid.contribution]).ok).toBe(true);
  });
});

describe('validateRules: the fields each kind needs', () => {
  const needs: [string, string][] = [
    ['contribution', 'party'],
    ['contribution', 'rate'],
    ['contribution', 'calculationBasis'],
    ['fixedFee', 'party'],
    ['fixedFee', 'fixedAmount'],
    ['minimumWage', 'components'],
    ['payeBands', 'bands'],
    ['publicHoliday', 'date'],
    ['holidayPay', 'multiplier'],
    ['holidayPay', 'hoursPerWeek'],
    ['maxDeduction', 'rate'],
  ];

  it.each(needs)('a %s rule without %s is rejected', (kind, field) => {
    const copy = { ...(valid[kind] as unknown as Record<string, unknown>) };
    delete copy[field];
    const e = errorsOf([copy]);
    expect(e.map((x) => x.code)).toContain('ruleFieldMissing');
    expect(e.map((x) => x.path)).toContain(`rules[0].${field}`);
  });

  it('a minimumWage rule may have just a fixed amount', () => {
    const r = { ...valid.minimumWage, components: undefined, fixedAmount: 250000 };
    expect(validateRules([r]).ok).toBe(true);
  });

  it('a minimumWage rule with an empty components list and no fixed amount is rejected', () => {
    expect(codesOf([{ ...valid.minimumWage, components: [] }])).toEqual(['ruleFieldMissing']);
  });

  it('a maxDeduction rule needs a rate or a fixed amount', () => {
    const neither = { ...valid.maxDeduction, rate: undefined, calculationBasis: undefined };
    const e = errorsOf([neither]);
    expect(e.map((x) => x.code)).toEqual(['ruleFieldMissing']);
    expect(e[0]?.message).toContain('a rate or a fixed amount');
  });

  it('a maxDeduction rule with only a fixed amount is accepted', () => {
    const r = { ...valid.maxDeduction, rate: undefined, calculationBasis: undefined, fixedAmount: 50000 };
    expect(validateRules([r]).ok).toBe(true);
  });

  it('a maxDeduction rule with a rate needs a basis', () => {
    expect(errorsOf([{ ...valid.maxDeduction, calculationBasis: undefined }]).map((e) => e.path)).toEqual(['rules[0].calculationBasis']);
  });

  it('rejects a bad party or basis', () => {
    expect(codesOf([{ ...valid.contribution, party: 'both' }])).toContain('ruleFieldMissing');
    expect(codesOf([{ ...valid.contribution, calculationBasis: 'net' }])).toContain('ruleFieldMissing');
  });
});

describe('validateRules: public holiday dates (D6)', () => {
  const holiday = valid.publicHoliday!;

  it('accepts a date inside the validity dates, including both ends', () => {
    expect(validateRules([{ ...holiday, date: '2027-01-01' }]).ok).toBe(true);
    expect(validateRules([{ ...holiday, date: '2027-12-31' }]).ok).toBe(true);
  });

  it('rejects a date before the rule starts', () => {
    expect(codesOf([{ ...holiday, date: '2026-12-31' }])).toEqual(['holidayDateOutsideRule']);
  });

  it('rejects a date after the rule ends', () => {
    expect(codesOf([{ ...holiday, date: '2028-01-01' }])).toEqual(['holidayDateOutsideRule']);
  });

  it('rejects a date that is not a real date', () => {
    expect(codesOf([{ ...holiday, date: '2027-02-30' }])).toEqual(['invalidDate']);
  });

  it('with no end date, only checks the start', () => {
    const open = { ...holiday, effectiveTo: undefined, date: '2035-05-05' };
    expect(validateRules([open]).ok).toBe(true);
    expect(codesOf([{ ...open, date: '2026-05-05' }])).toEqual(['holidayDateOutsideRule']);
  });
});

describe('validateRules: overlapping versions (D12)', () => {
  const v1 = { ...valid.contribution!, id: 'c1', effectiveFrom: '2027-01-01', effectiveTo: '2027-06-30' };
  const v2 = { ...valid.contribution!, id: 'c2', effectiveFrom: '2027-07-01' };

  it('accepts adjacent versions', () => {
    expect(validateRules([v1, v2]).ok).toBe(true);
  });

  it('rejects overlapping versions and names both', () => {
    const e = errorsOf([{ ...v1, effectiveTo: '2027-07-31' }, v2]);
    expect(e.map((x) => x.code)).toEqual(['ambiguousRules']);
    expect(e[0]?.message).toContain('"c1"');
    expect(e[0]?.message).toContain('"c2"');
  });

  it('rejects two open-ended versions', () => {
    expect(codesOf([{ ...v1, effectiveTo: undefined }, v2])).toEqual(['ambiguousRules']);
  });

  it('allows the same name for different parties', () => {
    const employer = { ...v1, id: 'c3', party: 'employer' };
    expect(validateRules([v1, employer]).ok).toBe(true);
  });

  it('allows overlapping versions for categories that do not intersect', () => {
    const shortTerm = { ...v1, id: 'c4', appliesTo: { employerTypes: ['household'], workerTypes: ['shortTerm'] } };
    expect(validateRules([v1, shortTerm]).ok).toBe(true);
    const business = { ...v1, id: 'c5', appliesTo: { employerTypes: ['business'], workerTypes: ['regular'] } };
    expect(validateRules([v1, business]).ok).toBe(true);
  });

  it('rejects overlapping versions when categories partly intersect', () => {
    const both = { ...v1, id: 'c6', appliesTo: { employerTypes: ['household', 'business'], workerTypes: ['regular', 'shortTerm'] } };
    expect(codesOf([v1, both])).toEqual(['ambiguousRules']);
  });

  it('allows the same name for different kinds', () => {
    const fee = { ...valid.fixedFee!, id: 'f9', name: v1.name, party: 'employee' };
    expect(validateRules([v1, fee]).ok).toBe(true);
  });

  it('rejects two holidays with the same name whose validity overlaps', () => {
    const a = { ...valid.publicHoliday!, id: 'h1', date: '2027-03-12' };
    const b = { ...valid.publicHoliday!, id: 'h2', date: '2027-03-13' };
    expect(codesOf([a, b])).toEqual(['ambiguousRules']);
  });

  it('allows the same holiday name in different years', () => {
    const a = { ...valid.publicHoliday!, id: 'h1', effectiveFrom: '2027-01-01', effectiveTo: '2027-12-31', date: '2027-03-12' };
    const b = { ...valid.publicHoliday!, id: 'h2', effectiveFrom: '2028-01-01', effectiveTo: '2028-12-31', date: '2028-03-12' };
    expect(validateRules([a, b]).ok).toBe(true);
  });
});

describe('validateRules: error reporting', () => {
  it('reports every problem together', () => {
    const bad = [
      { ...valid.contribution, rate: '2', effectiveFrom: '2027-01-15' },
      { ...valid.fixedFee, id: 'c1', fixedAmount: -1 },
      { ...valid.holidayPay, hoursPerWeek: 0 },
    ];
    const codes = codesOf(bad);
    expect(codes).toContain('rateOutOfRange');
    expect(codes).toContain('ruleDatesNotMonthAligned');
    expect(codes).toContain('duplicateRuleId');
    expect(codes).toContain('negativeMoney');
    expect(codes).toContain('valueOutOfRange');
  });

  it('never returns a value together with errors', () => {
    const r = validateRules([{ ...valid.contribution, rate: '2' }]);
    expect(r.ok).toBe(false);
    expect('value' in r).toBe(false);
  });

  it('every message is a short sentence with no code in it', () => {
    const bad = [{ ...valid.contribution, rate: '2', effectiveFrom: '2027-01-15', sourceUrl: '' }];
    for (const e of errorsOf(bad)) {
      expect(e.message.length).toBeGreaterThan(10);
      expect(e.message.endsWith('.')).toBe(true);
      expect(e.path.startsWith('rules[0]')).toBe(true);
    }
  });
});
