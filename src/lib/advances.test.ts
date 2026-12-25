import { describe, expect, it } from 'vitest';
import { ADVANCE_FIELD_ORDER, outstandingAdvances, outstandingNow, validateAdvance, type FinalRunRecord, type StoredAdvance } from './advances';
import { copy } from './copy';

const adv = (id: string, amountNgwee: number, dateGiven: string): StoredAdvance => ({ id, amountNgwee, dateGiven });
const run = (month: string, ...lines: [string, number][]): FinalRunRecord => ({
  month,
  result: { advances: lines.map(([id, deducted]) => ({ id, deducted })) },
});

describe('outstandingAdvances', () => {
  it('is the full amount when nothing was deducted', () => {
    expect(outstandingAdvances([adv('a', 50000, '2027-05-10')], [], '2027-06-01')).toEqual([{ id: 'a', outstandingNgwee: 50000 }]);
  });
  it('subtracts what earlier final runs deducted, across two runs', () => {
    const runs = [run('2027-05-01', ['a', 20000]), run('2027-06-01', ['a', 10000])];
    expect(outstandingAdvances([adv('a', 50000, '2027-04-10')], runs, '2027-07-01')).toEqual([{ id: 'a', outstandingNgwee: 20000 }]);
  });
  it('ignores a final run for the same month or a later one', () => {
    const runs = [run('2027-06-01', ['a', 20000]), run('2027-08-01', ['a', 5000])];
    expect(outstandingAdvances([adv('a', 50000, '2027-04-10')], runs, '2027-06-01')).toEqual([{ id: 'a', outstandingNgwee: 50000 }]);
  });
  it('leaves out an advance given after the end of the month', () => {
    expect(outstandingAdvances([adv('a', 100, '2027-07-01')], [], '2027-06-01')).toEqual([]);
  });
  it('includes an advance given on the last day of the month', () => {
    expect(outstandingAdvances([adv('a', 100, '2027-06-30')], [], '2027-06-01')).toHaveLength(1);
  });
  it('drops an advance with nothing outstanding and never goes below zero', () => {
    const runs = [run('2027-05-01', ['a', 50000]), run('2027-05-01', ['b', 70000])];
    expect(outstandingAdvances([adv('a', 50000, '2027-04-01'), adv('b', 60000, '2027-04-01')], runs, '2027-06-01')).toEqual([]);
  });
  it('keeps the input order', () => {
    const list = [adv('z', 1, '2027-01-01'), adv('a', 2, '2027-01-01'), adv('m', 3, '2027-01-01')];
    expect(outstandingAdvances(list, [], '2027-06-01').map((o) => o.id)).toEqual(['z', 'a', 'm']);
  });
  it('does not change its inputs', () => {
    const list = [adv('a', 5, '2027-01-01')];
    const runs = [run('2027-02-01', ['a', 1])];
    const copyOf = structuredClone({ list, runs });
    outstandingAdvances(list, runs, '2027-06-01');
    expect({ list, runs }).toEqual(copyOf);
  });
  it('outstandingNow counts every run and every advance', () => {
    const runs = [run('2027-05-01', ['a', 20000]), run('2027-06-01', ['a', 10000])];
    expect(outstandingNow([adv('a', 50000, '2027-04-10'), adv('b', 100, '2099-01-01')], runs)).toEqual([
      { id: 'a', outstandingNgwee: 20000 },
      { id: 'b', outstandingNgwee: 100 },
    ]);
  });
});

describe('validateAdvance', () => {
  const TODAY = '2026-12-21';
  const ok = { amount: '500', repay: '', dateGiven: '2026-12-20', note: '' };
  const errorsOf = (patch: Partial<typeof ok>) => {
    const r = validateAdvance({ ...ok, ...patch }, TODAY);
    return r.ok ? {} : r.errors;
  };

  it('accepts a valid advance and gives whole ngwee', () => {
    expect(validateAdvance(ok, TODAY)).toEqual({ ok: true, value: { amountNgwee: 50000, repayPerMonthNgwee: null, dateGiven: '2026-12-20', note: '' } });
    expect(validateAdvance({ ...ok, amount: '1,250.50', note: '  for rent  ' }, TODAY)).toMatchObject({
      ok: true,
      value: { amountNgwee: 125050, note: 'for rent' },
    });
  });
  it('accepts today', () => {
    expect(errorsOf({ dateGiven: TODAY }).dateGiven).toBeUndefined();
  });
  it.each([
    ['', 'empty'],
    ['-5', 'negative'],
    ['abc', 'letters'],
    ['1.234', 'tooManyDecimals'],
    ['1,2', 'badCommas'],
    ['99999999999999999999', 'tooLarge'],
  ] as const)('amount "%s" is refused (%s), and the message names the field', (amount, reason) => {
    expect(errorsOf({ amount }).amount).toBe(copy.kwachaError(reason, copy.advance.fields.amount));
  });
  it('refuses zero', () => {
    expect(errorsOf({ amount: '0' }).amount).toBe(copy.advance.errors.amountZero);
    expect(errorsOf({ amount: '0.00' }).amount).toBe(copy.advance.errors.amountZero);
  });
  it('refuses a date that is not real, before 1990, or in the future', () => {
    expect(errorsOf({ dateGiven: '' }).dateGiven).toBe(copy.advance.errors.dateInvalid);
    expect(errorsOf({ dateGiven: '2026-02-30' }).dateGiven).toBe(copy.advance.errors.dateInvalid);
    expect(errorsOf({ dateGiven: '1989-12-31' }).dateGiven).toBe(copy.advance.errors.dateTooEarly);
    expect(errorsOf({ dateGiven: '2026-12-22' }).dateGiven).toBe(copy.advance.errors.dateInFuture);
  });
  it('allows 200 characters of note and refuses 201', () => {
    expect(errorsOf({ note: 'n'.repeat(200) }).note).toBeUndefined();
    expect(errorsOf({ note: 'n'.repeat(201) }).note).toBe(copy.advance.errors.noteTooLong);
  });
  it('shows every problem together and names the first invalid field in form order', () => {
    const r = validateAdvance({ amount: '', repay: '', dateGiven: 'x', note: 'n'.repeat(300) }, TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(['amount', 'dateGiven', 'note']);
      expect(r.firstInvalid).toBe('amount');
    }
    const r2 = validateAdvance({ ...ok, dateGiven: 'x', note: 'n'.repeat(300) }, TODAY);
    if (!r2.ok) expect(r2.firstInvalid).toBe('dateGiven');
  });
});

describe('agreed monthly repayment', () => {
  const TODAY = '2026-12-21';
  it('validateRepay: empty is the whole advance; otherwise more than zero and at most the advance', async () => {
    const { validateRepay } = await import('./advances');
    expect(validateRepay('', 50000)).toEqual({ ok: true, value: null });
    expect(validateRepay('  ', 50000)).toEqual({ ok: true, value: null });
    expect(validateRepay('100', 50000)).toEqual({ ok: true, value: 10000 });
    expect(validateRepay('500', 50000)).toEqual({ ok: true, value: 50000 });
    expect(validateRepay('0', 50000)).toEqual({ ok: false, message: copy.advance.errors.repayZero });
    expect(validateRepay('500.01', 50000)).toEqual({ ok: false, message: copy.advance.errors.repayTooMuch });
    expect(validateRepay('abc', 50000)).toMatchObject({ ok: false });
    expect(validateRepay('-5', 50000)).toMatchObject({ ok: false });
  });
  it('validateAdvance carries the repayment, names the field in its error, and puts it second in the order', () => {
    const base = { amount: '500', repay: '100', dateGiven: '2026-12-20', note: '' };
    expect(validateAdvance(base, TODAY)).toMatchObject({ ok: true, value: { amountNgwee: 50000, repayPerMonthNgwee: 10000 } });
    const bad = validateAdvance({ ...base, repay: '600' }, TODAY);
    expect(bad).toMatchObject({ ok: false, firstInvalid: 'repay' });
    if (!bad.ok) expect(bad.errors.repay).toBe(copy.advance.errors.repayTooMuch);
    expect(ADVANCE_FIELD_ORDER).toEqual(['amount', 'repay', 'dateGiven', 'note']);
  });
  it('a cancelled advance is never outstanding, and the agreed repayment travels with the outstanding amount', () => {
    const advances = [
      { id: 'a', amountNgwee: 50000, dateGiven: '2026-12-01', repayPerMonthNgwee: 10000 },
      { id: 'b', amountNgwee: 30000, dateGiven: '2026-12-02', cancelledAt: '2026-12-03T00:00:00Z' },
      { id: 'c', amountNgwee: 20000, dateGiven: '2026-12-02', repayPerMonthNgwee: null },
    ];
    expect(outstandingNow(advances, [])).toEqual([{ id: 'a', outstandingNgwee: 50000, repayPerMonthNgwee: 10000 }, { id: 'c', outstandingNgwee: 20000 }]);
    expect(outstandingAdvances(advances, [], '2026-12-01').map((o) => o.id)).toEqual(['a', 'c']);
  });
});
