import { parseDecimal } from './decimal';
import { engineError, fail, ok, type Result } from './errors';
import { toMoney } from './money';
import { roundHalfUp } from './rounding';
import type { Money, PayResult, StatutoryRule } from './types';

/**
 * What the engine knows about the cap on non-statutory deductions (the `maxDeduction` rule).
 *  - `applied`: a verified rule is in force. Its cap applies.
 *  - `none`: no verified rule applies and none is required. Only the net-pay floor limits deductions,
 *    and the result says `deductionLimitNotVerified`.
 *  - `unknown`: a rule is required but missing or unverified. Nothing is deducted (R9.11).
 */
export type CapStatus = { kind: 'applied'; rule: StatutoryRule } | { kind: 'none' } | { kind: 'unknown' };

export interface DeductionsInput {
  basic: Money;
  gross: Money;
  /** Gross minus the employee's statutory items, or `null` when one of those is unknown. */
  netAfterStatutory: Money | null;
  cap: CapStatus;
  otherDeductions: { label: string; amount: Money }[];
  advances: { id: string; outstanding: Money }[];
}

export interface DeductionsResult {
  deductionCap: PayResult['deductionCap'];
  otherDeductions: PayResult['otherDeductions'];
  advances: PayResult['advances'];
  /** The deduction flags. employeeFeeSkippedZeroPay is set by calculatePay, not here. */
  flags: Omit<PayResult['flags'], 'employeeFeeSkippedZeroPay'>;
}

/**
 * Net pay after the employee's statutory items. `null` when those are unknown. An error when
 * they alone exceed gross pay, because they are never reduced and net pay cannot be negative (R9.13).
 */
export function netAfterStatutory(gross: Money, statutoryEmployeeTotal: Money | null): Result<Money | null> {
  if (statutoryEmployeeTotal === null) return ok(null);
  if (statutoryEmployeeTotal > gross) {
    return fail([
      engineError(
        'statutoryExceedsGross',
        'input.basic',
        `The employee's statutory items come to ${statutoryEmployeeTotal} ngwee, which is more than gross pay of ${gross} ngwee. Net pay cannot be negative.`,
      ),
    ]);
  }
  return ok((gross - statutoryEmployeeTotal) as Money);
}

/** The cap in ngwee: rate x base rounded once, limited by `fixedAmount`; or `fixedAmount` alone. */
function capAmount(rule: StatutoryRule, basic: Money, gross: Money): Result<bigint> {
  let amount: bigint | null = null;
  if (rule.rate !== undefined) {
    const rate = parseDecimal(rule.rate);
    if (rate === null) return fail([engineError('invalidDecimal', rule.id, `Rule "${rule.id}" has no usable rate.`)]);
    const base = rule.calculationBasis === 'basic' ? basic : gross;
    amount = roundHalfUp(BigInt(base) * rate.units, rate.scale);
  }
  if (rule.fixedAmount !== undefined) {
    const fixed = BigInt(rule.fixedAmount);
    amount = amount === null || fixed < amount ? fixed : amount;
  }
  if (amount === null) return fail([engineError('ruleFieldMissing', rule.id, `Rule "${rule.id}" needs a rate or a fixed amount.`)]);
  return ok(amount);
}

const min = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * Take other deductions, then advances, within the room the cap and the net-pay floor leave.
 *
 * Order (D7, D8): statutory items are taken first by the caller and never reduced or counted
 * against the cap. Then each other deduction in the order given, then each advance in the order given.
 * The room is the lower of what remains of the cap and what remains of net pay. Nothing deducted
 * can take net pay below zero, and `deducted + excess = requested` and
 * `deducted + carriedForward = outstanding` hold exactly for every item.
 *
 * When the cap is unknown, or net pay after statutory items is unknown, nothing is deducted:
 * other deductions come back in full as excess and every advance is carried forward in full (R9.11).
 */
export function allocateDeductions(input: DeductionsInput): Result<DeductionsResult> {
  const flags = {
    deductionCapExceeded: false,
    netPayFloorReached: false,
    deductionLimitNotVerified: input.cap.kind !== 'applied',
  };

  let capTotal: bigint | null = null;
  let deductionCap: PayResult['deductionCap'] = null;
  if (input.cap.kind === 'applied') {
    const cap = capAmount(input.cap.rule, input.basic, input.gross);
    if (!cap.ok) return cap;
    capTotal = cap.value;
    const m = toMoney(cap.value, 'deductionCap');
    if (!m.ok) return m;
    deductionCap = { ruleId: input.cap.rule.id, amount: m.value };
  }

  const nothingDeducted = input.cap.kind === 'unknown' || input.netAfterStatutory === null;
  let capRemaining = capTotal;
  let floorRemaining = BigInt(input.netAfterStatutory ?? 0);

  const take = (requested: bigint): bigint => {
    if (nothingDeducted) return 0n;
    const capRoom = capRemaining === null ? floorRemaining : min(capRemaining, floorRemaining);
    const taken = min(requested, capRoom);
    if (taken < requested && (capRemaining === null || floorRemaining < capRemaining)) {
      flags.netPayFloorReached = true;
    }
    if (capRemaining !== null) capRemaining -= taken;
    floorRemaining -= taken;
    return taken;
  };

  const otherDeductions: PayResult['otherDeductions'] = [];
  let otherRequested = 0n;
  for (const [i, item] of input.otherDeductions.entries()) {
    const requested = BigInt(item.amount);
    otherRequested += requested;
    const deducted = take(requested);
    const d = toMoney(deducted, `otherDeductions[${i}].deducted`);
    const x = toMoney(requested - deducted, `otherDeductions[${i}].excess`);
    if (!d.ok) return d;
    if (!x.ok) return x;
    otherDeductions.push({ label: item.label, requested: item.amount, deducted: d.value, excess: x.value });
  }
  if (capTotal !== null && !nothingDeducted && otherRequested > capTotal) flags.deductionCapExceeded = true;

  const advances: PayResult['advances'] = [];
  for (const [i, item] of input.advances.entries()) {
    const outstanding = BigInt(item.outstanding);
    const deducted = take(outstanding);
    const d = toMoney(deducted, `advances[${i}].deducted`);
    const c = toMoney(outstanding - deducted, `advances[${i}].carriedForward`);
    if (!d.ok) return d;
    if (!c.ok) return c;
    advances.push({ id: item.id, outstanding: item.outstanding, deducted: d.value, carriedForward: c.value });
  }

  return ok({ deductionCap, otherDeductions, advances, flags });
}
