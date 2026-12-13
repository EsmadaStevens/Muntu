import { calculateContributions, statutoryTotals } from './contributions';
import { allocateDeductions, netAfterStatutory, type CapStatus } from './deductions';
import { fail, ok, type Result } from './errors';
import { calculateHolidayPay } from './holiday';
import { toMoney } from './money';
import { selectFromValidated, selectRecorded } from './select';
import type { CalcOptions, Money, Month, PayInput, PayResult, RateNotVerified, Selection, StatutoryRule } from './types';
import { validateCalcOptions, validateMonth, validatePayInput } from './validate/input';
import { validateRules } from './validate/rules';

/**
 * Calculate one month's pay for one worker.
 *
 * Pure: the same input, rules, month and options always give the same result, nothing is read
 * from a clock and no argument is changed. Every money figure is a whole number of ngwee, rounded
 * once (see `roundHalfUp`). Money is never negative.
 *
 * What it returns: gross pay (basic + other pay + holiday pay); each contribution split into its
 * employee and employer share; fixed fees; holiday pay lines; other deductions and advance
 * deductions with what could not be deducted; net pay; the employer's total cost; and the ids of
 * every rule used.
 *
 *   net pay = gross - employee shares - employee fixed fees - other deductions taken - advances taken
 *   employer total cost = gross + employer shares + employer fixed fees
 *
 * If a rule that a figure needs is missing or unverified, that figure is `null` and the rule is
 * listed in `rateNotVerified`. Any total that depends on a `null` figure is also `null`.
 * The engine never guesses a rate.
 *
 * Bad input is returned as errors, all of them together. Nothing is thrown for bad data.
 */
export function calculatePay(
  input: PayInput,
  rules: readonly StatutoryRule[],
  month: Month,
  options: CalcOptions,
): Result<PayResult> {
  const checks = [validateRules(rules), validateMonth(month), validatePayInput(input), validateCalcOptions(options)];
  const problems = checks.flatMap((c) => (c.ok ? [] : c.errors));
  if (problems.length > 0) return fail(problems);

  const scope = { employerType: input.employerType, workerType: input.workerType };
  const requirements = options.requirements;

  // Normal calculation picks the rules in force. Frozen recalculation (R11) uses exactly the
  // recorded rules and nothing else, and looks worked holidays up among them only.
  let selection: Selection;
  let lookupRules: readonly StatutoryRule[] = rules;
  if (options.recordedRuleIds !== undefined) {
    const frozen = selectRecorded(rules, month, scope, requirements, options.recordedRuleIds);
    if (!frozen.ok) return frozen;
    selection = frozen.value.selection;
    lookupRules = frozen.value.recorded;
  } else {
    selection = selectFromValidated(rules, month, scope, requirements);
  }
  const otherPay = (input.otherPay ?? []).map((p) => ({ name: p.name, amount: p.amount }));

  // Holiday pay, then gross pay.
  const holiday = calculateHolidayPay({
    rules: lookupRules,
    selection,
    scope,
    month,
    basic: input.basic,
    holidaysWorked: input.holidaysWorked,
    requirements,
  });
  if (!holiday.ok) return holiday;

  let grossBig = BigInt(input.basic);
  for (const p of otherPay) grossBig += BigInt(p.amount);
  for (const l of holiday.value.lines) grossBig += BigInt(l.amount);
  const gross = toMoney(grossBig, 'gross');
  if (!gross.ok) return gross;

  // Problems that matter for this pay run: contributions, fixed fees and the deduction cap, then holiday pay.
  const rateNotVerified: RateNotVerified[] = [
    ...selection.rateNotVerified.filter((r) => r.kind === 'contribution' || r.kind === 'fixedFee' || r.kind === 'maxDeduction'),
    ...holiday.value.rateNotVerified,
  ];

  const lines = calculateContributions(selection, { basic: input.basic, gross: gross.value });
  if (!lines.ok) return lines;
  const { contributions, fixedFees, employeeFeeSkippedZeroPay, skippedFeeRuleIds } = lines.value;

  const totals = statutoryTotals(contributions, fixedFees, rateNotVerified, { grossIsZero: gross.value === 0 });
  if (!totals.ok) return totals;
  const net = netAfterStatutory(gross.value, totals.value.employee);
  if (!net.ok) return net;

  const capRule = selection.rules.find((r) => r.kind === 'maxDeduction');
  const capRequired = requirements.some(
    (r) =>
      r.kind === 'maxDeduction' &&
      r.appliesTo.employerTypes.includes(input.employerType) &&
      r.appliesTo.workerTypes.includes(input.workerType),
  );
  const cap: CapStatus = capRule ? { kind: 'applied', rule: capRule } : capRequired ? { kind: 'unknown' } : { kind: 'none' };

  const deductions = allocateDeductions({
    basic: input.basic,
    gross: gross.value,
    netAfterStatutory: net.value,
    cap,
    otherDeductions: input.otherDeductions ?? [],
    advances: input.advances ?? [],
  });
  if (!deductions.ok) return deductions;

  // Net pay and the employer's cost.
  let netPay: Money | null = null;
  if (net.value !== null) {
    let taken = 0n;
    for (const o of deductions.value.otherDeductions) taken += BigInt(o.deducted);
    for (const a of deductions.value.advances) taken += BigInt(a.deducted);
    const n = toMoney(BigInt(net.value) - taken, 'netPay');
    if (!n.ok) return n;
    netPay = n.value;
  }
  let employerTotalCost: Money | null = null;
  if (totals.value.employer !== null) {
    const c = toMoney(BigInt(gross.value) + BigInt(totals.value.employer), 'employerTotalCost');
    if (!c.ok) return c;
    employerTotalCost = c.value;
  }

  const ruleIds = new Set<string>(holiday.value.ruleIdsUsed);
  for (const c of contributions) {
    for (const share of [c.employee, c.employer]) if (share.ruleId !== null) ruleIds.add(share.ruleId);
  }
  for (const f of fixedFees) ruleIds.add(f.ruleId);
  // A rule that decided to charge nothing (an employee fee at zero gross pay) decided part of the result, so it counts as used.
  for (const id of skippedFeeRuleIds) ruleIds.add(id);
  if (deductions.value.deductionCap) ruleIds.add(deductions.value.deductionCap.ruleId);

  return ok({
    month: { year: month.year, month: month.month },
    employerType: input.employerType,
    workerType: input.workerType,
    basic: input.basic,
    otherPay,
    holidayPay: holiday.value.lines,
    gross: gross.value,
    contributions,
    fixedFees,
    otherDeductions: deductions.value.otherDeductions,
    advances: deductions.value.advances,
    deductionCap: deductions.value.deductionCap,
    flags: { ...deductions.value.flags, employeeFeeSkippedZeroPay },
    employeeStatutoryTotal: totals.value.employee,
    netPay,
    employerShareTotal: totals.value.employer,
    employerTotalCost,
    rateNotVerified,
    ruleIdsUsed: [...ruleIds].sort(),
  });
}
