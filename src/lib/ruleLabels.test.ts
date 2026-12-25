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
      "Workers' Compensation assessment (employer pays)",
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