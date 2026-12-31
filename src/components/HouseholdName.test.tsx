import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { copy } from '@/lib/copy';
import { HOUSEHOLD, failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { AuthGate } from './AuthGate';
import { Dashboard } from './Dashboard';

const L = copy.householdName;
const noHousehold = (extra: Parameters<typeof fakeApi>[0] = {}) => fakeApi({ household: { get: async () => ok(null), ...extra.household } });

describe('the set-up step', () => {
  it('asks for an optional household name with a visible label and a hint', async () => {
    renderWithProviders(<AuthGate>x</AuthGate>, { api: noHousehold() });
    const input = (await screen.findByLabelText(L.label)) as HTMLInputElement;
    expect(input.type).toBe('text');
    expect(screen.getByText(L.hint)).toBeTruthy();
    expect(input.required).toBe(false);
  });

  it('with no name, creates the household with no name', async () => {
    const api = noHousehold();
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    await userEvent.setup().click(await screen.findByRole('button', { name: copy.setup.confirm }));
    expect(api.household.create).toHaveBeenCalledTimes(1);
    expect(api.household.create).toHaveBeenCalledWith(null);
  });

  it('with a name, sends it trimmed', async () => {
    const api = noHousehold();
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(L.label), '  Zimba household ');
    await user.click(screen.getByRole('button', { name: copy.setup.confirm }));
    expect(api.household.create).toHaveBeenCalledWith('Zimba household');
  });

  it('refuses 61 characters with a message that names the field, and does not create', async () => {
    const api = noHousehold();
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    const user = userEvent.setup();
    const input = await screen.findByLabelText(L.label);
    await user.click(input);
    await user.paste('n'.repeat(61));
    await user.click(screen.getByRole('button', { name: copy.setup.confirm }));
    expect(screen.getByText(L.tooLong)).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input);
    expect(api.household.create).not.toHaveBeenCalled();
  });

  it('allows exactly 60 characters', async () => {
    const api = noHousehold();
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText(L.label));
    await user.paste('n'.repeat(60));
    await user.click(screen.getByRole('button', { name: copy.setup.confirm }));
    expect(api.household.create).toHaveBeenCalledWith('n'.repeat(60));
  });

  it('keeps the typed name when creating fails, and shows a plain sentence', async () => {
    const api = noHousehold({ household: { create: async () => failure(copy.errors.network, 'network') } });
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    const user = userEvent.setup();
    const input = (await screen.findByLabelText(L.label)) as HTMLInputElement;
    await user.type(input, 'Zimba household');
    await user.click(screen.getByRole('button', { name: copy.setup.confirm }));
    expect((await screen.findByRole('alert')).textContent).toBe(copy.errors.network);
    expect(input.value).toBe('Zimba household');
  });

  it('a double tap makes one create call', async () => {
    let calls = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const api = noHousehold({
      household: {
        create: async () => {
          calls += 1;
          await gate;
          return ok(HOUSEHOLD);
        },
      },
    });
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    await userEvent.setup().dblClick(await screen.findByRole('button', { name: copy.setup.confirm }));
    expect(calls).toBe(1);
    await act(async () => release());
  });
});

describe('on the dashboard', () => {
  const dashboard = (api = fakeApi()) => renderWithProviders(<AuthGate><Dashboard /></AuthGate>, { api });

  it('offers "Add a household name" when there is none', async () => {
    dashboard();
    expect(await screen.findByRole('button', { name: L.add })).toBeTruthy();
    expect(screen.queryByText(/^Household:/)).toBeNull();
  });

  it('shows the name and "Change the household name" when there is one', async () => {
    dashboard(fakeApi({ household: { get: async () => ok({ ...HOUSEHOLD, displayName: 'Zimba household' }) } }));
    expect(await screen.findByText(`${L.show('Zimba household')}`, { exact: false })).toBeTruthy();
    expect(screen.getByRole('button', { name: L.change })).toBeTruthy();
  });

  it('adds a name: the form opens with the label and hint, saving sends the id and the trimmed name, and the name appears', async () => {
    const api = fakeApi();
    dashboard(api);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: L.add }));
    expect(screen.getByText(L.hint)).toBeTruthy();
    await user.type(screen.getByLabelText(L.label), ' Zimba household ');
    await user.click(screen.getByRole('button', { name: L.save }));
    expect(api.household.updateName).toHaveBeenCalledWith('h1', 'Zimba household');
    expect(await screen.findByText(L.show('Zimba household'), { exact: false })).toBeTruthy();
    expect(screen.getByRole('button', { name: L.change })).toBeTruthy();
  });

  it('changing starts from the current name, and clearing it removes the name', async () => {
    const api = fakeApi({ household: { get: async () => ok({ ...HOUSEHOLD, displayName: 'Zimba household' }) } });
    dashboard(api);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: L.change }));
    const input = screen.getByLabelText(L.label) as HTMLInputElement;
    expect(input.value).toBe('Zimba household');
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: L.save }));
    expect(api.household.updateName).toHaveBeenCalledWith('h1', null);
    expect(await screen.findByRole('button', { name: L.add })).toBeTruthy();
    expect(screen.queryByText(/^Household:/)).toBeNull();
  });

  it('refuses 61 characters beside the field and does not save', async () => {
    const api = fakeApi();
    dashboard(api);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: L.add }));
    await user.click(screen.getByLabelText(L.label));
    await user.paste('n'.repeat(61));
    await user.click(screen.getByRole('button', { name: L.save }));
    expect(screen.getByText(L.tooLong)).toBeTruthy();
    expect(api.household.updateName).not.toHaveBeenCalled();
  });

  it('on failure keeps the form and the typed name, and shows a plain sentence', async () => {
    const api = fakeApi({ household: { updateName: async () => failure(copy.errors.network, 'network') } });
    dashboard(api);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: L.add }));
    await user.type(screen.getByLabelText(L.label), 'Zimba');
    await user.click(screen.getByRole('button', { name: L.save }));
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
    expect((screen.getByLabelText(L.label) as HTMLInputElement).value).toBe('Zimba');
  });

  it('cancel closes the form without saving', async () => {
    const api = fakeApi();
    dashboard(api);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: L.add }));
    await user.click(screen.getByRole('button', { name: L.cancel }));
    expect(screen.queryByLabelText(L.label)).toBeNull();
    expect(api.household.updateName).not.toHaveBeenCalled();
  });

  it('a double tap on Save makes one call', async () => {
    let calls = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const api = fakeApi({
      household: {
        updateName: async (_id: string, name: string | null) => {
          calls += 1;
          await gate;
          return ok({ ...HOUSEHOLD, displayName: name });
        },
      },
    });
    dashboard(api);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: L.add }));
    await user.type(screen.getByLabelText(L.label), 'Zimba');
    await user.dblClick(screen.getByRole('button', { name: L.save }));
    expect(calls).toBe(1);
    await act(async () => release());
  });

  it('shows nothing about a name when the dashboard is not inside a signed-in household', async () => {
    renderWithProviders(<Dashboard />, { api: fakeApi() });
    await screen.findByText(copy.dashboard.emptyPrompt);
    expect(screen.queryByRole('button', { name: L.add })).toBeNull();
  });

  it('the name is not described as official, verified or registered', () => {
    const words = Object.values(L).map((v) => (typeof v === 'function' ? v('Zimba household') : v)).join(' ');
    expect(words).not.toMatch(/official|verified|registered|approved/i);
  });
});

describe('the change link', () => {
  it('is a small link-style button next to the name, not a full button', async () => {
    renderWithProviders(<AuthGate><Dashboard /></AuthGate>, { api: fakeApi({ household: { get: async () => ok({ ...HOUSEHOLD, displayName: 'Zimba household' }) } }) });
    const change = await screen.findByRole('button', { name: copy.householdName.change });
    expect(change.className).toBe('link small-link');
  });
});
