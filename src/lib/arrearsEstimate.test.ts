import { calculatePay, estimateArrears, ngwee } from '@muntu/engine';
import type { StatutoryRule } from '@muntu/engine';
import { zmRateGuards, zmRequirements, zmRules } from '@rules/zm';
import { describe, expect, it } from 'vitest';
import { estimateForWorker, groupGaps, monthRange, monthRows, paidKey, type ArrearsArgs, type PayPeriod } from './arrearsEstimate';

const P = (from: string, basicNgwee: number, otherNgwee = 0): PayPeriod => ({ from, basicNgwee, otherNgwee });
const base = (patch: Partial<ArrearsArgs> = {}): ArrearsArgs => ({
  workerType: 'regular',
  from: '2025-03-01',
  to: '2025-05-01',
  periods: [P('2025-01-01', 150000, 20000)],
  paid: new Set(),
  rules: zmRules,
  requirements: zmRequirements,
  guards: zmRateGuards,
  ...patch,
});
const scope = { employerType: 'household' as const, workerType: 'regular' as const };
const m = (iso: string) => ({ year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) });
const cell = (v: ReturnType<typeof estimateForWorker>, month: string, key: 'napsa' | 'nhima' | 'wcfcb') => v.months.find((x) => x.month === month)!.cells[key];

describe('monthRange', () => {
  it('lists the months, across a year end, and one month for one', () => {
    expect(monthRange('2025-11-01', '2026-02-01')).toEqual(['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01']);
    expect(monthRange('2025-03-01', '2025-03-01')).toEqual(['2025-03-01']);
    expect(monthRange('2025-04-01', '2025-03-01')).toEqual([]);
  });
});

describe('the totals come from the engine', () => {
  it('equal one engine call over the same range, plus the engine\'s Workers\' Compensation fees', () => {
    const v = estimateForWorker(base());
    const engine = estimateArrears([{ from: m('2025-01-01'), basic: ngwee(150000), otherPay: [{ name: 'Other pay', amount: ngwee(20000) }] }], zmRules, m('2025-03-01'), m('2025-05-01'), scope, { requirements: zmRequirements });
    if (!engine.ok) throw new Error('engine failed');
    const fee = (month: string) => {
      const r = calculatePay({ employerType: 'household', workerType: 'regular', basic: ngwee(150000), otherPay: [{ name: 'Other pay', amount: ngwee(20000) }] }, zmRules, m(month), { requirements: zmRequirements });
      if (!r.ok) throw new Error('pay failed');
      return r.value.fixedFees.filter((f) => f.party === 'employer').reduce((s, f) => s + f.amount, 0);
    };
    const fees = ['2025-03-01', '2025-04-01', '2025-05-01'].map(fee).reduce((a, b) => a + b, 0);
    expect(fees).toBe(3000);
    expect(v.summary.employeeTotal).toBe(engine.value.estimatedExposure.employee);
    expect(v.summary.employerTotal).toBe(engine.value.estimatedExposure.employer + fees);
    expect(v.summary.total).toBe(engine.value.estimatedExposure.combined + fees);
    expect(engine.value.estimatedExposure.incomplete).toBe(false);
  });

  it('works out each month by hand: NAPSA 5% of gross, NHIMA 1% of basic, K10.00 Workers\' Compensation', () => {
    const v = estimateForWorker(base({ from: '2025-03-01', to: '2025-03-01' }));
    // gross K1,700.00: NAPSA K85.00 each side; basic K1,500.00: NHIMA K15.00 each side.
    expect(cell(v, '2025-03-01', 'napsa')).toEqual({ status: 'estimated', employee: 8500, employer: 8500 });
    expect(cell(v, '2025-03-01', 'nhima')).toEqual({ status: 'estimated', employee: 1500, employer: 1500 });
    expect(cell(v, '2025-03-01', 'wcfcb')).toEqual({ status: 'estimated', employee: 0, employer: 1000 });
    expect(v.summary).toMatchObject({ employeeTotal: 10000, employerTotal: 11000, total: 21000, monthsIncluded: 1, allPaid: false, nothingCounted: false });
    expect(v.summary.byScheme).toEqual({ napsa: { employee: 8500, employer: 8500 }, nhima: { employee: 1500, employer: 1500 }, wcfcb: { employee: 0, employer: 1000 } });
  });

  it('every figure is a whole number of ngwee', () => {
    const v = estimateForWorker(base({ from: '2025-01-01', to: '2025-12-01' }));
    for (const month of v.months) for (const c of Object.values(month.cells)) for (const n of [c.employee, c.employer]) if (n !== null) expect(Number.isSafeInteger(n)).toBe(true);
    const sum = v.months.flatMap((x) => Object.values(x.cells)).reduce((s, c) => s + (c.employee ?? 0) + (c.employer ?? 0), 0);
    expect(v.summary.total).toBe(sum);
  });
});

describe('a scheme whose rate is not verified', () => {
  const unverifiedNhima = zmRules.map((r) => (r.name === 'NHIMA contribution' && r.party === 'employee' ? ({ ...r, verified: false, verifiedAt: undefined, verifiedBy: undefined } as StatutoryRule) : r));

  it('shows a gap for that scheme only, leaves it out of the totals, and lists it by month and scheme', () => {
    const v = estimateForWorker(base({ rules: unverifiedNhima }));
    for (const month of ['2025-03-01', '2025-04-01', '2025-05-01']) {
      expect(cell(v, month, 'nhima')).toEqual({ status: 'gap', employee: null, employer: null });
      expect(cell(v, month, 'napsa').status).toBe('estimated');
      expect(cell(v, month, 'wcfcb').status).toBe('estimated');
    }
    expect(v.summary.leftOut).toEqual([{ month: '2025-03-01', scheme: 'nhima' }, { month: '2025-04-01', scheme: 'nhima' }, { month: '2025-05-01', scheme: 'nhima' }]);
    expect(v.summary.byScheme.nhima).toEqual({ employee: 0, employer: 0 });
    expect(v.summary.total).toBe(3 * (8500 + 8500 + 1000));
    expect(v.summary.monthsIncluded).toBe(3);
  });

  it('an unverified Workers\' Compensation rule is a gap too', () => {
    const rules = zmRules.map((r) => (r.name === "Workers' Compensation assessment" ? ({ ...r, verified: false, verifiedAt: undefined, verifiedBy: undefined } as StatutoryRule) : r));
    const v = estimateForWorker(base({ rules, from: '2025-03-01', to: '2025-03-01' }));
    expect(cell(v, '2025-03-01', 'wcfcb').status).toBe('gap');
    expect(v.summary.leftOut).toEqual([{ month: '2025-03-01', scheme: 'wcfcb' }]);
    expect(v.summary.employerTotal).toBe(8500 + 1500);
  });

  it('a month before the NAPSA rules begin (2023-12) has a NAPSA gap but NHIMA still counts', () => {
    const v = estimateForWorker(base({ from: '2023-12-01', to: '2023-12-01', periods: [P('2023-01-01', 150000)] }));
    expect(cell(v, '2023-12-01', 'napsa').status).toBe('gap');
    expect(cell(v, '2023-12-01', 'nhima').status).toBe('estimated');
  });

  it('with nothing countable the summary says so, and it is not "all paid"', () => {
    const rules = zmRules.filter((r) => r.kind === 'publicHoliday' || r.kind === 'holidayPay');
    const v = estimateForWorker(base({ rules, from: '2025-03-01', to: '2025-03-01' }));
    expect(v.summary).toMatchObject({ total: 0, nothingCounted: true, allPaid: false, monthsIncluded: 0 });
    expect(v.summary.leftOut).toHaveLength(3);
  });
});

describe('the NAPSA ceilings', () => {
  const rich = [P('2024-01-01', 4_000_000)];
  it('2025: at most K1,708.20 a side, even on K40,000', () => {
    const v = estimateForWorker(base({ from: '2025-06-01', to: '2025-06-01', periods: rich }));
    expect(cell(v, '2025-06-01', 'napsa')).toEqual({ status: 'estimated', employee: 170_820, employer: 170_820 });
  });
  it('2026: at most K1,861.80 a side', () => {
    const v = estimateForWorker(base({ from: '2026-06-01', to: '2026-06-01', periods: rich }));
    expect(cell(v, '2026-06-01', 'napsa')).toEqual({ status: 'estimated', employee: 186_180, employer: 186_180 });
  });
  it('below the ceiling the rate applies in full', () => {
    const v = estimateForWorker(base({ from: '2026-06-01', to: '2026-06-01', periods: [P('2024-01-01', 1_000_000)] }));
    expect(cell(v, '2026-06-01', 'napsa')).toMatchObject({ employee: 50_000, employer: 50_000 });
  });
});

describe('the NAPSA guards, as in the pay run', () => {
  it('2024: a gross of exactly K29,816.00 is worked out, one ngwee more is "rate not verified"', () => {
    const at = estimateForWorker(base({ from: '2024-06-01', to: '2024-06-01', periods: [P('2024-01-01', 2_981_600)] }));
    expect(cell(at, '2024-06-01', 'napsa')).toMatchObject({ status: 'estimated', employee: 149_080 });
    const over = estimateForWorker(base({ from: '2024-06-01', to: '2024-06-01', periods: [P('2024-01-01', 2_981_601)] }));
    expect(cell(over, '2024-06-01', 'napsa').status).toBe('gap');
    expect(cell(over, '2024-06-01', 'nhima').status).toBe('estimated');
  });
  it('2027: above K37,236.00 is withheld', () => {
    const v = estimateForWorker(base({ from: '2027-03-01', to: '2027-03-01', periods: [P('2024-01-01', 3_723_601)] }));
    expect(cell(v, '2027-03-01', 'napsa').status).toBe('gap');
  });
  it('without the guards the same month is worked out (so the guard is what withholds it)', () => {
    const v = estimateForWorker(base({ from: '2024-06-01', to: '2024-06-01', periods: [P('2024-01-01', 2_981_601)], guards: [] }));
    expect(cell(v, '2024-06-01', 'napsa').status).toBe('estimated');
  });
});

describe('Workers\' Compensation', () => {
  it('is K10.00 a month from the engine, an employer share only, for a regular and a short-term worker', () => {
    for (const workerType of ['regular', 'shortTerm'] as const) {
      const v = estimateForWorker(base({ workerType, from: '2025-03-01', to: '2025-04-01' }));
      for (const month of ['2025-03-01', '2025-04-01']) expect(cell(v, month, 'wcfcb')).toEqual({ status: 'estimated', employee: 0, employer: 1000 });
    }
  });
});

describe('what the employer ticked as paid', () => {
  it('leaves that scheme out of that month and nothing else', () => {
    const v = estimateForWorker(base({ paid: new Set([paidKey('2025-04-01', 'napsa')]) }));
    expect(cell(v, '2025-04-01', 'napsa')).toEqual({ status: 'paid', employee: null, employer: null });
    expect(cell(v, '2025-04-01', 'nhima').status).toBe('estimated');
    expect(cell(v, '2025-03-01', 'napsa').status).toBe('estimated');
    expect(v.summary.paidCount).toBe(1);
    expect(v.summary.total).toBe(3 * 21000 - 17000);
    expect(v.summary.monthsIncluded).toBe(3);
  });
  it('a month with all three ticked is not included', () => {
    const paid = new Set((['napsa', 'nhima', 'wcfcb'] as const).map((k) => paidKey('2025-04-01', k)));
    const v = estimateForWorker(base({ paid }));
    expect(v.summary.monthsIncluded).toBe(2);
    expect(v.summary.paidCount).toBe(3);
    expect(v.summary.total).toBe(2 * 21000);
  });
  it('everything ticked: a total of K0.00 and "all paid", not "nothing counted"', () => {
    const paid = new Set(['2025-03-01', '2025-04-01', '2025-05-01'].flatMap((mo) => (['napsa', 'nhima', 'wcfcb'] as const).map((k) => paidKey(mo, k))));
    const v = estimateForWorker(base({ paid }));
    expect(v.summary).toMatchObject({ total: 0, allPaid: true, nothingCounted: false, paidCount: 9, monthsIncluded: 0 });
  });
  it('a paid scheme that also has a gap counts as paid', () => {
    const rules = zmRules.map((r) => (r.name === 'NHIMA contribution' ? ({ ...r, verified: false, verifiedAt: undefined, verifiedBy: undefined } as StatutoryRule) : r));
    const v = estimateForWorker(base({ rules, from: '2025-03-01', to: '2025-03-01', paid: new Set([paidKey('2025-03-01', 'nhima')]) }));
    expect(cell(v, '2025-03-01', 'nhima').status).toBe('paid');
    expect(v.summary.leftOut).toEqual([]);
  });
});

describe('the pay', () => {
  it('each month uses the latest pay period that has started', () => {
    const v = estimateForWorker(base({ from: '2025-01-01', to: '2025-04-01', periods: [P('2024-06-01', 100000), P('2025-03-01', 200000, 10000)] }));
    expect(v.months.map((x) => x.gross)).toEqual([100000, 100000, 210000, 210000]);
    expect(cell(v, '2025-02-01', 'nhima')).toMatchObject({ employee: 1000 });
    expect(cell(v, '2025-03-01', 'nhima')).toMatchObject({ employee: 2000 });
  });
  it('gross is basic plus other pay only', () => {
    const v = estimateForWorker(base({ from: '2025-03-01', to: '2025-03-01', periods: [P('2025-01-01', 100000, 50000)] }));
    expect(v.months[0]!.gross).toBe(150000);
    expect(cell(v, '2025-03-01', 'napsa')).toMatchObject({ employee: 7500 });
  });
  it('a month with no pay period, or an amount that is not whole ngwee, is an error and is left out', () => {
    const none = estimateForWorker(base({ from: '2025-03-01', to: '2025-03-01', periods: [P('2025-04-01', 100000)] }));
    expect(none.months[0]!.cells.napsa.status).toBe('error');
    const bad = estimateForWorker(base({ from: '2025-03-01', to: '2025-03-01', periods: [P('2025-01-01', 1.5)] }));
    expect(bad.months[0]!.cells.napsa.status).toBe('error');
    expect(bad.summary).toMatchObject({ total: 0, nothingCounted: true });
    expect(bad.summary.errors).toHaveLength(3);
  });
});

describe('the rule dates', () => {
  it('lists the start date of the rule each scheme was worked out with', () => {
    const v = estimateForWorker(base({ from: '2025-06-01', to: '2026-02-01' }));
    expect(v.ruleDates.napsa).toEqual(['2025-01-01', '2026-01-01']);
    expect(v.ruleDates.nhima).toEqual(['2019-10-01']);
    expect(v.ruleDates.wcfcb).toEqual(['2021-04-01']);
  });
});

describe('no penalty, no interest', () => {
  it('the result has no penalty or interest figure of any kind', () => {
    const v = estimateForWorker(base());
    expect(JSON.stringify(v)).not.toMatch(/penalt|interest/i);
  });
});

describe('the short version of the view', () => {
  const all = (month: string) => SCHEMES_ALL.map((k) => paidKey(month, k));
  const SCHEMES_ALL = ['napsa', 'nhima', 'wcfcb'] as const;
  const run = (patch: Partial<ArrearsArgs>) => estimateForWorker(base({ from: '2025-03-01', to: '2025-08-01', ...patch }));

  it('gives each month a total that adds its three schemes', () => {
    const v = run({});
    for (const mo of v.months) {
      const sum = SCHEMES_ALL.reduce((s, k) => s + (mo.cells[k].status === 'estimated' ? (mo.cells[k].employee ?? 0) + (mo.cells[k].employer ?? 0) : 0), 0);
      expect(mo.total).toBe(sum);
    }
    expect(v.months.reduce((s, mo) => s + mo.total, 0)).toBe(v.summary.total);
  });

  it('counts fully paid months, and the schemes ticked in other months', () => {
    const v = run({ paid: new Set([...all('2025-03-01'), ...all('2025-04-01'), paidKey('2025-06-01', 'napsa'), paidKey('2025-07-01', 'nhima')]) });
    expect(v.summary.fullyPaidMonths).toBe(2);
    expect(v.summary.otherPaidSchemes).toBe(2);
  });

  it('merges consecutive fully paid months into one row, and keeps the others apart', () => {
    const v = run({ paid: new Set([...all('2025-03-01'), ...all('2025-04-01'), ...all('2025-05-01'), ...all('2025-07-01')]) });
    const rows = monthRows(v.months);
    expect(rows.map((r) => r.kind)).toEqual(['paid', 'month', 'paid', 'month']);
    expect(rows[0]).toEqual({ kind: 'paid', from: '2025-03-01', to: '2025-05-01', count: 3 });
    expect(rows[2]).toEqual({ kind: 'paid', from: '2025-07-01', to: '2025-07-01', count: 1 });
  });

  it('does not merge a month with only some schemes ticked', () => {
    const v = run({ paid: new Set([paidKey('2025-04-01', 'napsa')]) });
    expect(monthRows(v.months).every((r) => r.kind === 'month')).toBe(true);
  });

  it('groups left-out months per scheme into consecutive ranges', () => {
    expect(
      groupGaps([
        { month: '2025-03-01', scheme: 'nhima' },
        { month: '2025-04-01', scheme: 'nhima' },
        { month: '2025-12-01', scheme: 'nhima' },
        { month: '2025-04-01', scheme: 'napsa' },
        { month: '2026-01-01', scheme: 'nhima' },
      ]).sort((a, b) => a.scheme.localeCompare(b.scheme) || a.from.localeCompare(b.from)),
    ).toEqual([
      { scheme: 'napsa', from: '2025-04-01', to: '2025-04-01', count: 1 },
      { scheme: 'nhima', from: '2025-03-01', to: '2025-04-01', count: 2 },
      { scheme: 'nhima', from: '2025-12-01', to: '2026-01-01', count: 2 },
    ]);
  });
});