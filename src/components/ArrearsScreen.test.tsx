import { zmRateGuards, zmRequirements, zmRules } from '@rules/zm';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { StoredPay, WorkerWithPay } from '@/lib/api';
import { estimateForWorker, paidKey } from '@/lib/arrearsEstimate';
import { copy } from '@/lib/copy';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { arrearsProblems } from '@/test/wording';
import { ArrearsScreen } from './ArrearsScreen';

// The test clock says 16 December 2026, so "last month" is November 2026.
const pay = (effectiveMonth: string, basicNgwee: number, extra: Partial<StoredPay> = {}): StoredPay => ({
  effectiveMonth, basicNgwee, transportNgwee: 0, housingNgwee: 0, mealsNgwee: 0, otherAllowanceNgwee: 0, ...extra,
});
const worker = (patch: Partial<WorkerWithPay> = {}): WorkerWithPay => ({
  id: 'w1', name: 'Mary Banda', role: 'Cook', workerType: 'regular', startDate: '2025-03-10', napsaRegistered: null, isGuard: false, livesBeyond3kmNoTransport: 'unsure',
  payChanges: [pay('2025-03-01', 130000, { transportNgwee: 20000 })], ...patch,
});
const opts = { rules: zmRules, requirements: zmRequirements, guards: zmRateGuards };
const setup = (w: WorkerWithPay = worker(), api = fakeApi({ workers: { list: async () => ok([w]) } })) => {
  const user = userEvent.setup();
  renderWithProviders(<ArrearsScreen workerId={w.id} />, { api, ...opts });
  return { api, user };
};
const edit = (user: ReturnType<typeof userEvent.setup>, n = 1) => user.click(screen.getByRole('button', { name: copy.arrears.editPeriod(n) }));
const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
const headline = () => screen.getByText(/^Estimated exposure: /).textContent!;
const bodyText = () => document.body.textContent ?? '';
const noBadWords = () => expect(arrearsProblems(bodyText().replace(/\s+/g, ' '))).toEqual([]);
const direct = (patch = {}) =>
  estimateForWorker({
    workerType: 'regular', from: '2025-03-01', to: '2026-11-01', periods: [{ from: '2025-03-01', basicNgwee: 130000, otherNgwee: 20000 }],
    paid: new Set(), ...opts, ...patch,
  });
const kwacha = (ngwee: number) => `K${(ngwee / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

describe('the starting values', () => {
  it('starts at the worker\'s start month and ends last month, with the pay from the pay history', async () => {
    const { user } = setup();
    await screen.findByText(copy.arrears.intro);
    expect(select('fromMonth').value).toBe('3');
    expect(select('fromMonth-year').value).toBe('2025');
    expect(select('toMonth').value).toBe('11');
    expect(select('toMonth-year').value).toBe('2026');
    expect(screen.getByText(/K1,500\.00 from March 2025/)).toBeTruthy();
    expect(screen.queryByLabelText(copy.arrears.fields.basic)).toBeNull();
    await edit(user);
    expect((screen.getByLabelText(copy.arrears.fields.basic) as HTMLInputElement).value).toBe('1300.00');
    expect((screen.getByLabelText(copy.arrears.fields.other) as HTMLInputElement).value).toBe('200.00');
  });

  it('a worker who started before 2024-01 starts the estimate in January 2024', async () => {
    setup(worker({ startDate: '2022-06-01', payChanges: [pay('2022-06-01', 100000)] }));
    await screen.findByText(copy.arrears.intro);
    expect(select('fromMonth').value).toBe('1');
    expect(select('fromMonth-year').value).toBe('2024');
    expect(Array.from(select('fromMonth-year').options).map((o) => o.value)).toEqual(['', '2024', '2025', '2026']);
  });

  it('says there is nothing to estimate for a worker who started this month, and shows no form', async () => {
    setup(worker({ startDate: '2026-12-02' }));
    expect(await screen.findByText(copy.arrears.startedThisMonth)).toBeTruthy();
    expect(screen.queryByLabelText(copy.arrears.fields.basic)).toBeNull();
    expect(screen.queryByText(/Estimated exposure/)).toBeNull();
  });
});

describe('the estimate', () => {
  it('shows the summary first, with a total equal to the engine\'s, and a block for each month', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    const expected = direct();
    expect(headline()).toBe(`Estimated exposure: ${kwacha(expected.summary.total)}`);
    expect(screen.getByText('21 months included')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 3 }).filter((h) => /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/.test(h.textContent!))).toHaveLength(21);
    expect(screen.getByText(copy.arrears.penalty)).toBeTruthy();
    expect(screen.getByText(copy.arrears.closing)).toBeTruthy();
    noBadWords();
  });

  it('changes as the pay changes', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    const before = headline();
    await edit(user);
    const basic = screen.getByLabelText(copy.arrears.fields.basic);
    await user.clear(basic);
    await user.type(basic, '2000');
    await waitFor(() => expect(headline()).not.toBe(before));
    expect(headline()).toBe(`Estimated exposure: ${kwacha(direct({ periods: [{ from: '2025-03-01', basicNgwee: 200000, otherNgwee: 20000 }] }).summary.total)}`);
  });

  it('changes as the range changes', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.change(select('toMonth'), { target: { value: '5' } });
    fireEvent.change(select('toMonth-year'), { target: { value: '2025' } });
    await screen.findByText('3 months included');
    expect(headline()).toBe(`Estimated exposure: ${kwacha(direct({ to: '2025-05-01' }).summary.total)}`);
  });
});

describe('the checks', () => {
  it('does not offer a year before 2024 (the lib refuses an earlier month with the reason)', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    expect(Array.from(select('fromMonth-year').options).map((o) => o.value)).toEqual(['', '2024', '2025', '2026']);
    expect(Array.from(select('fromMonth-year').options).some((o) => o.value === '2023')).toBe(false);
  });

  it('shows every problem together and shows no estimate while the form has one', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.change(select('fromMonth-year'), { target: { value: '2026' } });
    fireEvent.change(select('fromMonth'), { target: { value: '12' } });
    await edit(user);
    await user.clear(screen.getByLabelText(copy.arrears.fields.basic));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(copy.arrears.missing)).toBeTruthy();
    expect(within(alert).getByText(copy.arrears.errors.fromAfterTo)).toBeTruthy();
    expect(within(alert).getByText(copy.kwachaError('empty', copy.arrears.fields.basic))).toBeTruthy();
    expect(screen.queryByText(/^Estimated exposure: /)).toBeNull();
    expect(screen.getAllByText(copy.arrears.errors.fromAfterTo).length).toBeGreaterThan(1);
    noBadWords();
  });

  it('pre-fills the earlier pay with the first recorded pay and says it can be changed', async () => {
    const { user } = setup(worker({ startDate: '2025-01-05', payChanges: [pay('2025-06-01', 150000)] }));
    expect(await screen.findByText(copy.arrears.assumedPayNote)).toBeTruthy();
    expect(await screen.findByText(/^Estimated exposure: /)).toBeTruthy();
    expect(screen.queryByText(copy.arrears.earlierPayAsk)).toBeNull();
    const basics = screen.getAllByLabelText(copy.arrears.fields.basic);
    expect(basics).toHaveLength(1);
    expect((basics[0] as HTMLInputElement).value).toBe('1500.00');
  });
  it('asks for the pay when nothing is recorded, and shows no estimate until it is entered', async () => {
    const { user } = setup(worker({ startDate: '2025-01-05', payChanges: [] }));
    expect(await screen.findByText(copy.arrears.earlierPayAsk)).toBeTruthy();
    expect(screen.queryByText(/^Estimated exposure: /)).toBeNull();
    const basics = screen.getAllByLabelText(copy.arrears.fields.basic);
    expect(basics).toHaveLength(1);
    await user.type(basics[0]!, '1200');
    expect(await screen.findByText(/^Estimated exposure: /)).toBeTruthy();
    expect(screen.queryByText(copy.arrears.earlierPayAsk)).toBeNull();
  });

  it('adds and removes a pay period', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    expect(screen.queryByRole('button', { name: copy.arrears.removePeriod(1) })).toBeNull();
    await user.click(screen.getByRole('button', { name: copy.arrears.addPeriod }));
    expect(screen.getAllByLabelText(copy.arrears.fields.basic)).toHaveLength(1);
    expect(screen.getByRole('alert')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: copy.arrears.removePeriod(2) }));
    expect(screen.queryByLabelText(copy.arrears.fields.basic)).toBeNull();
    expect(screen.getByRole('button', { name: copy.arrears.editPeriod(1) })).toBeTruthy();
    expect(await screen.findByText(/^Estimated exposure: /)).toBeTruthy();
  });

  it('pay entered for months before Muntu is used for those months', async () => {
    const { user } = setup(worker({ startDate: '2024-02-01', payChanges: [pay('2025-01-01', 150000)] }));
    await screen.findByText(copy.arrears.assumedPayNote);
    const basics = screen.getAllByLabelText(copy.arrears.fields.basic);
    await user.clear(basics[0]!);
    await user.type(basics[0]!, '1000');
    await waitFor(() => expect(headline()).not.toBe(`Estimated exposure: ${kwacha(direct({ from: '2024-02-01', periods: [{ from: '2024-02-01', basicNgwee: 150000, otherNgwee: 0 }, { from: '2025-01-01', basicNgwee: 150000, otherNgwee: 0 }] }).summary.total)}`));
    await screen.findByText(/^Estimated exposure: /);
    const expected = direct({
      from: '2024-02-01',
      periods: [{ from: '2024-02-01', basicNgwee: 100000, otherNgwee: 0 }, { from: '2025-01-01', basicNgwee: 150000, otherNgwee: 0 }],
    });
    expect(headline()).toBe(`Estimated exposure: ${kwacha(expected.summary.total)}`);
  });
});

describe('the start date', () => {
  it('moves an earlier From to the start month and says why', async () => {
    setup(worker({ startDate: '2025-03-10' }));
    await screen.findByText(/^Estimated exposure: /);
    expect(screen.queryByText(/when Mary Banda started/)).toBeNull();
    fireEvent.change(select('fromMonth-year'), { target: { value: '2024' } });
    expect(await screen.findByText('Starts from March 2025, when Mary Banda started.')).toBeTruthy();
    expect(select('fromMonth').value).toBe('3');
    expect(select('fromMonth-year').value).toBe('2025');
    expect(screen.getByText('21 months included')).toBeTruthy();
  });

  it('leaves a From on or after the start month alone, and drops the note', async () => {
    setup(worker({ startDate: '2025-03-10' }));
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.change(select('fromMonth-year'), { target: { value: '2024' } });
    await screen.findByText(/when Mary Banda started/);
    fireEvent.change(select('fromMonth'), { target: { value: '6' } });
    await waitFor(() => expect(screen.queryByText(/when Mary Banda started/)).toBeNull());
    expect(select('fromMonth').value).toBe('6');
  });

  it('does not move From for a worker who started before 2024', async () => {
    setup(worker({ startDate: '2022-06-01', payChanges: [pay('2022-06-01', 100000)] }));
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.change(select('fromMonth'), { target: { value: '6' } });
    expect(screen.queryByText(/when Mary Banda started/)).toBeNull();
  });
});

describe('the short version', () => {
  it('shows no error before the user changes anything, then shows them together', async () => {
    setup(worker({ startDate: '2025-01-05', payChanges: [] }));
    await screen.findByText(copy.arrears.earlierPayAsk);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.querySelector('.field-error')).toBeNull();
    fireEvent.change(select('toMonth'), { target: { value: '10' } });
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('keeps the month by month detail closed until asked', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    const details = document.querySelector('details.estimate-details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText('Show month by month')).toBeTruthy();
  });

  it('merges fully paid months into one line', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    for (const m of ['2025-04-01', '2025-05-01', '2025-06-01']) fireEvent.click(screen.getByRole('checkbox', { name: copy.arrears.paid.tickAllFor(m) }));
    await waitFor(() => expect(screen.getAllByText(copy.arrears.paidRun('2025-04-01', '2025-06-01')).length).toBeGreaterThan(0));
    expect(screen.getByText(copy.arrears.summary.markedPaid(3, 0))).toBeTruthy();
  });

  it('puts a filled pay period on one line, opens it with Edit, and keeps a new period open', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    expect(screen.getByText(/K1,500\.00 from March 2025/)).toBeTruthy();
    await edit(user);
    expect(screen.getByLabelText(copy.arrears.fields.basic)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.arrears.editPeriod(1) })).toBeNull();
  });

  it('ticks all three schemes for a month from the All box, and clears them again', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    const all = screen.getByRole('checkbox', { name: copy.arrears.paid.tickAllFor('2025-05-01') }) as HTMLInputElement;
    await user.click(all);
    for (const s of ['NAPSA', 'NHIMA', "Workers' Compensation"]) expect((screen.getByRole('checkbox', { name: copy.arrears.paid.tick('2025-05-01', s) }) as HTMLInputElement).checked).toBe(true);
    await user.click(all);
    await screen.findByText('21 months included');
  });
});

describe('already paid', () => {
  it('asks first, with None chosen, and shows the tick table only for Some months', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    const q = screen.getByRole('group', { name: copy.arrears.paid.question });
    expect((within(q).getByRole('radio', { name: copy.arrears.paid.modes.none }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('table', { name: /Contributions already paid/ })).toBeNull();
    fireEvent.click(within(q).getByRole('radio', { name: copy.arrears.paid.modes.some }));
    expect(screen.getAllByRole('table', { name: /Contributions already paid/ })).toHaveLength(2);
    fireEvent.click(within(q).getByRole('radio', { name: copy.arrears.paid.modes.all }));
    expect(screen.queryByRole('table', { name: /Contributions already paid/ })).toBeNull();
    await screen.findByText(copy.arrears.summary.allPaid);
  });

  it('groups the months by year, each with its own whole-year box, and only this year open', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    const years = [...document.querySelectorAll('details.paid-year-details')] as HTMLDetailsElement[];
    expect(years.map((d) => d.querySelector('summary')!.textContent)).toEqual(['2025: 0 of 30 ticked', '2026: 0 of 33 ticked']);
    expect(years.map((d) => d.open)).toEqual([false, true]);
    fireEvent.click(screen.getByRole('checkbox', { name: copy.arrears.paid.tickYear(2025) }));
    await screen.findByText('11 months included');
    expect(years[0]!.querySelector('summary')!.textContent).toBe('2025: 30 of 30 ticked');
    fireEvent.click(screen.getByRole('checkbox', { name: copy.arrears.paid.tickYear(2025) }));
    await screen.findByText('21 months included');
  });

  it('keeps the ticks when switching away and back to Some months, but uses none of them under None', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    fireEvent.click(screen.getByRole('checkbox', { name: copy.arrears.paid.tickAllFor('2026-11-01') }));
    await screen.findByText('20 months included');
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.none }));
    await screen.findByText('21 months included');
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    await screen.findByText('20 months included');
  });

  it('has the new heading and starts with every box unticked', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    expect(screen.getByRole('heading', { name: 'Already paid? (tick only what was paid)' })).toBeTruthy();
    const table = screen.getByRole('table', { name: `${copy.arrears.paid.tableCaption}, 2026` });
    for (const box of within(table).getAllByRole('checkbox')) expect((box as HTMLInputElement).checked).toBe(false);
  });

  it('does not remember ticks from an earlier visit', async () => {
    const first = setup();
    await screen.findByText(/^Estimated exposure: /);
    await first.user.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.all }));
    await screen.findByText(copy.arrears.summary.allPaid);
    document.body.innerHTML = '';
    setup();
    await screen.findByText(/^Estimated exposure: /);
    expect(screen.queryByText(copy.arrears.summary.allPaid)).toBeNull();
  });

  it('has three ticks and an All tick for every month, in one table with a row per month', async () => {
    setup(worker({ startDate: '2026-09-01', payChanges: [pay('2026-09-01', 130000)] }));
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    expect(within(screen.getByRole('table', { name: `${copy.arrears.paid.tableCaption}, 2026` })).getAllByRole('row')).toHaveLength(4);
    for (const month of ['2026-09-01', '2026-10-01', '2026-11-01']) {
      for (const scheme of ['NAPSA', 'NHIMA', "Workers' Compensation"]) expect(screen.getByRole('checkbox', { name: copy.arrears.paid.tick(month, scheme) })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: copy.arrears.paid.tickAllFor(month) })).toBeTruthy();
    }
  });

  it('a ticked scheme is left out of that month, and the rest still count', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    await user.click(screen.getByRole('checkbox', { name: copy.arrears.paid.tick('2025-04-01', 'NAPSA') }));
    const paid = new Set([paidKey('2025-04-01', 'napsa')]);
    await waitFor(() => expect(headline()).toBe(`Estimated exposure: ${kwacha(direct({ paid }).summary.total)}`));
    expect(screen.getByText(copy.arrears.summary.markedPaid(0, 1))).toBeTruthy();
    expect(screen.getByText('21 months included')).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: copy.arrears.paid.tick('2025-04-01', 'NAPSA') }));
    await waitFor(() => expect(headline()).toBe(`Estimated exposure: ${kwacha(direct().summary.total)}`));
  });

  it('"Tick all for this month" leaves that month out, and "None were paid" clears it', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    await user.click(screen.getByRole('checkbox', { name: copy.arrears.paid.tickAllFor('2025-05-01') }));
    await screen.findByText('20 months included');
    expect(screen.getByText(copy.arrears.summary.markedPaid(1, 0))).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.none }));
    await screen.findByText('21 months included');
    expect(screen.queryByText(copy.arrears.summary.markedPaid(1, 0))).toBeNull();
  });

  it('"Mark everything as paid" says there is nothing to estimate, instead of K0.00', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    await user.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.all }));
    await screen.findByText(copy.arrears.summary.allPaid);
    expect(screen.queryByText(/^Estimated exposure: /)).toBeNull();
    expect(bodyText()).not.toContain('K0.00');
    expect(screen.queryByText(copy.arrears.summary.nothingCounted)).toBeNull();
    noBadWords();
  });

  it('drops a tick for a month that is no longer in the range', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    fireEvent.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.some }));
    await user.click(screen.getByRole('checkbox', { name: copy.arrears.paid.tick('2026-11-01', 'NAPSA') }));
    await screen.findByText(copy.arrears.summary.markedPaid(0, 1));
    fireEvent.change(select('toMonth'), { target: { value: '10' } });
    await waitFor(() => expect(screen.queryByText(copy.arrears.summary.markedPaid(0, 1))).toBeNull());
  });
});

describe('rate not verified', () => {
  it('shows it for a scheme whose rule is not verified, lists the months, and keeps it out of the total', async () => {
    const rules = zmRules.map((r) => (r.name === 'NHIMA contribution' ? { ...r, verified: false, verifiedAt: undefined, verifiedBy: undefined } : r));
    renderWithProviders(<ArrearsScreen workerId="w1" />, { api: fakeApi({ workers: { list: async () => ok([worker()]) } }), ...opts, rules });
    await screen.findByText(/^Estimated exposure: /);
    expect(screen.getByText(copy.arrears.summary.leftOutHeading)).toBeTruthy();
    expect(screen.getByText(copy.arrears.summary.leftOutItem('NHIMA', '2025-03-01', '2026-11-01', 21))).toBeTruthy();
    expect(screen.getAllByText(copy.arrears.rateNotVerified).length).toBeGreaterThanOrEqual(21);
    expect(headline()).toBe(`Estimated exposure: ${kwacha(estimateForWorker({ workerType: 'regular', from: '2025-03-01', to: '2026-11-01', periods: [{ from: '2025-03-01', basicNgwee: 130000, otherNgwee: 20000 }], paid: new Set(), ...opts, rules }).summary.total)}`);
    noBadWords();
  });
});

describe('where it comes from, and what it does not do', () => {
  it('reads the worker only, and saves and sends nothing', async () => {
    const { api, user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    await user.click(screen.getByRole('radio', { name: copy.arrears.paid.modes.all }));
    await user.click(screen.getByRole('button', { name: copy.arrears.addPeriod }));
    expect(api.workers.list).toHaveBeenCalledTimes(1);
    for (const group of [api.advances, api.payRuns, api.shares] as Record<string, ReturnType<typeof vi.fn>>[]) {
      for (const fn of Object.values(group)) expect(fn).not.toHaveBeenCalled();
    }
    expect(api.workers.add).not.toHaveBeenCalled();
    expect(api.household.create).not.toHaveBeenCalled();
    expect(api.household.updateName).not.toHaveBeenCalled();
  });

  it('shows a plain sentence when the worker is not found or cannot be loaded', async () => {
    renderWithProviders(<ArrearsScreen workerId="nobody" />, { api: fakeApi({ workers: { list: async () => ok([worker()]) } }), ...opts });
    expect(await screen.findByText(copy.arrears.notFound)).toBeTruthy();
    renderWithProviders(<ArrearsScreen workerId="w1" />, { api: fakeApi({ workers: { list: async () => failure(copy.errors.network, 'network') } }), ...opts });
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
  });

  it('prints through the browser: the button calls window.print, and the form is marked to be hidden on paper', async () => {
    const { user } = setup();
    await screen.findByText(/^Estimated exposure: /);
    const print = vi.fn();
    window.print = print;
    await user.click(screen.getByRole('button', { name: copy.arrears.print }));
    expect(print).toHaveBeenCalledTimes(1);
    const form = screen.getByText(copy.arrears.intro).closest('div')!;
    expect(form.className).toContain('no-print');
    expect(screen.getByRole('button', { name: copy.arrears.print }).closest('p')!.className).toContain('no-print');
    expect(document.querySelector('.estimate .print-only')!.textContent).toBe(copy.arrears.printRange('2025-03-01', '2026-11-01', 0, 0));
  });
});

describe('the link to the law', () => {
  it('goes to the NAPSA note on How to register, and hides on paper', async () => {
    setup();
    await screen.findByText(/^Estimated exposure: /);
    const link = screen.getByRole('link', { name: copy.law.links.napsa });
    expect(link.getAttribute('href')).toBe('/law/register#napsa');
    expect(link.closest('p')!.className).toContain('no-print');
  });
});

describe('on a wide screen', () => {
  it('shows the summary in a side panel, and not on a phone', async () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
    setup();
    const panel = await screen.findByRole('region', { name: copy.arrears.summary.heading });
    expect(panel.closest('aside')!.className).toContain('split-aside');
    expect(within(panel).getByRole('button', { name: copy.arrears.print })).toBeTruthy();
    expect(panel.textContent).toMatch(/Estimated exposure: K/);
  });
});
