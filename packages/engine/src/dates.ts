import type { IsoDate, Month, StatutoryRule } from './types';

// Date helpers for months and ISO dates. They use plain numbers and strings only: there is
// no `Date` object, so nothing depends on the clock or the time zone.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Number of days in a month. The caller must pass a valid year and month. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** True for a month with a whole-number year from 1 to 9999 and a month from 1 to 12. */
export function isValidMonth(value: unknown): value is Month {
  if (typeof value !== 'object' || value === null) return false;
  const { year, month } = value as { year?: unknown; month?: unknown };
  return (
    typeof year === 'number' &&
    typeof month === 'number' &&
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    year >= 1 &&
    year <= 9999 &&
    month >= 1 &&
    month <= 12
  );
}

/** True for a real calendar date written `YYYY-MM-DD`, such as 2028-02-29. */
export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

/** The first day of a month, for example `2027-03-01`. */
export function firstDay(month: Month): IsoDate {
  return `${pad(month.year, 4)}-${pad(month.month, 2)}-01`;
}

/** The last day of a month, for example `2028-02-29`. */
export function lastDay(month: Month): IsoDate {
  return `${pad(month.year, 4)}-${pad(month.month, 2)}-${pad(daysInMonth(month.year, month.month), 2)}`;
}

/** The month a valid ISO date falls in. */
export function monthOf(date: IsoDate): Month {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export function isFirstOfMonth(date: IsoDate): boolean {
  return isIsoDate(date) && date.endsWith('-01');
}

export function isLastOfMonth(date: IsoDate): boolean {
  if (!isIsoDate(date)) return false;
  return date === lastDay(monthOf(date));
}

/** The month after this one. */
export function nextMonth(month: Month): Month {
  return month.month === 12 ? { year: month.year + 1, month: 1 } : { year: month.year, month: month.month + 1 };
}

/** Negative if `a` is before `b`, zero if the same, positive if after. */
export function compareMonths(a: Month, b: Month): number {
  return a.year * 12 + a.month - (b.year * 12 + b.month);
}

/** Every month from `from` to `to`, both included. Empty if `to` is before `from`. */
export function monthsBetween(from: Month, to: Month): Month[] {
  const months: Month[] = [];
  for (let m = from; compareMonths(m, to) <= 0; m = nextMonth(m)) months.push(m);
  return months;
}

/**
 * Is this rule in force for this month? A rule is in force if it is in force on the first day
 * of the month: `effectiveFrom` is on or before that day, and `effectiveTo` is absent or on or
 * after it. `effectiveTo` is inclusive. This applies to every kind of rule.
 * Rule dates are month-aligned (checked by `validateRules`), so a rule covers a whole month or none.
 */
export function isInForce(
  rule: Pick<StatutoryRule, 'effectiveFrom' | 'effectiveTo'>,
  month: Month,
): boolean {
  const day = firstDay(month);
  return rule.effectiveFrom <= day && (rule.effectiveTo === undefined || rule.effectiveTo >= day);
}
