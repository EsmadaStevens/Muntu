import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ngwee } from '@muntu/engine';
import type { RuleRequirement, StatutoryRule } from '@muntu/engine';
import { describe, expect, it } from 'vitest';
import { checkRules, REQUIRED_HEADINGS } from './rulesCheck';
import { zmRateGuards, zmRequirements, zmRules } from './zm';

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
      'zm-minwage-domestic-2024-01',
      'zm-napsa-ee-2024-01',
      'zm-napsa-er-2024-01',
      'zm-nhima-ee-2019-10',
      'zm-nhima-er-2019-10',
      'zm-wcfcb-domestic-2021-04',
    ]);
    for (const r of verified) {
      expect(r.verifiedBy, r.id).toBe('Esmada Zimba');
      expect(r.verifiedAt, r.id).toBe('2026-12-21');
    }
    expect(zmRules.filter((r) => r.kind === 'publicHoliday' && r.verified)).toEqual([]);
  });

  it('the NAPSA ceiling is not confirmed: no ceiling on the rule, and the guard withholds it above K37,000 gross', () => {
    for (const r of zmRules.filter((x) => x.name === 'NAPSA contribution')) expect(r.ceiling).toBeUndefined();
    expect(zmRateGuards).toEqual([{ kind: 'contribution', ruleName: 'NAPSA contribution', withholdWhenGrossAbove: 3_700_000 }]);
  });

  it('the minimum wage is K1,100 basic and K200 transport', () => {
    const rule = zmRules.find((r) => r.kind === 'minimumWage')!;
    expect(rule.components?.map((c) => [c.name, c.minimum])).toEqual([['basic', 110000], ['transport', 20000]]);
  });

  it('keeps every rule start on the 1st and every end on the last day of a month', () => {
    for (const r of zmRules) {
      expect(r.effectiveFrom, r.id).toMatch(/^\d{4}-\d{2}-01$/);
      if (r.effectiveTo !== undefined) {
        const [y, m] = r.effectiveTo.split('-').map(Number);
        const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
        expect(Number(r.effectiveTo.slice(8)), r.id).toBe(last);
      }
    }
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
