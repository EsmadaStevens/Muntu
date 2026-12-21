// The pay-run form's values, checked and turned into `PayRunInputs`. Pure.
import { copy } from './copy';
import { isIsoDate } from './dates';
import { parseKwacha } from './kwacha';
import type { PayRunInputs } from './payRun';

export interface PayRunValues {
  /** Four digits from a select, or empty. */
  monthYear: string;
  /** `1` to `12` from a select, or empty. */
  monthMonth: string;
  basic: string;
  otherPay: { name: string; amount: string }[];
  holidays: { ruleId: string; hours: string }[];
  deductions: { label: string; amount: string }[];
  reference: string;
}

export type PayRunValidation =
  | { ok: true; inputs: PayRunInputs }
  | { ok: false; errors: Record<string, string>; firstInvalid: string };

const MAX_ITEMS = 40;
const charLength = (text: string) => Array.from(text).length;
const HOURS = /^\d{1,2}(\.\d{1,2})?$/;

/** `YYYY-MM-01` from the two selects, or `null`. */
export function monthFromValues(values: Pick<PayRunValues, 'monthYear' | 'monthMonth'>): string | null {
  if (!/^\d{4}$/.test(values.monthYear) || !/^\d{1,2}$/.test(values.monthMonth)) return null;
  const date = `${values.monthYear}-${values.monthMonth.padStart(2, '0')}-01`;
  return isIsoDate(date) ? date : null;
}

export function validatePayRunValues(values: PayRunValues): PayRunValidation {
  const errors: Record<string, string> = {};
  const order: string[] = [];
  const fail = (key: string, message: string) => {
    if (errors[key] === undefined) order.push(key);
    errors[key] = message;
  };

  const month = monthFromValues(values);
  if (month === null) fail('month', copy.payRun.errors.monthInvalid);

  let basicNgwee = 0;
  const basic = parseKwacha(values.basic);
  if (!basic.ok) fail('basic', copy.kwachaError(basic.reason, copy.payRun.fields.basic));
  else basicNgwee = basic.ngwee;

  if (values.otherPay.length > MAX_ITEMS || values.holidays.length > MAX_ITEMS || values.deductions.length > MAX_ITEMS) {
    fail('items', copy.payRun.errors.tooManyItems);
  }

  const otherPay: PayRunInputs['otherPay'] = [];
  values.otherPay.forEach((item, i) => {
    const name = item.name.trim();
    if (name === '') fail(`otherPay.${i}.name`, copy.payRun.errors.otherPayNameEmpty);
    else if (charLength(name) > 40) fail(`otherPay.${i}.name`, copy.payRun.errors.otherPayNameTooLong);
    const amount = parseKwacha(item.amount);
    if (!amount.ok) fail(`otherPay.${i}.amount`, copy.kwachaError(amount.reason, copy.payRun.fields.otherPayAmount));
    else otherPay.push({ name, amountNgwee: amount.ngwee });
  });

  const holidaysWorked: PayRunInputs['holidaysWorked'] = [];
  values.holidays.forEach((item, i) => {
    const hours = item.hours.trim();
    if (hours === '') {
      holidaysWorked.push({ ruleId: item.ruleId });
    } else if (!HOURS.test(hours) || Number(hours) < 0.25 || Number(hours) > 24) {
      fail(`holidays.${i}.hours`, copy.payRun.errors.hoursInvalid);
    } else {
      holidaysWorked.push({ ruleId: item.ruleId, hoursWorked: hours });
    }
  });

  const otherDeductions: PayRunInputs['otherDeductions'] = [];
  values.deductions.forEach((item, i) => {
    const label = item.label.trim();
    if (label === '') fail(`deductions.${i}.label`, copy.payRun.errors.deductionLabelEmpty);
    else if (charLength(label) > 40) fail(`deductions.${i}.label`, copy.payRun.errors.deductionLabelTooLong);
    const amount = parseKwacha(item.amount);
    if (!amount.ok) fail(`deductions.${i}.amount`, copy.kwachaError(amount.reason, copy.payRun.fields.deductionAmount));
    else otherDeductions.push({ label, amountNgwee: amount.ngwee });
  });

  const reference = values.reference.trim();
  if (charLength(reference) > 40) fail('reference', copy.payRun.errors.referenceTooLong);

  if (order.length > 0) return { ok: false, errors, firstInvalid: sortFirst(order) };
  return {
    ok: true,
    inputs: {
      month: month!,
      basicNgwee,
      otherPay,
      holidaysWorked,
      otherDeductions,
      paymentReference: reference === '' ? null : reference,
    },
  };
}

/** The first key in form order: month, basic, other pay, holidays, deductions, reference, then anything else. */
function sortFirst(keys: string[]): string {
  const rank = (k: string) => {
    if (k === 'month') return 0;
    if (k === 'basic') return 1;
    if (k.startsWith('otherPay.')) return 2;
    if (k.startsWith('holidays.')) return 3;
    if (k.startsWith('deductions.')) return 4;
    if (k === 'reference') return 5;
    return 6;
  };
  const index = (k: string) => Number(/\.(\d+)\./.exec(k)?.[1] ?? 0);
  return [...keys].sort((a, b) => rank(a) - rank(b) || index(a) - index(b) || (a < b ? -1 : a > b ? 1 : 0))[0]!;
}
