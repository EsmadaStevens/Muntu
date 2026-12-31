import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createAppApi, type AppApi, type BackendLike } from '@/lib/api';
import { copy } from '@/lib/copy';
import { lookupPayslip, type FoundShare } from '@/server/payslipLookup';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { wordProblems } from '@/test/wording';
import { AppShell } from './AppShell';
import { DemoButton } from './DemoButton';
import { SignInForm } from './SignInForm';

const D = copy.demo;
const DETAILS = { email: 'demo-0123456789abcdef0123456789abcdef@demo.muntu.invalid', password: 'q'.repeat(43) };

describe('the sample-household button', () => {
  it('is on the sign-in form only when offered', () => {
    const shown = renderWithProviders(<SignInForm onSignedIn={() => {}} offerDemo />);
    expect(screen.getByRole('button', { name: D.button })).toBeTruthy();
    expect(screen.getByText(D.hint)).toBeTruthy();
    shown.unmount();
    renderWithProviders(<SignInForm onSignedIn={() => {}} />);
    expect(screen.queryByRole('button', { name: D.button })).toBeNull();
  });

  it('asks the server once, signs in at once with the details, and keeps them nowhere', async () => {
    const api = fakeApi({ demo: { create: async () => ok(DETAILS) }, auth: { signIn: async (email: string) => ok({ email }) } });
    const signedIn = vi.fn();
    const user = userEvent.setup();
    localStorage.clear();
    sessionStorage.clear();
    renderWithProviders(<DemoButton onSignedIn={signedIn} />, { api });
    await user.click(screen.getByRole('button', { name: D.button }));
    await waitFor(() => expect(signedIn).toHaveBeenCalledWith(DETAILS.email));
    expect(api.demo.create).toHaveBeenCalledTimes(1);
    expect(api.auth.signIn).toHaveBeenCalledWith(DETAILS.email, DETAILS.password);
    const stored = [...Object.values({ ...localStorage }), ...Object.values({ ...sessionStorage })].join(' ');
    expect(stored).not.toContain(DETAILS.password);
    expect(stored).not.toContain(DETAILS.email);
    expect(document.body.innerHTML).not.toContain(DETAILS.password);
    expect(document.body.innerHTML).not.toContain(DETAILS.email);
  });

  it('shows the server\'s plain sentence when it says no, and signs nobody in', async () => {
    const api = fakeApi({ demo: { create: async () => failure(D.tooMany, 'refused') } });
    const signedIn = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<DemoButton onSignedIn={signedIn} />, { api });
    await user.click(screen.getByRole('button', { name: D.button }));
    expect(await screen.findByText(D.tooMany)).toBeTruthy();
    expect(api.auth.signIn).not.toHaveBeenCalled();
    expect(signedIn).not.toHaveBeenCalled();
  });

  it('says it could not make one when the sign-in fails', async () => {
    const api = fakeApi({ demo: { create: async () => ok(DETAILS) }, auth: { signIn: async () => failure(copy.errors.invalidLogin, 'refused') } });
    const user = userEvent.setup();
    renderWithProviders(<DemoButton onSignedIn={() => {}} />, { api });
    await user.click(screen.getByRole('button', { name: D.button }));
    expect(await screen.findByText(D.failed)).toBeTruthy();
  });

  it('passes the wording scan', () => {
    for (const s of [D.button, D.hint, D.working, D.failed, D.tooMany, D.unavailable, copy.shell.demoBanner('2026-12-31T12:05:00Z')]) expect(wordProblems(s), s).toEqual([]);
  });
});

describe('the banner of a sample household', () => {
  it('says it is a sample with made-up data and when it is deleted, in Lusaka time, instead of the sign-in address', () => {
    const html = renderToStaticMarkup(
      <AppShell email="demo-x@demo.muntu.invalid" isDemo expiresAt="2026-12-31T12:05:00Z" onSignOut={() => {}}>
        x
      </AppShell>,
    );
    expect(html).toContain('Sample household. Made-up data. Deleted at 14:05 on 31 December.');
    expect(html).not.toContain('demo-x@demo.muntu.invalid');
  });
  it('is not there for a real household', () => {
    const html = renderToStaticMarkup(
      <AppShell email="mary@example.org" isDemo={false} expiresAt={null} onSignOut={() => {}}>
        x
      </AppShell>,
    );
    expect(html).not.toContain('Sample household. Made-up data.');
    expect(html).toContain('Signed in as mary@example.org');
  });
  it('rolls the day over at Lusaka midnight', () => {
    expect(copy.shell.demoBanner('2026-12-31T22:30:00Z')).toBe('Sample household. Made-up data. Deleted at 00:30 on 1 January.');
  });
});

describe('the api call', () => {
  const backend = {} as BackendLike;
  const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
  it('POSTs to this site\'s /api/demo with no body content and no cache, and reads the details', async () => {
    const fetcher = answer(201, DETAILS);
    const api = createAppApi(backend, { fetch: fetcher as unknown as typeof fetch });
    expect(await api.demo.create()).toEqual({ ok: true, data: DETAILS });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/demo');
    expect(init).toMatchObject({ method: 'POST', body: '{}', cache: 'no-store', credentials: 'same-origin' });
  });
  it('turns every refusal into a plain sentence', async () => {
    const cases: [number, string][] = [[429, D.tooMany], [503, D.unavailable], [500, D.failed], [403, D.failed]];
    for (const [status, message] of cases) {
      const api = createAppApi(backend, { fetch: answer(status, { message: 'x' }) as unknown as typeof fetch });
      expect(await api.demo.create()).toMatchObject({ ok: false, message });
    }
    const broken = createAppApi(backend, { fetch: (async () => { throw new Error('down'); }) as unknown as typeof fetch });
    expect(await broken.demo.create()).toMatchObject({ ok: false, message: copy.errors.network });
  });
  it('has no way to change the email address or the password', () => {
    const api: AppApi = createAppApi(backend);
    expect(Object.keys(api.auth).sort()).toEqual(['getSession', 'signIn', 'signOut', 'signUp', 'token']);
  });
});

describe('a payslip link of a sample household', () => {
  const NOW = Date.parse('2027-01-02T00:00:00Z');
  const found = (patch: Partial<FoundShare>): FoundShare => ({
    expiresAt: '2027-01-30T00:00:00Z',
    revokedAt: null,
    payRun: { month: '2026-11-01', status: 'final', result: null, rulesUsed: null, employerName: null, workerName: 'x', workerRole: 'y', paymentReference: null },
    ...patch,
  });
  const token = 'A'.repeat(43);
  it('stops when the sample household has ended, even if the link itself has not', async () => {
    const r = await lookupPayslip(token, { nowMs: () => NOW, find: async () => found({ sampleExpiresAt: '2027-01-01T10:00:00Z' }) });
    expect(r).toEqual({ kind: 'unavailable', reason: 'expired' });
  });
  it('is judged as before for a real household', async () => {
    const r = await lookupPayslip(token, { nowMs: () => NOW, find: async () => found({ sampleExpiresAt: null }) });
    expect(r).toEqual({ kind: 'unavailable', reason: 'not-final' });
  });
});

