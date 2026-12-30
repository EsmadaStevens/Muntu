// The view of the live minimum-wage check. It only calls the engine and reads its answer. It
// builds no verdict of its own: a pass or a shortfall can only appear when the engine returned
// one, and the engine returns one only when a verified rule applies.
import { checkMinimumWage, ngwee } from '@muntu/engine';
import type { Money, StatutoryRule } from '@muntu/engine';
import type { TransportAnswer } from './api';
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
  /**
   * SI 49 paragraph 6: does the worker live more than 3 km from work, with no transport from the employer? Only "yes" makes the
   * K200 transport allowance required. "Not sure" (the default) adds a caution. "No" adds nothing.
   */
  transportAnswer?: TransportAnswer;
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
  | {
      kind: 'pass';
      rulesDated: string;
      /** Allowances below the amount the order lists for them. Present only when the answer is yes and there are some. */
      separate?: PayComponent[];
      /** The answer is "not sure" and the transport paid is below the allowance: say when it is due. */
      transportUnsure?: true;
    }
  | {
      kind: 'shortfall';
      rulesDated: string;
      components: ShortComponent[];
      total: { minimum: number; paid: number; shortfall: number };
      transportUnsure?: true;
      /**
       * The answer is yes, basic meets its minimum and only the transport is short, with the total under its minimum. The view shows
       * one line (what is short, and what the pay should total with the transport due) instead of the transport and total lines.
       */
      transportDue?: { allowance: number };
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

  const answer0: TransportAnswer = input.transportAnswer ?? 'unsure';
  const allowance = (input.separateAllowances ?? []).find((a) => a.component === 'transport')?.ngwee;
  // Only "yes" requires the transport allowance: the minimum-wage rule gets a transport minimum for this call. Nothing else changes.
  const rules =
    answer0 === 'yes' && allowance !== undefined
      ? input.rules.map((r) =>
          r.kind === 'minimumWage' && !(r.components ?? []).some((c) => c.name === 'transport')
            ? { ...r, components: [...(r.components ?? []), { name: 'transport', minimum: ngwee(allowance) }] }
            : r,
        )
      : input.rules;
  const result = deps.check({ components: money }, rules, { year: parts.year, month: parts.month }, {
    employerType: 'household',
    workerType: input.workerType,
  });

  // The engine could not answer. Say so; never show a pass.
  if (!result.ok) return { kind: 'notVerified', reason: 'missing', ruleName: FALLBACK_NAME };

  const answer = result.value;
  if (answer.status === 'rateNotVerified') {
    return { kind: 'notVerified', reason: answer.reason, ruleName: answer.ruleName };
  }

  const rule = rules.find((r) => r.id === answer.ruleId);
  // The engine named a rule that is not in the list we gave it. That cannot happen; if it does, say nothing about the pay.
  if (rule === undefined) return { kind: 'notVerified', reason: 'missing', ruleName: FALLBACK_NAME };
  const rulesDated = rule.effectiveFrom;
  const transportPaid = input.components?.transport ?? 0;
  const unsure = answer0 === 'unsure' && allowance !== undefined && transportPaid < allowance;
  if (answer.status === 'pass') return { kind: 'pass', rulesDated, ...(unsure ? { transportUnsure: true as const } : {}) };
  // Yes, and only the transport is short while the total is met: not a shortfall. The K200 should be shown on its own line.
  if (answer0 === 'yes' && answer.total.shortfall === 0 && answer.components.length > 0 && answer.components.every((c) => c.name === 'transport')) {
    return { kind: 'pass', rulesDated, separate: ['transport'] };
  }
  const onlyTransportShort =
    answer0 === 'yes' && allowance !== undefined && answer.total.shortfall > 0 && answer.components.length > 0 && answer.components.every((c) => c.name === 'transport');
  return {
    kind: 'shortfall',
    ...(unsure ? { transportUnsure: true as const } : {}),
    ...(onlyTransportShort ? { transportDue: { allowance: allowance! } } : {}),
    rulesDated,
    components: answer.components.map((c) => ({ name: c.name, minimum: c.minimum, paid: c.paid, shortfall: c.shortfall })),
    total: { minimum: answer.total.minimum, paid: answer.total.paid, shortfall: answer.total.shortfall },
  };
}
