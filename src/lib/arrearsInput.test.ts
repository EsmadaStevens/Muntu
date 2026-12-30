import { describe, expect, it } from 'vitest';
import type { StoredPay } from './api';
import { copy } from './copy';
import {
  EARLIEST_MONTH,
  MAX_MONTHS,
  defaultRange,
  everyKey,
  keepInRange,
  lastMonth,
  monthKeys,
  needsEarlierPay,
  periodsFromWorker,
  validateArrears,
  valuesFromWorker,
  type ArrearsValues,
} from './arrearsInput';

const THIS_MONTH = '2026-12-01';
const pay = (effectiveMonth: string, basicNgwee: number, extra: Partial<StoredPay> = {}): StoredPay => ({
  effectiveMonth, basicNgwee, transportNgwee: 0, housingNgwee: 0, mealsNgwee: 0, otherAllowanceNgwee: 0, ...extra,
});
const good: ArrearsValues = {
  fromYear: '2025', fromMonth: '3', toYear: '2025', toMonth: '8',
  periods: [{ fromYear: '2025', fromMonth: '1', basic: '1,300.50', other: '200' }],
};
const errorsOf = (patch: Partial<ArrearsValues>) => {
  const r = validateArrears({ ...good, ...patch }, THIS_MONTH);
  return r.ok ? {} : r.errors;
};

describe('lastMonth', () => {
  it('is the month before, across a year end', () => {
    expect(lastMonth('2026-12-01')).toBe('2026-11-01');
    expect(lastMonth('2027-01-01')).toBe('2026-12-01');
  });
});

describe('the default range', () => {
  it('starts at the worker\'s start month and ends last month', () => {
    expect(defaultRange('2025-03-17', THIS_MONTH)).toEqual({ from: '2025-03-01', to: '2026-11-01' });
  });
  it('starts at January 2024 for a worker who started earlier', () => {
    expect(defaultRange('2022-06-01', THIS_MONTH)).toEqual({ from: EARLIEST_MONTH, to: '2026-11-01' });
    expect(defaultRange('2023-12-31', THIS_MONTH)!.from).toBe('2024-01-01');
    expect(defaultRange('2024-01-01', THIS_MONTH)!.from).toBe('2024-01-01');
  });
  it('is null when the worker started this month or later, and one month long when they started last month', () => {
    expect(defaultRange('2026-12-05', THIS_MONTH)).toBeNull();
    expect(defaultRange('2027-02-01', THIS_MONTH)).toBeNull();
    expect(defaultRange('2026-11-30', THIS_MONTH)).toEqual({ from: '2026-11-01', to: '2026-11-01' });
  });
});

describe('the pay periods from the pay history', () => {
  it('makes one period for each change, with the allowances added together', () => {
    const rows = periodsFromWorker([pay('2025-06-01', 150000, { transportNgwee: 20000, mealsNgwee: 5050 }), pay('2025-01-01', 130000)], '2025-03-01');
    expect(rows).toEqual([
      { fromYear: '2025', fromMonth: '1', basic: '1300.00', other: '0.00' },
      { fromYear: '2025', fromMonth: '6', basic: '1500.00', other: '250.50' },
    ]);
    expect(needsEarlierPay(rows)).toBe(false);
  });
  it('adds a period for the first month, pre-filled with the first recorded basic pay and marked as assumed, when the history starts later', () => {
    const rows = periodsFromWorker([pay('2025-06-01', 150000)], '2025-03-01');
    expect(rows[0]).toEqual({ fromYear: '2025', fromMonth: '3', basic: '1500.00', other: '', assumed: true });
    expect(rows).toHaveLength(2);
    expect(needsEarlierPay(rows)).toBe(false);
  });
  it('adds an empty period when there is no pay history at all', () => {
    expect(periodsFromWorker([], '2025-03-01')).toEqual([{ fromYear: '2025', fromMonth: '3', basic: '', other: '' }]);
  });
  it('builds all the starting values for a worker, or null', () => {
    const v = valuesFromWorker({ startDate: '2022-06-01', payChanges: [pay('2022-06-01', 100000)] }, THIS_MONTH)!;
    expect(v).toMatchObject({ fromYear: '2024', fromMonth: '1', toYear: '2026', toMonth: '11' });
    expect(v.periods).toEqual([{ fromYear: '2022', fromMonth: '6', basic: '1000.00', other: '0.00' }]);
    expect(valuesFromWorker({ startDate: '2026-12-02', payChanges: [] }, THIS_MONTH)).toBeNull();
  });
});

describe('validateArrears', () => {
  it('accepts good values, reads kwacha to whole ngwee and sorts the periods', () => {
    const r = validateArrears(
      { ...good, periods: [{ fromYear: '2025', fromMonth: '6', basic: '1500', other: '' }, { fromYear: '2025', fromMonth: '1', basic: '1,300.50', other: '200' }] },
      THIS_MONTH,
    );
    expect(r).toEqual({
      ok: true, from: '2025-03-01', to: '2025-08-01',
      periods: [{ from: '2025-01-01', basicNgwee: 130050, otherNgwee: 20000 }, { from: '2025-06-01', basicNgwee: 150000, otherNgwee: 0 }],
    });
  });
  it('refuses a from month before January 2024, and says why', () => {
    expect(errorsOf({ fromYear: '2023', fromMonth: '12' }).fromMonth).toBe(copy.arrears.errors.fromTooEarly);
    expect(errorsOf({ fromYear: '2024', fromMonth: '1' }).fromMonth).toBeUndefined();
  });
  it('refuses a to month after last month, a from month after the to month, and a range over 60 months', () => {
    expect(errorsOf({ toYear: '2026', toMonth: '12' }).toMonth).toBe(copy.arrears.errors.toTooLate);
    expect(errorsOf({ toYear: '2026', toMonth: '11' }).toMonth).toBeUndefined();
    expect(errorsOf({ fromYear: '2025', fromMonth: '9' }).fromMonth).toBe(copy.arrears.errors.fromAfterTo);
    expect(MAX_MONTHS).toBe(60);
    expect(errorsOf({ fromYear: '2024', fromMonth: '1', toYear: '2028', toMonth: '12' }).toMonth).toBe(copy.arrears.errors.toTooLate);
    // 60 months is allowed, 61 is not (checked with a later "this month").
    const wide = (toYear: string, toMonth: string) =>
      validateArrears({ ...good, fromYear: '2024', fromMonth: '1', toYear, toMonth, periods: [{ fromYear: '2024', fromMonth: '1', basic: '1000', other: '' }] }, '2030-01-01');
    expect(wide('2028', '12').ok).toBe(true);
    const over = wide('2029', '1');
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.errors.toMonth).toBe(copy.arrears.errors.tooLong);
  });
  it('refuses a month that is empty or not a month', () => {
    expect(errorsOf({ fromYear: '', fromMonth: '' }).fromMonth).toBe(copy.arrears.errors.fromInvalid);
    expect(errorsOf({ toYear: '2025', toMonth: '13' }).toMonth).toBe(copy.arrears.errors.toInvalid);
  });
  it('asks for the pay when the first period starts after the from month', () => {
    expect(errorsOf({ periods: [{ fromYear: '2025', fromMonth: '6', basic: '1000', other: '' }] }).periods).toBe(copy.arrears.errors.firstPeriodLate);
  });
  it('refuses no periods, two periods in one month, an empty or unreadable basic pay, and unreadable other pay, naming each field', () => {
    expect(errorsOf({ periods: [] }).periods).toBe(copy.arrears.errors.noPeriods);
    const two = errorsOf({ periods: [good.periods[0]!, { ...good.periods[0]! }] });
    expect(two['periods.1.from']).toBe(copy.arrears.errors.periodOrder);
    const bad = errorsOf({ periods: [{ fromYear: '2025', fromMonth: '1', basic: '', other: 'abc' }] });
    expect(bad['periods.0.basic']).toBe(copy.kwachaError('empty', copy.arrears.fields.basic));
    expect(bad['periods.0.other']).toBe(copy.kwachaError('letters', copy.arrears.fields.other));
    expect(errorsOf({ periods: [{ fromYear: '', fromMonth: '', basic: '1000', other: '' }] })['periods.0.from']).toBe(copy.arrears.errors.periodFromInvalid(1));
  });
  it('shows every problem together, with the first in form order', () => {
    const r = validateArrears({ fromYear: '2023', fromMonth: '1', toYear: '2030', toMonth: '1', periods: [{ fromYear: '2025', fromMonth: '1', basic: 'x', other: '' }] }, THIS_MONTH);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(['fromMonth', 'periods.0.basic', 'toMonth']);
      expect(r.firstInvalid).toBe('fromMonth');
    }
  });
  it('reports a pay-period problem first when the range is fine', () => {
    const r = validateArrears({ ...good, periods: [{ fromYear: '2025', fromMonth: '1', basic: '', other: '' }] }, THIS_MONTH);
    if (!r.ok) expect(r.firstInvalid).toBe('periods.0.basic');
    else throw new Error('should fail');
  });
  it('a pay-period amount that is too large is refused', () => {
    expect(errorsOf({ periods: [{ fromYear: '2025', fromMonth: '1', basic: '99999999999999999999', other: '' }] })['periods.0.basic']).toBeTruthy();
  });
});

describe('the ticks', () => {
  it('has three keys per month and keeps only the ticks inside the range', () => {
    expect(monthKeys('2025-03-01')).toEqual(['2025-03|napsa', '2025-03|nhima', '2025-03|wcfcb']);
    expect(everyKey('2025-03-01', '2025-04-01')).toHaveLength(6);
    const kept = keepInRange(new Set(['2025-03|napsa', '2025-09|nhima']), '2025-03-01', '2025-04-01');
    expect([...kept]).toEqual(['2025-03|napsa']);
  });
});