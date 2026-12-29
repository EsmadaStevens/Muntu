import { zmRules, zmSourceLabels } from '@rules/zm';
import { describe, expect, it } from 'vitest';
import { rulesInForce } from './payRun';
import { ruleLines } from './ruleLabels';

const noHoliday = { holidayPay: [] };

describe('ruleLines', () => {
  const inForce = rulesInForce(zmRules, '2026-10-01', 'regular');

  it('gives one line per rule, named by its source, with NAPSA and NHIMA once each', () => {
    const lines = ruleLines(inForce, noHoliday).map((l) => l.label);
    expect(lines).toEqual([
      'Domestic worker minimum wage, SI 49 of 2023',
      'NAPSA contribution (employee and employer shares)',
      'NHIMA contribution (employee and employer shares)',
      'Holiday pay, Employment Code s.75',
      "Workers' Compensation assessment, SI 13 of 2021 (employer pays)",
      'Deduction limit, Employment Code s.68 (no statutory cap)',
    ]);
  });

  it('does not list public holidays that were not worked', () => {
    expect(inForce.some((r) => r.kind === 'publicHoliday')).toBe(true);
    expect(ruleLines(inForce, noHoliday).some((l) => /Public Holidays Act/.test(l.label))).toBe(false);
  });

  it('lists a public holiday that was worked, by its source', () => {
    const holiday = inForce.find((r) => r.kind === 'publicHoliday')!;
    const lines = ruleLines(inForce, { holidayPay: [{ ruleId: holiday.id } as never] }).map((l) => l.label);
    expect(lines).toContain(`${holiday.name}, Public Holidays Act`);
    expect(lines.filter((l) => /Public Holidays Act/.test(l))).toHaveLength(1);
  });

  it('names every worked holiday by its own name, with the Act after it, for every holiday the app holds', () => {
    const holidays = zmRules.filter((r) => r.kind === 'publicHoliday');
    expect(holidays.length).toBeGreaterThan(20);
    for (const h of holidays) {
      const one = rulesInForce(zmRules, h.effectiveFrom, 'regular').filter((r) => r.kind === 'publicHoliday' && r.id === h.id);
      const label = ruleLines(one, { holidayPay: [{ ruleId: h.id } as never] })[0]!.label;
      expect(label, h.id).toBe(`${h.name}, Public Holidays Act`);
      expect(h.name.trim().length, h.id).toBeGreaterThan(2);
      expect(label.startsWith(','), h.id).toBe(false);
    }
  });

  it('never shows a holiday line that starts with a comma, even for a rule with no name', () => {
    const holiday = inForce.find((r) => r.kind === 'publicHoliday')!;
    const nameless = { ...holiday, name: '  ' };
    expect(ruleLines([nameless], { holidayPay: [{ ruleId: holiday.id } as never] })[0]!.label).toBe('Public Holidays Act');
  });

  it('shows a rule with no known source name under its own name, and dates each line by the rule in force', () => {
    const custom = { ...inForce[0]!, id: 'x', name: 'Some other rule', kind: 'fixedFee' as const };
    const lines = ruleLines([custom], noHoliday);
    expect(lines).toEqual([{ label: 'Some other rule', dateIso: custom.effectiveFrom }]);
    expect(ruleLines(inForce, noHoliday)[1]!.dateIso).toBe(inForce.find((r) => r.name === 'NAPSA contribution')!.effectiveFrom);
  });

  it('every rule name the app holds, apart from public holidays, has a source name', () => {
    const names = new Set(zmRules.filter((r) => r.kind !== 'publicHoliday').map((r) => r.name));
    for (const n of names) expect(zmSourceLabels[n], n).toBeTruthy();
  });
});