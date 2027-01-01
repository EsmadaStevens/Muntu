import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { copy } from '@/lib/copy';
import { HOUSEHOLD, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { wordProblems } from '@/test/wording';
import { AppShell } from './AppShell';
import { AuthGate } from './AuthGate';
import { Dashboard } from './Dashboard';
import { Landing } from './Landing';

const L = copy.landing;

describe('the landing page', () => {
  it('says what Muntu does, with the sign-in form beside it and the sample household first', () => {
    renderWithProviders(<Landing onSignedIn={() => {}} offerDemo />);
    expect(screen.getByRole('heading', { level: 1, name: L.heading })).toBeTruthy();
    for (const f of L.features) expect(screen.getByRole('heading', { name: f.title })).toBeTruthy();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(L.features.length + L.steps.length);
    const card = document.getElementById('sign-in')!;
    expect(within(card).getByRole('heading', { name: copy.signIn.signInHeading })).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.demo.button }).className).toBe('large');
    // The bar's Sign in jumps to the form on the same page.
    expect(screen.getByRole('link', { name: copy.shell.signIn }).getAttribute('href')).toBe('/');
  });
  it('leaves the sample household out when the server cannot make one', () => {
    renderWithProviders(<Landing onSignedIn={() => {}} offerDemo={false} />);
    expect(screen.queryByRole('button', { name: copy.demo.button })).toBeNull();
  });
  it('passes the wording scan', () => {
    const strings = [L.eyebrow, L.heading, L.lead, L.featuresHeading, L.stepsHeading, L.footer, ...L.steps, ...L.features.flatMap((f) => [f.title, f.text])];
    for (const s of strings) expect(wordProblems(s), s).toEqual([]);
  });
  it('is what a signed-out visitor sees, and it reads no record', async () => {
    const api = fakeApi({ auth: { getSession: async () => ok(null) } });
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    expect(await screen.findByRole('heading', { level: 1, name: L.heading })).toBeTruthy();
    expect(api.household.get).not.toHaveBeenCalled();
  });
});

describe('the top bar on a phone', () => {
  it('has one menu button that opens and closes the tabs', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell email="mary@example.org" isDemo={false} onSignOut={() => {}}>
        x
      </AppShell>,
    );
    const toggle = screen.getByRole('button', { name: copy.shell.menu });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('header')!.className).toContain('menu-open');
    expect(screen.getByRole('button', { name: copy.shell.closeMenu })).toBe(toggle);
    await user.keyboard('{Escape}');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('the sample household on the dashboard', () => {
  it('shows its name without "(made-up data)": the tag and the banner already say it is a sample', async () => {
    const demo = { ...HOUSEHOLD, isDemo: true, expiresAt: '2027-01-02T13:21:00Z', displayName: 'Sample household (made-up data)' };
    renderWithProviders(<AuthGate><Dashboard /></AuthGate>, { api: fakeApi({ household: { get: async () => ok(demo) } }) });
    expect(await screen.findByText(copy.householdName.show('Sample household'))).toBeTruthy();
    expect(screen.queryByText(/made-up/i)).toBeNull();
  });
});
