import { ngwee, type StatutoryRule } from '@muntu/engine';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AdvanceRow, PayRunRow, StoredPay, WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { buildPayRun } from '@/lib/payRun';
import { MONTH_NAMES } from '@/lib/dates';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { wordProblems } from '@/test/wording';
import { PayRunScreen } from './PayRunScreen';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

// ---- Test rules for December 2026 (made up for these tests, not real figures) ----
const ANY = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] } as StatutoryRule['appliesTo'];
const REGULAR = { employerTypes: ['household'], workerTypes: ['regular'] } as StatutoryRule['appliesTo'];
const VERIFIED = { verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A. Person' } as const;
const src = 'https://www.parliament.gov.zm/test';
const pension = (party: 'employee' | 'employer', verified = true): StatutoryRule => ({
  id: `t-pension-${party}`, name: 'Test pension', kind: 'contribution', party, rate: '0.05', calculationBasis: 'basic',
  appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...(verified ? VERIFIED : { verified: false }),
});
const employerFee: StatutoryRule = {
  id: 't-fee', name: 'Test employer fee', kind: 'fixedFee', party: 'employer', fixedAmount: ngwee(1000),
  appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED,
};
const holidayPay: StatutoryRule = {
  id: 't-holidaypay', name: 'Test holiday pay', kind: 'holidayPay', multiplier: '2', hoursPerWeek: 48, standardDayHours: '8',
  appliesTo: REGULAR, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED,
};
const holiday = (id: string, name: string, date: string): StatutoryRule => ({
  id, name, kind: 'publicHoliday', date, appliesTo: ANY, effectiveFrom: `${date.slice(0, 7)}-01`, effectiveTo: `${date.slice(0, 7)}-${date.startsWith('2026-11') ? '30' : '31'}`, sourceUrl: src, ...VERIFIED,
});
const RULES: StatutoryRule[] = [
  pension('employee'), pension('employer'), employerFee, holidayPay,
  holiday('h-dec', 'Test Christmas', '2026-12-25'),
  holiday('h-nov', 'Test November day', '2026-11-12'),
];
const requirements = [
  { kind: 'contribution' as const, name: 'Test pension', party: 'employee' as const, appliesTo: ANY },
  { kind: 'contribution' as const, name: 'Test pension', party: 'employer' as const, appliesTo: ANY },
];

const pay = (effectiveMonth: string, basicNgwee: number, extra: Partial<StoredPay> = {}): StoredPay => ({
  effectiveMonth, basicNgwee, transportNgwee: 0, housingNgwee: 0, mealsNgwee: 0, otherAllowanceNgwee: 0, ...extra,
});
const worker = (patch: Partial<WorkerWithPay> = {}): WorkerWithPay => ({
  id: 'w1', name: 'Mary Banda', role: 'Cook', workerType: 'regular', startDate: '2026-03-01', napsaRegistered: null, isGuard: false, livesBeyond3kmNoTransport: 'unsure',
  payChanges: [pay('2026-03-01', 130000, { transportNgwee: 20000 })],
  ...patch,
});
const advance = (patch: Partial<AdvanceRow> = {}): AdvanceRow => ({ id: 'a1', workerId: 'w1', amountNgwee: 50000, dateGiven: '2026-12-05', note: '', acknowledgedOn: null, repayPerMonthNgwee: null, cancelledAt: null, ...patch });
const draftRow = (patch: Partial<PayRunRow> = {}): PayRunRow => ({
  id: 'p1', workerId: 'w1', month: '2026-12-01', status: 'draft', basicNgwee: 120000, otherPay: [{ name: 'Bonus', amountNgwee: 5000 }],
  holidaysWorked: [{ ruleId: 'h-dec', hoursWorked: '6' }], otherDeductions: [{ label: 'Loan', amountNgwee: 2000 }], paymentReference: 'REF-1',
  result: null, rulesUsed: null, ruleIdsUsed: null, employerName: null, workerName: null, workerRole: null, finalisedAt: null, ...patch,
});

function setup(options: { workers?: WorkerWithPay[]; run?: PayRunRow | null; advances?: AdvanceRow[]; finals?: { month: string; result: { advances: { id: string; deducted: number }[] } }[]; rules?: StatutoryRule[]; api?: ReturnType<typeof fakeApi> } = {}) {
  const api =
    options.api ??
    fakeApi({
      workers: { list: async () => ok(options.workers ?? [worker()]) },
      advances: { list: async () => ok(options.advances ?? []) },
      payRuns: { get: async () => ok(options.run ?? null), listFinalForWorker: async () => ok(options.finals ?? []) },
    });
  const user = userEvent.setup();
  renderWithProviders(<PayRunScreen workerId="w1" month="2026-12" />, { api, rules: options.rules ?? RULES, requirements });
  return { api, user };
}
const P = copy.payRun.fields;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const lineValue = (label: string) => (screen.getAllByText(label).map((e) => e.closest('.line')).find((l) => l !== null) as HTMLElement).querySelector('dd')!.textContent;
const ready = () => screen.findByText(copy.payResult.gross);
const noBadWords = () => expect(wordProblems(document.body.textContent ?? '')).toEqual([]);

describe('the month and the worker', () => {
  it('offers months from the start month to the current month only', async () => {
    setup();
    await screen.findByLabelText(P.basic);
    const years = within(screen.getByLabelText(copy.payRunPage.monthYear)).getAllByRole('option').map((o) => o.textContent);
    expect(years).toEqual(['2026']);
    const months = within(screen.getByLabelText(copy.payRunPage.monthMonth)).getAllByRole('option').map((o) => o.textContent);
    expect(months).toEqual(MONTH_NAMES.slice(2, 12));
    expect((screen.getByLabelText(copy.payRunPage.monthMonth) as HTMLSelectElement).value).toBe('12');
    // One visible "Month" label: the group's name is for screen readers only.
    const legend = screen.getByLabelText(copy.payRunPage.monthMonth).closest('fieldset')!.querySelector('legend')!;
    expect(legend.className).toContain('visually-hidden');
    expect(legend.textContent).not.toBe(copy.payRunPage.monthMonth);
  });

  it('says so when there is no worker yet', async () => {
    setup({ workers: [] });
    expect(await screen.findByText(new RegExp(copy.payRunPage.noWorkers))).toBeTruthy();
  });

  it('opens the payslip link instead of a form when a final pay run exists for the month', async () => {
    setup({ run: draftRow({ id: 'p9', status: 'final' }) });
    expect(await screen.findByText(copy.payRunPage.alreadyFinal)).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.payRunPage.openPayslip }).getAttribute('href')).toBe('/pay-runs/p9');
    expect(screen.queryByLabelText(P.basic)).toBeNull();
  });

  it('shows "This may need review." for a short-term worker', async () => {
    setup({ workers: [worker({ workerType: 'shortTerm' })] });
    await screen.findByLabelText(P.basic);
    expect(screen.getByText('This may need review.')).toBeTruthy();
  });
});

describe('pre-fill', () => {
  it('fills basic pay and the allowances from the pay in force, with the part-month hint', async () => {
    setup();
    await screen.findByLabelText(P.basic);
    await waitFor(() => expect(field(P.basic).value).toBe('1300.00'));
    expect(screen.getByText(copy.payRunPage.partMonthHint)).toBeTruthy();
    expect(field(P.otherPayName).value).toBe(copy.addWorker.fields.transport);
    expect(field(P.otherPayAmount).value).toBe('200.00');
  });

  it('says so and leaves the fields empty when no pay is in force', async () => {
    setup({ workers: [worker({ payChanges: [pay('2027-02-01', 130000)] })] });
    expect(await screen.findByText(copy.payRunPage.noPayInForce)).toBeTruthy();
    expect(field(P.basic).value).toBe('');
    expect(screen.queryByLabelText(P.otherPayName)).toBeNull();
  });

  it('opens a saved draft with its values', async () => {
    setup({ run: draftRow() });
    await waitFor(() => expect(field(P.basic).value).toBe('1200.00'));
    expect(field(P.otherPayName).value).toBe('Bonus');
    expect(field(P.otherPayAmount).value).toBe('50.00');
    expect(field(P.holidayHours).value).toBe('6');
    expect(field(P.deductionLabel).value).toBe('Loan');
    expect(field(P.deductionAmount).value).toBe('20.00');
    expect(field(P.reference).value).toBe('REF-1');
  });
});

describe('the preview', () => {
  it('shows every line from the engine, with the shares on separate lines', async () => {
    setup();
    await ready();
    expect(lineValue(copy.payResult.basic)).toBe('K1,300.00');
    expect(lineValue(copy.addWorker.fields.transport)).toBe('K200.00');
    expect(lineValue(copy.payResult.gross)).toBe('K1,500.00');
    expect(lineValue(copy.payResult.employeeShare)).toBe('K65.00');
    expect(lineValue(copy.payResult.employerShare)).toBe('K65.00');
    expect(screen.getByText(copy.payResult.employerShareNote)).toBeTruthy();
    expect(lineValue(copy.payResult.fee('Test employer fee', 'employer'))).toBe('K10.00');
    expect(lineValue(copy.payResult.employeeTotal)).toBe('K65.00');
    expect(lineValue(copy.payResult.net)).toBe('K1,435.00');
    expect(lineValue(copy.payResult.employerSharesTotal)).toBe('K75.00');
    expect(lineValue(copy.payResult.employerTotalCost)).toBe('K1,575.00');
    expect(screen.getAllByText(copy.payResult.rulesDated('Test pension', '2026-01-01')).length).toBeGreaterThan(0);
    // The rules used sit behind a closed toggle.
    const toggle = screen.getByText(copy.payResult.rulesToggle);
    expect(toggle.tagName).toBe('SUMMARY');
    expect((toggle.closest('details') as HTMLDetailsElement).open).toBe(false);
    expect(screen.queryByText(copy.payResult.rateNotVerified)).toBeNull();
    noBadWords();
  });

  it('changes as the form changes', async () => {
    const { user } = setup();
    await ready();
    await user.clear(field(P.basic));
    await user.type(field(P.basic), '2000');
    await waitFor(() => expect(lineValue(copy.payResult.basic)).toBe('K2,000.00'));
    expect(lineValue(copy.payResult.employeeShare)).toBe('K100.00');
  });

  it('lists only the public holidays of this month, and pays a worked holiday', async () => {
    const { user } = setup();
    await ready();
    expect(screen.getByLabelText(copy.payRunPage.holidayChoice('Test Christmas', '2026-12-25'))).toBeTruthy();
    expect(screen.queryByText(new RegExp('Test November day'))).toBeNull();
    expect(screen.queryByLabelText(P.holidayHours)).toBeNull();
    await user.click(screen.getByLabelText(copy.payRunPage.holidayChoice('Test Christmas', '2026-12-25')));
    await user.type(field(P.holidayHours), '8');
    // K1,300.00 a month / 208 hours = K6.25 an hour; 8 hours at double = K100.00.
    expect(await screen.findByText(copy.payResult.holiday('Test Christmas', '2026-12-25', '8'))).toBeTruthy();
    expect(lineValue(copy.payResult.holiday('Test Christmas', '2026-12-25', '8'))).toBe('K100.00');
  });

  it('adds and removes other pay and other deductions, and shows the deduction taken', async () => {
    const { user } = setup();
    await ready();
    await user.click(screen.getByRole('button', { name: copy.payRunPage.addDeduction }));
    await user.type(field(P.deductionLabel), 'Loan');
    await user.type(field(P.deductionAmount), '30');
    expect(await screen.findByText(copy.payResult.deductionTaken('Loan'))).toBeTruthy();
    expect(lineValue(copy.payResult.deductionTaken('Loan'))).toBe('K30.00');
    await user.click(screen.getByRole('button', { name: copy.payRunPage.removeDeduction(1) }));
    await waitFor(() => expect(screen.queryByText(copy.payResult.deductionTaken('Loan'))).toBeNull());
    await user.click(screen.getByRole('button', { name: copy.payRunPage.removeOtherPay(1) }));
    await waitFor(() => expect(lineValue(copy.payResult.gross)).toBe('K1,300.00'));
  });

  it('brings outstanding advances in by themselves, read-only, and never takes more than what is outstanding', async () => {
    setup({
      advances: [advance({ amountNgwee: 50000 })],
      finals: [{ month: '2026-11-01', result: { advances: [{ id: 'a1', deducted: 40000 }] } }],
    });
    await ready();
    expect(screen.getByText(copy.payRunPage.advanceItem(50000, '2026-12-05', 10000))).toBeTruthy();
    expect(copy.payRunPage.advanceItem(30000, '2026-11-02', 20000) + ' ' + copy.payRunPage.advanceRepay(10000)).toBe('Advance of K300.00 given 2 November 2026. K200.00 outstanding. Agreed repayment: K100.00 a month.');
    expect(screen.queryByRole('checkbox', { name: /advance/i })).toBeNull();
    expect(lineValue(copy.payResult.advanceOutstanding(1))).toBe('K100.00');
    expect(lineValue(copy.payResult.advanceDeducted(1))).toBe('K100.00');
    expect(lineValue(copy.payResult.advanceCarried(1))).toBe('K0.00');
    expect(lineValue(copy.payResult.advancesTaken)).toBe('K100.00');
    expect(lineValue(copy.payResult.employeeTotal)).toBe('K165.00');
    expect(lineValue(copy.payResult.net)).toBe('K1,335.00');
  });

  it('holds an advance to its agreed monthly repayment and carries the rest forward, and shows the terms', async () => {
    setup({ advances: [advance({ amountNgwee: 50000, repayPerMonthNgwee: 10000 })] });
    await ready();
    expect(screen.getByText(/Agreed repayment: K100\.00 a month\./)).toBeTruthy();
    expect(lineValue(copy.payResult.advanceOutstanding(1))).toBe('K500.00');
    expect(lineValue(copy.payResult.advanceDeducted(1))).toBe('K100.00');
    expect(lineValue(copy.payResult.advanceCarried(1))).toBe('K400.00');
    expect(lineValue(copy.payResult.advancesTaken)).toBe('K100.00');
  });

  it('never lists or takes a cancelled advance', async () => {
    setup({ advances: [advance({ cancelledAt: '2026-12-06T10:00:00Z' })] });
    expect(await screen.findByText(copy.payRunPage.advancesNone)).toBeTruthy();
    await ready();
    expect(screen.queryByText(copy.payResult.advancesHeading)).toBeNull();
  });

  it('says there is no outstanding advance when there is none', async () => {
    setup();
    expect(await screen.findByText(copy.payRunPage.advancesNone)).toBeTruthy();
  });

  it('shows "Rate not verified" and "Not calculated" in the caution style, never a made-up figure', async () => {
    setup({ rules: [pension('employee', false), pension('employer'), employerFee, holidayPay] });
    await ready();
    const share = screen.getByText(copy.payResult.employeeShare).closest('.line')!;
    expect(within(share as HTMLElement).getByText(copy.payResult.rateNotVerified).className).toBe('caution');
    expect(lineValue(copy.payResult.net)).toBe(copy.payResult.notCalculated);
    expect(lineValue(copy.payResult.employeeTotal)).toBe(copy.payResult.notCalculated);
    expect(screen.getByText(copy.payResult.rateNotVerifiedHeading)).toBeTruthy();
    expect(screen.getByText(copy.payResult.rateNotVerifiedItem('Test pension', 'employee', 'unverified'))).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/K0\.00.*Net pay/);
    noBadWords();
  });

  it('for a guard with a holiday worked, holiday pay says rate not verified with the 240-hour note', async () => {
    const guards = [{ kind: 'holidayPay' as const, ruleName: 'Test holiday pay', withholdForGuardWithHolidays: true }];
    const api = fakeApi({
      workers: { list: async () => ok([worker({ isGuard: true })]) },
      payRuns: { get: async () => ok(draftRow()) },
    });
    renderWithProviders(<PayRunScreen workerId="w1" month="2026-12" />, { api, rules: RULES, requirements, guards });
    await ready();
    expect(lineValue(copy.payResult.holidayPay)).toBe(copy.payResult.rateNotVerified);
    expect(screen.getByText(copy.holidayGuardNote)).toBeTruthy();
  });

  it('says what is missing when the form is empty or wrong, and shows no figures', async () => {
    const { user } = setup();
    await ready();
    await user.clear(field(P.basic));
    expect(await screen.findByText(copy.payRunPage.previewMissing)).toBeTruthy();
    expect(screen.getByText(copy.kwachaError('empty', P.basic))).toBeTruthy();
    expect(screen.queryByText(copy.payResult.gross)).toBeNull();
    await user.type(field(P.basic), 'abc');
    expect(await screen.findByText(copy.kwachaError('letters', P.basic))).toBeTruthy();
  });
});

describe('saving a draft', () => {
  it('shows every problem together, names each field and focuses the first, without saving', async () => {
    const { api, user } = setup();
    await ready();
    await user.clear(field(P.basic));
    await user.type(field(P.reference), 'x'.repeat(41));
    await user.click(screen.getByRole('button', { name: copy.payRunPage.saveDraft }));
    const alert = screen.getAllByRole('alert').find((a) => a.className === 'summary')!;
    expect(within(alert).getByText(copy.kwachaError('empty', P.basic))).toBeTruthy();
    expect(within(alert).getByText(copy.payRun.errors.referenceTooLong)).toBeTruthy();
    expect(document.activeElement).toBe(field(P.basic));
    expect(api.payRuns.saveDraft).not.toHaveBeenCalled();
  });

  it('inserts the first time and updates after that, sending whole ngwee and the exact inputs', async () => {
    const { api, user } = setup();
    await ready();
    await user.type(field(P.reference), 'REF-9');
    await user.click(screen.getByRole('button', { name: copy.payRunPage.saveDraft }));
    expect(await screen.findByText(copy.payRunPage.draftSaved)).toBeTruthy();
    expect(api.payRuns.saveDraft).toHaveBeenLastCalledWith({
      id: null,
      workerId: 'w1',
      inputs: {
        month: '2026-12-01',
        basicNgwee: 130000,
        otherPay: [{ name: copy.addWorker.fields.transport, amountNgwee: 20000 }],
        holidaysWorked: [],
        otherDeductions: [],
        paymentReference: 'REF-9',
      },
    });
    await user.click(screen.getByRole('button', { name: copy.payRunPage.saveDraft }));
    await waitFor(() => expect(api.payRuns.saveDraft).toHaveBeenCalledTimes(2));
    expect(api.payRuns.saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'p-new' }));
  });

  it('is not blocked by "Rate not verified"', async () => {
    const { api, user } = setup({ rules: [pension('employee', false), pension('employer'), employerFee] });
    await ready();
    await user.click(screen.getByRole('button', { name: copy.payRunPage.saveDraft }));
    await waitFor(() => expect(api.payRuns.saveDraft).toHaveBeenCalledTimes(1));
  });

  it('says "Saving..." while it saves, and a double tap saves once', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const api = fakeApi({
      workers: { list: async () => ok([worker()]) },
      payRuns: { saveDraft: async () => (await gate, ok({ id: 'p5' })) },
    });
    const { user } = setup({ api });
    await ready();
    await user.dblClick(screen.getByRole('button', { name: copy.payRunPage.saveDraft }));
    expect(api.payRuns.saveDraft).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: copy.payRunPage.savingDraft })).toBeTruthy();
    release();
    expect(await screen.findByText(copy.payRunPage.draftSaved)).toBeTruthy();
  });

  it('keeps the input and shows the plain sentence when saving fails', async () => {
    const api = fakeApi({
      workers: { list: async () => ok([worker()]) },
      payRuns: { saveDraft: async () => failure(copy.errors.network, 'network') },
    });
    const { user } = setup({ api });
    await ready();
    await user.click(screen.getByRole('button', { name: copy.payRunPage.saveDraft }));
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
    expect(field(P.basic).value).toBe('1300.00');
  });

  it('deletes a draft, once, and then offers no delete', async () => {
    const { api, user } = setup({ run: draftRow() });
    await screen.findByText(copy.payResult.gross);
    await user.click(screen.getByRole('button', { name: copy.payRunPage.deleteDraft }));
    expect(await screen.findByText(copy.payRunPage.draftDeleted)).toBeTruthy();
    expect(api.payRuns.deleteDraft).toHaveBeenCalledWith('p1');
    expect(screen.queryByRole('button', { name: copy.payRunPage.deleteDraft })).toBeNull();
  });

  it('offers no delete when there is no draft', async () => {
    setup();
    await ready();
    expect(screen.queryByRole('button', { name: copy.payRunPage.deleteDraft })).toBeNull();
  });
});

describe('reading', () => {
  it('reads with the signed-in user: this worker and month only, no employer filter', async () => {
    const { api } = setup();
    await ready();
    expect(api.payRuns.get).toHaveBeenCalledWith('w1', '2026-12-01');
    expect(api.advances.list).toHaveBeenCalledWith('w1');
    expect(api.payRuns.listFinalForWorker).toHaveBeenCalledWith('w1');
  });

  it('labels the payment reference as entered by the employer', async () => {
    setup();
    await ready();
    expect(screen.getByText(copy.payRunPage.referenceHint)).toBeTruthy();
    expect(fireEvent).toBeTruthy();
  });
});
describe('finalising', () => {
  const finaliseButton = () => screen.getByRole('button', { name: copy.finalise.button });
  const confirmButton = () => screen.getByRole('button', { name: new RegExp(`^(${copy.finalise.confirm}|${copy.finalise.saving.replace('.', '\\.')})$`) });
  const DIGEST = expect.stringMatching(/^[0-9a-f]{64}$/);

  it('asks in plain words first, and Cancel closes it without calling the server', async () => {
    const { api, user } = setup();
    await ready();
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(finaliseButton());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('You cannot change this pay run afterwards.')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: copy.finalise.cancel }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.payRuns.finalise).not.toHaveBeenCalled();
    noBadWords();
  });

  it('hides Save draft, Finalise and Delete draft while the question is open, and brings them back on Cancel', async () => {
    const { user } = setup({ run: draftRow() });
    await screen.findByText(copy.payResult.gross);
    const names = [copy.payRunPage.saveDraft, copy.finalise.button, copy.payRunPage.deleteDraft];
    for (const name of names) expect(screen.getByRole('button', { name })).toBeTruthy();
    await user.click(finaliseButton());
    for (const name of names) expect(screen.queryByRole('button', { name }), name).toBeNull();
    expect(screen.getByRole('button', { name: 'Yes, finalise' })).toBeTruthy();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: copy.finalise.cancel }));
    for (const name of names) expect(screen.getByRole('button', { name }), name).toBeTruthy();
  });

  it('the confirm button reads "Yes, finalise", then "Saving..." while it works', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const api = fakeApi({ workers: { list: async () => ok([worker()]) }, payRuns: { finalise: async () => (await gate, failure(copy.errors.network, 'network')) } });
    const { user } = setup({ api });
    await ready();
    await user.click(finaliseButton());
    expect(confirmButton().textContent).toBe('Yes, finalise');
    await user.click(confirmButton());
    expect(confirmButton().textContent).toBe('Saving...');
    expect(screen.queryByRole('button', { name: copy.payRunPage.saveDraft })).toBeNull();
    release();
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
    expect(confirmButton().textContent).toBe('Yes, finalise');
  });

  it('does not open for an invalid form, and shows the problems instead', async () => {
    const { api, user } = setup();
    await ready();
    await user.clear(field(P.basic));
    await user.click(finaliseButton());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(field(P.basic));
    expect(api.payRuns.finalise).not.toHaveBeenCalled();
  });

  it('is not blocked by "Rate not verified"', async () => {
    const { user } = setup({ rules: [pension('employee', false), pension('employer'), employerFee] });
    await ready();
    await user.click(finaliseButton());
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('sends the worker, the inputs and the digest of what was shown, once, and goes to the payslip', async () => {
    push.mockClear();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const api = fakeApi({
      workers: { list: async () => ok([worker()]) },
      payRuns: { finalise: async () => (await gate, ok({ kind: 'final' as const, payRunId: 'p-final', alreadyFinal: false })) },
    });
    const { user } = setup({ api });
    await ready();
    await user.click(finaliseButton());
    await user.dblClick(confirmButton());
    expect(api.payRuns.finalise).toHaveBeenCalledTimes(1);
    expect(api.payRuns.finalise).toHaveBeenCalledWith('w1', expect.objectContaining({ month: '2026-12-01', basicNgwee: 130000 }), DIGEST);
    expect(confirmButton().textContent).toBe('Saving...');
    expect((confirmButton() as HTMLButtonElement).disabled).toBe(true);
    release();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/pay-runs/p-final'));
    expect(api.payRuns.finalise).toHaveBeenCalledTimes(1);
  });

  it('a "changed" answer shows the server figures and the plain sentence, goes nowhere, and the next confirm sends the new digest', async () => {
    push.mockClear();
    const alt = await buildPayRun({
      inputs: { month: '2026-12-01', basicNgwee: 140000, otherPay: [], holidaysWorked: [], otherDeductions: [], paymentReference: null },
      worker: { workerType: 'regular', startDate: '2026-03-01', isGuard: false },
      advances: [], rules: RULES, requirements, guards: [], today: '2026-12-16',
    });
    if (!alt.ok) throw new Error('alt failed');
    const finalise = vi
      .fn()
      .mockResolvedValueOnce(ok({ kind: 'changed' as const, figures: alt.value, message: copy.finalise.changed }))
      .mockResolvedValueOnce(ok({ kind: 'final' as const, payRunId: 'p-final', alreadyFinal: false }));
    const api = fakeApi({ workers: { list: async () => ok([worker()]) }, payRuns: { finalise } });
    const { user } = setup({ api });
    await ready();
    await user.click(finaliseButton());
    await user.click(confirmButton());
    expect(await screen.findByText('The figures changed since you looked. Please check them and confirm again.')).toBeTruthy();
    expect(lineValue(copy.payResult.basic)).toBe('K1,400.00');
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    await user.click(confirmButton());
    await waitFor(() => expect(push).toHaveBeenCalledWith('/pay-runs/p-final'));
    expect(finalise.mock.calls[1]![2]).toBe(alt.value.digest);
    expect(finalise.mock.calls[0]![2]).not.toBe(alt.value.digest);
  });

  it('shows the plain sentence when it fails, keeps the dialog and the form, and goes nowhere', async () => {
    push.mockClear();
    const api = fakeApi({ workers: { list: async () => ok([worker()]) }, payRuns: { finalise: async () => failure(copy.errors.network, 'network') } });
    const { user } = setup({ api });
    await ready();
    await user.click(finaliseButton());
    await user.click(confirmButton());
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    expect(field(P.basic).value).toBe('1300.00');
    expect((confirmButton() as HTMLButtonElement).disabled).toBe(false);
  });
});
describe('the minimum-wage check on the pay-run screen', () => {
  const MIN: StatutoryRule = {
    id: 't-min', name: 'Test minimum wage', kind: 'minimumWage', components: [{ name: 'basic', minimum: ngwee(110000) }], fixedAmount: ngwee(130000),
    appliesTo: REGULAR, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED,
  };
  const status = () => screen.getAllByRole('status').find((s) => s.className.includes('check'))!;

  it('passes, in the pass colours, when basic and total are at or above the minimum', async () => {
    setup({ rules: [...RULES, MIN] });
    await ready();
    expect(status().className).toContain('check-pass');
    expect(status().textContent).toBe(copy.minimumWageCheck.pass('2026-01-01'));
    expect(screen.getByText(copy.payRunPage.minimumWagePartMonth)).toBeTruthy();
  });

  it('shows a shortfall in the error colours, with the part that is short', async () => {
    const { user } = setup({ rules: [...RULES, MIN] });
    await ready();
    await user.clear(field(P.basic));
    await user.type(field(P.basic), '900');
    await waitFor(() => expect(status().className).toContain('check-error'));
    expect(status().textContent).toContain('Basic pay: K200.00 short');
    expect(status().className).not.toContain('check-pass');
  });

  it('a total below the minimum is a shortfall too, and updates as the pay changes', async () => {
    const { user } = setup({ rules: [...RULES, MIN] });
    await ready();
    await user.clear(field(P.basic));
    await user.type(field(P.basic), '1200');
    await user.click(screen.getByRole('button', { name: copy.payRunPage.removeOtherPay(1) }));
    await waitFor(() => expect(status().className).toContain('check-error'));
    expect(status().textContent).toContain('Total: K100.00 short');
  });

  it('shows the caution colours and "Rate not verified" when the rule is not verified or there is none', async () => {
    const unverified = setup({ rules: [...RULES, { ...MIN, verified: false } as StatutoryRule] });
    await ready();
    expect(status().className).toContain('check-caution');
    expect(status().textContent).toBe(copy.minimumWageCheck.unverified('Test minimum wage'));
    expect(status().className).not.toContain('check-pass');
    expect(unverified.api).toBeTruthy();
  });

  it('shows the transport note on a pass when the answer is yes and the transport allowance is under K200', async () => {
    const api = fakeApi({
      workers: { list: async () => ok([worker({ livesBeyond3kmNoTransport: 'yes', payChanges: [pay('2026-03-01', 125000, { transportNgwee: 5000 })] })]) },
      payRuns: { get: async () => ok(null) },
    });
    renderWithProviders(<PayRunScreen workerId="w1" month="2026-12" />, { api, rules: [...RULES, MIN], requirements, separateAllowances: [{ component: 'transport', ngwee: 20000 }] });
    await ready();
    expect(status().className).toContain('check-pass');
    expect(screen.getByText(copy.minimumWageCheck.transportSeparateNote)).toBeTruthy();
  });

  it('uses the answer saved on the worker: "Not sure" shows when K200 transport is due, and "No" shows nothing about transport', async () => {
    const run = async (answer: 'unsure' | 'no') => {
      const api = fakeApi({
        workers: { list: async () => ok([worker({ livesBeyond3kmNoTransport: answer, payChanges: [pay('2026-03-01', 125000, { transportNgwee: 5000 })] })]) },
        payRuns: { get: async () => ok(null) },
      });
      renderWithProviders(<PayRunScreen workerId="w1" month="2026-12" />, { api, rules: [...RULES, MIN], requirements, separateAllowances: [{ component: 'transport', ngwee: 20000 }] });
      await ready();
    };
    await run('unsure');
    expect(status().className).toContain('check-pass');
    expect(within(status()).getByText(copy.minimumWageCheck.transportUnsureNote)).toBeTruthy();
    expect(within(status()).queryByText(copy.minimumWageCheck.transportSeparateNote)).toBeNull();
    cleanup();
    await run('no');
    expect(within(status()).queryByText(copy.minimumWageCheck.transportUnsureNote)).toBeNull();
    expect(within(status()).queryByText(copy.minimumWageCheck.transportSeparateNote)).toBeNull();
  });
  it('says to enter the pay while basic pay is empty or cannot be read', async () => {
    const { user } = setup({ rules: [...RULES, MIN] });
    await ready();
    await user.clear(field(P.basic));
    await waitFor(() => expect(status().textContent).toBe(copy.minimumWageCheck.empty));
    expect(status().className).not.toContain('check-pass');
  });
});

describe('the link to the law', () => {
  it('goes from the public holidays part to section 75', async () => {
    setup();
    await screen.findByLabelText(P.basic);
    expect(screen.getByRole('link', { name: copy.law.links.holidayPay }).getAttribute('href')).toBe('/law/act-2019-s75');
  });
});

describe('opened from a worker', () => {
  it('shows that worker as a fixed header with Change, not the list; Change brings the list back', async () => {
    const { user } = setup();
    await screen.findByLabelText(P.basic);
    expect(screen.queryByLabelText(copy.payRunPage.worker)).toBeNull();
    const header = document.querySelector('.fixed-worker') as HTMLElement;
    expect(header.textContent).toContain('Mary Banda');
    await user.click(screen.getByRole('button', { name: copy.payRunPage.changeFor('Mary Banda') }));
    expect((screen.getByLabelText(copy.payRunPage.worker) as HTMLSelectElement).value).toBe('w1');
    expect(document.querySelector('.fixed-worker')).toBeNull();
  });
});

describe('on a wide screen', () => {
  const wide = () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
  };
  it('puts the figures in a side panel: net pay, taken from pay, employer cost and the minimum-wage result', async () => {
    wide();
    setup();
    await ready();
    const panel = screen.getByRole('region', { name: copy.payRunPage.figures.heading });
    expect(panel.closest('aside')!.className).toBe('split-aside');
    expect(within(panel).getByText(copy.payResult.net)).toBeTruthy();
    expect(within(panel).getByText(copy.payRunPage.figures.deductions)).toBeTruthy();
    expect(within(panel).getByText(copy.payResult.employerTotalCost)).toBeTruthy();
    expect(within(panel).getByText(copy.payRunPage.figures.wageLabel)).toBeTruthy();
  });
  it('has no side panel on a phone', async () => {
    setup();
    await ready();
    expect(screen.queryByRole('region', { name: copy.payRunPage.figures.heading })).toBeNull();
  });
});
