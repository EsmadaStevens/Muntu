import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { copy } from '@/lib/copy';
import { HOUSEHOLD, failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { AuthGate, useHousehold } from './AuthGate';

function Page() {
  const { email, household } = useHousehold();
  const [secret] = useState('secret-worker-name');
  return (
    <p>
      page for {email} {household.id} {secret}
    </p>
  );
}

const signedOutApi = () => fakeApi({ auth: { getSession: async () => ok(null) } });
const noHouseholdApi = (extra: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({ household: { get: async () => ok(null), ...extra.household }, ...(extra.auth ? { auth: extra.auth } : {}) });

describe('signed out', () => {
  it('shows the sign-in form and the tagline, and makes no record call', async () => {
    const api = signedOutApi();
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    expect(await screen.findByRole('button', { name: copy.signIn.signInButton })).toBeTruthy();
    expect(screen.getByText(copy.landing.heading)).toBeTruthy();
    expect(screen.queryByText(/page for/)).toBeNull();
    expect(api.household.get).not.toHaveBeenCalled();
    expect(api.household.create).not.toHaveBeenCalled();
    expect(api.workers.list).not.toHaveBeenCalled();
  });

  it('signs in, then loads the household and shows the page', async () => {
    const api = fakeApi({ auth: { getSession: async () => ok(null) } });
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(copy.signIn.email), ' mary@example.org ');
    await user.type(screen.getByLabelText(copy.signIn.password), 'password1');
    await user.click(screen.getByRole('button', { name: copy.signIn.signInButton }));
    expect(await screen.findByText(/page for mary@example.org h1/)).toBeTruthy();
    expect(api.auth.signIn).toHaveBeenCalledWith('mary@example.org', 'password1');
  });

  it('shows a plain sentence when sign-in fails, and stays signed out', async () => {
    const api = fakeApi({
      auth: { getSession: async () => ok(null), signIn: async () => failure(copy.errors.invalidLogin, 'refused') },
    });
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(copy.signIn.email), 'a@b.org');
    await user.type(screen.getByLabelText(copy.signIn.password), 'wrongpass');
    await user.click(screen.getByRole('button', { name: copy.signIn.signInButton }));
    expect((await screen.findByRole('alert')).textContent).toBe(copy.errors.invalidLogin);
    expect(screen.queryByText(/page for/)).toBeNull();
  });

  it('creates an account with the sign-up mode', async () => {
    const api = signedOutApi();
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.signIn.switchToSignUp }));
    await user.type(screen.getByLabelText(copy.signIn.email), 'new@b.org');
    await user.type(screen.getByLabelText(copy.signIn.password), 'password1');
    await user.click(screen.getByRole('button', { name: copy.signIn.signUpButton }));
    await waitFor(() => expect(api.auth.signUp).toHaveBeenCalledWith('new@b.org', 'password1'));
  });
});

describe('household set-up', () => {
  it('shows "Set up your household" once, with one confirm button and no business choice', async () => {
    const api = noHouseholdApi();
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    expect(await screen.findByRole('heading', { name: copy.setup.heading })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: copy.setup.confirm })).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/business/i);
    expect(document.querySelectorAll('select, input[type="radio"]')).toHaveLength(0);
    expect(screen.queryByText(/page for/)).toBeNull();
  });

  it('creates one household and then shows the page', async () => {
    const api = noHouseholdApi();
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    await userEvent.setup().click(await screen.findByRole('button', { name: copy.setup.confirm }));
    expect(await screen.findByText(/page for mary@example.org h1/)).toBeTruthy();
    expect(api.household.create).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('heading', { name: copy.setup.heading })).toBeNull();
  });

  it('does not show the step when the household exists', async () => {
    const api = fakeApi();
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    expect(await screen.findByText(/page for mary@example.org h1/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: copy.setup.heading })).toBeNull();
    expect(api.household.create).not.toHaveBeenCalled();
  });

  it('shows a plain sentence when creating fails, and lets the user retry', async () => {
    let calls = 0;
    const api = noHouseholdApi({
      household: {
        create: async () => {
          calls += 1;
          return calls === 1 ? failure(copy.errors.network, 'network') : ok(HOUSEHOLD);
        },
      },
    });
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.setup.confirm }));
    expect((await screen.findByRole('alert')).textContent).toBe(copy.errors.network);
    await user.click(screen.getByRole('button', { name: copy.setup.confirm }));
    expect(await screen.findByText(/page for mary@example.org h1/)).toBeTruthy();
    expect(calls).toBe(2);
  });

  it('a double tap makes one create call', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let creates = 0;
    const api = noHouseholdApi({
      household: {
        create: async () => {
          creates += 1;
          await gate;
          return ok(HOUSEHOLD);
        },
      },
    });
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    const button = await screen.findByRole('button', { name: copy.setup.confirm });
    const user = userEvent.setup();
    await user.dblClick(button);
    expect(creates).toBe(1);
    expect(screen.getByRole('button', { name: copy.setup.confirming }).hasAttribute('disabled')).toBe(true);
    await act(async () => release());
    expect(await screen.findByText(/page for/)).toBeTruthy();
    expect(creates).toBe(1);
  });
});

describe('loading and errors', () => {
  it('shows a plain error and retries when the household cannot be loaded', async () => {
    let n = 0;
    const api = fakeApi({
      household: {
        get: async () => {
          n += 1;
          return n === 1 ? failure(copy.errors.network, 'network') : ok(HOUSEHOLD);
        },
      },
    });
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    expect((await screen.findByRole('alert')).textContent).toContain(copy.errors.network);
    await userEvent.setup().click(screen.getByRole('button', { name: copy.common.tryAgain }));
    expect(await screen.findByText(/page for/)).toBeTruthy();
  });

  it('shows a plain error when the session check fails', async () => {
    const api = fakeApi({ auth: { getSession: async () => failure(copy.errors.network, 'network') } });
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    expect((await screen.findByRole('alert')).textContent).toContain(copy.errors.network);
    expect(api.household.get).not.toHaveBeenCalled();
  });

  it('shows the checking message first', () => {
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api: fakeApi({ auth: { getSession: () => new Promise(() => {}) } }) });
    expect(screen.getByRole('status').textContent).toBe(copy.gate.checking);
  });
});

describe('signed in', () => {
  it('shows the shell with the email and the nav', async () => {
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api: fakeApi() });
    await screen.findByText(/page for/);
    expect(screen.getByText(copy.shell.signedInAs('mary@example.org'))).toBeTruthy();
    expect(screen.getByRole('navigation')).toBeTruthy();
    expect(screen.queryByText(copy.shell.sampleHousehold)).toBeNull();
  });

  it('labels a demo household', async () => {
    const api = fakeApi({ household: { get: async () => ok({ ...HOUSEHOLD, isDemo: true, expiresAt: '2026-12-17T10:00:00Z' }) } });
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    expect(await screen.findByText(copy.shell.sampleHousehold)).toBeTruthy();
  });

  it('signing out drops everything held in memory and shows the sign-in form', async () => {
    const api = fakeApi();
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    await screen.findByText(/secret-worker-name/);
    await userEvent.setup().click(screen.getByRole('button', { name: copy.shell.signOut }));
    expect(await screen.findByRole('button', { name: copy.signIn.signInButton })).toBeTruthy();
    expect(api.auth.signOut).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain('secret-worker-name');
    expect(document.body.textContent).not.toContain('mary@example.org');
  });

  it('signing in again after signing out starts clean', async () => {
    const api = fakeApi();
    renderWithProviders(<AuthGate><Page /></AuthGate>, { api });
    const user = userEvent.setup();
    await screen.findByText(/page for/);
    await user.click(screen.getByRole('button', { name: copy.shell.signOut }));
    await user.type(await screen.findByLabelText(copy.signIn.email), 'mary@example.org');
    await user.type(screen.getByLabelText(copy.signIn.password), 'password1');
    await user.click(screen.getByRole('button', { name: copy.signIn.signInButton }));
    expect(await screen.findByText(/page for mary@example.org/)).toBeTruthy();
  });
});
