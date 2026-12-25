// The pay on the pay-run form, as the parts the minimum-wage check reads. Pure.
import { copy } from './copy';
import { parseKwacha } from './kwacha';
import type { CheckInput, PayComponent } from './minimumWageCheck';
import type { PayRunValues } from './payRunInput';

/** The allowance names the form fills in from the worker's pay, and the part of the check each one counts toward. */
const NAMED: Record<string, PayComponent> = {
  [copy.addWorker.fields.transport]: 'transport',
  [copy.addWorker.fields.housing]: 'housing',
  [copy.addWorker.fields.meals]: 'meals',
  [copy.addWorker.fields.other]: 'other',
};

/**
 * Basic pay, and each other-pay item under the part it belongs to. An item with a name the form did not give counts under "other",
 * so the total is the whole pay. `null` until basic pay and every other-pay amount can be read, so no figure is judged half-typed.
 */
export function payRunComponents(values: Pick<PayRunValues, 'basic' | 'otherPay'>): CheckInput['components'] {
  const basic = parseKwacha(values.basic);
  if (!basic.ok) return null;
  const out: Partial<Record<PayComponent, number>> = { basic: basic.ngwee };
  for (const item of values.otherPay) {
    const amount = parseKwacha(item.amount);
    if (!amount.ok) return null;
    const key = NAMED[item.name.trim()] ?? 'other';
    out[key] = (out[key] ?? 0) + amount.ngwee;
  }
  return out;
}