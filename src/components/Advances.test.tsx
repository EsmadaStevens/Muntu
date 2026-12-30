import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { AdvanceRow, WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { advanceMessage } from '@/lib/whatsapp';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { wordProblems } from '@/test/wording';
import { AdvanceForm } from './AdvanceForm';
import { AdvanceNewScreen } from './AdvanceNewScreen';
import { AdvancesScreen } from './AdvancesScreen';
import { WhatsAppButton } from './WhatsAppButton';

const F = copy.advance.fields;
const worker = (patch: Partial<WorkerWithPay> = {}): WorkerWithPay => ({
  id: 'w1',
  name: 'Mary Banda',
  role: 'Cook',
  workerType: 'regular',
  startDate: '2026-03-01',
  napsaRegistered: null,
  isGuard: false, livesBeyond3kmNoTransport: 'unsure',
  payChanges: [],
  ...patch,
});
const advance = (patch: Partial<AdvanceRow> = {}): AdvanceRow => ({
  id: 'a1',
  workerId: 'w1',
  amountNgwee: 50000,
  dateGiven: '2026-12-05',
  note: '',
  acknowledgedOn: null,
  repayPerMonthNgwee: null,
  cancelledAt: null,
  ...patch,
});
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const saveButton = () => screen.getByRole('button', { name: new RegExp(`^(${copy.advances.save}|${copy.advances.saving.replace('.', '\\.')})$`) });
const noBadWords = () => expect(wordProblems(document.body.textContent ?? '')).toEqual([]);

describe('the advance form', () => {
  it('has an amount, a date that starts as today, and a note', () => {
    renderWithProviders(<AdvanceForm workerId="w1" onSaved={() => {}} />);
    expect(field(F.amount).value).toBe('');
    expect(field(F.dateGiven).value).toBe('2026-12-16');
    expect(field(F.dateGiven).type).toBe('date');
    expect(field(F.note).value).toBe('');
  });

  it('shows every message together, names each field, and focuses the first', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    renderWithProviders(<AdvanceForm workerId="w1" onSaved={() => {}} />, { api });
    fireEvent.change(field(F.dateGiven), { target: { value: '2027-02-01' } });
    await user.type(field(F.note), 'x'.repeat(201));
    await user.click(saveButton());
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText(copy.kwachaError('empty', F.amount))).toBeTruthy();
    expect(within(alert).getByText(copy.advance.errors.dateInFuture)).toBeTruthy();
    expect(within(alert).getByText(copy.advance.errors.noteTooLong)).toBeTruthy();
    expect(document.activeElement).toBe(field(F.amount));
    expect(api.advances.create).not.toHaveBeenCalled();
    noBadWords();
  });

  it('refuses an amount of zero and a date before 1990', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    renderWithProviders(<AdvanceForm workerId="w1" onSaved={() => {}} />, { api });
    await user.type(field(F.amount), '0');
    fireEvent.change(field(F.dateGiven), { target: { value: '1989-12-31' } });
    await user.click(saveButton());
    expect(screen.getAllByText(copy.advance.errors.amountZero).length).toBeGreaterThan(0);
    expect(screen.getAllByText(copy.advance.errors.dateTooEarly).length).toBeGreaterThan(0);
    expect(api.advances.create).not.toHaveBeenCalled();
  });

  it('saves the worker, whole ngwee, the date and the note', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    const saved: AdvanceRow[] = [];
    renderWithProviders(<AdvanceForm workerId="w1" onSaved={(a) => saved.push(a)} />, { api });
    await user.type(field(F.amount), '500.50');
    await user.type(field(F.note), '  Bus fare  ');
    await user.click(saveButton());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(api.advances.create).toHaveBeenCalledWith({ workerId: 'w1', amountNgwee: 50050, repayPerMonthNgwee: null, dateGiven: '2026-12-16', note: 'Bus fare' });
  });

  it('says "Saving..." and disables the button while it saves, and a double tap saves once', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const api = fakeApi({ advances: { create: async (input) => (await gate, ok(advance({ amountNgwee: input.amountNgwee }))) } });
    const user = userEvent.setup();
    renderWithProviders(<AdvanceForm workerId="w1" onSaved={() => {}} />, { api });
    await user.type(field(F.amount), '500');
    await user.dblClick(saveButton());
    expect(api.advances.create).toHaveBeenCalledTimes(1);
    expect(saveButton().textContent).toBe('Saving...');
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    release();
    await waitFor(() => expect((saveButton() as HTMLButtonElement).disabled).toBe(false));
    expect(api.advances.create).toHaveBeenCalledTimes(1);
  });

  it('keeps what was typed and shows the plain sentence when saving fails', async () => {
    const api = fakeApi({ advances: { create: async () => failure(copy.errors.network, 'network') } });
    const user = userEvent.setup();
    renderWithProviders(<AdvanceForm workerId="w1" onSaved={() => {}} />, { api });
    await user.type(field(F.amount), '500');
    await user.type(field(F.note), 'Bus fare');
    await user.click(saveButton());
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
    expect(field(F.amount).value).toBe('500');
    expect(field(F.note).value).toBe('Bus fare');
  });
});

describe('the advances page', () => {
  const loaded = (advances: AdvanceRow[], runs = [] as { month: string; result: { advances: { id: string; deducted: number }[] } }[]) =>
    fakeApi({
      workers: { list: async () => ok([worker(), worker({ id: 'w2', name: 'Joe' })]) },
      advances: { list: async () => ok(advances) },
      payRuns: { listFinalForWorker: async () => ok(runs) },
    });

  it('reads this worker only, with no employer filter, and shows date, amount, note and what is outstanding', async () => {
    const api = loaded([advance({ note: 'Bus fare' })], [{ month: '2026-11-01', result: { advances: [{ id: 'a1', deducted: 20000 }] } }]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    expect(await screen.findByRole('heading', { name: copy.advances.heading('Mary Banda') })).toBeTruthy();
    expect(api.advances.list).toHaveBeenCalledWith('w1');
    expect(api.payRuns.listFinalForWorker).toHaveBeenCalledWith('w1');
    expect(screen.getByText('K500.00')).toBeTruthy();
    expect(screen.getByText('Given 5 December 2026')).toBeTruthy();
    expect(screen.getByText('Note: Bus fare')).toBeTruthy();
    expect(screen.getByText('Still to be taken from pay: K300.00')).toBeTruthy();
    expect(screen.getByText(copy.advances.notConfirmed)).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.advances.logButton }).getAttribute('href')).toBe('/workers/w1/advances/new');
    noBadWords();
  });

  it('says nothing is left to take when it was all taken, and says so when there are no advances', async () => {
    const done = loaded([advance()], [{ month: '2026-11-01', result: { advances: [{ id: 'a1', deducted: 50000 }] } }]);
    const view = renderWithProviders(<AdvancesScreen workerId="w1" />, { api: done });
    expect(await screen.findByText(copy.advances.settled)).toBeTruthy();
    view.unmount();
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api: loaded([]) });
    expect(await screen.findByText(copy.advances.empty)).toBeTruthy();
  });

  it('"Record that they confirmed and agreed" sets the date once, then reads the plain sentence', async () => {
    const user = userEvent.setup();
    const api = loaded([advance()]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    const button = await screen.findByRole('button', { name: new RegExp(copy.advances.confirmButton) });
    await user.dblClick(button);
    expect(await screen.findByText('Employer says the worker confirmed receipt and agreed to the terms on 16 December 2026.')).toBeTruthy();
    expect(api.advances.acknowledge).toHaveBeenCalledTimes(1);
    expect(api.advances.acknowledge).toHaveBeenCalledWith('a1', '2026-12-16');
    expect(screen.queryByRole('button', { name: new RegExp(copy.advances.confirmButton) })).toBeNull();
    noBadWords();
  });

  it('shows the plain sentence when recording fails, and keeps the button', async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      workers: { list: async () => ok([worker()]) },
      advances: { list: async () => ok([advance()]), acknowledge: async () => failure(copy.errors.advanceAckSet, 'refused') },
    });
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    await user.click(await screen.findByRole('button', { name: new RegExp(copy.advances.confirmButton) }));
    expect(await screen.findByText(copy.errors.advanceAckSet)).toBeTruthy();
    expect(screen.getByRole('button', { name: new RegExp(copy.advances.confirmButton) })).toBeTruthy();
  });

  it('says so when the worker is not found, and when loading fails', async () => {
    renderWithProviders(<AdvancesScreen workerId="nobody" />, { api: loaded([]) });
    expect(await screen.findByText(copy.advances.workerNotFound)).toBeTruthy();
    const bad = fakeApi({ workers: { list: async () => failure(copy.errors.network, 'network') } });
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api: bad });
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
  });
});

describe('after saving: the WhatsApp message', () => {
  it('opens a text-only link with the exact message and no phone number', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ workers: { list: async () => ok([worker()]) } });
    renderWithProviders(<AdvanceNewScreen workerId="w1" />, { api });
    await user.type(await screen.findByLabelText(F.amount), '500');
    await user.click(saveButton());
    const link = (await screen.findByRole('link', { name: copy.advances.whatsappButton })) as HTMLAnchorElement;
    const href = link.getAttribute('href')!;
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    expect(href).not.toMatch(/phone=|wa\.me\/\d/);
    const text = decodeURIComponent(href.slice('https://wa.me/?text='.length));
    expect(text).toBe(advanceMessage({ workerName: 'Mary Banda', amountNgwee: 50000, dateGiven: '2026-12-16' }));
    expect(text).toBe(
      'Hello Mary. I gave you an advance of K500.00 on 16 December 2026, to be repaid from your next pay. Please reply YES if you received it and agree to this.',
    );
    expect(link.getAttribute('rel')).toContain('noopener');
    noBadWords();
  });

  it('the button carries text only', () => {
    renderWithProviders(<WhatsAppButton message="Hello 0971234567" label="Send" />);
    const href = screen.getByRole('link', { name: 'Send' }).getAttribute('href')!;
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
  });
});
describe('advance terms and cancelling', () => {
  const loaded = (advances: AdvanceRow[], runs = [] as { month: string; result: { advances: { id: string; deducted: number }[] } }[]) =>
    fakeApi({
      workers: { list: async () => ok([worker()]) },
      advances: { list: async () => ok(advances) },
      payRuns: { listFinalForWorker: async () => ok(runs) },
    });

  it('the form has an optional "Repay per month" field, sends it in whole ngwee, and says what empty means', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    renderWithProviders(<AdvanceForm workerId="w1" onSaved={() => {}} />, { api });
    expect(screen.getByText(copy.advance.repayHint)).toBeTruthy();
    await user.type(field(F.amount), '500');
    await user.type(field(F.repay), '100.50');
    await user.click(saveButton());
    await waitFor(() => expect(api.advances.create).toHaveBeenCalledTimes(1));
    expect(api.advances.create).toHaveBeenCalledWith({ workerId: 'w1', amountNgwee: 50000, repayPerMonthNgwee: 10050, dateGiven: '2026-12-16', note: '' });
  });

  it('sends no repayment when the field is empty, and refuses one above the advance or of zero, naming the field', async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    renderWithProviders(<AdvanceForm workerId="w1" onSaved={() => {}} />, { api });
    await user.type(field(F.amount), '500');
    await user.type(field(F.repay), '600');
    await user.click(saveButton());
    expect(await screen.findAllByText(copy.advance.errors.repayTooMuch)).not.toHaveLength(0);
    expect(document.activeElement).toBe(field(F.repay));
    expect(api.advances.create).not.toHaveBeenCalled();
    await user.clear(field(F.repay));
    await user.type(field(F.repay), '0');
    await user.click(saveButton());
    expect(await screen.findAllByText(copy.advance.errors.repayZero)).not.toHaveLength(0);
    await user.clear(field(F.repay));
    await user.click(saveButton());
    await waitFor(() => expect(api.advances.create).toHaveBeenCalledTimes(1));
    expect(api.advances.create).toHaveBeenCalledWith({ workerId: 'w1', amountNgwee: 50000, repayPerMonthNgwee: null, dateGiven: '2026-12-16', note: '' });
  });

  it('shows the agreed terms in the list, or that the whole advance is taken as far as pay allows', async () => {
    const api = loaded([advance({ id: 'a1', repayPerMonthNgwee: 10000 }), advance({ id: 'a2', dateGiven: '2026-12-06' })]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    expect(await screen.findByText('Repayment: K100.00 a month from pay.')).toBeTruthy();
    expect(screen.getByText('Repayment: the whole advance, as far as pay allows.')).toBeTruthy();
    expect(wordProblems(document.body.textContent ?? '')).toEqual([]);
  });

  it('after saving with terms, the WhatsApp message says "to be repaid K__ a month from your pay"', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ workers: { list: async () => ok([worker()]) } });
    renderWithProviders(<AdvanceNewScreen workerId="w1" />, { api });
    await user.type(await screen.findByLabelText(F.amount), '500');
    await user.type(screen.getByLabelText(F.repay), '100');
    await user.click(saveButton());
    const link = (await screen.findByRole('link', { name: copy.advances.whatsappButton })) as HTMLAnchorElement;
    const text = decodeURIComponent(link.getAttribute('href')!.slice('https://wa.me/?text='.length));
    expect(text).toBe('Hello Mary. I gave you an advance of K500.00 on 16 December 2026, to be repaid K100.00 a month from your pay. Please reply YES if you received it and agree to this.');
    expect(text).toContain('to be repaid K100.00 a month from your pay');
  });

  it('changes the monthly repayment while nothing has been deducted', async () => {
    const user = userEvent.setup();
    const api = loaded([advance({ repayPerMonthNgwee: 10000 })]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    await user.click(await screen.findByRole('button', { name: copy.advances.changeRepay }));
    const input = screen.getByLabelText(F.repay) as HTMLInputElement;
    expect(input.value).toBe('100.00');
    await user.clear(input);
    await user.type(input, '250');
    await user.click(screen.getByRole('button', { name: copy.advances.saveRepay }));
    expect(await screen.findByText('Repayment: K250.00 a month from pay.')).toBeTruthy();
    expect(api.advances.setRepayment).toHaveBeenCalledWith('a1', 25000);
  });

  it('refuses a bad repayment in the field, without calling the server', async () => {
    const user = userEvent.setup();
    const api = loaded([advance()]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    await user.click(await screen.findByRole('button', { name: copy.advances.changeRepay }));
    await user.type(screen.getByLabelText(F.repay), '900');
    await user.click(screen.getByRole('button', { name: copy.advances.saveRepay }));
    expect(await screen.findByText(copy.advance.errors.repayTooMuch)).toBeTruthy();
    expect(api.advances.setRepayment).not.toHaveBeenCalled();
  });

  it('locks the terms and cancelling once anything has been deducted, and says why', async () => {
    const api = loaded([advance()], [{ month: '2026-11-01', result: { advances: [{ id: 'a1', deducted: 10000 }] } }]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    expect(await screen.findByText(copy.advances.repayLocked)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.advances.changeRepay })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.advances.cancelButton })).toBeNull();
  });

  it('cancels after a plain-words question, once, and then shows it cancelled and offers nothing else', async () => {
    const user = userEvent.setup();
    const api = loaded([advance()]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    await user.click(await screen.findByRole('button', { name: copy.advances.cancelButton }));
    expect(screen.getByText(copy.advances.cancelAsk)).toBeTruthy();
    expect(api.advances.cancel).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: copy.advances.cancelNo }));
    expect(screen.queryByText(copy.advances.cancelAsk)).toBeNull();
    await user.click(screen.getByRole('button', { name: copy.advances.cancelButton }));
    await user.dblClick(screen.getByRole('button', { name: copy.advances.cancelYes }));
    expect(await screen.findByText(copy.advances.cancelled('2026-12-16'))).toBeTruthy();
    expect(api.advances.cancel).toHaveBeenCalledTimes(1);
    expect(api.advances.cancel).toHaveBeenCalledWith('a1');
    for (const name of [copy.advances.cancelButton, copy.advances.changeRepay, copy.advances.confirmButton]) {
      expect(screen.queryByRole('button', { name: new RegExp(name) })).toBeNull();
    }
    expect(screen.queryByText(copy.advances.outstanding(50000))).toBeNull();
    expect(wordProblems(document.body.textContent ?? '')).toEqual([]);
  });

  it('offers no cancel for a confirmed advance, and shows a cancelled one as not outstanding', async () => {
    const api = loaded([advance({ id: 'a1', acknowledgedOn: '2026-12-06' }), advance({ id: 'a2', dateGiven: '2026-12-07', cancelledAt: '2026-12-08T10:00:00Z' })]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    await screen.findByText(copy.advances.cancelled('2026-12-08'));
    expect(screen.queryByRole('button', { name: copy.advances.cancelButton })).toBeNull();
    expect(screen.getAllByText(copy.advances.outstanding(50000))).toHaveLength(1);
  });

  it('shows the plain sentence when the database refuses a cancel', async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      workers: { list: async () => ok([worker()]) },
      advances: { list: async () => ok([advance()]), cancel: async () => failure(copy.errors.advanceHasDeductions, 'refused') },
    });
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    await user.click(await screen.findByRole('button', { name: copy.advances.cancelButton }));
    await user.click(screen.getByRole('button', { name: copy.advances.cancelYes }));
    expect(await screen.findByText(copy.errors.advanceHasDeductions)).toBeTruthy();
    expect(screen.queryByText(copy.advances.cancelled('2026-12-16'))).toBeNull();
  });
});

describe('the link to the law', () => {
  it('goes from both advance pages to section 68', async () => {
    const api = fakeApi({ workers: { list: async () => ok([worker()]) }, advances: { list: async () => ok([]) }, payRuns: { listFinalForWorker: async () => ok([]) } });
    const first = renderWithProviders(<AdvanceNewScreen workerId="w1" />, { api });
    expect((await screen.findByRole('link', { name: copy.law.links.advances })).getAttribute('href')).toBe('/law/act-2019-s68');
    first.unmount();
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    expect((await screen.findByRole('link', { name: copy.law.links.advances })).getAttribute('href')).toBe('/law/act-2019-s68');
  });
});
