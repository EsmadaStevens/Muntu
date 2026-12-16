// Date helpers for `YYYY-MM-DD` text. No `Intl`, no time zones, no `Date` object: a date here
// is three whole numbers, and months are named from a fixed English table.

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** Splits `YYYY-MM-DD` into numbers, or returns `null` when it is not a real calendar date. */
export function parseIsoDate(text: string): DateParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isIsoDate(text: string): boolean {
  return parseIsoDate(text) !== null;
}

function mustParse(text: string): DateParts {
  const parts = parseIsoDate(text);
  if (!parts) throw new RangeError(`"${text}" is not a date in the form YYYY-MM-DD.`);
  return parts;
}

/** `1 January 2027`. */
export function formatDate(text: string): string {
  const { year, month, day } = mustParse(text);
  return `${day} ${MONTH_NAMES[month - 1]} ${year}`;
}

/** `January 2027`, from any day in that month. */
export function formatMonth(text: string): string {
  const { year, month } = mustParse(text);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/** The first day of the month that holds the date, for example `2026-12-01`. */
export function firstOfMonth(text: string): string {
  const { year, month } = mustParse(text);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}
