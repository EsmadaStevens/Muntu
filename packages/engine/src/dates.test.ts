import { describe, expect, it } from 'vitest';
import {
  compareMonths,
  daysInMonth,
  firstDay,
  isFirstOfMonth,
  isInForce,
  isIsoDate,
  isLastOfMonth,
  isValidMonth,
  lastDay,
  monthOf,
  monthsBetween,
  nextMonth,
} from './dates';

describe('daysInMonth and leap years', () => {
  it.each([
    [2024, 2, 29], // divisible by 4
    [2023, 2, 28],
    [2100, 2, 28], // divisible by 100 but not 400
    [2000, 2, 29], // divisible by 400
    [2027, 1, 31],
    [2027, 4, 30],
    [2027, 6, 30],
    [2027, 9, 30],
    [2027, 11, 30],
    [2027, 12, 31],
  ])('%i month %i has %i days', (year, month, days) => {
    expect(daysInMonth(year, month)).toBe(days);
  });
});

describe('isIsoDate', () => {
  it.each(['2027-01-01', '2028-02-29', '2027-12-31', '2000-02-29'])('accepts %s', (d) => {
    expect(isIsoDate(d)).toBe(true);
  });

  it.each([
    '2027-02-30',
    '2027-02-29', // 2027 is not a leap year
    '2100-02-29',
    '2027-13-01',
    '2027-00-10',
    '2027-01-00',
    '2027-01-32',
    '2027-1-1',
    '27-01-01',
    '2027/01/01',
    '2027-01-01T00:00:00Z',
    '0000-01-01',
    '',
    ' 2027-01-01',
  ])('rejects %s', (d) => {
    expect(isIsoDate(d)).toBe(false);
  });

  it('rejects a value that is not a string', () => {
    expect(isIsoDate(20270101)).toBe(false);
    expect(isIsoDate(null)).toBe(false);
    expect(isIsoDate(new Date(0))).toBe(false);
  });
});

describe('isValidMonth', () => {
  it('accepts a real month', () => {
    expect(isValidMonth({ year: 2027, month: 1 })).toBe(true);
    expect(isValidMonth({ year: 2027, month: 12 })).toBe(true);
  });

  it.each([
    [{ year: 2027, month: 0 }],
    [{ year: 2027, month: 13 }],
    [{ year: 2027, month: 1.5 }],
    [{ year: 2027.5, month: 1 }],
    [{ year: 0, month: 1 }],
    [{ year: 10000, month: 1 }],
    [{ year: '2027', month: 1 }],
    [{ month: 1 }],
    [null],
    [undefined],
    ['2027-01'],
  ])('rejects %j', (m) => {
    expect(isValidMonth(m)).toBe(false);
  });
});

describe('first and last day', () => {
  it('gives the first and last day of a month', () => {
    expect(firstDay({ year: 2027, month: 3 })).toBe('2027-03-01');
    expect(lastDay({ year: 2027, month: 3 })).toBe('2027-03-31');
    expect(lastDay({ year: 2028, month: 2 })).toBe('2028-02-29');
    expect(lastDay({ year: 2027, month: 2 })).toBe('2027-02-28');
    expect(lastDay({ year: 2027, month: 4 })).toBe('2027-04-30');
  });

  it('recognises month boundaries', () => {
    expect(isFirstOfMonth('2027-03-01')).toBe(true);
    expect(isFirstOfMonth('2027-03-02')).toBe(false);
    expect(isFirstOfMonth('2027-02-30')).toBe(false);
    expect(isLastOfMonth('2027-03-31')).toBe(true);
    expect(isLastOfMonth('2027-03-30')).toBe(false);
    expect(isLastOfMonth('2028-02-29')).toBe(true);
    expect(isLastOfMonth('2027-02-28')).toBe(true);
    expect(isLastOfMonth('2027-02-29')).toBe(false); // not a real date
  });

  it('finds the month of a date', () => {
    expect(monthOf('2027-10-24')).toEqual({ year: 2027, month: 10 });
  });
});

describe('month arithmetic', () => {
  it('moves to the next month across a year end', () => {
    expect(nextMonth({ year: 2027, month: 11 })).toEqual({ year: 2027, month: 12 });
    expect(nextMonth({ year: 2027, month: 12 })).toEqual({ year: 2028, month: 1 });
  });

  it('compares months', () => {
    expect(compareMonths({ year: 2027, month: 1 }, { year: 2027, month: 1 })).toBe(0);
    expect(compareMonths({ year: 2027, month: 1 }, { year: 2027, month: 2 })).toBeLessThan(0);
    expect(compareMonths({ year: 2028, month: 1 }, { year: 2027, month: 12 })).toBeGreaterThan(0);
  });

  it('lists months across a year end, both ends included', () => {
    expect(monthsBetween({ year: 2027, month: 11 }, { year: 2028, month: 2 })).toEqual([
      { year: 2027, month: 11 },
      { year: 2027, month: 12 },
      { year: 2028, month: 1 },
      { year: 2028, month: 2 },
    ]);
  });

  it('lists one month when from equals to, and none when to is before from', () => {
    expect(monthsBetween({ year: 2027, month: 5 }, { year: 2027, month: 5 })).toHaveLength(1);
    expect(monthsBetween({ year: 2027, month: 5 }, { year: 2027, month: 4 })).toEqual([]);
  });
});

describe('isInForce (D1)', () => {
  const rule = { effectiveFrom: '2027-03-01', effectiveTo: '2027-08-31' };

  it('is in force from the first month, inclusive', () => {
    expect(isInForce(rule, { year: 2027, month: 3 })).toBe(true);
  });

  it('is not in force the month before it starts', () => {
    expect(isInForce(rule, { year: 2027, month: 2 })).toBe(false);
  });

  it('is in force in its last month: effectiveTo is inclusive', () => {
    expect(isInForce(rule, { year: 2027, month: 8 })).toBe(true);
  });

  it('is not in force the month after it ends', () => {
    expect(isInForce(rule, { year: 2027, month: 9 })).toBe(false);
  });

  it('with no effectiveTo, stays in force', () => {
    const open = { effectiveFrom: '2027-03-01' };
    expect(isInForce(open, { year: 2027, month: 3 })).toBe(true);
    expect(isInForce(open, { year: 2040, month: 12 })).toBe(true);
    expect(isInForce(open, { year: 2027, month: 2 })).toBe(false);
  });

  it('covers a whole one-month rule exactly', () => {
    const oneMonth = { effectiveFrom: '2028-02-01', effectiveTo: '2028-02-29' };
    expect(isInForce(oneMonth, { year: 2028, month: 2 })).toBe(true);
    expect(isInForce(oneMonth, { year: 2028, month: 1 })).toBe(false);
    expect(isInForce(oneMonth, { year: 2028, month: 3 })).toBe(false);
  });

  it('works across a year end', () => {
    const r = { effectiveFrom: '2026-12-01', effectiveTo: '2027-01-31' };
    expect(isInForce(r, { year: 2026, month: 12 })).toBe(true);
    expect(isInForce(r, { year: 2027, month: 1 })).toBe(true);
    expect(isInForce(r, { year: 2027, month: 2 })).toBe(false);
  });
});
