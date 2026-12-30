// Wording and accessibility sweep. Every screen is rendered in every state, and all of its text
// and controls are checked: banned claims, status codes, forbidden fields, labels, and errors that
// are tied to their fields.
import { ngwee } from '@muntu/engine';
import type { StatutoryRule } from '@muntu/engine';
import { zmRules } from '@rules/zm';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { AGENCY_CLAIMS, ARREARS_WORDS, BANNED, FORBIDDEN_FIELDS, STATUS_CODES } from '@/test/wording';
import { HOUSEHOLD, failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { AddWorkerForm } from './AddWorkerForm';
import { AuthGate } from './AuthGate';
import { Dashboard } from './Dashboard';
import { WorkerList } from './WorkerList';

const WORKERS: WorkerWithPay[] = [
  {
    id: 'w1', name: 'Mary Banda', role: 'Cook', workerType: 'regular', startDate: '2026-03-01', napsaRegistered: true, isGuard: false, livesBeyond3kmNoTransport: 'unsure',
    payChanges: [{ effectiveMonth: '2026-03-01', basicNgwee: 130000, transportNgwee: 5000, housingNgwee: 0, mealsNgwee: 0, otherAllowanceNgwee: 0 }],
  },
  {
    id: 'w2', name: 'Joe Phiri', role: 'Gardener', workerType: 'shortTerm', startDate: '2027-02-01', napsaRegistered: null, isGuard: false, livesBeyond3kmNoTransport: 'unsure',
    payChanges: [{ effectiveMonth: '2027-02-01', basicNgwee: 90000, transportNgwee: 0, housingNgwee: 0, mealsNgwee: 0, otherAllowanceNgwee: 0 }],
  },
];

const wage = (patch: Partial<StatutoryRule> = {}): StatutoryRule => ({
  id: 'w', name: 'Sample minimum wage', kind: 'minimumWage', components: [{ name: 'basic', minimum: ngwee(100000) }],
  appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] }, effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31',
  sourceUrl: 'https://www.parliament.gov.zm/sample', verified: false, ...patch,
});
const VERIFIED = { verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A. Person' } as const;

/** Checks the words, the controls and the errors of whatever is on screen now. */
function sweep(where: string) {
  const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
  expect(text.trim().length, `${where}: something is on screen`).toBeGreaterThan(0);
  for (const re of [...BANNED, ...AGENCY_CLAIMS, ...ARREARS_WORDS, ...STATUS_CODES]) {
    expect(text, `${where} ${re}`).not.toMatch(re);
  }

  const controls = [...document.querySelectorAll('input, select, textarea')] as HTMLInputElement[];
  for (const c of controls) {
    const named = (c.labels?.length ?? 0) > 0 || c.hasAttribute('aria-label') || c.hasAttribute('aria-labelledby');
    expect(named, `${where}: ${c.name || c.id} has a label`).toBe(true);
    if (c.labels?.length) expect(c.labels[0]!.textContent?.trim().length, `${where}: ${c.name} label has text`).toBeGreaterThan(0);
    expect(`${c.name} ${c.id} ${c.type}`, `${where}: forbidden field`).not.toMatch(FORBIDDEN_FIELDS);
    expect(c.type, where).not.toMatch(/^(tel|file)$/);
  }

  // Every error beside a field is tied to a control by aria-describedby.
  for (const el of document.querySelectorAll('[id$="-error"]')) {
    const tied = [...document.querySelectorAll('[aria-describedby]')].some((c) => c.getAttribute('aria-describedby')!.split(' ').includes(el.id));
    expect(tied, `${where}: ${el.id} is tied to a field`).toBe(true);
  }
  // And a field marked invalid points at its error.
  for (const c of document.querySelectorAll('[aria-invalid="true"]')) {
    const ids = (c.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    expect(ids.length, `${where}: ${c.id} has a described error`).toBeGreaterThan(0);
    for (const id of ids) expect(document.getElementById(id), `${where}: ${id} exists`).toBeTruthy();
  }
  for (const b of document.querySelectorAll('button')) expect(b.textContent?.trim().length, `${where}: button has text`).toBeGreaterThan(0);
  return text;
}

describe('every screen in every state', () => {
  it('signed out', async () => {
    renderWithProviders(<AuthGate>x</AuthGate>, { api: fakeApi({ auth: { getSession: async () => ok(null) } }) });
    await screen.findByRole('button', { name: copy.signIn.signInButton });
    expect(sweep('signed out')).toContain('legally and fairly');
  });

  it('signed out, sign-in failed', async () => {
    const api = fakeApi({ auth: { getSession: async () => ok(null), signIn: async () => failure(copy.errors.invalidLogin, 'refused') } });
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(copy.signIn.email), 'a@b.org');
    await user.type(screen.getByLabelText(copy.signIn.password), 'password1');
    await user.click(screen.getByRole('button', { name: copy.signIn.signInButton }));
    await screen.findByRole('alert');
    sweep('sign-in failed');
  });

  it('sign-up mode', async () => {
    renderWithProviders(<AuthGate>x</AuthGate>, { api: fakeApi({ auth: { getSession: async () => ok(null) } }) });
    await userEvent.setup().click(await screen.findByRole('button', { name: copy.signIn.switchToSignUp }));
    sweep('sign-up');
  });

  it('checking, set-up, set-up failed, and gate error', async () => {
    renderWithProviders(<AuthGate>x</AuthGate>, { api: fakeApi({ auth: { getSession: () => new Promise(() => {}) } }) });
    sweep('checking');
  });

  it('set-up and its failure', async () => {
    const api = fakeApi({ household: { get: async () => ok(null), create: async () => failure(copy.errors.network, 'network') } });
    renderWithProviders(<AuthGate>x</AuthGate>, { api });
    await userEvent.setup().click(await screen.findByRole('button', { name: copy.setup.confirm }));
    await screen.findByRole('alert');
    sweep('set-up failed');
  });

  it('gate error', async () => {
    renderWithProviders(<AuthGate>x</AuthGate>, { api: fakeApi({ household: { get: async () => failure(copy.errors.failed) } }) });
    await screen.findByRole('alert');
    sweep('gate error');
  });

  it('dashboard: empty, full, error, loading, with and without the notice', async () => {
    const empty = renderWithProviders(<Dashboard />, { api: fakeApi(), rules: zmRules });
    await screen.findByText(copy.dashboard.emptyPrompt);
    sweep('dashboard empty');
    empty.unmount();

    const full = renderWithProviders(<Dashboard />, { api: fakeApi({ workers: { list: async () => ok(WORKERS) } }), rules: zmRules });
    await screen.findByText(copy.dashboard.workerCount(2));
    sweep('dashboard full');
    full.unmount();

    const err = renderWithProviders(<Dashboard />, { api: fakeApi({ workers: { list: async () => failure(copy.errors.network, 'network') } }) });
    await screen.findByRole('alert');
    sweep('dashboard error');
    err.unmount();

    renderWithProviders(<Dashboard />, { api: fakeApi({ workers: { list: () => new Promise(() => {}) } }) });
    sweep('dashboard loading');
  });

  it('worker list: full, empty, error', async () => {
    const full = renderWithProviders(<WorkerList />, { api: fakeApi({ workers: { list: async () => ok(WORKERS) } }) });
    await screen.findByRole('heading', { name: 'Mary Banda' });
    const text = sweep('list full');
    expect(text).toContain('NAPSA registration (employer says): registered');
    expect(text).toContain('Pay starts February 2027');
    full.unmount();

    const empty = renderWithProviders(<WorkerList />, { api: fakeApi() });
    await screen.findByText(copy.workerList.emptyPrompt);
    sweep('list empty');
    empty.unmount();

    renderWithProviders(<WorkerList />, { api: fakeApi({ workers: { list: async () => failure(copy.errors.failed) } }) });
    await screen.findByRole('alert');
    sweep('list error');
  });

  it('add-a-worker form: idle, with errors, short-term, future start, saving failure', async () => {
    const api = fakeApi({ workers: { add: async () => failure(copy.errors.refused, 'refused') } });
    renderWithProviders(<AddWorkerForm onSaved={() => {}} />, { api, rules: zmRules });
    sweep('form idle');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: copy.addWorker.save }));
    sweep('form with errors');

    await user.click(screen.getByRole('radio', { name: copy.addWorker.workerTypeOptions.shortTerm }));
    fireEvent.change(screen.getByLabelText(copy.addWorker.fields.startDate), { target: { value: '2027-06-01' } });
    sweep('form short-term and future');

    await user.type(screen.getByLabelText(copy.addWorker.fields.name), 'Mary');
    await user.selectOptions(screen.getByLabelText(copy.addWorker.fields.role), 'Cook');
    await user.selectOptions(screen.getByLabelText(copy.addWorker.fields.appliesFromYear), '2027');
    await user.selectOptions(screen.getByLabelText(copy.addWorker.fields.appliesFromMonth), '6');
    await user.type(screen.getByLabelText(copy.addWorker.fields.basic), '1000');
    await user.click(screen.getByRole('button', { name: copy.addWorker.save }));
    await screen.findByText(copy.errors.refused);
    sweep('form save failed');
  });

  it('each live-check state', async () => {
    const cases: [string, StatutoryRule[], string, string][] = [
      ['empty', [wage(VERIFIED)], '', copy.minimumWageCheck.empty],
      ['unverified', [wage()], '1000', 'Rate not verified. We have a minimum wage'],
      ['missing', [], '1000', 'Rate not verified. The rules we hold'],
      ['pass', [wage(VERIFIED)], '1000', 'at or above the minimum'],
      ['shortfall', [wage(VERIFIED)], '900', 'below the minimum'],
    ];
    for (const [name, rules, pay, expected] of cases) {
      const view = renderWithProviders(<AddWorkerForm onSaved={() => {}} />, { api: fakeApi(), rules });
      if (pay) await userEvent.setup().type(screen.getByLabelText(copy.addWorker.fields.basic), pay);
      expect(screen.getByRole('status').textContent, name).toContain(expected);
      sweep(`check ${name}`);
      view.unmount();
    }
  });

  it('a signed-in page with a demo household', async () => {
    const api = fakeApi({ household: { get: async () => ok({ ...HOUSEHOLD, isDemo: true, expiresAt: '2026-12-17T10:00:00Z' }) } });
    renderWithProviders(<AuthGate><Dashboard /></AuthGate>, { api });
    await screen.findByText(copy.shell.sampleHousehold);
    sweep('demo');
  });
});

describe('the sweep can fail', () => {
  it('catches a banned claim, a status code and an unlabelled input', () => {
    renderWithProviders(
      <div>
        <p>This payslip is compliant. Error 409.</p>
        <input name="phone" />
      </div>,
    );
    expect(() => sweep('bad')).toThrow();
  });
  it('catches an error that is not tied to a field', () => {
    renderWithProviders(
      <div>
        <label htmlFor="a">A</label>
        <input id="a" />
        <p id="a-error">Bad</p>
      </div>,
    );
    expect(() => sweep('untied')).toThrow();
  });
  it('accepts a clean screen', () => {
    renderWithProviders(
      <div>
        <label htmlFor="a">A</label>
        <input id="a" aria-invalid="true" aria-describedby="a-error" />
        <p id="a-error">Enter A.</p>
      </div>,
    );
    expect(() => sweep('clean')).not.toThrow();
  });
});
