import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { wordProblems } from '@/test/wording';
import { EditWorkerScreen } from './EditWorkerScreen';
import { WorkerList } from './WorkerList';

const A = copy.addWorker;
const worker = (patch: Partial<WorkerWithPay> = {}): WorkerWithPay => ({
  id: 'w1', name: 'Mary Banda', role: 'Cook', workerType: 'regular', startDate: '2025-03-10', napsaRegistered: null, isGuard: false, livesBeyond3kmNoTransport: 'unsure',
  payChanges: [{ effectiveMonth: '2025-03-01', basicNgwee: 130000, transportNgwee: 0, housingNgwee: 0, mealsNgwee: 0, otherAllowanceNgwee: 0 }], ...patch,
});
const setup = (w: WorkerWithPay = worker(), overrides: Parameters<typeof fakeApi>[0] = {}) => {
  const api = fakeApi({ workers: { list: async () => ok([w]) }, ...overrides });
  const user = userEvent.setup();
  renderWithProviders(<EditWorkerScreen workerId={w.id} />, { api });
  return { api, user };
};
const group = (name: string) => screen.getByRole('group', { name });
const role = () => screen.getByLabelText(A.fields.role) as HTMLSelectElement;
const save = () => screen.getByRole('button', { name: copy.editWorker.save });

describe('Edit worker', () => {
  it('shows the worker\'s current values, and no name, start date or pay fields', async () => {
    setup(worker({ role: 'Driver', workerType: 'shortTerm', napsaRegistered: false, livesBeyond3kmNoTransport: 'yes' }));
    expect(await screen.findByRole('heading', { name: copy.editWorker.heading('Mary Banda') })).toBeTruthy();
    expect(role().value).toBe('Driver');
    expect((within(group(A.fields.workerType)).getByRole('radio', { name: A.workerTypeOptions.shortTerm }) as HTMLInputElement).checked).toBe(true);
    expect((within(group(A.fields.napsa)).getByRole('radio', { name: A.napsaOptions.no }) as HTMLInputElement).checked).toBe(true);
    expect((within(group(A.fields.livesFar)).getByRole('radio', { name: A.transportOptions.yes }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByLabelText(A.fields.name)).toBeNull();
    expect(screen.queryByLabelText(A.fields.startDate)).toBeNull();
    expect(screen.queryByLabelText(A.fields.basic)).toBeNull();
  });

  it('always shows the job type note', async () => {
    setup();
    await screen.findByRole('heading', { name: copy.editWorker.heading('Mary Banda') });
    expect(screen.getByText(copy.editWorker.jobTypeNote)).toBeTruthy();
  });

  it('saves the role, job type, NAPSA answer and transport answer in one call for this worker, and says so', async () => {
    const { api, user } = setup();
    await screen.findByRole('heading', { name: copy.editWorker.heading('Mary Banda') });
    await user.selectOptions(role(), 'Nanny');
    await user.click(within(group(A.fields.workerType)).getByRole('radio', { name: A.workerTypeOptions.shortTerm }));
    await user.click(within(group(A.fields.napsa)).getByRole('radio', { name: A.napsaOptions.yes }));
    await user.click(within(group(A.fields.livesFar)).getByRole('radio', { name: A.transportOptions.yes }));
    await user.click(save());
    expect(api.workers.update).toHaveBeenCalledTimes(1);
    expect(api.workers.update).toHaveBeenCalledWith('w1', { role: 'Nanny', workerType: 'shortTerm', napsaRegistered: true, livesBeyond3kmNoTransport: 'yes' });
    expect(await screen.findByText(copy.editWorker.saved)).toBeTruthy();
  });

  it('shows the 240-hour note only for the guard role, and sends the guard role as the role (the flag follows it)', async () => {
    const { api, user } = setup();
    await screen.findByRole('heading', { name: copy.editWorker.heading('Mary Banda') });
    expect(screen.queryByText(A.guardNote)).toBeNull();
    await user.selectOptions(role(), A.guardRole);
    expect(screen.getByText(A.guardNote)).toBeTruthy();
    await user.click(save());
    expect(api.workers.update).toHaveBeenCalledWith('w1', expect.objectContaining({ role: A.guardRole }));
    await user.selectOptions(role(), 'Cook');
    expect(screen.queryByText(A.guardNote)).toBeNull();
  });

  it('starts an unlisted role under Other, and asks for the role when Other is empty, saving nothing', async () => {
    const { api, user } = setup(worker({ role: 'Night watch' }));
    await screen.findByRole('heading', { name: copy.editWorker.heading('Mary Banda') });
    expect(role().value).toBe(A.otherRoleOption);
    const box = screen.getByLabelText(A.fields.otherRole) as HTMLInputElement;
    expect(box.value).toBe('Night watch');
    await user.clear(box);
    await user.click(save());
    expect((await screen.findAllByText(copy.fieldError.otherRoleEmpty)).length).toBeGreaterThan(0);
    expect(api.workers.update).not.toHaveBeenCalled();
  });

  it('shows a plain sentence and keeps the values when saving fails', async () => {
    const { user } = setup(worker(), { workers: { list: async () => ok([worker()]), update: async () => failure(copy.errors.network, 'network') } });
    await screen.findByRole('heading', { name: copy.editWorker.heading('Mary Banda') });
    await user.selectOptions(role(), 'Nanny');
    await user.click(save());
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
    expect(role().value).toBe('Nanny');
    expect(screen.queryByText(copy.editWorker.saved)).toBeNull();
  });

  it('says so when the worker is not found', async () => {
    const api = fakeApi({ workers: { list: async () => ok([worker()]) } });
    renderWithProviders(<EditWorkerScreen workerId="nobody" />, { api });
    expect(await screen.findByText(copy.editWorker.notFound)).toBeTruthy();
  });

  it('passes the wording scan', async () => {
    setup();
    await screen.findByRole('heading', { name: copy.editWorker.heading('Mary Banda') });
    expect(wordProblems(document.body.textContent ?? '')).toEqual([]);
  });
});

describe('the Edit link on the worker card', () => {
  it('goes to the edit page of that worker', async () => {
    const api = fakeApi({ workers: { list: async () => ok([worker()]) } });
    renderWithProviders(<WorkerList />, { api });
    const link = await screen.findByRole('link', { name: copy.workerList.editLinkFor('Mary Banda') });
    expect(link.getAttribute('href')).toBe('/workers/w1/edit');
  });
});

describe('the How to register link under the NAPSA question', () => {
  it('shows for "No" and "Not sure", hides for "Yes", and follows the answer as it changes', async () => {
    const { user } = setup(worker({ napsaRegistered: true }));
    await screen.findByRole('heading', { name: copy.editWorker.heading('Mary Banda') });
    expect(within(screen.getByRole('group', { name: copy.addWorker.fields.napsa })).queryByRole('link')).toBeNull();
    const napsa = screen.getByRole('group', { name: copy.addWorker.fields.napsa });
    const link = () => within(napsa).queryByRole('link', { name: copy.law.register.workerCardLink });
    const pick = (name: string) => user.click(within(napsa).getByRole('radio', { name }));
    await pick(copy.addWorker.napsaOptions.unsure);
    expect(link()!.getAttribute('href')).toBe('/law/register#napsa');
    await pick(copy.addWorker.napsaOptions.yes);
    expect(link()).toBeNull();
    await pick(copy.addWorker.napsaOptions.no);
    expect(link()!.getAttribute('href')).toBe('/law/register#napsa');
  });
});
