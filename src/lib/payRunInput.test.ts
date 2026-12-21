import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { copy } from './copy';
import { monthFromValues, validatePayRunValues, type PayRunValues } from './payRunInput';

const base: PayRunValues = {
  monthYear: '2027',
  monthMonth: '6',
  basic: '1500',
  otherPay: [],
  holidays: [],
  deductions: [],
  reference: '',
};
const run = (patch: Partial<PayRunValues> = {}) => validatePayRunValues({ ...base, ...patch });
const errorsOf = (patch: Partial<PayRunValues>) => {
  const r = run(patch);
  return r.ok ? {} : r.errors;
};

describe('monthFromValues', () => {
  it('gives the first day of the month', () => {
    expect(monthFromValues({ monthYear: '2027', monthMonth: '6' })).toBe('2027-06-01');
    expect(monthFromValues({ monthYear: '2027', monthMonth: '12' })).toBe('2027-12-01');
  });
  it('is null for anything else', () => {
    for (const [y, m] of [['', '6'], ['2027', ''], ['27', '6'], ['2027', '13'], ['2027', '0'], ['2027', 'x'], ['2027', '1.5']]) {
      expect(monthFromValues({ monthYear: y!, monthMonth: m! }), `${y}-${m}`).toBeNull();
    }
  });
});

describe('a valid form', () => {
  it('gives whole ngwee and exact text for hours', () => {
    const r = run({
      basic: '1,500.50',
      otherPay: [{ name: ' transport ', amount: '200' }],
      holidays: [{ ruleId: 'h1', hours: ' 6.5 ' }, { ruleId: 'h2', hours: '' }],
      deductions: [{ label: 'Loan', amount: '100.25' }],
      reference: '  MM-123  ',
    });
    expect(r).toEqual({
      ok: true,
      inputs: {
        month: '2027-06-01',
        basicNgwee: 150050,
        otherPay: [{ name: 'transport', amountNgwee: 20000 }],
        holidaysWorked: [{ ruleId: 'h1', hoursWorked: '6.5' }, { ruleId: 'h2' }],
        otherDeductions: [{ label: 'Loan', amountNgwee: 10025 }],
        paymentReference: 'MM-123',
      },
    });
  });
  it('an empty reference is null', () => {
    const r = run({ reference: '   ' });
    expect(r.ok && r.inputs.paymentReference).toBeNull();
  });
  it('basic pay of zero is allowed', () => {
    expect(run({ basic: '0' }).ok).toBe(true);
  });
});

describe('every rule, with the field named', () => {
  it('month', () => {
    expect(errorsOf({ monthMonth: '' }).month).toBe(copy.payRun.errors.monthInvalid);
  });
  it.each([
    ['', 'empty'],
    ['-1', 'negative'],
    ['abc', 'letters'],
    ['1.234', 'tooManyDecimals'],
    ['1,2', 'badCommas'],
    ['99999999999999999999', 'tooLarge'],
  ] as const)('basic pay "%s"', (basic, reason) => {
    const message = errorsOf({ basic }).basic;
    expect(message).toBe(copy.kwachaError(reason, copy.payRun.fields.basic));
    expect(message!.toLowerCase()).toContain(copy.payRun.fields.basic.toLowerCase());
  });
  it('other pay needs a name of 1 to 40 characters and a valid amount', () => {
    expect(errorsOf({ otherPay: [{ name: '', amount: '1' }] })['otherPay.0.name']).toBe(copy.payRun.errors.otherPayNameEmpty);
    expect(errorsOf({ otherPay: [{ name: 'n'.repeat(41), amount: '1' }] })['otherPay.0.name']).toBe(copy.payRun.errors.otherPayNameTooLong);
    expect(errorsOf({ otherPay: [{ name: 'n'.repeat(40), amount: '1' }] })['otherPay.0.name']).toBeUndefined();
    expect(errorsOf({ otherPay: [{ name: 'x', amount: 'abc' }] })['otherPay.0.amount']).toBe(copy.kwachaError('letters', copy.payRun.fields.otherPayAmount));
  });
  it('deductions need a label of 1 to 40 characters and a valid amount', () => {
    expect(errorsOf({ deductions: [{ label: '', amount: '1' }] })['deductions.0.label']).toBe(copy.payRun.errors.deductionLabelEmpty);
    expect(errorsOf({ deductions: [{ label: 'n'.repeat(41), amount: '1' }] })['deductions.0.label']).toBe(copy.payRun.errors.deductionLabelTooLong);
    expect(errorsOf({ deductions: [{ label: 'x', amount: '-3' }] })['deductions.0.amount']).toBe(copy.kwachaError('negative', copy.payRun.fields.deductionAmount));
  });
  it.each([
    ['8', true], ['6.5', true], ['0.25', true], ['24', true], ['12.75', true],
    ['0', false], ['0.2', false], ['25', false], ['24.5', false], ['abc', false], ['-1', false], ['1.234', false], ['1,5', false], ['100', false],
  ])('hours worked "%s" is valid: %s', (hours, valid) => {
    const e = errorsOf({ holidays: [{ ruleId: 'h', hours }] })['holidays.0.hours'];
    expect(e === undefined).toBe(valid);
    if (!valid) expect(e).toBe(copy.payRun.errors.hoursInvalid);
  });
  it('payment reference: 40 characters allowed, 41 refused', () => {
    expect(errorsOf({ reference: 'r'.repeat(40) }).reference).toBeUndefined();
    expect(errorsOf({ reference: 'r'.repeat(41) }).reference).toBe(copy.payRun.errors.referenceTooLong);
  });
  it('more than 40 items is refused', () => {
    const many = Array.from({ length: 41 }, () => ({ name: 'x', amount: '1' }));
    expect(errorsOf({ otherPay: many }).items).toBe(copy.payRun.errors.tooManyItems);
  });
});

describe('all errors together, first invalid field first', () => {
  it('returns every error at once', () => {
    const r = run({ monthMonth: '', basic: 'abc', otherPay: [{ name: '', amount: 'x' }], reference: 'r'.repeat(50) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['basic', 'month', 'otherPay.0.amount', 'otherPay.0.name', 'reference']);
  });
  it('names the first in form order', () => {
    const cases: [Partial<PayRunValues>, string][] = [
      [{ monthMonth: '', basic: 'x' }, 'month'],
      [{ basic: 'x', otherPay: [{ name: '', amount: '1' }] }, 'basic'],
      [{ otherPay: [{ name: '', amount: '1' }], holidays: [{ ruleId: 'h', hours: 'x' }] }, 'otherPay.0.name'],
      [{ holidays: [{ ruleId: 'h', hours: 'x' }], deductions: [{ label: '', amount: '1' }] }, 'holidays.0.hours'],
      [{ deductions: [{ label: '', amount: '1' }], reference: 'r'.repeat(50) }, 'deductions.0.label'],
      [{ reference: 'r'.repeat(50) }, 'reference'],
    ];
    for (const [patch, first] of cases) {
      const r = run(patch);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.firstInvalid, JSON.stringify(patch)).toBe(first);
    }
  });
  it('orders item errors by item number, not by text', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ name: i === 10 || i === 2 ? '' : 'x', amount: '1' }));
    const r = run({ otherPay: items });
    if (!r.ok) expect(r.firstInvalid).toBe('otherPay.2.name');
  });
});

describe('what the form never collects', () => {
  it('has no phone, NRC, ID, bank or address field', () => {
    const text = readFileSync(join(__dirname, 'payRunInput.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(text).not.toMatch(/phone|nrc|passport|photo|bank|iban|address|mobile/i);
  });
});
