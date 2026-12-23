// Which months a pay run can be for: from the month the worker started to the current month. Pure.
import { parseIsoDate } from './dates';

const monthKey = (date: string) => date.slice(0, 7);

/** `YYYY-MM-01` for a year and a month number. */
export const monthStart = (year: number, month: number): string => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;

/** The years that have at least one choosable month, oldest first. Empty when the worker starts after this month. */
export function yearChoices(startDate: string, thisMonth: string): number[] {
  const start = parseIsoDate(startDate);
  const now = parseIsoDate(thisMonth);
  if (!start || !now || monthKey(startDate) > monthKey(thisMonth)) return [];
  const years: number[] = [];
  for (let y = start.year; y <= now.year; y += 1) years.push(y);
  return years;
}

/** The month numbers (1 to 12) that can be chosen in a year. */
export function monthChoices(startDate: string, thisMonth: string, year: number): number[] {
  const start = parseIsoDate(startDate);
  const now = parseIsoDate(thisMonth);
  if (!start || !now) return [];
  const first = year === start.year ? start.month : 1;
  const last = year === now.year ? now.month : 12;
  const out: number[] = [];
  for (let m = first; m <= last; m += 1) out.push(m);
  return out;
}

/** The wanted month if it can be chosen, otherwise this month (or the start month if the worker starts later). */
export function clampMonth(startDate: string, thisMonth: string, wanted: string | null): string {
  const wantedKey = wanted !== null && parseIsoDate(wanted) ? monthKey(wanted) : null;
  const startKey = monthKey(startDate);
  const nowKey = monthKey(thisMonth);
  const pick = wantedKey !== null && wantedKey >= startKey && wantedKey <= nowKey ? wantedKey : nowKey < startKey ? startKey : nowKey;
  return `${pick}-01`;
}