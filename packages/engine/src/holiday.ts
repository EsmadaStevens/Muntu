import { isInForce, monthOf } from './dates';
import { parseDecimal } from './decimal';
import { engineError, fail, ok, type EngineError, type Result } from './errors';
import { toMoney } from './money';
import { roundHalfUp } from './rounding';
import type {
  HolidayLine,
  Money,
  Month,
  PayInput,
  RateNotVerified,
  RuleRequirement,
  Scope,
  Selection,
  StatutoryRule,
} from './types';

export interface HolidayPayResult {
  lines: HolidayLine[];
  /** Holiday problems that matter for this pay run: only worked holidays and the holiday-pay rule. */
  rateNotVerified: RateNotVerified[];
  /** The `holidayPay` rule and each `publicHoliday` rule that produced a line. Empty when no line was produced. */
  ruleIdsUsed: string[];
}

const FALLBACK_NAME = 'Holiday pay';

function sameMonth(a: Month, b: Month): boolean {
  return a.year === b.year && a.month === b.month;
}

/**
 * Pay for public holidays that were worked this month.
 *
 * Holidays come only from `publicHoliday` rules and their `date`, never from code. For each worked
 * holiday the pay is one exact expression, rounded once:
 *
 *     round( basic x 12 x hours x multiplier  /  (52 x hoursPerWeek) )
 *
 * The hourly rate (basic x 12 / (52 x hoursPerWeek)) is never rounded, stored or returned.
 *
 * If a holiday is worked and the `holidayPay` rule is missing or unverified, nothing is added and
 * the result says `rateNotVerified`. An unverified holiday adds nothing and is reported. A holiday
 * that does not exist, is not in this month, or does not apply to this worker is an input error.
 * With no holiday worked, no `holidayPay` rule is needed.
 *
 * `rules` is the full validated rules list, used to look worked holidays up by id.
 */
export function calculateHolidayPay(args: {
  rules: readonly StatutoryRule[];
  selection: Selection;
  scope: Scope;
  month: Month;
  basic: Money;
  holidaysWorked: PayInput['holidaysWorked'];
  requirements?: readonly RuleRequirement[];
}): Result<HolidayPayResult> {
  const { rules, selection, scope, month, basic } = args;
  const worked = args.holidaysWorked ?? [];
  if (worked.length === 0) return ok({ lines: [], rateNotVerified: [], ruleIdsUsed: [] });

  const errors: EngineError[] = [];
  const resolved: { rule: StatutoryRule; hours: string | undefined; index: number }[] = [];

  worked.forEach((w, index) => {
    const path = `input.holidaysWorked[${index}]`;
    const rule = rules.find((r) => r.id === w.ruleId && r.kind === 'publicHoliday');
    if (!rule || rule.date === undefined) {
      errors.push(engineError('unknownRuleId', `${path}.ruleId`, `"${w.ruleId}" is not a public holiday rule in the rules list.`));
      return;
    }
    if (!sameMonth(monthOf(rule.date), month)) {
      errors.push(
        engineError('holidayNotInMonth', `${path}.ruleId`, `${rule.name} is on ${rule.date}, which is not in ${month.year}-${String(month.month).padStart(2, '0')}.`),
      );
      return;
    }
    const applies =
      rule.appliesTo.employerTypes.includes(scope.employerType) &&
      rule.appliesTo.workerTypes.includes(scope.workerType) &&
      isInForce(rule, month);
    if (!applies) {
      errors.push(
        engineError('unknownRuleId', `${path}.ruleId`, `${rule.name} (${rule.id}) does not apply to this employer type and worker category in this month.`),
      );
      return;
    }
    resolved.push({ rule, hours: w.hoursWorked, index });
  });
  if (errors.length > 0) return fail(errors);

  const rateNotVerified: RateNotVerified[] = [];
  const usable = resolved.filter(({ rule }) => rule.verified);
  for (const { rule } of resolved) {
    if (!rule.verified) {
      rateNotVerified.push({ kind: 'publicHoliday', name: rule.name, party: null, reason: 'unverified', ruleId: rule.id });
    }
  }

  const payRule = selection.rules.find((r) => r.kind === 'holidayPay');
  if (!payRule) {
    const unverified = selection.rateNotVerified.find((r) => r.kind === 'holidayPay' && r.reason === 'unverified');
    const named =
      args.requirements?.find((r) => r.kind === 'holidayPay')?.name ??
      rules.find((r) => r.kind === 'holidayPay')?.name ??
      FALLBACK_NAME;
    rateNotVerified.push(
      unverified ?? { kind: 'holidayPay', name: named, party: null, reason: 'missing', ruleId: null },
    );
    return ok({ lines: [], rateNotVerified, ruleIdsUsed: [] });
  }

  const multiplier = payRule.multiplier === undefined ? null : parseDecimal(payRule.multiplier);
  if (multiplier === null || payRule.hoursPerWeek === undefined) {
    return fail([engineError('ruleFieldMissing', payRule.id, `Rule "${payRule.id}" needs a multiplier and hours per week.`)]);
  }

  const lines: HolidayLine[] = [];
  for (const { rule, hours, index } of usable) {
    const hoursText = hours ?? payRule.standardDayHours;
    const parsed = hoursText === undefined ? null : parseDecimal(hoursText);
    if (hoursText === undefined || parsed === null) {
      errors.push(
        engineError(
          'emptyValue',
          `input.holidaysWorked[${index}].hoursWorked`,
          `No hours were given for ${rule.name}, and the holiday pay rule has no standard day hours.`,
        ),
      );
      continue;
    }
    const amount = toMoney(
      roundHalfUp(
        BigInt(basic) * 12n * parsed.units * multiplier.units,
        52n * BigInt(payRule.hoursPerWeek) * parsed.scale * multiplier.scale,
      ),
      `holidayPay.${rule.id}`,
    );
    if (!amount.ok) return amount;
    lines.push({ ruleId: rule.id, name: rule.name, date: rule.date as string, hoursWorked: hoursText, amount: amount.value });
  }
  if (errors.length > 0) return fail(errors);

  lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ruleId < b.ruleId ? -1 : 1));
  const ruleIdsUsed = lines.length > 0 ? [payRule.id, ...lines.map((l) => l.ruleId)].sort() : [];
  return ok({ lines, rateNotVerified, ruleIdsUsed });
}
