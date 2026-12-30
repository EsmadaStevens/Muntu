import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ngwee } from '@muntu/engine';
import type { RuleRequirement, StatutoryRule } from '@muntu/engine';
import { describe, expect, it } from 'vitest';
import { checkRules, REQUIRED_HEADINGS } from './rulesCheck';
import { zmRateGuards, zmRequirements, zmRules, zmSeparateAllowances } from './zm';

const sourcesMd = readFileSync(join(__dirname, 'zm.sources.md'), 'utf8');

describe('rules/zm.ts and zm.sources.md', () => {
  it('pass every check', () => {
    expect(checkRules(zmRules, zmRequirements, sourcesMd)).toEqual([]);
  });

  it('has rules (an empty file would pass the checks above for the wrong reason)', () => {
    expect(zmRules.length).toBeGreaterThan(0);
  });

  it('verifies exactly the rules the owner verified, by name and date, and none of the public holidays', () => {
    const verified = zmRules.filter((r) => r.verified);
    expect(verified.map((r) => r.id).sort()).toEqual([
      'zm-holidaypay-2020-01',
      'zm-maxdeduction-none-2020-01',
      'zm-minwage-domestic-2024-01',
      'zm-napsa-ee-2024-01',
      'zm-napsa-ee-2025-01',
      'zm-napsa-ee-2026-01',
      'zm-napsa-ee-2027-01',
      'zm-napsa-er-2024-01',
      'zm-napsa-er-2025-01',
      'zm-napsa-er-2026-01',
      'zm-napsa-er-2027-01',
      'zm-nhima-ee-2019-10',
      'zm-nhima-er-2019-10',
      'zm-wcfcb-domestic-2021-04',
    ]);
    for (const r of verified) {
      expect(r.verifiedBy, r.id).toBe('Esmada Zimba');
      expect(r.verifiedAt, r.id).toBe(['zm-napsa-ee-2025-01', 'zm-napsa-er-2025-01', 'zm-napsa-ee-2026-01', 'zm-napsa-er-2026-01'].includes(r.id) ? '2026-12-22' : r.id === 'zm-maxdeduction-none-2020-01' ? '2026-12-26' : '2026-12-21');
    }
    expect(zmRules.filter((r) => r.kind === 'publicHoliday' && r.verified)).toEqual([]);
  });

  it('NAPSA is 5% on gross for each side, one rule a year, with the ceilings NAPSA publishes for 2025 and 2026', () => {
    const napsa = zmRules.filter((r) => r.name === 'NAPSA contribution');
    expect(napsa).toHaveLength(8);
    for (const r of napsa) {
      expect(r.rate, r.id).toBe('0.05');
      expect(r.calculationBasis, r.id).toBe('gross');
    }
    const byYear = (year: string, party: string) => napsa.find((r) => r.effectiveFrom === `${year}-01-01` && r.party === party)!;
    for (const party of ['employee', 'employer']) {
      expect(byYear('2024', party).ceiling).toBeUndefined();
      expect(byYear('2024', party).effectiveTo).toBe('2024-12-31');
      // The ceiling is the most pay the 5% is worked out on: K34,164.00 gives at most K1,708.20 each side.
      expect(byYear('2025', party).ceiling).toBe(3_416_400);
      expect(byYear('2025', party).effectiveTo).toBe('2025-12-31');
      expect(byYear('2026', party).ceiling).toBe(3_723_600);
      expect(byYear('2026', party).effectiveTo).toBe('2026-12-31');
      expect(byYear('2027', party).ceiling).toBeUndefined();
      expect(byYear('2027', party).effectiveTo).toBeUndefined();
    }
    expect((3_416_400 * 5) / 100).toBe(170_820);
    expect((3_723_600 * 5) / 100).toBe(186_180);
  });

  it('the NAPSA sources: the 2025 and 2026 ceilings point at NAPSA\'s own pages, the other years at the FAQ', () => {
    const url = (year: string) => zmRules.find((r) => r.id === `zm-napsa-ee-${year}-01`)!.sourceUrl;
    expect(url('2025')).toBe('https://www.napsa.co.zm/news/details?id=df81c3bb-5416-4a43-b521-73923e0ccf93');
    expect(url('2026')).toBe('https://www.napsa.co.zm/self-service/calculators');
    expect(url('2024')).toBe('https://napsa.co.zm/faq/Domestic%20Workers');
    expect(url('2027')).toBe('https://napsa.co.zm/faq/Domestic%20Workers');
  });

  it('where the NAPSA ceiling is not known (2024, and 2027 on) a guard withholds the rule above a gross pay; the old K37,000 guard is gone', () => {
    expect(zmRateGuards).toEqual([
      { kind: 'contribution', ruleName: 'NAPSA contribution', withholdWhenGrossAbove: 2_981_600, effectiveFrom: '2024-01-01', effectiveTo: '2024-12-31' },
      { kind: 'contribution', ruleName: 'NAPSA contribution', withholdWhenGrossAbove: 3_723_600, effectiveFrom: '2027-01-01' },
      { kind: 'holidayPay', ruleName: 'Holiday pay', withholdForGuardWithHolidays: true },
    ]);
    expect(zmRateGuards.some((g) => g.withholdWhenGrossAbove === 3_700_000)).toBe(false);
    // 2025 and 2026 have a ceiling on the rule, so they have no guard.
    expect(zmRateGuards.some((g) => (g.effectiveFrom ?? '') >= '2025-01-01' && (g.effectiveTo ?? '9999') <= '2026-12-31')).toBe(false);
  });

  it('the minimum wage rule is basic at least K1,100 only: the K1,300 total no longer applies, and the K200 transport is added by the app only when the worker lives beyond 3 km with no transport (SI 49 para 6)', () => {
    const rule = zmRules.find((r) => r.kind === 'minimumWage')!;
    expect(rule.components?.map((c) => [c.name, c.minimum])).toEqual([['basic', 110000]]);
    expect(rule.fixedAmount).toBeUndefined();
    expect(zmSeparateAllowances).toEqual([{ component: 'transport', ngwee: 20000 }]);
  });
  it('requires NAPSA, NHIMA, Workers\' Compensation and holiday pay as well as the minimum wage', () => {
    const wanted = [
      'minimumWage|Domestic worker minimum wage|',
      'contribution|NAPSA contribution|employee',
      'contribution|NAPSA contribution|employer',
      'contribution|NHIMA contribution|employee',
      'contribution|NHIMA contribution|employer',
      "fixedFee|Workers' Compensation assessment|employer",
      'holidayPay|Holiday pay|',
    ];
    const have = zmRequirements.map((r) => `${r.kind}|${r.name}|${r.party ?? ''}`);
    for (const w of wanted) expect(have, w).toContain(w);
  });

  it('requires no maxDeduction rule', () => {
    expect(zmRequirements.filter((r) => r.kind === 'maxDeduction')).toEqual([]);
  });

  it('lists the headings the user decides from', () => {
    for (const h of REQUIRED_HEADINGS) expect(sourcesMd).toContain(h);
  });
});

// The checks must be able to fail. Each sample breaks one thing and must report it.
describe('checkRules catches broken samples', () => {
  const base: StatutoryRule = {
    id: 'sample-1',
    name: 'Sample minimum wage',
    kind: 'minimumWage',
    components: [{ name: 'basic', minimum: ngwee(100) }],
    appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] },
    effectiveFrom: '2026-01-01',
    sourceUrl: 'https://www.parliament.gov.zm/sample',
    verified: false,
  };
  const req: RuleRequirement = {
    kind: 'minimumWage',
    name: 'Sample minimum wage',
    appliesTo: base.appliesTo,
  };
  const md = `sample-1\n${REQUIRED_HEADINGS.join('\n\n')}\n`;
  const run = (rules: StatutoryRule[], reqs: RuleRequirement[] = [req], text = md) =>
    checkRules(rules, reqs, text).join('\n');

  it('accepts the good sample', () => {
    expect(run([base])).toBe('');
  });
  it('rejects an http link', () => {
    expect(run([{ ...base, sourceUrl: 'http://example.org/x' }])).toContain('https');
  });
  it('rejects a link that is not a URL', () => {
    expect(run([{ ...base, sourceUrl: 'not a url' }])).toContain('https');
  });
  it('rejects verified without verifiedBy and verifiedAt', () => {
    const out = run([{ ...base, verified: true }]);
    expect(out).toContain('without verifiedBy');
    expect(out).toContain('without verifiedAt');
  });
  it('accepts a fully verified rule', () => {
    expect(run([{ ...base, verified: true, verifiedBy: 'A. Person', verifiedAt: '2026-12-01' }])).toBe('');
  });
  it('rejects an unverified rule that carries verification fields', () => {
    const out = run([{ ...base, verifiedBy: 'A. Person', verifiedAt: '2026-12-01' }]);
    expect(out).toContain('has verifiedBy');
    expect(out).toContain('has verifiedAt');
  });
  it('rejects duplicate ids', () => {
    expect(run([base, { ...base }])).toContain('duplicate id');
  });
  it('rejects a component name that is not allowed', () => {
    expect(run([{ ...base, components: [{ name: 'bonus', minimum: ngwee(100) }] }])).toContain('"bonus"');
  });
  it('rejects a mid-month start', () => {
    expect(run([{ ...base, effectiveFrom: '2026-01-15' }])).toContain('validateRules');
  });
  it('rejects a mid-month end', () => {
    expect(run([{ ...base, effectiveTo: '2026-06-15' }])).toContain('validateRules');
  });
  it('rejects a maxDeduction requirement', () => {
    expect(run([base], [req, { kind: 'maxDeduction', name: 'Cap', appliesTo: base.appliesTo }])).toContain(
      'maxDeduction',
    );
  });
  it('rejects a requirement with no rule that the checklist does not list as missing', () => {
    expect(run([base], [req, { ...req, name: 'Other' }])).toContain('does not list it as missing');
  });
  it('accepts a requirement with no rule when it is listed under Not found', () => {
    const text = `sample-1\n## Not found\n\nOther thing\n\n## Starts mid-month: needs a decision\n\n## Ends mid-month: needs a decision\n`;
    expect(run([base], [req, { ...req, name: 'Other thing' }], text)).toBe('');
  });
  it('accepts a requirement with no rule when it is listed under mid-month', () => {
    const text = `sample-1\n## Not found\n\n## Starts mid-month: needs a decision\n\nOther thing\n\n## Ends mid-month: needs a decision\n`;
    expect(run([base], [req, { ...req, name: 'Other thing' }], text)).toBe('');
  });
  it('does not accept a name mentioned only outside the missing sections', () => {
    const text = `sample-1 Other thing\n## Not found\n\n## Starts mid-month: needs a decision\n\n## Ends mid-month: needs a decision\n`;
    expect(run([base], [req, { ...req, name: 'Other thing' }], text)).toContain('does not list it as missing');
  });
  it('rejects a rule id missing from the checklist', () => {
    expect(run([base], [req], REQUIRED_HEADINGS.join('\n'))).toContain('not mentioned');
  });
  it('rejects a checklist without the decision headings', () => {
    expect(run([base], [req], 'sample-1')).toContain('## Not found');
  });
  it('rejects fixture-looking rules', () => {
    expect(run([{ ...base, sourceUrl: 'https://example.invalid/x' }])).toContain('fixture');
    expect(run([{ ...base, name: 'Fixture pension' }], [{ ...req, name: 'Fixture pension' }])).toContain('fixture');
  });
});
