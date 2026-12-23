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
  isGuard: false,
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
    expect(api.advances.create).toHaveBeenCalledWith({ workerId: 'w1', amountNgwee: 50050, dateGiven: '2026-12-16', note: 'Bus fare' });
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

  it('"Record that they confirmed" sets the date once, then reads the plain sentence', async () => {
    const user = userEvent.setup();
    const api = loaded([advance()]);
    renderWithProviders(<AdvancesScreen workerId="w1" />, { api });
    const button = await screen.findByRole('button', { name: new RegExp(copy.advances.confirmButton) });
    await user.dblClick(button);
    expect(await screen.findByText('Employer says the worker confirmed receipt on 16 December 2026')).toBeTruthy();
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
      'Hello Mary. I gave you an advance of K500.00 on 16 December 2026. Please reply YES if you received it. This only confirms that you received it. It does not agree to any deduction.',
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