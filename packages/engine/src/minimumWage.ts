import { fail, ok, type Result } from './errors';
import { toMoney } from './money';
import { selectFromValidated } from './select';
import type { Money, Month, MinimumWageResult, PayBreakdown, Scope, StatutoryRule } from './types';
import { validateMonth, validatePayBreakdown, validateScope } from './validate/input';
import { validateRules } from './validate/rules';

const FALLBACK_NAME = 'Minimum wage';

/**
 * Compare a monthly pay breakdown with the minimum wage in force.
 *
 * It compares each component the rule lists (a component missing from the pay counts as 0) and
 * the total. The total minimum is the rule's `fixedAmount` when it has one, and otherwise the sum
 * of its component minimums. The total paid is the sum of every pay component, including ones the
 * rule does not list. It passes only when every component and the total meet the minimum.
 *
 * With no verified `minimumWage` rule in force for this month, employer type and worker category,
 * it returns `rateNotVerified` with the rule's name and no pass or fail: it can never pass. It
 * compares monthly amounts only and does not prorate part months.
 */
export function checkMinimumWage(
  pay: PayBreakdown,
  rules: readonly StatutoryRule[],
  month: Month,
  scope: Scope,
): Result<MinimumWageResult> {
  const checks = [validateRules(rules), validateMonth(month), validateScope(scope), validatePayBreakdown(pay)];
  const problems = checks.flatMap((c) => (c.ok ? [] : c.errors));
  if (problems.length > 0) return fail(problems);

  const selection = selectFromValidated(rules, month, scope);
  const rule = selection.rules.find((r) => r.kind === 'minimumWage');

  if (!rule) {
    const unverified = selection.rateNotVerified.find((r) => r.kind === 'minimumWage');
    if (unverified) {
      return ok({ status: 'rateNotVerified', ruleName: unverified.name, reason: 'unverified', ruleId: unverified.ruleId });
    }
    const named = latestNamed(rules, scope);
    return ok({ status: 'rateNotVerified', ruleName: named, reason: 'missing', ruleId: null });
  }

  const components = rule.components ?? [];
  const paidOf = (name: string): bigint => BigInt(pay.components[name] ?? 0);

  const short: { name: string; minimum: Money; paid: Money; shortfall: Money }[] = [];
  let minimumSum = 0n;
  for (const c of components) {
    minimumSum += BigInt(c.minimum);
    const paid = paidOf(c.name);
    if (paid < BigInt(c.minimum)) {
      const shortfall = toMoney(BigInt(c.minimum) - paid, `components.${c.name}.shortfall`);
      if (!shortfall.ok) return shortfall;
      short.push({ name: c.name, minimum: c.minimum, paid: Number(paid) as Money, shortfall: shortfall.value });
    }
  }

  const totalMinimum = rule.fixedAmount !== undefined ? BigInt(rule.fixedAmount) : minimumSum;
  let totalPaid = 0n;
  for (const amount of Object.values(pay.components)) totalPaid += BigInt(amount);

  if (short.length === 0 && totalPaid >= totalMinimum) return ok({ status: 'pass', ruleId: rule.id });

  const min = toMoney(totalMinimum, 'total.minimum');
  const paid = toMoney(totalPaid, 'total.paid');
  const gap = toMoney(totalPaid < totalMinimum ? totalMinimum - totalPaid : 0n, 'total.shortfall');
  if (!min.ok) return min;
  if (!paid.ok) return paid;
  if (!gap.ok) return gap;
  return ok({
    status: 'shortfall',
    ruleId: rule.id,
    components: short,
    total: { minimum: min.value, paid: paid.value, shortfall: gap.value },
  });
}

/** The name to report when no minimum-wage rule is in force: the latest one for this category, else a fallback. */
function latestNamed(rules: readonly StatutoryRule[], scope: Scope): string {
  const candidates = rules
    .filter(
      (r) =>
        r.kind === 'minimumWage' &&
        r.appliesTo.employerTypes.includes(scope.employerType) &&
        r.appliesTo.workerTypes.includes(scope.workerType),
    )
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : a.effectiveFrom > b.effectiveFrom ? -1 : 0));
  return candidates[0]?.name ?? FALLBACK_NAME;
}
