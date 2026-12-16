import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createClock, fixedClock, systemClock } from './clock';
import { MONTH_NAMES, firstOfMonth, formatDate, formatMonth, isIsoDate, parseIsoDate } from './dates';
import { payInForce } from './pay';

describe('month names', () => {
  it('lists the twelve English names in order', () => {
    expect(MONTH_NAMES).toEqual([
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ]);
  });
});

describe('isIsoDate and parseIsoDate', () => {
  it.each(['2027-01-01', '2024-02-29', '2000-02-29', '1990-12-31', '2026-12-16'])('accepts %s', (d) => {
    expect(isIsoDate(d)).toBe(true);
  });
  it.each([
    '2027-02-29', '1900-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-1-1',
    '26-01-01', '2026/01/01', '', ' 2026-01-01', '2026-01-01T00:00', 'abcd-ef-gh', '2026-01-00',
  ])('rejects "%s"', (d) => {
    expect(isIsoDate(d)).toBe(false);
  });
  it('splits a date into numbers', () => {
    expect(parseIsoDate('2027-03-09')).toEqual({ year: 2027, month: 3, day: 9 });
    expect(parseIsoDate('2027-02-30')).toBeNull();
  });
});

describe('formatDate and formatMonth', () => {
  it('writes a date in words', () => {
    expect(formatDate('2027-01-01')).toBe('1 January 2027');
    expect(formatDate('2026-12-16')).toBe('16 December 2026');
    expect(formatDate('2024-02-29')).toBe('29 February 2024');
    expect(formatDate('1990-09-05')).toBe('5 September 1990');
  });
  it('writes a month in words, from any day of it', () => {
    expect(formatMonth('2027-01-01')).toBe('January 2027');
    expect(formatMonth('2026-12-31')).toBe('December 2026');
  });
  it('writes every month name', () => {
    for (let m = 1; m <= 12; m += 1) {
      const text = `2026-${String(m).padStart(2, '0')}-01`;
      expect(formatMonth(text)).toBe(`${MONTH_NAMES[m - 1]} 2026`);
    }
  });
  it('refuses a date that is not real', () => {
    expect(() => formatDate('2027-02-30')).toThrow(RangeError);
    expect(() => formatMonth('nope')).toThrow(RangeError);
  });
});

describe('firstOfMonth', () => {
  it('gives the first day of the month of a date', () => {
    expect(firstOfMonth('2026-12-16')).toBe('2026-12-01');
    expect(firstOfMonth('2026-01-01')).toBe('2026-01-01');
    expect(firstOfMonth('2024-02-29')).toBe('2024-02-01');
  });
});

describe('payInForce', () => {
  const change = (effectiveMonth: string, basic: number) => ({ effectiveMonth, basic });

  it('returns the latest change on or before the month', () => {
    const list = [change('2026-01-01', 1000), change('2026-06-01', 1200)];
    expect(payInForce(list, '2026-08-01')).toEqual({ kind: 'inForce', change: change('2026-06-01', 1200) });
  });
  it('uses the change that starts in the same month', () => {
    const list = [change('2026-01-01', 1000), change('2026-06-01', 1200)];
    expect(payInForce(list, '2026-06-01')).toEqual({ kind: 'inForce', change: change('2026-06-01', 1200) });
  });
  it('uses the earlier change the month before a later one starts', () => {
    const list = [change('2026-01-01', 1000), change('2026-06-01', 1200)];
    expect(payInForce(list, '2026-05-01')).toEqual({ kind: 'inForce', change: change('2026-01-01', 1000) });
  });
  it('accepts unsorted input', () => {
    const list = [change('2026-06-01', 1200), change('2025-03-01', 900), change('2026-01-01', 1000)];
    expect(payInForce(list, '2026-07-01')).toEqual({ kind: 'inForce', change: change('2026-06-01', 1200) });
    expect(payInForce(list, '2025-12-01')).toEqual({ kind: 'inForce', change: change('2025-03-01', 900) });
  });
  it('handles several changes, including a single one', () => {
    expect(payInForce([change('2026-01-01', 1)], '2030-01-01')).toEqual({ kind: 'inForce', change: change('2026-01-01', 1) });
    const many = Array.from({ length: 12 }, (_, i) => change(`2026-${String(i + 1).padStart(2, '0')}-01`, i));
    expect(payInForce(many, '2026-09-01')).toEqual({ kind: 'inForce', change: change('2026-09-01', 8) });
  });
  it('says when every change starts later', () => {
    const list = [change('2027-03-01', 1000), change('2027-01-01', 900)];
    expect(payInForce(list, '2026-12-01')).toEqual({ kind: 'startsLater', startsOn: '2027-01-01' });
  });
  it('says when there is no pay at all', () => {
    expect(payInForce([], '2026-12-01')).toEqual({ kind: 'none' });
  });
  it('compares by month, so any day of the month works', () => {
    const list = [change('2026-12-01', 1000)];
    expect(payInForce(list, '2026-12-16')).toEqual({ kind: 'inForce', change: change('2026-12-01', 1000) });
  });
  it('does not change the list it is given', () => {
    const list = [change('2026-06-01', 1200), change('2026-01-01', 1000)];
    const copy = structuredClone(list);
    payInForce(list, '2026-08-01');
    expect(list).toEqual(copy);
  });
});

describe('clock', () => {
  it('gives the injected date', () => {
    expect(fixedClock('2026-12-16').today()).toBe('2026-12-16');
    expect(fixedClock('2026-12-16').thisMonth()).toBe('2026-12-01');
  });
  it('refuses a fixed date that is not real', () => {
    expect(() => fixedClock('2026-02-30')).toThrow(RangeError);
  });
  it('writes the local date of the instant it is given', () => {
    const clock = createClock(() => new Date(2027, 0, 5, 23, 59, 59));
    expect(clock.today()).toBe('2027-01-05');
    expect(clock.thisMonth()).toBe('2027-01-01');
    const early = createClock(() => new Date(2026, 11, 1, 0, 0, 0));
    expect(early.today()).toBe('2026-12-01');
  });
  it('the system clock gives a real date', () => {
    expect(isIsoDate(systemClock.today())).toBe(true);
  });
});

describe('the only place that reads the date', () => {
  const root = join(__dirname, '..');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) files.push(full);
    }
  };
  walk(root);

  it('finds source files to scan', () => {
    expect(files.length).toBeGreaterThan(3);
  });
  it('has no `new Date(`, `Date.now(` or `Date()` outside src/lib/clock.ts', () => {
    const offenders = files
      .filter((f) => relative(root, f).replace(/\\/g, '/') !== 'lib/clock.ts')
      .filter((f) => /new Date\(|Date\.now\(|\bDate\(\)/.test(readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '')))
      .map((f) => relative(root, f));
    expect(offenders).toEqual([]);
  });
  it('dates.ts and pay.ts use no Intl and no Date at all', () => {
    for (const name of ['dates.ts', 'pay.ts']) {
      const text = readFileSync(join(root, 'lib', name), 'utf8').replace(/\/\/.*$/gm, '');
      expect(text, name).not.toMatch(/Intl|toLocale|\bDate\b/);
    }
  });
});
