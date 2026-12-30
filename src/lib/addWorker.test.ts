import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIELD_ORDER, OTHER_ROLE, validateAddWorker, type AddWorkerValues } from './addWorker';
import { copy } from './copy';

const TODAY = '2026-12-16';

const valid: AddWorkerValues = {
  name: 'Mary Banda',
  role: 'Cook',
  otherRole: '',
  workerType: 'regular',
  startDate: '2026-12-01',
  appliesFromMonth: '12',
  appliesFromYear: '2026',
  basic: '1300',
  transport: '',
  housing: '',
  meals: '',
  other: '',
  napsa: 'unsure',
  livesFar: 'unsure',
};

const run = (patch: Partial<AddWorkerValues> = {}, today = TODAY) => validateAddWorker({ ...valid, ...patch }, today);
const errorsOf = (patch: Partial<AddWorkerValues>) => {
  const r = run(patch);
  return r.ok ? {} : r.errors;
};

describe('a valid form', () => {
  it('gives the payload with snake_case names and whole-ngwee numbers', () => {
    const r = run({ transport: '50', housing: '1,000.50', meals: '0', other: ' K25 ' });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.payload).toEqual({
      p_name: 'Mary Banda',
      p_role: 'Cook',
      p_worker_type: 'regular',
      p_start_date: '2026-12-01',
      p_napsa_registered: null,
      p_is_guard: false,
      p_effective_month: '2026-12-01',
      p_basic_ngwee: 130000,
      p_transport_ngwee: 5000,
      p_housing_ngwee: 100050,
      p_meals_ngwee: 0,
      p_other_allowance_ngwee: 2500,
      p_lives_beyond_3km_no_transport: 'unsure',
    });
    for (const [k, v] of Object.entries(r.payload)) {
      if (k.endsWith('_ngwee')) expect(Number.isSafeInteger(v), k).toBe(true);
    }
  });
  it('trims the name and the role', () => {
    const r = run({ name: '  Mary Banda  ', role: 'Cook' });
    expect(r.ok && r.payload.p_name).toBe('Mary Banda');
  });
  it('treats empty allowances as zero (they are optional)', () => {
    const r = run();
    expect(r.ok && [r.payload.p_transport_ngwee, r.payload.p_housing_ngwee, r.payload.p_meals_ngwee, r.payload.p_other_allowance_ngwee]).toEqual([0, 0, 0, 0]);
  });
  it('accepts zero basic pay', () => {
    const r = run({ basic: '0' });
    expect(r.ok && r.payload.p_basic_ngwee).toBe(0);
  });
});

describe('NAPSA answer', () => {
  it.each([
    ['yes', true],
    ['no', false],
    ['unsure', null],
  ] as const)('%s -> %s', (answer, expected) => {
    const r = run({ napsa: answer });
    expect(r.ok && r.payload.p_napsa_registered).toBe(expected);
  });
});

describe('name (1 to 100 characters after trimming)', () => {
  it.each([
    ['', copy.fieldError.nameEmpty],
    ['   ', copy.fieldError.nameEmpty],
    ['A', undefined],
    ['A'.repeat(100), undefined],
    ['A'.repeat(101), copy.fieldError.nameTooLong],
    [` ${'A'.repeat(100)} `, undefined],
  ])('"%s"', (name, expected) => {
    expect(errorsOf({ name }).name).toBe(expected);
  });
  it('counts a character outside the basic plane once', () => {
    expect(errorsOf({ name: '\u{1F600}'.repeat(100) }).name).toBeUndefined();
    expect(errorsOf({ name: '\u{1F600}'.repeat(101) }).name).toBe(copy.fieldError.nameTooLong);
  });
});

describe('role (1 to 60 characters; "Other" needs text)', () => {
  it('needs a choice', () => {
    expect(errorsOf({ role: '' }).role).toBe(copy.fieldError.roleEmpty);
  });
  it('uses the chosen role', () => {
    const r = run({ role: 'Gardener' });
    expect(r.ok && r.payload.p_role).toBe('Gardener');
  });
  it('"Other" needs text', () => {
    expect(errorsOf({ role: OTHER_ROLE, otherRole: '' }).otherRole).toBe(copy.fieldError.otherRoleEmpty);
    expect(errorsOf({ role: OTHER_ROLE, otherRole: '   ' }).otherRole).toBe(copy.fieldError.otherRoleEmpty);
  });
  it('"Other" uses the text', () => {
    const r = run({ role: OTHER_ROLE, otherRole: ' Tutor ' });
    expect(r.ok && r.payload.p_role).toBe('Tutor');
  });
  it('allows 60 characters and refuses 61', () => {
    expect(errorsOf({ role: OTHER_ROLE, otherRole: 'R'.repeat(60) }).otherRole).toBeUndefined();
    expect(errorsOf({ role: OTHER_ROLE, otherRole: 'R'.repeat(61) }).otherRole).toBe(copy.fieldError.roleTooLong);
  });
  it('ignores leftover "Other" text when a listed role is chosen', () => {
    const r = run({ role: 'Cook', otherRole: 'R'.repeat(500) });
    expect(r.ok && r.payload.p_role).toBe('Cook');
  });
});

describe('start date', () => {
  it.each([
    ['', copy.fieldError.startDateInvalid],
    ['2026-02-30', copy.fieldError.startDateInvalid],
    ['not a date', copy.fieldError.startDateInvalid],
    ['1989-12-31', copy.fieldError.startDateTooEarly],
    ['1990-01-01', undefined],
    ['2024-02-29', undefined],
  ])('"%s"', (startDate, expected) => {
    // Keep "applies from" valid for the date being tested.
    expect(errorsOf({ startDate, appliesFromMonth: '12', appliesFromYear: '2026' }).startDate).toBe(expected);
  });
  it('allows a start date in the future and notes it', () => {
    const r = run({ startDate: '2027-02-01', appliesFromMonth: '2', appliesFromYear: '2027' });
    expect(r.ok).toBe(true);
    expect(r.notes.futureStart).toBe(true);
  });
  it('does not note today or the past', () => {
    expect(run({ startDate: TODAY }).notes.futureStart).toBe(false);
    expect(run({ startDate: '2020-01-01', appliesFromYear: '2020', appliesFromMonth: '1' }).notes.futureStart).toBe(false);
  });
  it('gives no future note for a date that is not valid', () => {
    expect(run({ startDate: '2099-02-30' }).notes.futureStart).toBe(false);
  });
});

describe('"This pay applies from"', () => {
  it('is not allowed before the start month', () => {
    expect(errorsOf({ startDate: '2026-12-15', appliesFromMonth: '11', appliesFromYear: '2026' }).appliesFrom).toBe(
      copy.fieldError.appliesFromBeforeStart,
    );
    expect(errorsOf({ startDate: '2026-12-15', appliesFromMonth: '12', appliesFromYear: '2025' }).appliesFrom).toBe(
      copy.fieldError.appliesFromBeforeStart,
    );
  });
  it('is allowed in the start month, even when the start is late in it', () => {
    expect(errorsOf({ startDate: '2026-12-31', appliesFromMonth: '12', appliesFromYear: '2026' }).appliesFrom).toBeUndefined();
  });
  it('is allowed after the start month', () => {
    const r = run({ startDate: '2026-06-10', appliesFromMonth: '2', appliesFromYear: '2027' });
    expect(r.ok && r.payload.p_effective_month).toBe('2027-02-01');
  });
  it('needs a month and a year', () => {
    expect(errorsOf({ appliesFromMonth: '' }).appliesFrom).toBe(copy.fieldError.appliesFromInvalid);
    expect(errorsOf({ appliesFromYear: '' }).appliesFrom).toBe(copy.fieldError.appliesFromInvalid);
    expect(errorsOf({ appliesFromMonth: '13' }).appliesFrom).toBe(copy.fieldError.appliesFromInvalid);
    expect(errorsOf({ appliesFromMonth: '0' }).appliesFrom).toBe(copy.fieldError.appliesFromInvalid);
    expect(errorsOf({ appliesFromYear: '26' }).appliesFrom).toBe(copy.fieldError.appliesFromInvalid);
    expect(errorsOf({ appliesFromMonth: '1.5' }).appliesFrom).toBe(copy.fieldError.appliesFromInvalid);
  });
  it('does not compare with an invalid start date', () => {
    expect(errorsOf({ startDate: 'bad' }).appliesFrom).toBeUndefined();
  });
  it('writes the first day of the month', () => {
    const r = run({ startDate: '2026-01-05', appliesFromMonth: '3', appliesFromYear: '2026' });
    expect(r.ok && r.payload.p_effective_month).toBe('2026-03-01');
  });
});

describe('basic pay and allowances', () => {
  it('basic pay is required', () => {
    expect(errorsOf({ basic: '' }).basic).toBe(copy.kwachaError('empty', copy.addWorker.fields.basic));
    expect(errorsOf({ basic: '   ' }).basic).toBe(copy.kwachaError('empty', copy.addWorker.fields.basic));
  });
  it.each([
    ['-5', 'negative'],
    ['1300.555', 'tooManyDecimals'],
    ['abc', 'letters'],
    ['1,30,0', 'badCommas'],
    ['99999999999999999999', 'tooLarge'],
  ] as const)('basic "%s" is refused (%s), and the message names the field', (text, reason) => {
    const message = errorsOf({ basic: text }).basic;
    expect(message).toBe(copy.kwachaError(reason, copy.addWorker.fields.basic));
    expect(message).toContain(copy.addWorker.fields.basic);
  });
  it('an invalid allowance is refused and named', () => {
    const e = errorsOf({ transport: '-1', housing: 'x', meals: '1.234', other: '1,2' });
    expect(e.transport).toBe(copy.kwachaError('negative', copy.addWorker.fields.transport));
    expect(e.housing).toBe(copy.kwachaError('letters', copy.addWorker.fields.housing));
    expect(e.meals).toBe(copy.kwachaError('tooManyDecimals', copy.addWorker.fields.meals));
    expect(e.other).toBe(copy.kwachaError('badCommas', copy.addWorker.fields.other));
  });
});

describe('all errors together, first invalid field in form order', () => {
  it('returns every error at once', () => {
    const r = run({ name: '', role: '', startDate: '', basic: 'abc', transport: '-1' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(['basic', 'name', 'role', 'startDate', 'transport'].sort());
  });
  it('names the first invalid field in form order', () => {
    const cases: [Partial<AddWorkerValues>, string][] = [
      [{ name: '', role: '', basic: '' }, 'name'],
      [{ role: '', basic: '' }, 'role'],
      [{ role: OTHER_ROLE, otherRole: '', basic: '' }, 'otherRole'],
      [{ startDate: 'bad', basic: '' }, 'startDate'],
      [{ appliesFromMonth: '', basic: '' }, 'appliesFrom'],
      [{ basic: '', transport: '-1' }, 'basic'],
      [{ transport: '-1', housing: '-1' }, 'transport'],
      [{ housing: '-1', meals: '-1' }, 'housing'],
      [{ meals: '-1', other: '-1' }, 'meals'],
      [{ other: '-1' }, 'other'],
    ];
    for (const [patch, first] of cases) {
      const r = run(patch);
      expect(r.ok, JSON.stringify(patch)).toBe(false);
      if (!r.ok) expect(r.firstInvalid, JSON.stringify(patch)).toBe(first);
    }
  });
  it('form order lists every field that can have an error', () => {
    expect(FIELD_ORDER).toEqual(['name', 'role', 'otherRole', 'startDate', 'appliesFrom', 'basic', 'transport', 'housing', 'meals', 'other']);
  });
  it('still gives the notes when there are errors', () => {
    const r = run({ name: '', workerType: 'shortTerm', startDate: '2027-02-01', appliesFromMonth: '2', appliesFromYear: '2027' });
    expect(r.ok).toBe(false);
    expect(r.notes).toEqual({ futureStart: true, shortTerm: true });
  });
});

describe('short-term note', () => {
  it('is set for short-term and not for regular', () => {
    expect(run({ workerType: 'shortTerm' }).notes.shortTerm).toBe(true);
    expect(run({ workerType: 'regular' }).notes.shortTerm).toBe(false);
  });
  it('the payload carries the worker type', () => {
    const r = run({ workerType: 'shortTerm' });
    expect(r.ok && r.payload.p_worker_type).toBe('shortTerm');
  });
});

describe('what the form never collects', () => {
  it('has no field for a phone number, NRC number, ID document, photo, bank detail or address', () => {
    const text = readFileSync(join(__dirname, 'addWorker.ts'), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(text).not.toMatch(/phone|nrc|passport|photo|bank|account|address|iban|mobile/i);
    const names = Object.keys(valid);
    expect(names.join(' ')).not.toMatch(/phone|nrc|id|photo|bank|address/i);
  });
});
