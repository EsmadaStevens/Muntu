import { calculateContributions } from './contributions';
import { compareMonths, monthsBetween } from './dates';
import { engineError, fail, ok, type EngineError, type Result } from './errors';
import { toMoney } from './money';
import { selectFromValidated } from './select';
import {
  ARREARS_NOTICE,
  type ArrearsMonth,
  type ArrearsResult,
  type CalcOptions,
  type Month,
  type PayChange,
  type Scope,
  type StatutoryRule,
} from './types';
import { validateCalcOptions, validateMonth, validatePayChanges, validateScope } from './validate/input';
import { validateRules } from './validate/rules';

/** The longest range one estimate may cover: 50 years. It guards against a runaway loop. */
export const MAX_ARREARS_MONTHS = 600;

/**
 * Estimate contributions that may not have been paid, month by month, from a pay history.
 *
 * The history is a list of pay changes ("K1,000 from March 2023"). Each month uses the latest
 * change on or before it. For every month it finds the contribution rules in force and works
 * out the employee and employer shares exactly as `calculatePay` does (it uses the same code).
 * Gross pay is basic pay plus other pay: no holiday pay, advances or other deductions.
 *
 * The result is an *estimated exposure*, not an assessment, and always carries the notice
 * "NAPSA makes the final assessment." It never calculates penalties or interest.
 *
 * A month where a party's rule is missing or unverified has `null` for that party and lists the
 * rule in `rateNotVerified`. Totals add only the months that have a figure, and are marked
 * `incomplete` when any month is missing one. Nothing is guessed.
 */
export function estimateArrears(
  history: readonly PayChange[],
  rules: readonly StatutoryRule[],
  fromMonth: Month,
  toMonth: Month,
  scope: Scope,
  options: Pick<CalcOptions, 'requirements'>,
): Result<ArrearsResult> {
  const checks = [
    validateRules(rules),
    validateMonth(fromMonth, 'fromMonth'),
    validateMonth(toMonth, 'toMonth'),
    validateScope(scope),
    validatePayChanges(history),
    validateCalcOptions(options),
  ];
  const problems: EngineError[] = checks.flatMap((c) => (c.ok ? [] : c.errors));
  if ((options as CalcOptions | undefined)?.recordedRuleIds !== undefined) {
    problems.push(engineError('invalidChoice', 'options.recordedRuleIds', 'Recorded rule ids are not used for an arrears estimate.'));
  }
  if (problems.length > 0) return fail(problems);

  const changes = [...history].sort((a, b) => compareMonths(a.from, b.from));
  const first = changes[0]!;
  if (compareMonths(toMonth, fromMonth) < 0) {
    return fail([engineError('rangeInvalid', 'toMonth', `The end month ${show(toMonth)} is before the start month ${show(fromMonth)}.`)]);
  }
  if (compareMonths(fromMonth, first.from) < 0) {
    return fail([
      engineError('rangeInvalid', 'fromMonth', `The start month ${show(fromMonth)} is before the first pay entry, which starts in ${show(first.from)}. There is no pay recorded for that time.`),
    ]);
  }
  const span = (toMonth.year - fromMonth.year) * 12 + (toMonth.month - fromMonth.month) + 1;
  if (span > MAX_ARREARS_MONTHS) {
    return fail([engineError('rangeTooLong', 'toMonth', `The range is ${span} months. The most one estimate can cover is ${MAX_ARREARS_MONTHS} months.`)]);
  }

  const months: ArrearsMonth[] = [];
  let employeeTotal = 0n;
  let employerTotal = 0n;
  let incomplete = false;

  for (const month of monthsBetween(fromMonth, toMonth)) {
    const change = [...changes].reverse().find((c) => compareMonths(c.from, month) <= 0)!;
    let grossBig = BigInt(change.basic);
    for (const p of change.otherPay ?? []) grossBig += BigInt(p.amount);
    const gross = toMoney(grossBig, 'gross');
    if (!gross.ok) return gross;

    const selection = selectFromValidated(rules, month, scope, options.requirements);
    const lines = calculateContributions(selection, { basic: change.basic, gross: gross.value });
    if (!lines.ok) return lines;
    const { contributions } = lines.value;

    const sum = (party: 'employee' | 'employer') => {
      let total = 0n;
      for (const c of contributions) {
        const amount = c[party].amount;
        if (amount === null) return null;
        total += BigInt(amount);
      }
      return total;
    };
    const employee = sum('employee');
    const employer = sum('employer');
    if (employee === null || employer === null) incomplete = true;
    if (employee !== null) employeeTotal += employee;
    if (employer !== null) employerTotal += employer;

    const employeeShare = employee === null ? ok(null) : toMoney(employee, 'employeeShare');
    const employerShare = employer === null ? ok(null) : toMoney(employer, 'employerShare');
    if (!employeeShare.ok) return employeeShare;
    if (!employerShare.ok) return employerShare;

    const ruleIds = new Set<string>();
    for (const c of contributions) {
      for (const share of [c.employee, c.employer]) if (share.ruleId !== null) ruleIds.add(share.ruleId);
    }
    months.push({
      month: { year: month.year, month: month.month },
      basic: change.basic,
      gross: gross.value,
      employeeShare: employeeShare.value,
      employerShare: employerShare.value,
      contributions,
      rateNotVerified: selection.rateNotVerified.filter((r) => r.kind === 'contribution'),
      ruleIdsUsed: [...ruleIds].sort(),
    });
  }

  const employeeSum = toMoney(employeeTotal, 'estimatedExposure.employee');
  const employerSum = toMoney(employerTotal, 'estimatedExposure.employer');
  const combined = toMoney(employeeTotal + employerTotal, 'estimatedExposure.combined');
  if (!employeeSum.ok) return employeeSum;
  if (!employerSum.ok) return employerSum;
  if (!combined.ok) return combined;

  return ok({
    months,
    estimatedExposure: { employee: employeeSum.value, employer: employerSum.value, combined: combined.value, incomplete },
    penaltiesCalculated: false,
    notice: ARREARS_NOTICE,
  });
}

function show(m: Month): string {
  return `${m.year}-${String(m.month).padStart(2, '0')}`;
}
