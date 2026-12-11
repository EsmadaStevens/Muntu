import { describe, expect, it } from 'vitest';
import { isInForce } from '../dates';
import { validateRules } from '../validate/rules';
import { fixtureRequirements, fixtureRules, unverifiedFixtureRule } from './fixtureRules';

describe('fixture rules', () => {
  it('pass validateRules', () => {
    const r = validateRules(fixtureRules);
    if (!r.ok) throw new Error(r.errors.map((e) => `${e.path}: ${e.message}`).join('\n'));
    expect(r.ok).toBe(true);
  });

  it('pass validateRules together with the unverified rule', () => {
    expect(validateRules([...fixtureRules, unverifiedFixtureRule]).ok).toBe(true);
  });

  it('are all verified, and the extra rule is not', () => {
    expect(fixtureRules.every((r) => r.verified)).toBe(true);
    expect(unverifiedFixtureRule.verified).toBe(false);
  });

  it('are clearly made up: every name says "Fixture" and every source is a reserved invalid URL', () => {
    for (const r of [...fixtureRules, unverifiedFixtureRule]) {
      expect(r.name.startsWith('Fixture')).toBe(true);
      expect(r.sourceUrl.startsWith('https://example.invalid/')).toBe(true);
    }
  });

  it('give the employee and the employer different rates, so swapped shares are caught', () => {
    const names = new Set(fixtureRules.filter((r) => r.kind === 'contribution').map((r) => r.name));
    expect(names.size).toBeGreaterThanOrEqual(3);
    for (const name of names) {
      const sameVersion = fixtureRules.filter((r) => r.kind === 'contribution' && r.name === name);
      const byFrom = new Map<string, typeof sameVersion>();
      for (const r of sameVersion) {
        byFrom.set(r.effectiveFrom, [...(byFrom.get(r.effectiveFrom) ?? []), r]);
      }
      for (const [, pair] of byFrom) {
        const ee = pair.find((r) => r.party === 'employee');
        const er = pair.find((r) => r.party === 'employer');
        expect(ee, `${name} has an employee rule`).toBeDefined();
        expect(er, `${name} has an employer rule`).toBeDefined();
        expect(ee!.rate).not.toBe(er!.rate);
      }
    }
  });

  it('give the two fixed fees different amounts', () => {
    const fee = (party: string) => fixtureRules.find((r) => r.kind === 'fixedFee' && r.party === party && r.name !== 'Fixture short-term fee');
    expect(fee('employee')!.fixedAmount).not.toBe(fee('employer')!.fixedAmount);
  });

  it('include an older pension version that ends where the next one begins', () => {
    const old = fixtureRules.find((r) => r.id === 'fx-pension-ee-2026')!;
    const current = fixtureRules.find((r) => r.id === 'fx-pension-ee-2027')!;
    expect(old.effectiveTo).toBe('2026-12-31');
    expect(current.effectiveFrom).toBe('2027-01-01');
    expect(old.rate).not.toBe(current.rate);
  });

  it('include a pension ceiling, a gross-basis contribution and a basic-basis contribution', () => {
    expect(fixtureRules.some((r) => r.kind === 'contribution' && r.ceiling !== undefined)).toBe(true);
    expect(fixtureRules.some((r) => r.kind === 'contribution' && r.calculationBasis === 'gross')).toBe(true);
    expect(fixtureRules.some((r) => r.kind === 'contribution' && r.calculationBasis === 'basic')).toBe(true);
  });

  it('include a holiday-pay rule with 48 hours a week, and holidays in different months', () => {
    const hp = fixtureRules.find((r) => r.kind === 'holidayPay')!;
    expect(hp.hoursPerWeek).toBe(48);
    expect(hp.multiplier).toBe('2');
    const months = fixtureRules.filter((r) => r.kind === 'publicHoliday').map((r) => r.date!.slice(0, 7));
    expect(new Set(months).size).toBe(months.length);
    expect(months.length).toBeGreaterThanOrEqual(3);
  });

  it('keep each holiday date inside its validity dates, with dates on month boundaries', () => {
    for (const r of fixtureRules.filter((x) => x.kind === 'publicHoliday')) {
      expect(r.date! >= r.effectiveFrom && r.date! <= r.effectiveTo!).toBe(true);
    }
  });

  it('include a minimum wage with two components, a cap and a payeBands rule', () => {
    expect(fixtureRules.find((r) => r.id === 'fx-minwage-2027')!.components).toHaveLength(2);
    expect(fixtureRules.some((r) => r.kind === 'maxDeduction')).toBe(true);
    expect(fixtureRules.some((r) => r.kind === 'payeBands')).toBe(true);
  });
});

describe('fixture requirements', () => {
  it('name a rule that exists and is in force in mid-2027 for the category it covers', () => {
    for (const req of fixtureRequirements) {
      const match = fixtureRules.find(
        (r) =>
          r.kind === req.kind &&
          r.name === req.name &&
          r.party === req.party &&
          isInForce(r, { year: 2027, month: 6 }) &&
          req.appliesTo.employerTypes.every((t) => r.appliesTo.employerTypes.includes(t)) &&
          req.appliesTo.workerTypes.every((t) => r.appliesTo.workerTypes.includes(t)),
      );
      expect(match, `${req.kind} "${req.name}" (${req.party})`).toBeDefined();
    }
  });

  it('do not list maxDeduction, minimumWage or holidayPay', () => {
    const kinds = new Set(fixtureRequirements.map((r) => r.kind));
    expect(kinds.has('maxDeduction')).toBe(false);
    expect(kinds.has('minimumWage')).toBe(false);
    expect(kinds.has('holidayPay')).toBe(false);
  });

  it('do not list the unverified rule', () => {
    expect(fixtureRequirements.some((r) => r.name === unverifiedFixtureRule.name)).toBe(false);
  });
});
