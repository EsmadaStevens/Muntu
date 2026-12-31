import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PayRunListItem, WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { MAX_PAY_MONTHS, payMonths } from '@/lib/payOverview';
import { fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { wordProblems } from '@/test/wording';
import { PayOverview } from './PayOverview';

// The test clock says 16 December 2026.
const worker = (patch: Partial<WorkerWithPay> = {}): WorkerWithPay => ({
  id: 'w1', name: 'Mary Banda', role: 'Cook', workerType: 'regular', startDate: '2026-10-05', napsaRegistered: true, isGuard: false, livesBeyond3kmNoTransport: 'unsure',
  payChanges: [], ...patch,
});
const run = (patch: Partial<PayRunListItem> = {}): PayRunListItem => ({ id: 'p1', workerId: 'w1', month: '2026-11-01', status: 'final', rateNotVerified: false, ...patch });
const show = (workers: WorkerWithPay[], runs: PayRunListItem[]) =>
  renderWithProviders(<PayOverview />, { api: fakeApi({ workers: { list: async () => ok(workers) }, payRuns: { listAll: async () => ok(runs) } }) });

describe('the Pay page', () => {
  it('lists the months newest first, from this month back to the first start month', async () => {
    show([worker()], []);
    await screen.findByRole('heading', { name: 'December 2026' });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['December 2026', 'November 2026', 'October 2026']);
  });

  it('shows Payslip ready with a link for a final run, and Not run yet with Run pay otherwise', async () => {
    show([worker(), worker({ id: 'w2', name: 'Joe Phiri', startDate: '2026-11-20' })], [run(), run({ id: 'p9', workerId: 'w2', status: 'draft' })]);
    const nov = (await screen.findByRole('heading', { name: 'November 2026' })).closest('section') as HTMLElement;
    const open = within(nov).getByRole('link', { name: copy.payPage.openFor('Mary Banda', '2026-11-01') });
    expect(open.getAttribute('href')).toBe('/pay-runs/p1');
    expect(within(nov).getAllByText(copy.badges.payslipReady)).toHaveLength(1);
    // A draft is not a payslip.
    const runJoe = within(nov).getByRole('link', { name: copy.payPage.runFor('Joe Phiri', '2026-11-01') });
    expect(runJoe.getAttribute('href')).toBe('/pay-runs/new?worker=w2&month=2026-11');
    expect(within(nov).getAllByText(copy.badges.notRunYet)).toHaveLength(1);
    // Joe had not started in October.
    const oct = screen.getByRole('heading', { name: 'October 2026' }).closest('section') as HTMLElement;
    expect(within(oct).queryByText('Joe Phiri')).toBeNull();
  });

  it('adds Rate not verified to a payslip whose figures said so', async () => {
    show([worker()], [run({ rateNotVerified: true })]);
    const nov = (await screen.findByRole('heading', { name: 'November 2026' })).closest('section') as HTMLElement;
    expect(within(nov).getByText(copy.badges.rateNotVerified)).toBeTruthy();
  });

  it('asks for a first worker when there is none, and passes the wording scan', async () => {
    show([], []);
    expect(await screen.findByText(copy.payRunPage.noWorkers)).toBeTruthy();
    expect(wordProblems(document.body.textContent ?? '')).toEqual([]);
  });

  it('shows at most 24 months', () => {
    expect(payMonths([worker({ startDate: '2015-01-01' })], [], '2026-12-01')).toHaveLength(MAX_PAY_MONTHS);
    expect(MAX_PAY_MONTHS).toBe(24);
  });
});

describe('older months', () => {
  it('shows this month and the two before it, and puts older months behind a closed "Show older months"', async () => {
    show([worker({ startDate: '2026-07-10' })], []);
    await screen.findByRole('heading', { name: 'December 2026' });
    const details = document.querySelector('details.older-months') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText(copy.payPage.older).tagName).toBe('SUMMARY');
    const outside = [...document.querySelectorAll('h2')].filter((h) => !details.contains(h)).map((h) => h.textContent);
    expect(outside).toEqual(['December 2026', 'November 2026', 'October 2026']);
    expect([...details.querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['September 2026', 'August 2026', 'July 2026']);
  });
  it('has no older months to show when the worker started within the three', async () => {
    show([worker({ startDate: '2026-11-20' })], []);
    await screen.findByRole('heading', { name: 'December 2026' });
    expect(document.querySelector('details.older-months')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['December 2026', 'November 2026']);
  });
});
