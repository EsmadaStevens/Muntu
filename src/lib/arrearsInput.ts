// The arrears form's values, checked and turned into a range and pay periods. Pure.
import type { StoredPay, WorkerWithPay } from './api';
import { monthRange, paidKey, SCHEMES, type PayPeriod } from './arrearsEstimate';
import { copy } from './copy';
import { isIsoDate } from './dates';
import { kwachaInput, parseKwacha } from './kwacha';
import { monthFromValues } from './payRunInput';

/** January 2024: where the NAPSA rates held here begin. */
export const EARLIEST_MONTH = '2024-01-01';
/** The most months one estimate covers. */
export const MAX_MONTHS = 60;

export interface PeriodValues {
  /** Four digits, or empty. */
  fromYear: string;
  /** `1` to `12`, or empty. */
  fromMonth: string;
  basic: string;
  other: string;
  /** The basic pay was filled in from the first recorded pay, because the history starts later. The form says so. */
  assumed?: boolean;
}

export interface ArrearsValues {
  fromYear: string;
  fromMonth: string;
  toYear: string;
  toMonth: string;
  periods: PeriodValues[];
}

export type ArrearsValidation =
  | { ok: true; from: string; to: string; periods: PayPeriod[] }
  | { ok: false; errors: Record<string, string>; firstInvalid: string };

const monthKey = (iso: string) => iso.slice(0, 7);
const monthStart = (key: string) => `${key}-01`;
const split = (iso: string) => ({ year: iso.slice(0, 4), month: String(Number(iso.slice(5, 7))) });

/** The month before `thisMonth` (`YYYY-MM-01`). */
export function lastMonth(thisMonth: string): string {
  let y = Number(thisMonth.slice(0, 4));
  let m = Number(thisMonth.slice(5, 7)) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
}

/**
 * The range to start with: from the later of the worker's start month and January 2024, to last month. `null` when the worker started
 * this month or later, because there is no past month to estimate.
 */
export function defaultRange(startDate: string, thisMonth: string): { from: string; to: string } | null {
  const start = monthStart(monthKey(startDate));
  const to = lastMonth(thisMonth);
  if (monthKey(start) > monthKey(to)) return null;
  return { from: monthKey(start) > monthKey(EARLIEST_MONTH) ? start : EARLIEST_MONTH, to };
}

const allowances = (p: StoredPay) => p.transportNgwee + p.housingNgwee + p.mealsNgwee + p.otherAllowanceNgwee;

/**
 * Pay periods from the worker's pay history: each change is one period, with its basic pay and the allowances added together as other pay.
 * When the history starts after the first month of the estimate, a period for that month is added with the first recorded basic pay,
 * marked `assumed`, for the employer to change. With no pay recorded at all it is empty.
 */
export function periodsFromWorker(changes: readonly StoredPay[], from: string): PeriodValues[] {
  const sorted = [...changes].sort((a, b) => (a.effectiveMonth < b.effectiveMonth ? -1 : 1));
  const rows: PeriodValues[] = sorted.map((c) => ({
    fromYear: split(c.effectiveMonth).year,
    fromMonth: split(c.effectiveMonth).month,
    basic: kwachaInput(c.basicNgwee),
    other: kwachaInput(allowances(c)),
  }));
  if (sorted.length === 0 || monthKey(sorted[0]!.effectiveMonth) > monthKey(from)) {
    const first = sorted[0];
    rows.unshift({ fromYear: split(from).year, fromMonth: split(from).month, basic: first ? kwachaInput(first.basicNgwee) : '', other: '', ...(first ? { assumed: true } : {}) });
  }
  return rows;
}

/** The form's starting values for a worker, or `null` when there is nothing to estimate yet. */
export function valuesFromWorker(worker: Pick<WorkerWithPay, 'startDate' | 'payChanges'>, thisMonth: string): ArrearsValues | null {
  const range = defaultRange(worker.startDate, thisMonth);
  if (range === null) return null;
  const from = split(range.from);
  const to = split(range.to);
  return { fromYear: from.year, fromMonth: from.month, toYear: to.year, toMonth: to.month, periods: periodsFromWorker(worker.payChanges, range.from) };
}

/** Whether the pay history leaves the first month of the estimate without any pay, so the form must ask for it. */
export const needsEarlierPay = (periods: readonly PeriodValues[]): boolean => periods.some((p) => p.basic.trim() === '');

export function validateArrears(values: ArrearsValues, thisMonth: string): ArrearsValidation {
  const errors: Record<string, string> = {};
  const order: string[] = [];
  const fail = (key: string, message: string) => {
    if (errors[key] === undefined) order.push(key);
    errors[key] = message;
  };
  const E = copy.arrears.errors;

  const from = monthFromValues({ monthYear: values.fromYear, monthMonth: values.fromMonth });
  const to = monthFromValues({ monthYear: values.toYear, monthMonth: values.toMonth });
  if (from === null) fail('fromMonth', E.fromInvalid);
  if (to === null) fail('toMonth', E.toInvalid);
  if (from !== null && monthKey(from) < monthKey(EARLIEST_MONTH)) fail('fromMonth', E.fromTooEarly);
  if (to !== null && monthKey(to) > monthKey(lastMonth(thisMonth))) fail('toMonth', E.toTooLate);
  if (from !== null && to !== null && monthKey(from) > monthKey(to)) fail('fromMonth', E.fromAfterTo);
  if (from !== null && to !== null && monthKey(from) <= monthKey(to) && monthRange(from, to).length > MAX_MONTHS) fail('toMonth', E.tooLong);

  const periods: PayPeriod[] = [];
  if (values.periods.length === 0) fail('periods', E.noPeriods);
  const seen = new Set<string>();
  values.periods.forEach((p, i) => {
    const start = monthFromValues({ monthYear: p.fromYear, monthMonth: p.fromMonth });
    if (start === null) fail(`periods.${i}.from`, E.periodFromInvalid(i + 1));
    else if (seen.has(monthKey(start))) fail(`periods.${i}.from`, E.periodOrder);
    else seen.add(monthKey(start));
    const basic = parseKwacha(p.basic);
    if (!basic.ok) fail(`periods.${i}.basic`, copy.kwachaError(basic.reason, copy.arrears.fields.basic));
    const other = p.other.trim() === '' ? { ok: true as const, ngwee: 0 } : parseKwacha(p.other);
    if (!other.ok) fail(`periods.${i}.other`, copy.kwachaError(other.reason, copy.arrears.fields.other));
    if (start !== null && basic.ok && other.ok) periods.push({ from: start, basicNgwee: basic.ngwee, otherNgwee: other.ngwee });
  });
  periods.sort((a, b) => (a.from < b.from ? -1 : 1));
  if (periods.length > 0 && periods.length === values.periods.length && from !== null && monthKey(periods[0]!.from) > monthKey(from)) {
    fail('periods', E.firstPeriodLate);
  }

  if (order.length > 0 || from === null || to === null) return { ok: false, errors, firstInvalid: firstKey(order) };
  return { ok: true, from: monthStart(monthKey(from)), to: monthStart(monthKey(to)), periods };
}

/** The first key in form order: the range, then each pay period in order, then anything else. */
function firstKey(keys: string[]): string {
  const rank = (k: string) => (k === 'fromMonth' ? 0 : k === 'toMonth' ? 1 : k.startsWith('periods.') ? 2 : 3);
  const index = (k: string) => Number(/^periods\.(\d+)\./.exec(k)?.[1] ?? 0);
  return [...keys].sort((a, b) => rank(a) - rank(b) || index(a) - index(b))[0]!;
}

// ---- The "already paid" ticks ----

/** The keys for all three schemes in one month. */
export const monthKeys = (month: string): string[] => SCHEMES.map((s) => paidKey(month, s));
/** The keys for every scheme in every month of a range. */
export const everyKey = (from: string, to: string): string[] => monthRange(from, to).flatMap(monthKeys);
/** The ticks that still belong to the range: a tick for a month outside it is dropped. */
export function keepInRange(paid: ReadonlySet<string>, from: string, to: string): Set<string> {
  const keep = new Set(everyKey(from, to));
  return new Set([...paid].filter((k) => keep.has(k)));
}
export const isRealMonth = (iso: string): boolean => isIsoDate(iso) && iso.endsWith('-01');