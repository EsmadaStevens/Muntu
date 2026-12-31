import { ngwee } from '@muntu/engine';
import type { StatutoryRule } from '@muntu/engine';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { copy } from '@/lib/copy';
import { fixedClock } from '@/lib/clock';
import { renderWithProviders } from '@/test/render';
import { useApi, useClock, useRules } from './Providers';
import { AppShell } from './AppShell';
import { ErrorSummary } from './ErrorSummary';
import { Field } from './Field';
import { KwachaField } from './KwachaField';
import { LoadState } from './LoadState';
import { UnverifiedRatesNotice, hasUnverifiedRates } from './UnverifiedRatesNotice';
import { fakeApi } from '@/test/fakes';

const wage = (patch: Partial<StatutoryRule> = {}): StatutoryRule => ({
  id: 'r1',
  name: 'Sample minimum wage',
  kind: 'minimumWage',
  components: [{ name: 'basic', minimum: ngwee(100000) }],
  appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] },
  effectiveFrom: '2026-01-01',
  effectiveTo: '2026-12-31',
  sourceUrl: 'https://www.parliament.gov.zm/sample',
  verified: false,
  ...patch,
});
const verified = { verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A. Person' } as const;

describe('Field', () => {
  it('has a visible label above the input', () => {
    renderWithProviders(<Field id="nm" label="Name">{(p) => <input {...p} />}</Field>);
    const input = screen.getByLabelText('Name');
    expect(input.tagName).toBe('INPUT');
    const label = screen.getByText('Name');
    expect(label.tagName).toBe('LABEL');
    expect(label.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('ties its error to the input with aria-describedby and marks it invalid', () => {
    renderWithProviders(<Field id="nm" label="Name" error="Enter the name.">{(p) => <input {...p} />}</Field>);
    const input = screen.getByLabelText('Name');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const errorId = input.getAttribute('aria-describedby')!.split(' ')[0]!;
    expect(document.getElementById(errorId)?.textContent).toBe('Enter the name.');
  });
  it('is not marked invalid without an error, and has no describedby', () => {
    renderWithProviders(<Field id="nm" label="Name">{(p) => <input {...p} />}</Field>);
    const input = screen.getByLabelText('Name');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBeNull();
  });
  it('ties a hint too, after the error', () => {
    renderWithProviders(<Field id="nm" label="Name" hint="As on the contract." error="Bad">{(p) => <input {...p} />}</Field>);
    const ids = screen.getByLabelText('Name').getAttribute('aria-describedby')!.split(' ');
    expect(ids).toHaveLength(2);
    expect(document.getElementById(ids[1]!)?.textContent).toBe('As on the contract.');
  });
});

describe('KwachaField', () => {
  it('is a labelled text input with a decimal keyboard', () => {
    renderWithProviders(<KwachaField id="basic" label="Basic pay" value="" onChange={() => {}} />);
    const input = screen.getByLabelText('Basic pay') as HTMLInputElement;
    expect(input.getAttribute('inputmode')).toBe('decimal');
    expect(input.type).toBe('text');
    expect(input.getAttribute('autocomplete')).toBe('off');
  });
  it('reports typing and shows its error', async () => {
    const onChange = vi.fn();
    renderWithProviders(<KwachaField id="basic" label="Basic pay" value="" onChange={onChange} error="Bad pay." />);
    await userEvent.setup().type(screen.getByLabelText('Basic pay'), '1');
    expect(onChange).toHaveBeenCalledWith('1');
    expect(screen.getByLabelText('Basic pay').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Bad pay.')).toBeTruthy();
  });
});

describe('ErrorSummary', () => {
  const errors = [
    { id: 'nm', message: 'Enter the worker’s name.' },
    { id: 'basic', message: 'Enter basic pay.' },
  ];
  it('shows nothing without errors', () => {
    renderWithProviders(<ErrorSummary errors={[]} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('announces itself and lists every error', () => {
    renderWithProviders(<ErrorSummary errors={errors} />);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText(copy.addWorker.errorSummary)).toBeTruthy();
    expect(within(alert).getAllByRole('listitem')).toHaveLength(2);
  });
  it('links each item to its field and moves focus there on click', async () => {
    renderWithProviders(
      <>
        <ErrorSummary errors={errors} />
        <input id="nm" aria-label="n" />
        <input id="basic" aria-label="b" />
      </>,
    );
    const link = screen.getByRole('link', { name: 'Enter basic pay.' });
    expect(link.getAttribute('href')).toBe('#basic');
    await userEvent.setup().click(link);
    expect(document.activeElement?.id).toBe('basic');
  });
});

describe('LoadState', () => {
  it('shows loading', () => {
    renderWithProviders(<LoadState state="loading" onRetry={() => {}}>content</LoadState>);
    expect(screen.getByRole('status').textContent).toBe(copy.common.loading);
    expect(screen.queryByText('content')).toBeNull();
  });
  it('shows an error with Try again, and retries', async () => {
    const onRetry = vi.fn();
    renderWithProviders(<LoadState state="error" message="We could not load." onRetry={onRetry}>content</LoadState>);
    expect(screen.getByRole('alert').textContent).toContain('We could not load.');
    await userEvent.setup().click(screen.getByRole('button', { name: copy.common.tryAgain }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('content')).toBeNull();
  });
  it('shows the content when ready', () => {
    renderWithProviders(<LoadState state="ready" onRetry={() => {}}>content</LoadState>);
    expect(screen.getByText('content')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('UnverifiedRatesNotice', () => {
  it('shows while a rule in force this month is unverified', () => {
    renderWithProviders(<UnverifiedRatesNotice />, { rules: [wage()] });
    expect(screen.getByText(copy.unverifiedRatesNotice)).toBeTruthy();
  });
  it('shows for an empty list, because nothing is verified', () => {
    renderWithProviders(<UnverifiedRatesNotice />, { rules: [] });
    expect(screen.getByText(copy.unverifiedRatesNotice)).toBeTruthy();
  });
  it('is hidden when every rule in force is verified', () => {
    renderWithProviders(<UnverifiedRatesNotice />, { rules: [wage(verified)] });
    expect(screen.queryByText(copy.unverifiedRatesNotice)).toBeNull();
  });
  it('ignores an unverified rule that is not in force this month', () => {
    const later = wage({ id: 'later', effectiveFrom: '2027-01-01', effectiveTo: '2027-12-31' });
    renderWithProviders(<UnverifiedRatesNotice />, { rules: [wage(verified), later] });
    expect(screen.queryByText(copy.unverifiedRatesNotice)).toBeNull();
  });
  it('hasUnverifiedRates reads the month', () => {
    const r = wage({ effectiveFrom: '2026-12-01', effectiveTo: '2026-12-31' });
    expect(hasUnverifiedRates([r], '2026-12-01')).toBe(true);
    expect(hasUnverifiedRates([r], '2027-01-01')).toBe(true);
    expect(hasUnverifiedRates([wage(verified)], '2026-06-01')).toBe(false);
    expect(hasUnverifiedRates([wage(verified), wage({ id: 'x' })], '2026-06-01')).toBe(true);
    expect(hasUnverifiedRates([], '2026-06-01')).toBe(true);
  });
});

describe('AppShell', () => {
  const shell = (isDemo: boolean, onSignOut = () => {}) =>
    renderWithProviders(
      <AppShell email="mary@example.org" isDemo={isDemo} onSignOut={onSignOut}>
        <p>page</p>
      </AppShell>,
    );
  it('shows the nav, the email and the content', () => {
    shell(false);
    const nav = screen.getByRole('navigation');
    expect(within(nav).getByRole('link', { name: copy.shell.navHome }).getAttribute('href')).toBe('/');
    expect(within(nav).getByRole('link', { name: copy.shell.navWorkers }).getAttribute('href')).toBe('/workers');
    expect(within(nav).getByRole('link', { name: copy.shell.navLaw }).getAttribute('href')).toBe('/law');
    expect(within(nav).getAllByRole('link')).toHaveLength(3);
    // Sign out sits in the same bar as the tabs.
    expect(screen.getByRole('button', { name: copy.shell.signOut }).closest('header')).toBe(nav.closest('header'));
    expect(screen.getByText(copy.shell.signedInAs('mary@example.org'))).toBeTruthy();
    expect(screen.getByText('page')).toBeTruthy();
  });
  it('shows "Sample household" only for a demo', () => {
    shell(false);
    expect(screen.queryByText(copy.shell.sampleHousehold)).toBeNull();
    shell(true);
    expect(screen.getByText(copy.shell.sampleHousehold)).toBeTruthy();
  });
  it('signs out with the button', async () => {
    const onSignOut = vi.fn();
    shell(false, onSignOut);
    await userEvent.setup().click(screen.getByRole('button', { name: copy.shell.signOut }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});

describe('Providers', () => {
  function Probe() {
    const api = useApi();
    const rules = useRules();
    const clock = useClock();
    return (
      <p>
        {typeof api.workers.list} {rules.length} {clock.today()}
      </p>
    );
  }
  it('gives the API, the rules and the clock to children', () => {
    renderWithProviders(<Probe />, { api: fakeApi(), rules: [wage()], clock: fixedClock('2027-03-04') });
    expect(screen.getByText('function 1 2027-03-04')).toBeTruthy();
  });
  it('fails clearly when used outside the providers', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/Providers/);
    spy.mockRestore();
  });
});
