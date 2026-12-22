// The view of the live minimum-wage check. It only calls the engine and reads its answer. It
// builds no verdict of its own: a pass or a shortfall can only appear when the engine returned
// one, and the engine returns one only when a verified rule applies.
import { checkMinimumWage, ngwee } from '@muntu/engine';
import type { Money, StatutoryRule } from '@muntu/engine';
import { parseIsoDate } from './dates';

export type PayComponent = 'basic' | 'transport' | 'housing' | 'meals' | 'other';

export interface CheckInput {
  rules: readonly StatutoryRule[];
  /** Any day of the month the pay applies from, as `YYYY-MM-DD`. */
  month: string;
  workerType: 'regular' | 'shortTerm';
  /**
   * The parsed ngwee for each field the user filled in, or `null` when basic pay is empty or not
   * valid yet. A field the user left empty is simply absent.
   */
  components: Partial<Record<PayComponent, number>> | null;
  /**
   * Allowances the order lists as their own part (for example transport). When the pay passes but one of them is below its
   * own amount, the view says so, as a note and not as a shortfall. Left out, there is no note.
   */
  separateAllowances?: readonly { component: PayComponent; ngwee: number }[];
}

export interface ShortComponent {
  name: string;
  minimum: number;
  paid: number;
  shortfall: number;
}

export type CheckView =
  | { kind: 'empty' }
  | { kind: 'notVerified'; reason: 'unverified' | 'missing'; ruleName: string }
  | { kind: 'pass'; rulesDated: string; /** Allowances below the amount the order lists for them. Present only when there are some. */ separate?: PayComponent[] }
  | {
      kind: 'shortfall';
      rulesDated: string;
      components: ShortComponent[];
      total: { minimum: number; paid: number; shortfall: number };
    };

export interface CheckDeps {
  check: typeof checkMinimumWage;
}

const FALLBACK_NAME = 'Minimum wage';

const isWholeNgwee = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export function describeMinimumWageCheck(input: CheckInput, deps: CheckDeps = { check: checkMinimumWage }): CheckView {
  if (input.components === null) return { kind: 'empty' };

  const parts = parseIsoDate(input.month);
  if (parts === null) return { kind: 'empty' };

  const money: Record<string, Money> = {};
  for (const [name, value] of Object.entries(input.components)) {
    if (value === undefined) continue;
    if (!isWholeNgwee(value)) return { kind: 'empty' };
    money[name] = ngwee(value);
  }

  const result = deps.check({ components: money }, input.rules, { year: parts.year, month: parts.month }, {
    employerType: 'household',
    workerType: input.workerType,
  });

  // The engine could not answer. Say so; never show a pass.
  if (!result.ok) return { kind: 'notVerified', reason: 'missing', ruleName: FALLBACK_NAME };

  const answer = result.value;
  if (answer.status === 'rateNotVerified') {
    return { kind: 'notVerified', reason: answer.reason, ruleName: answer.ruleName };
  }

  const rule = input.rules.find((r) => r.id === answer.ruleId);
  // The engine named a rule that is not in the list we gave it. That cannot happen; if it does, say nothing about the pay.
  if (rule === undefined) return { kind: 'notVerified', reason: 'missing', ruleName: FALLBACK_NAME };
  const rulesDated = rule.effectiveFrom;
  if (answer.status === 'pass') {
    const separate = (input.separateAllowances ?? []).filter((a) => (input.components?.[a.component] ?? 0) < a.ngwee).map((a) => a.component);
    return separate.length > 0 ? { kind: 'pass', rulesDated, separate } : { kind: 'pass', rulesDated };
  }

  return {
    kind: 'shortfall',
    rulesDated,
    components: answer.components.map((c) => ({ name: c.name, minimum: c.minimum, paid: c.paid, shortfall: c.shortfall })),
    total: { minimum: answer.total.minimum, paid: answer.total.paid, shortfall: answer.total.shortfall },
  };
}
