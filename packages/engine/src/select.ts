import { isInForce, monthOf } from './dates';
import { engineError, fail, ok, type EngineError, type Result } from './errors';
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
 * Frozen recalculation (R11): use exactly the rules whose ids were recorded with a saved result,
 * and no others, from a list that has already been validated. Rules added to the list since are
 * never used, however new they are.
 *
 * Every recorded id must exist in the list (`recordedRuleMissing`) and must still apply to the
 * employer type and worker category and be in force for the month (`recordedRuleNotInForce`).
 * A recorded holiday rule must also have its date in the month. It never falls back to a
 * different rule: it returns an error instead.
 *
 * Recorded rules that are not verified are reported as `unverified` and not used. A requirement
 * with no recorded rule is reported `missing`. Frozen mode reproduces the figures of the original
 * calculation. For results that had `rateNotVerified`, the reasons may differ, so it is meant for
 * complete results (DD6).
 */
export function selectRecorded(
  rules: readonly StatutoryRule[],
  month: Month,
  scope: Scope,
  requirements: readonly RuleRequirement[],
  recordedRuleIds: readonly string[],
): Result<{ selection: Selection; recorded: StatutoryRule[] }> {
  const errors: EngineError[] = [];
  const recorded: StatutoryRule[] = [];
  const seen = new Set<string>();
  recordedRuleIds.forEach((id, index) => {
    if (seen.has(id)) return;
    seen.add(id);
    const path = `options.recordedRuleIds[${index}]`;
    const rule = rules.find((r) => r.id === id);
    if (!rule) {
      errors.push(engineError('recordedRuleMissing', path, `The rule "${id}" that was used for this payslip is not in the rules list any more.`));
      return;
    }
    const holidayOutsideMonth = rule.kind === 'publicHoliday' && !(rule.date !== undefined && sameMonth(monthOf(rule.date), month));
    if (!sameCategory(rule, scope) || !isInForce(rule, month) || holidayOutsideMonth) {
      errors.push(
        engineError('recordedRuleNotInForce', path, `The rule "${id}" (${rule.name}) is not in force for ${month.year}-${String(month.month).padStart(2, '0')} for this employer type and worker category.`),
      );
      return;
    }
    recorded.push(rule);
  });
  if (errors.length > 0) return fail(errors);

  const used = recorded.filter((r) => r.verified);
  const rateNotVerified: RateNotVerified[] = [];
  for (const r of recorded) {
    if (!r.verified && r.kind !== 'payeBands') {
      rateNotVerified.push({ kind: r.kind, name: r.name, party: r.party ?? null, reason: 'unverified', ruleId: r.id });
    }
  }
  for (const req of requirements) {
    if (!sameCategory(req, scope)) continue;
    const party = req.party ?? null;
    if (!recorded.some((r) => r.kind === req.kind && r.name === req.name && (r.party ?? null) === party)) {
      rateNotVerified.push({ kind: req.kind, name: req.name, party, reason: 'missing', ruleId: null });
    }
  }
  return ok({
    selection: { month, rules: used, ruleIds: [...new Set(used.map((r) => r.id))].sort(), rateNotVerified },
    recorded,
  });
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
