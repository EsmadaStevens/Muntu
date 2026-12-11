import { isInForce, monthOf } from './dates';
import { fail, ok, type Result } from './errors';
import type {
  EmployerType,
  Month,
  RateNotVerified,
  RuleRequirement,
  Scope,
  Selection,
  StatutoryRule,
  WorkerType,
} from './types';
import { validateMonth, validateScope } from './validate/input';
import { validateRules } from './validate/rules';

function sameCategory(rule: { appliesTo: StatutoryRule['appliesTo'] }, scope: Scope): boolean {
  return rule.appliesTo.employerTypes.includes(scope.employerType) && rule.appliesTo.workerTypes.includes(scope.workerType);
}

/**
 * The rules that apply to this month and category, from a list that has already been validated.
 * Used by `selectRules` and by the calculations, which validate once and then call this.
 *
 *  - A rule counts if it applies to the employer type and worker category and is in force
 *    for the month (D1). A `publicHoliday` rule also needs its `date` to fall in the month (D6).
 *  - Verified rules go in `rules`. They are the only rules ever used for a figure.
 *  - A rule that applies and is in force but is not verified is reported as `unverified`
 *    and never used. This is true whether or not it is listed in `requirements`, so a rule
 *    can never be skipped silently. `payeBands` rules are ignored in v1 and not reported.
 *  - A requirement that applies to this category and has no rule at all in force is `missing`.
 */
export function selectFromValidated(
  rules: readonly StatutoryRule[],
  month: Month,
  scope: Scope,
  requirements: readonly RuleRequirement[] = [],
): Selection {
  const applicable = rules.filter(
    (r) =>
      sameCategory(r, scope) &&
      isInForce(r, month) &&
      (r.kind !== 'publicHoliday' || (r.date !== undefined && sameMonth(monthOf(r.date), month))),
  );

  const used = applicable.filter((r) => r.verified);
  const rateNotVerified: RateNotVerified[] = [];

  for (const r of applicable) {
    if (!r.verified && r.kind !== 'payeBands') {
      rateNotVerified.push({ kind: r.kind, name: r.name, party: r.party ?? null, reason: 'unverified', ruleId: r.id });
    }
  }

  for (const req of requirements) {
    if (!sameCategory(req, scope)) continue;
    const party = req.party ?? null;
    const found = applicable.some((r) => r.kind === req.kind && r.name === req.name && (r.party ?? null) === party);
    if (!found) {
      rateNotVerified.push({ kind: req.kind, name: req.name, party, reason: 'missing', ruleId: null });
    }
  }

  return {
    month,
    rules: used,
    ruleIds: [...new Set(used.map((r) => r.id))].sort(),
    rateNotVerified,
  };
}

function sameMonth(a: Month, b: Month): boolean {
  return a.year === b.year && a.month === b.month;
}

/**
 * Choose the rules in force for a pay month, an employer type and a worker category.
 * Validates the rules, the month and the category first, and returns every error found.
 * With `requirements`, also reports required rules that are missing.
 */
export function selectRules(
  rules: readonly StatutoryRule[],
  month: Month,
  employerType: EmployerType,
  workerType: WorkerType,
  requirements: readonly RuleRequirement[] = [],
): Result<Selection> {
  const validRules = validateRules(rules);
  const validMonth = validateMonth(month);
  const validScope = validateScope({ employerType, workerType });
  const errors = [
    ...(validRules.ok ? [] : validRules.errors),
    ...(validMonth.ok ? [] : validMonth.errors),
    ...(validScope.ok ? [] : validScope.errors),
  ];
  if (errors.length > 0) return fail(errors);
  return ok(selectFromValidated(rules, month, { employerType, workerType }, requirements));
}
