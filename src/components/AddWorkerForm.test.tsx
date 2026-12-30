import { ngwee } from '@muntu/engine';
import type { StatutoryRule } from '@muntu/engine';
import { zmRules, zmSeparateAllowances } from '@rules/zm';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { copy } from '@/lib/copy';
import { MONTH_NAMES } from '@/lib/dates';
import { FORBIDDEN_FIELDS } from '@/test/wording';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { AddWorkerForm } from './AddWorkerForm';

const F = copy.addWorker.fields;

// Rule sets for the live check, in force in December 2026 (the test clock's month).
const base = (patch: Partial<StatutoryRule> = {}): StatutoryRule => ({
  id: 'w1',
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
const VERIFIED = { verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A. Person' } as const;
const UNVERIFIED_RULES = [base()];
const VERIFIED_RULES = [base(VERIFIED)];

function setup(options: { api?: ReturnType<typeof fakeApi>; rules?: StatutoryRule[]; onSaved?: () => void; separateAllowances?: { component: 'transport'; ngwee: number }[] } = {}) {
  const api = options.api ?? fakeApi();
  const onSaved = options.onSaved ?? vi.fn();
  const user = userEvent.setup();
  renderWithProviders(<AddWorkerForm onSaved={onSaved} />, { api, rules: options.rules ?? [], separateAllowances: options.separateAllowances });
  return { api, onSaved, user };
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const setDate = (value: string) => fireEvent.change(field(F.startDate), { target: { value } });
const save = () => screen.getByRole('button', { name: new RegExp(`^(${copy.addWorker.save}|${copy.addWorker.saving.replace('.', '\\.')})$`) });

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(field(F.name), 'Mary Banda');
  await user.selectOptions(field(F.role), 'Cook');
  setDate('2026-12-01');
  await user.type(field(F.basic), '1300');
}

describe('the fields', () => {
  it('has every field, labelled', () => {
    setup();
    for (const label of [F.name, F.role, F.startDate, F.basic, F.transport, F.housing, F.meals, F.other, F.appliesFromMonth, F.appliesFromYear]) {
      expect(screen.getByLabelText(label), label).toBeTruthy();
    }
    expect(screen.getByRole('group', { name: F.workerType })).toBeTruthy();
    expect(screen.getByRole('group', { name: F.appliesFrom })).toBeTruthy();
    expect(screen.getByRole('group', { name: F.napsa })).toBeTruthy();
    expect(screen.getByRole('group', { name: F.livesFar })).toBeTruthy();
    expect(screen.getByRole('radio', { name: copy.addWorker.workerTypeOptions.regular })).toBeTruthy();
    expect(screen.getByRole('radio', { name: copy.addWorker.workerTypeOptions.shortTerm })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: F.napsa })).getAllByRole('radio')).toHaveLength(3);
    expect(within(screen.getByRole('group', { name: F.livesFar })).getAllByRole('radio').map((x) => x.getAttribute('value'))).toEqual(['yes', 'no', 'unsure']);
  });

  it('defaults: regular job, NAPSA "Not sure", this month, the platform date input, numeric keyboards', () => {
    setup();
    expect((screen.getByRole('radio', { name: copy.addWorker.workerTypeOptions.regular }) as HTMLInputElement).checked).toBe(true);
    expect((within(screen.getByRole('group', { name: F.napsa })).getByRole('radio', { name: copy.addWorker.napsaOptions.unsure }) as HTMLInputElement).checked).toBe(true);
    expect((within(screen.getByRole('group', { name: F.livesFar })).getByRole('radio', { name: copy.addWorker.transportOptions.unsure }) as HTMLInputElement).checked).toBe(true);
    expect(field(F.appliesFromMonth).value).toBe('12');
    expect(field(F.appliesFromYear).value).toBe('2026');
    expect(field(F.startDate).type).toBe('date');
    for (const l of [F.basic, F.transport, F.housing, F.meals, F.other]) expect(field(l).getAttribute('inputmode')).toBe('decimal');
  });

  it('lists the suggested roles and "Other", and shows a text box only for "Other"', async () => {
    const { user } = setup();
    const options = within(field(F.role)).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual([copy.addWorker.chooseRole, ...copy.addWorker.roles, copy.addWorker.otherRoleOption]);
    expect(screen.queryByLabelText(F.otherRole)).toBeNull();
    await user.selectOptions(field(F.role), copy.addWorker.otherRoleOption);
    expect(screen.getByLabelText(F.otherRole)).toBeTruthy();
  });

  it('lists the months by name and the years from this year', () => {
    setup();
    expect(within(field(F.appliesFromMonth)).getAllByRole('option').map((o) => o.textContent)).toEqual([...MONTH_NAMES]);
    const years = within(field(F.appliesFromYear)).getAllByRole('option').map((o) => o.textContent);
    expect(years[0]).toBe('2026');
    expect(years).toContain('2027');
  });

  it('lists years from the start-date year onward once a start date is chosen', () => {
    setup();
    setDate('2024-05-10');
    const years = within(field(F.appliesFromYear)).getAllByRole('option').map((o) => o.textContent);
    expect(years.slice(0, 3)).toEqual(['2024', '2025', '2026']);
  });

  it('has no field for a phone, NRC, ID, photo, bank detail or address', () => {
    setup();
    const controls = [...document.querySelectorAll('input, select, textarea')] as HTMLInputElement[];
    expect(controls.length).toBeGreaterThan(10);
    for (const c of controls) {
      const label = c.labels?.[0]?.textContent ?? c.closest('fieldset')?.querySelector('legend')?.textContent ?? '';
      const text = `${c.name} ${c.id} ${c.type} ${c.getAttribute('autocomplete') ?? ''} ${label}`;
      expect(text, text).not.toMatch(FORBIDDEN_FIELDS);
      expect(c.type).not.toMatch(/tel|file/);
    }
    expect(document.body.textContent ?? '').not.toMatch(FORBIDDEN_FIELDS);
  });
});

describe('validation', () => {
  it('shows every problem beside its field, together, with a summary, and focuses the first invalid field', async () => {
    const { api, user } = setup();
    await user.click(save());
    expect(api.workers.add).not.toHaveBeenCalled();
    const summary = screen.getByRole('alert');
    expect(within(summary).getByText(copy.addWorker.errorSummary)).toBeTruthy();
    // name, role, start date, basic pay: four problems at once
    expect(within(summary).getAllByRole('listitem')).toHaveLength(4);
    expect(document.activeElement).toBe(field(F.name));
    expect(field(F.name).getAttribute('aria-invalid')).toBe('true');
    const describedBy = field(F.name).getAttribute('aria-describedby')!;
    expect(document.getElementById(describedBy.split(' ')[0]!)?.textContent).toBe(copy.fieldError.nameEmpty);
    expect(field(F.basic).getAttribute('aria-invalid')).toBe('true');
    expect(field(F.startDate).getAttribute('aria-invalid')).toBe('true');
    expect(field(F.role).getAttribute('aria-invalid')).toBe('true');
  });

  it('focuses the first invalid field in form order, not the first typed', async () => {
    const { user } = setup();
    await user.type(field(F.name), 'Mary');
    await user.click(save());
    expect(document.activeElement).toBe(field(F.role));
  });

  it('the summary link moves focus to the field', async () => {
    const { user } = setup();
    await user.click(save());
    await user.click(screen.getByRole('link', { name: copy.kwachaError('empty', F.basic) }));
    expect(document.activeElement).toBe(field(F.basic));
  });

  it('updates the messages as the user fixes things, after a failed save', async () => {
    const { user } = setup();
    await user.click(save());
    await user.type(field(F.name), 'Mary');
    expect(field(F.name).getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByRole('alert').textContent).not.toContain(copy.fieldError.nameEmpty);
  });

  it('"Other" without text is refused beside its field', async () => {
    const { user } = setup();
    await user.selectOptions(field(F.role), copy.addWorker.otherRoleOption);
    await user.click(save());
    expect(screen.getAllByText(copy.fieldError.otherRoleEmpty)).toHaveLength(2); // in the summary and beside the field
  });

  it('the pay cannot apply from before the start month', async () => {
    const { user } = setup();
    setDate('2027-03-10');
    await user.click(save());
    expect(screen.getAllByText(copy.fieldError.appliesFromBeforeStart).length).toBeGreaterThan(0);
  });

  it.each([
    ['1300', null],
    ['1,300', null],
    ['1300.50', null],
    ['1300.555', 'tooManyDecimals'],
    ['-5', 'negative'],
    ['abc', 'letters'],
    ['99999999999999999999', 'tooLarge'],
  ] as const)('basic pay "%s"', async (text, reason) => {
    const { api, user } = setup();
    await fillValid(user);
    await user.clear(field(F.basic));
    await user.type(field(F.basic), text);
    await user.click(save());
    if (reason === null) {
      expect(api.workers.add).toHaveBeenCalledTimes(1);
    } else {
      expect(api.workers.add).not.toHaveBeenCalled();
      const message = copy.kwachaError(reason, F.basic);
      expect(screen.getAllByText(message).length).toBeGreaterThan(0);
      expect(message).toContain(F.basic);
    }
  });

  it('shows a gentle note for a future start date, and still saves', async () => {
    const { api, user } = setup();
    await fillValid(user);
    setDate('2027-02-01');
    await user.selectOptions(field(F.appliesFromMonth), '2');
    await user.selectOptions(field(F.appliesFromYear), '2027');
    expect(screen.getByText(copy.addWorker.futureStartNote)).toBeTruthy();
    await user.click(save());
    expect(api.workers.add).toHaveBeenCalledTimes(1);
  });

  it('does not show the future note for a past date', () => {
    setup();
    setDate('2026-01-01');
    expect(screen.queryByText(copy.addWorker.futureStartNote)).toBeNull();
  });

  it('shows "This may need review." for a short-term job only', async () => {
    const { user } = setup();
    expect(screen.queryByText(copy.addWorker.shortTermNote)).toBeNull();
    await user.click(screen.getByRole('radio', { name: copy.addWorker.workerTypeOptions.shortTerm }));
    expect(screen.getByText('This may need review.')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: copy.addWorker.workerTypeOptions.regular }));
    expect(screen.queryByText(copy.addWorker.shortTermNote)).toBeNull();
  });
});

describe('guard or watchperson', () => {
  it('has no tick box; the role list has the option, and the 240-hour note shows only when it is chosen', async () => {
    const { user } = setup();
    expect(screen.queryByRole('checkbox', { name: /guard/i })).toBeNull();
    expect(screen.queryByText(copy.addWorker.guardNote)).toBeNull();
    await user.selectOptions(field(F.role), copy.addWorker.guardRole);
    expect(screen.getByText(copy.addWorker.guardNote)).toBeTruthy();
    await user.selectOptions(field(F.role), 'Cook');
    expect(screen.queryByText(copy.addWorker.guardNote)).toBeNull();
  });
  it('sends p_is_guard true for the guard role', async () => {
    const { api, user } = setup();
    await fillValid(user);
    await user.selectOptions(field(F.role), copy.addWorker.guardRole);
    await user.click(save());
    expect(api.workers.add).toHaveBeenCalledWith(expect.objectContaining({ p_role: copy.addWorker.guardRole, p_is_guard: true }));
  });
  it('sends p_is_guard false for any other role, including a typed one', async () => {
    const { api, user } = setup();
    await fillValid(user);
    await user.selectOptions(field(F.role), copy.addWorker.otherRoleOption);
    await user.type(field(F.otherRole), 'Guard');
    await user.click(save());
    expect(api.workers.add).toHaveBeenCalledWith(expect.objectContaining({ p_role: 'Guard', p_is_guard: false }));
  });
});

describe('saving', () => {
  it('sends whole-ngwee integers and snake_case names, once', async () => {
    const { api, user } = setup();
    await fillValid(user);
    await user.type(field(F.transport), '50.5');
    await user.click(within(screen.getByRole('group', { name: F.napsa })).getByRole('radio', { name: copy.addWorker.napsaOptions.yes }));
    await user.click(save());
    expect(api.workers.add).toHaveBeenCalledTimes(1);
    expect(api.workers.add).toHaveBeenCalledWith({
      p_name: 'Mary Banda',
      p_role: 'Cook',
      p_worker_type: 'regular',
      p_start_date: '2026-12-01',
      p_napsa_registered: true,
      p_is_guard: false,
      p_effective_month: '2026-12-01',
      p_basic_ngwee: 130000,
      p_transport_ngwee: 5050,
      p_housing_ngwee: 0,
      p_meals_ngwee: 0,
      p_other_allowance_ngwee: 0,
      p_lives_beyond_3km_no_transport: 'unsure',
    });
  });

  it('sends the transport answer that was chosen', async () => {
    const { api, user } = setup();
    await fillValid(user);
    await user.click(within(screen.getByRole('group', { name: F.livesFar })).getByRole('radio', { name: copy.addWorker.transportOptions.yes }));
    await user.click(save());
    expect(api.workers.add).toHaveBeenCalledWith(expect.objectContaining({ p_lives_beyond_3km_no_transport: 'yes' }));
  });

  it('disables the button and says "Saving..." while it saves, and a double tap calls add once', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let adds = 0;
    const api = fakeApi({
      workers: {
        add: async () => {
          adds += 1;
          await gate;
          return ok({ id: 'x' });
        },
      },
    });
    const { user, onSaved } = setup({ api });
    await fillValid(user);
    await user.dblClick(save());
    expect(adds).toBe(1);
    expect(save().textContent).toBe('Saving...');
    expect(save().hasAttribute('disabled')).toBe(true);
    release();
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(adds).toBe(1);
  });

  it('goes to the worker list on success', async () => {
    const { user, onSaved } = setup();
    await fillValid(user);
    await user.click(save());
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  });

  it('on failure keeps what the user typed, shows a plain sentence, and lets them try again', async () => {
    let n = 0;
    const api = fakeApi({
      workers: {
        add: async () => {
          n += 1;
          return n === 1 ? failure(copy.errors.network, 'network') : ok({ id: 'x' });
        },
      },
    });
    const { user, onSaved } = setup({ api });
    await fillValid(user);
    await user.click(save());
    const messages = await screen.findAllByRole('alert');
    expect(messages.map((m) => m.textContent)).toContain(copy.errors.network);
    expect(onSaved).not.toHaveBeenCalled();
    expect(field(F.name).value).toBe('Mary Banda');
    expect(field(F.basic).value).toBe('1300');
    expect(field(F.role).value).toBe('Cook');
    expect(field(F.startDate).value).toBe('2026-12-01');
    expect(save().hasAttribute('disabled')).toBe(false);
    expect(document.body.textContent).not.toMatch(/\b(4\d\d|5\d\d)\b|P0001|violates/);
    await user.click(save());
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(n).toBe(2);
  });
});

describe('the live minimum-wage check', () => {
  const status = () => screen.getByRole('status');

  it('says "Enter the pay to see the check." while the pay is empty or invalid', async () => {
    const { user } = setup({ rules: VERIFIED_RULES });
    expect(status().textContent).toBe(copy.minimumWageCheck.empty);
    await user.type(field(F.basic), 'abc');
    expect(status().textContent).toBe(copy.minimumWageCheck.empty);
    await user.clear(field(F.basic));
    await user.type(field(F.basic), '1000');
    await user.type(field(F.transport), '-5');
    expect(status().textContent).toBe(copy.minimumWageCheck.empty);
  });

  it('is announced politely and does not move focus', async () => {
    const { user } = setup({ rules: VERIFIED_RULES });
    expect(status().getAttribute('aria-live')).toBe('polite');
    await user.type(field(F.basic), '1000');
    expect(document.activeElement).toBe(field(F.basic));
  });

  it('state 1: rule unverified', async () => {
    const { user } = setup({ rules: UNVERIFIED_RULES });
    await user.type(field(F.basic), '1000');
    expect(status().textContent).toBe(copy.minimumWageCheck.unverified('Sample minimum wage'));
  });

  it('state 2: rule missing (no rule at all, and a short-term worker)', async () => {
    const { user } = setup({ rules: [] });
    await user.type(field(F.basic), '1000');
    expect(status().textContent).toBe(copy.minimumWageCheck.missing);
  });

  it('state 2 also for a short-term worker when the rule is for regular workers', async () => {
    const { user } = setup({ rules: VERIFIED_RULES });
    await user.type(field(F.basic), '1000');
    await user.click(screen.getByRole('radio', { name: copy.addWorker.workerTypeOptions.shortTerm }));
    expect(status().textContent).toBe(copy.minimumWageCheck.missing);
  });

  it('state 3: pass, with the rules date, and it updates as the user types', async () => {
    const { user } = setup({ rules: VERIFIED_RULES });
    await user.type(field(F.basic), '1000');
    expect(status().textContent).toBe(copy.minimumWageCheck.pass('2026-01-01'));
    await user.clear(field(F.basic));
    await user.type(field(F.basic), '900');
    expect(status().textContent).toContain('K100.00 below the minimum');
  });

  it('state 4: shortfall, with each short component and the total', async () => {
    const { user } = setup({ rules: VERIFIED_RULES });
    await user.type(field(F.basic), '900');
    const text = status().textContent ?? '';
    expect(text).toContain(copy.minimumWageCheck.shortfall('2026-01-01', 10000));
    expect(text).toContain('Basic pay: K100.00 short');
    expect(text).toContain('Total: K100.00 short');
  });

  it('counts allowances towards the total as the engine defines', async () => {
    const { user } = setup({ rules: VERIFIED_RULES });
    await user.type(field(F.basic), '900');
    await user.type(field(F.transport), '200');
    const text = status().textContent ?? '';
    expect(text).toContain(copy.minimumWageCheck.shortfallParts('2026-01-01'));
    expect(text).toContain('Basic pay: K100.00 short');
    expect(text).not.toContain('below the minimum.');
  });

  it('uses the month chosen in "This pay applies from"', async () => {
    const { user } = setup({ rules: VERIFIED_RULES });
    await user.type(field(F.basic), '1000');
    await user.selectOptions(field(F.appliesFromYear), '2027');
    expect(status().textContent).toBe(copy.minimumWageCheck.missing);
  });

  it('with the real rules file, never shows a pass or a shortfall while its rules are unverified', async () => {
    const { user } = setup({ rules: zmRules });
    for (const pay of ['0', '1', '1099.99', '1100', '5000']) {
      await user.clear(field(F.basic));
      await user.type(field(F.basic), pay);
      const text = status().textContent ?? '';
      const anyVerified = zmRules.some((r) => r.kind === 'minimumWage' && r.verified);
      if (!anyVerified) {
        expect(text, pay).toMatch(/^Rate not verified\./);
        expect(text).not.toMatch(/below the minimum|at or above the minimum/);
      }
    }
  });

  describe('colour classes', () => {
    const has = (c: string) => status().classList.contains(c);

    it('the empty view has no state colour', () => {
      setup({ rules: VERIFIED_RULES });
      expect(has('check-pass') || has('check-caution') || has('check-error')).toBe(false);
    });
    it('a pass is the only view that gets the green class', async () => {
      const { user } = setup({ rules: VERIFIED_RULES });
      await user.type(field(F.basic), '1000');
      expect(has('check-pass')).toBe(true);
      expect(has('check-caution') || has('check-error')).toBe(false);
    });
    it('a shortfall gets the error class and never the green one', async () => {
      const { user } = setup({ rules: VERIFIED_RULES });
      await user.type(field(F.basic), '900');
      expect(has('check-error')).toBe(true);
      expect(has('check-pass')).toBe(false);
    });
    it('"rate not verified" (unverified or missing) gets the caution class and never the green one', async () => {
      const a = setup({ rules: UNVERIFIED_RULES });
      await a.user.type(field(F.basic), '1000');
      expect(has('check-caution')).toBe(true);
      expect(has('check-pass')).toBe(false);
    });
    it('a missing rule gets the caution class too', async () => {
      const { user } = setup({ rules: [] });
      await user.type(field(F.basic), '1000');
      expect(has('check-caution')).toBe(true);
      expect(has('check-pass')).toBe(false);
    });
    const answer = (user: ReturnType<typeof userEvent.setup>, name: string) =>
      user.click(within(screen.getByRole('group', { name: F.livesFar })).getByRole('radio', { name: name }));
    it('with the real rules file and the answer "Not sure" (the default), green is a pass at basic K1,100 or more', async () => {
      const { user } = setup({ rules: zmRules, separateAllowances: zmSeparateAllowances });
      for (const [pay, green] of [['0', false], ['1099.99', false], ['1100', true], ['1300', true]] as const) {
        await user.clear(field(F.basic));
        await user.type(field(F.basic), pay);
        expect(has('check-pass'), pay).toBe(green);
      }
      // Basic under K1,100 fails even when the total is enough.
      await user.clear(field(F.basic));
      await user.type(field(F.basic), '1000');
      await user.type(field(F.transport), '500');
      expect(has('check-error')).toBe(true);
      expect(has('check-pass')).toBe(false);
    });
    it('"Not sure" adds the caution about K200 transport while transport is under K200, and "No" adds nothing', async () => {
      const { user } = setup({ rules: zmRules, separateAllowances: zmSeparateAllowances });
      await user.type(field(F.basic), '1100');
      expect(within(status()).getByText(copy.minimumWageCheck.transportUnsureNote).className).toBe('check-note');
      expect(copy.minimumWageCheck.transportUnsureNote).toBe("K200 transport is due if the worker lives more than 3 km away and you don't provide transport (SI 49 para 6).");
      await user.type(field(F.transport), '200');
      expect(within(status()).queryByText(copy.minimumWageCheck.transportUnsureNote)).toBeNull();
      await user.clear(field(F.transport));
      await answer(user, copy.addWorker.transportOptions.no);
      expect(has('check-pass')).toBe(true);
      expect(within(status()).queryByText(copy.minimumWageCheck.transportUnsureNote)).toBeNull();
      expect(within(status()).queryByText(copy.minimumWageCheck.transportSeparateNote)).toBeNull();
    });
    it('"Yes" needs K200 transport: a shortfall at basic K1,100 with none, a caution at a total of K1,300 with none, a clean pass with K200', async () => {
      const { user } = setup({ rules: zmRules, separateAllowances: zmSeparateAllowances });
      await answer(user, copy.addWorker.transportOptions.yes);
      await user.type(field(F.basic), '1200');
      expect(has('check-error')).toBe(true);
      // One line with the real amounts, not the transport and total lines.
      expect(within(status()).getByText('K100.00 short. With K200.00 transport due (SI 49 para 6), pay should total at least K1,300.00.')).toBeTruthy();
      expect(within(status()).queryByText(/^Transport allowance:/)).toBeNull();
      expect(within(status()).queryByText(/^Total:/)).toBeNull();
      // Basic under K1,100: the per-part lines come back.
      await user.clear(field(F.basic));
      await user.type(field(F.basic), '1000');
      expect(within(status()).getByText('Basic pay: K100.00 short')).toBeTruthy();
      expect(within(status()).getByText('Transport allowance: K200.00 short')).toBeTruthy();
      expect(within(status()).queryByText(/pay should total at least/)).toBeNull();
      await user.clear(field(F.basic));
      await user.type(field(F.basic), '1300');
      expect(has('check-pass')).toBe(true);
      const note = within(status()).getByText(copy.minimumWageCheck.transportSeparateNote);
      expect(note.className).toBe('check-note');
      expect(copy.minimumWageCheck.transportSeparateNote).toBe('Show the K200 transport allowance separately on the payslip.');
      await user.clear(field(F.basic));
      await user.type(field(F.basic), '1100');
      await user.type(field(F.transport), '200');
      expect(has('check-pass')).toBe(true);
      expect(within(status()).queryByText(copy.minimumWageCheck.transportSeparateNote)).toBeNull();
    });
    it('no note without the setting, and never on a shortfall', async () => {
      const a = setup({ rules: zmRules });
      await a.user.type(field(F.basic), '1300');
      expect(within(status()).queryByText(copy.minimumWageCheck.transportSeparateNote)).toBeNull();
    });  });

  it('never disables Save, in any state', async () => {
    const { user } = setup({ rules: VERIFIED_RULES });
    expect(save().hasAttribute('disabled')).toBe(false);
    await user.type(field(F.basic), '1');
    expect(status().textContent).toContain('below the minimum');
    expect(save().hasAttribute('disabled')).toBe(false);
  });

  it('a pay below the minimum still saves (the check informs, the employer decides)', async () => {
    const { api, user } = setup({ rules: VERIFIED_RULES });
    await user.type(field(F.name), 'Mary');
    await user.selectOptions(field(F.role), 'Cook');
    setDate('2026-12-01');
    await user.type(field(F.basic), '1');
    await user.click(save());
    expect(api.workers.add).toHaveBeenCalledTimes(1);
  });
});

describe('the How to register link under the NAPSA question', () => {
  it('shows for "No" and "Not sure", hides for "Yes", and follows the answer as it changes', async () => {
    const { user } = setup();
    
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
