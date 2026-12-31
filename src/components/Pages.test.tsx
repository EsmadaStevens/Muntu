import type { StatutoryRule } from '@muntu/engine';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { WorkerWithPay } from '@/lib/api';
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
  it('shows the worker count, the add button, the list link and the notice', async () => {
    renderWithProviders(<Dashboard />, { api: apiWith([worker(), worker({ id: 'w2', name: 'Joe' })]), rules: [] });
    expect(await screen.findByText(copy.dashboard.workerCount(2))).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.dashboard.addWorker }).getAttribute('href')).toBe('/workers/new');
    expect(screen.getByRole('link', { name: copy.dashboard.seeWorkers }).getAttribute('href')).toBe('/workers');
    expect(screen.getByText(copy.unverifiedRatesNotice)).toBeTruthy();
    expect(screen.queryByText(copy.dashboard.emptyPrompt)).toBeNull();
  });
  it('says "1 worker" for one', async () => {
    renderWithProviders(<Dashboard />, { api: apiWith([worker()]) });
    expect(await screen.findByText('1 worker')).toBeTruthy();
  });
  it('shows the first-worker prompt when there are none', async () => {
    renderWithProviders(<Dashboard />, { api: apiWith([]) });
    expect(await screen.findByText(copy.dashboard.emptyPrompt)).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.dashboard.addWorker })).toBeTruthy();
  });
  it('shows no wage, contribution, arrears or penalty figure, even for a worker with pay', async () => {
    renderWithProviders(<Dashboard />, { api: apiWith([worker({ payChanges: [pay('2026-03-01', 130000, { transportNgwee: 5000 })] })]) });
    await screen.findByText(copy.dashboard.workerCount(1));
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/K\s?\d/);
    expect(text).not.toMatch(/\d{1,3}(,\d{3})*\.\d{2}/);
    expect(text).not.toMatch(/contribution|arrears|penalt|wage of|you owe/i);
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
    expect(await screen.findByText('1 worker')).toBeTruthy();
  });
  it('hides the notice when every rule in force is verified', async () => {
    const rules: StatutoryRule[] = [
      {
        id: 'r', name: 'x', kind: 'publicHoliday', date: '2026-12-25', appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] },
        effectiveFrom: '2026-12-01', effectiveTo: '2026-12-31', sourceUrl: 'https://example.org/x', verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A',
      },
    ];
    renderWithProviders(<Dashboard />, { api: apiWith([]), rules });
    await screen.findByText(copy.dashboard.emptyPrompt);
    expect(screen.queryByText(copy.unverifiedRatesNotice)).toBeNull();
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
