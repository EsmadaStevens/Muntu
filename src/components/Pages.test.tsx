import type { StatutoryRule } from '@muntu/engine';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { WorkerWithPay, AdvanceRow, PayRunListItem } from '@/lib/api';
import { copy } from '@/lib/copy';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { Dashboard } from './Dashboard';
import { WorkerList } from './WorkerList';

const pay = (effectiveMonth: string, basicNgwee: number, extra: Partial<WorkerWithPay['payChanges'][number]> = {}) => ({
  effectiveMonth,
  basicNgwee,
  transportNgwee: 0,
  housingNgwee: 0,
  mealsNgwee: 0,
  otherAllowanceNgwee: 0,
  ...extra,
});

const worker = (patch: Partial<WorkerWithPay> = {}): WorkerWithPay => ({
  id: 'w1',
  name: 'Mary Banda',
  role: 'Cook',
  workerType: 'regular',
  startDate: '2026-03-01',
  napsaRegistered: null,
  isGuard: false, livesBeyond3kmNoTransport: 'unsure',
  payChanges: [pay('2026-03-01', 130000)],
  ...patch,
});

const apiWith = (workers: WorkerWithPay[]) => fakeApi({ workers: { list: async () => ok(workers) } });

describe('Dashboard', () => {
  // The test clock says 16 December 2026, so last month is November 2026.
  const advance = (patch: Partial<AdvanceRow> = {}): AdvanceRow => ({
    id: 'a1', workerId: 'w1', amountNgwee: 30000, dateGiven: '2026-12-05', note: '', acknowledgedOn: null, repayPerMonthNgwee: null, cancelledAt: null, ...patch,
  });
  const run = (patch: Partial<PayRunListItem> = {}): PayRunListItem => ({ id: 'p1', workerId: 'w1', month: '2026-11-01', status: 'final', rateNotVerified: false, ...patch });
  const dash = (workers: WorkerWithPay[], advances: AdvanceRow[] = [], runs: PayRunListItem[] = []) =>
    renderWithProviders(<Dashboard />, { api: fakeApi({ workers: { list: async () => ok(workers) }, advances: { listAll: async () => ok(advances) }, payRuns: { listAll: async () => ok(runs) } }) });
  const tile = (label: string) => (screen.getByText(label).closest('.tile') as HTMLElement);

  it('shows three tiles: the worker count, the monthly pay total and the number of actions', async () => {
    dash([worker({ napsaRegistered: true }), worker({ id: 'w2', name: 'Joe', napsaRegistered: true, payChanges: [pay('2026-03-01', 110000, { transportNgwee: 20000 })] })], [], [run(), run({ id: 'p2', workerId: 'w2' })]);
    await screen.findByText(copy.dashboard.tiles.workers);
    expect(within(tile(copy.dashboard.tiles.workers)).getByText('2')).toBeTruthy();
    expect(within(tile(copy.dashboard.tiles.payTotal)).getByText('K2,600.00')).toBeTruthy();
    expect(within(tile(copy.dashboard.tiles.actions)).getByText('0')).toBeTruthy();
    expect(screen.getByText(copy.dashboard.todoNone)).toBeTruthy();
  });

  it('builds the To do list from the records, each item with its link and an Action needed badge', async () => {
    dash([worker({ napsaRegistered: null })], [advance(), advance({ id: 'a2', acknowledgedOn: '2026-12-06' }), advance({ id: 'a3', cancelledAt: '2026-12-07T00:00:00Z' })], []);
    const list = (await screen.findByText(copy.dashboard.todoHeading)).closest('section') as HTMLElement;
    const links = within(list).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Register Mary Banda with NAPSA', '/law/register#napsa'],
      ['Ask Mary Banda to confirm the K300.00 advance of 5 December 2026', '/workers/w1/advances'],
      ['Run pay for Mary Banda for November 2026', '/pay-runs/new?worker=w1&month=2026-11'],
    ]);
    expect(within(list).getAllByText(copy.badges.actionNeeded)).toHaveLength(3);
    expect(within(tile(copy.dashboard.tiles.actions)).getByText('3')).toBeTruthy();
  });

  it('asks for no pay run for a worker who started after last month, or who has a final one', async () => {
    dash([worker({ napsaRegistered: true }), worker({ id: 'w2', name: 'Joe', napsaRegistered: true, startDate: '2026-12-01' })], [], [run({ status: 'final' })]);
    await screen.findByText(copy.dashboard.todoNone);
  });

  it('a draft is not a pay run done', async () => {
    dash([worker({ napsaRegistered: true })], [], [run({ status: 'draft' })]);
    expect(await screen.findByText('Run pay for Mary Banda for November 2026')).toBeTruthy();
  });

  it('keeps Add a worker, has no list link or worker-count line, and shows no notice about rates', async () => {
    dash([worker()]);
    await screen.findByText(copy.dashboard.tiles.workers);
    expect(screen.getByRole('link', { name: copy.dashboard.addWorker }).getAttribute('href')).toBe('/workers/new');
    expect(screen.queryByRole('link', { name: copy.dashboard.seeWorkers })).toBeNull();
    expect(screen.queryByText(copy.dashboard.workerCount(1))).toBeNull();
    expect(document.body.textContent).not.toMatch(/not been checked by a person/);
  });

  it('shows the first-worker prompt when there are none', async () => {
    dash([]);
    expect(await screen.findByText(copy.dashboard.emptyPrompt)).toBeTruthy();
  });

  it('shows loading, then an error with Try again that retries', async () => {
    let n = 0;
    const api = fakeApi({
      workers: {
        list: async () => {
          n += 1;
          return n === 1 ? failure(copy.errors.network, 'network') : ok([worker()]);
        },
      },
    });
    renderWithProviders(<Dashboard />, { api });
    expect(screen.getByRole('status').textContent).toBe(copy.common.loading);
    expect((await screen.findByRole('alert')).textContent).toBe(copy.errors.network);
    await userEvent.setup().click(screen.getByRole('button', { name: copy.common.tryAgain }));
    expect(await screen.findByText(copy.dashboard.tiles.workers)).toBeTruthy();
  });
});

describe('WorkerList', () => {
  it('shows name, role, plain type, start date, pay with its month, and the NAPSA words', async () => {
    const w = worker({ napsaRegistered: true, payChanges: [pay('2026-03-01', 130000, { transportNgwee: 5050 })] });
    renderWithProviders(<WorkerList />, { api: apiWith([w]) });
    const card = (await screen.findByRole('heading', { name: 'Mary Banda' })).closest('article')!;
    const inside = within(card as HTMLElement);
    expect(inside.getByText('Cook')).toBeTruthy();
    expect(inside.getByText(copy.workerList.workerType.regular)).toBeTruthy();
    expect(inside.getByText('Started 1 March 2026')).toBeTruthy();
    expect(inside.getByText('K1,350.50 a month')).toBeTruthy();
    expect(inside.getByText('Applies from March 2026')).toBeTruthy();
    expect(inside.getByText('K1,350.50 a month').className).toBe('worker-pay');
    expect(card!.querySelector('.avatar')!.textContent).toBe('MB');
    expect(card!.querySelector('.avatar')!.getAttribute('aria-hidden')).toBe('true');
    expect(inside.getByText(copy.workerList.napsa.yes)).toBeTruthy();
  });
  it('gives each worker an Advances link and a Run pay link, named for the worker', async () => {
    renderWithProviders(<WorkerList />, { api: apiWith([worker({ id: 'w7' })]) });
    const advances = await screen.findByRole('link', { name: copy.workerList.advancesLinkFor('Mary Banda') });
    expect(advances.getAttribute('href')).toBe('/workers/w7/advances');
    expect(advances.textContent).toBe(copy.workerList.advancesLink);
    const run = screen.getByRole('link', { name: copy.workerList.runPayLinkFor('Mary Banda') });
    expect(run.getAttribute('href')).toBe('/pay-runs/new?worker=w7');
    expect(run.textContent).toBe(copy.workerList.runPayLink);
  });
  it('gives each worker a "Check past contributions" link that names the worker', async () => {
    renderWithProviders(<WorkerList />, { api: apiWith([worker({ id: 'w7' })]) });
    const link = await screen.findByRole('link', { name: copy.arrears.linkFor('Mary Banda') });
    expect(link.getAttribute('href')).toBe('/workers/w7/arrears');
    expect(link.textContent).toBe(copy.arrears.linkText);
  });
  it('links to How to register only when NAPSA registration is "no" or "not sure"', async () => {
    renderWithProviders(<WorkerList />, {
      api: apiWith([worker({ id: 'w1', name: 'Yes Worker', napsaRegistered: true }), worker({ id: 'w2', name: 'No Worker', napsaRegistered: false }), worker({ id: 'w3', name: 'Unsure Worker', napsaRegistered: null })]),
    });
    await screen.findByRole('heading', { name: 'Yes Worker' });
    expect(screen.queryByRole('link', { name: copy.law.register.workerCardLinkFor('Yes Worker') })).toBeNull();
    for (const name of ['No Worker', 'Unsure Worker']) {
      expect(screen.getByRole('link', { name: copy.law.register.workerCardLinkFor(name) }).getAttribute('href')).toBe('/law/register#napsa');
    }
  });
  it('shows the guard line only for a worker marked as a guard or watchperson', async () => {
    renderWithProviders(<WorkerList />, { api: apiWith([worker({ isGuard: true }), worker({ id: 'w2', name: 'Joe', isGuard: false })]) });
    const mary = (await screen.findByRole('heading', { name: 'Mary Banda' })).closest('article')!;
    const joe = screen.getByRole('heading', { name: 'Joe' }).closest('article')!;
    expect(within(mary as HTMLElement).getByText(copy.workerList.guard)).toBeTruthy();
    expect(within(joe as HTMLElement).queryByText(copy.workerList.guard)).toBeNull();
  });
  it.each([
    [false],
    [null],
  ])('NAPSA %s shows the caution: not yet registered, the one-month duty with the name, and the way to register', async (value) => {
    renderWithProviders(<WorkerList />, { api: apiWith([worker({ napsaRegistered: value })]) });
    const box = (await screen.findByText(copy.workerList.napsa.notYet)).closest('.caution-box') as HTMLElement;
    expect(box.getAttribute('role')).toBe('note');
    expect(box.textContent).toBe('Not yet registered with NAPSA. The employer must register Mary Banda within one month of starting work. How to register →');
    expect(within(box).getByRole('link').getAttribute('href')).toBe('/law/register#napsa');
    expect(screen.queryByText(copy.workerList.napsa.yes)).toBeNull();
  });
  it('NAPSA yes says so in the employer\'s words, with no caution', async () => {
    renderWithProviders(<WorkerList />, { api: apiWith([worker({ napsaRegistered: true })]) });
    expect(await screen.findByText('Registered with NAPSA (you told us)')).toBeTruthy();
    expect(document.querySelector('.caution-box')).toBeNull();
    expect(document.querySelector('.worker-head .status-badge')!.textContent).toBe('Registered');
  });
  it('marks a worker whose NAPSA answer is no or not sure as Action needed, with the caution box under it', async () => {
    renderWithProviders(<WorkerList />, { api: apiWith([worker({ napsaRegistered: null })]) });
    const badge = (await screen.findByText(copy.badges.actionNeeded)) as HTMLElement;
    expect(badge.className).toBe('status-badge status-caution');
    const card = badge.closest('article')!;
    expect(card.querySelector('.caution-box')).toBeTruthy();
  });
  it('uses the latest pay change on or before this month (December 2026)', async () => {
    const w = worker({ payChanges: [pay('2026-03-01', 130000), pay('2026-11-01', 150000), pay('2027-02-01', 200000)] });
    renderWithProviders(<WorkerList />, { api: apiWith([w]) });
    expect(await screen.findByText('K1,500.00 a month')).toBeTruthy();
    expect(screen.getByText('Applies from November 2026')).toBeTruthy();
  });
  it('says "Pay starts <month>" when every change starts later', async () => {
    const w = worker({ payChanges: [pay('2027-03-01', 130000)] });
    renderWithProviders(<WorkerList />, { api: apiWith([w]) });
    expect(await screen.findByText('Pay starts March 2027')).toBeTruthy();
  });
  it('says so when there is no pay recorded', async () => {
    renderWithProviders(<WorkerList />, { api: apiWith([worker({ payChanges: [] })]) });
    expect(await screen.findByText(copy.workerList.noPay)).toBeTruthy();
  });
  it('shows a short-term worker with the review note, and a regular one without it', async () => {
    renderWithProviders(<WorkerList />, {
      api: apiWith([worker({ id: 'a', name: 'Ann', workerType: 'shortTerm' }), worker({ id: 'b', name: 'Bob' })]),
    });
    const ann = (await screen.findByRole('heading', { name: 'Ann' })).closest('article') as HTMLElement;
    const bob = screen.getByRole('heading', { name: 'Bob' }).closest('article') as HTMLElement;
    expect(within(ann).getByText(copy.workerList.workerType.shortTerm)).toBeTruthy();
    expect(within(ann).getByText(copy.workerList.shortTermNote)).toBeTruthy();
    expect(within(bob).queryByText(copy.workerList.shortTermNote)).toBeNull();
  });
  it('lists workers by name', async () => {
    const list = [worker({ id: '3', name: 'Zed' }), worker({ id: '1', name: 'adam' }), worker({ id: '2', name: 'Mary' })];
    renderWithProviders(<WorkerList />, { api: apiWith(list) });
    await screen.findByRole('heading', { name: 'Zed' });
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['adam', 'Mary', 'Zed']);
  });
  it('shows the empty prompt', async () => {
    renderWithProviders(<WorkerList />, { api: apiWith([]) });
    expect(await screen.findByText(copy.workerList.emptyPrompt)).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.dashboard.addWorker })).toBeTruthy();
  });
  it('shows loading, an error, and retries', async () => {
    let n = 0;
    const api = fakeApi({
      workers: {
        list: async () => {
          n += 1;
          return n === 1 ? failure(copy.errors.failed) : ok([worker()]);
        },
      },
    });
    renderWithProviders(<WorkerList />, { api });
    expect(screen.getByRole('status').textContent).toBe(copy.common.loading);
    expect((await screen.findByRole('alert')).textContent).toBe(copy.errors.failed);
    await userEvent.setup().click(screen.getByRole('button', { name: copy.common.tryAgain }));
    expect(await screen.findByRole('heading', { name: 'Mary Banda' })).toBeTruthy();
  });
  it('renders 50 workers', async () => {
    const many = Array.from({ length: 50 }, (_, i) => worker({ id: `w${i}`, name: `Worker ${String(i).padStart(2, '0')}` }));
    renderWithProviders(<WorkerList />, { api: apiWith(many) });
    await screen.findByRole('heading', { name: 'Worker 00' });
    expect(screen.getAllByRole('article')).toHaveLength(50);
  });
  it('asks the API once, with no employer filter', async () => {
    const api = apiWith([worker()]);
    renderWithProviders(<WorkerList />, { api });
    await screen.findByRole('heading', { name: 'Mary Banda' });
    expect(api.workers.list).toHaveBeenCalledTimes(1);
    expect(api.workers.list).toHaveBeenCalledWith();
  });
  it('does not crash on pay too large to add up safely', async () => {
    const w = worker({ payChanges: [pay('2026-03-01', Number.MAX_SAFE_INTEGER, { transportNgwee: 10 })] });
    renderWithProviders(<WorkerList />, { api: apiWith([w]) });
    expect(await screen.findByText(copy.workerList.noPay)).toBeTruthy();
  });
});
