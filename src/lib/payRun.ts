// One pure function for a month's pay, used by the browser preview and by the server when it finalises.
// It has no React, no Node module, no network and no clock: today's date is passed in.
import { calculatePay, ngwee } from '@muntu/engine';
import type { PayInput, PayResult, RuleKind, RuleRequirement, StatutoryRule } from '@muntu/engine';
import { digestOf } from './canonical';
import { copy } from './copy';
import { parseIsoDate } from './dates';

export interface PayRunInputs {
  /** The first day of the month, `YYYY-MM-01`. */
  month: string;
  basicNgwee: number;
  otherPay: { name: string; amountNgwee: number }[];
  /** `hoursWorked` is exact decimal text such as `"8"` or `"6.5"`. Left out, the engine uses a standard day. */
  holidaysWorked: { ruleId: string; hoursWorked?: string }[];
  otherDeductions: { label: string; amountNgwee: number }[];
  paymentReference: string | null;
}

export interface WorkerFacts {
  workerType: 'regular' | 'shortTerm';
  /** `YYYY-MM-DD`. */
  startDate: string;
  /** A guard or watchperson. Their holiday pay uses 240 hours (s.75(4)(b)), which the engine cannot hold yet. Left out means no. */
  isGuard?: boolean;
}

export interface OutstandingAdvance {
  id: string;
  /** What is still owed, in whole ngwee. */
  outstandingNgwee: number;
  /** The agreed monthly repayment. This month takes at most that much (and at most what is outstanding). Empty: the whole advance. */
  repayPerMonthNgwee?: number | null;
}

/** One advance as the engine was given it. `outstanding` is the most this month can take; `fullOutstanding` is what is really owed. */
export interface AdvanceTakenIn {
  id: string;
  outstanding: number;
  fullOutstanding: number;
}

/**
 * The engine takes an advance as far as pay allows, up to the "outstanding" it is given. To hold an advance to its agreed monthly repayment,
 * the app gives the engine the smaller of the repayment and what is owed, then puts the real figures back on the advance's line:
 * outstanding is what was owed, and carried forward is what is still owed after this month. The same function does this for the preview,
 * the server and the frozen check, so they always agree.
 */
export function withAgreedTerms(result: PayResult, takenIn: readonly AdvanceTakenIn[]): PayResult {
  if (takenIn.every((a) => a.outstanding === a.fullOutstanding)) return result;
  const full = new Map(takenIn.map((a) => [a.id, a.fullOutstanding]));
  return {
    ...result,
    advances: result.advances.map((line) => {
      const owed = full.get(line.id);
      if (owed === undefined) return line;
      return { ...line, outstanding: owed as typeof line.outstanding, carriedForward: (owed - line.deducted) as typeof line.carriedForward };
    }),
  };
}

export interface BuiltPayRun {
  /** The engine's answer, as returned. */
  result: PayResult;
  /** Copies of every rule in force for this month and scope, verified or not. */
  rulesUsed: StatutoryRule[];
  /** The engine's `ruleIdsUsed`. */
  ruleIdsUsed: string[];
  /** Exactly the advances the engine was given, with their outstanding amounts. */
  advancesTakenIn: AdvanceTakenIn[];
  /** The SHA-256 of the figures: `{ result, ruleIdsUsed }`. */
  digest: string;
}

/** What the browser sends to the finalise action. No result, rule list or advance list can be sent: the server works those out. */
export interface FinaliseRequest {
  /** The user's short-lived token. */
  accessToken: string;
  workerId: string;
  inputs: PayRunInputs;
  /** The digest of the figures the user looked at. */
  previewDigest: string;
}

export type FinaliseOutcome =
  | { ok: true; payRunId: string; alreadyFinal: boolean }
  | { ok: false; kind: 'changed'; figures: BuiltPayRun; message: string }
  | { ok: false; kind: 'signedOut' | 'refused' | 'invalid' | 'failed'; message: string };

export interface BuildError {
  code: 'month' | 'engine';
  message: string;
}

export type BuildResult = { ok: true; value: BuiltPayRun } | { ok: false; errors: BuildError[] };

/**
 * A rule that is not used, because its figures are not confirmed there. Above withholdWhenGrossAbove, or for a guard with a
 * holiday worked when withholdForGuardWithHolidays is set, every rule of this kind and name is left out, so the engine
 * reports it as missing (rate not verified) and the figures that depend on it are empty. Nothing is guessed, and the engine is not changed.
 */
export interface RateGuard {
  kind: RuleKind;
  ruleName: string;
  /** Whole ngwee. A gross pay of exactly this amount is not withheld. */
  withholdWhenGrossAbove?: number;
  /** Leave the rule out when the worker is a guard and a holiday was worked. */
  withholdForGuardWithHolidays?: boolean;
  /** The first and last month (YYYY-MM-01) the guard applies to. Left out, it applies to every month. */
  effectiveFrom?: string;
  effectiveTo?: string;
}

/**
 * The rules left after the guards have been applied for one month and one gross pay: a guard that matches takes out every rule of its
 * kind and name, so the engine reports it as missing ("rate not verified") and the figures that depend on it are empty. The pay run and
 * the arrears estimate both use this, so they cannot disagree.
 */
export function withholdRules(
  rules: readonly StatutoryRule[],
  guards: readonly RateGuard[],
  facts: { /** `YYYY-MM-01`. */ month: string; gross: number; isGuard?: boolean; holidaysWorked?: number },
): StatutoryRule[] {
  const inWindow = (g: RateGuard) => (g.effectiveFrom === undefined || facts.month >= g.effectiveFrom) && (g.effectiveTo === undefined || facts.month <= g.effectiveTo);
  const withheld = guards.filter(
    (g) =>
      inWindow(g) &&
      ((g.withholdWhenGrossAbove !== undefined && facts.gross > g.withholdWhenGrossAbove) ||
        (g.withholdForGuardWithHolidays === true && facts.isGuard === true && (facts.holidaysWorked ?? 0) > 0)),
  );
  if (withheld.length === 0) return [...rules];
  return rules.filter((r) => !withheld.some((g) => g.kind === r.kind && g.ruleName === r.name));
}

export interface BuildArgs {
  inputs: PayRunInputs;
  worker: WorkerFacts;
  advances: readonly OutstandingAdvance[];
  rules: readonly StatutoryRule[];
  requirements: readonly RuleRequirement[];
  /** Rules to leave out above a gross pay. The browser and the server pass the same list, so their figures match. */
  guards?: readonly RateGuard[];
  /** Today's date, `YYYY-MM-DD`, from the clock. */
  today: string;
}

const monthKey = (date: string) => date.slice(0, 7);

/** The engine's month for a `YYYY-MM-01` date, or `null` when it is not the first day of a real month. */
function engineMonth(month: string): { year: number; month: number } | null {
  const parts = parseIsoDate(month);
  return parts && parts.day === 1 ? { year: parts.year, month: parts.month } : null;
}

/** Rules in force in `month` (`YYYY-MM-01`) that apply to a household and this worker type. */
export function rulesInForce(rules: readonly StatutoryRule[], month: string, workerType: WorkerFacts['workerType']): StatutoryRule[] {
  return rules.filter(
    (r) =>
      r.effectiveFrom <= month &&
      (r.effectiveTo === undefined || r.effectiveTo >= month) &&
      r.appliesTo.employerTypes.includes('household') &&
      r.appliesTo.workerTypes.includes(workerType),
  );
}

/** The engine's input for stored or typed values. The same function serves the preview, the server and the frozen check. */
export function toPayInput(
  inputs: Pick<PayRunInputs, 'basicNgwee' | 'otherPay' | 'holidaysWorked' | 'otherDeductions'>,
  workerType: WorkerFacts['workerType'],
  advancesTakenIn: readonly { id: string; outstanding: number }[],
): PayInput {
  return {
    employerType: 'household',
    workerType,
    basic: ngwee(inputs.basicNgwee),
    otherPay: inputs.otherPay.map((p) => ({ name: p.name, amount: ngwee(p.amountNgwee) })),
    holidaysWorked: inputs.holidaysWorked.map((h) => ({ ruleId: h.ruleId, ...(h.hoursWorked !== undefined ? { hoursWorked: h.hoursWorked } : {}) })),
    otherDeductions: inputs.otherDeductions.map((d) => ({ label: d.label, amount: ngwee(d.amountNgwee) })),
    advances: advancesTakenIn.map((a) => ({ id: a.id, outstanding: ngwee(a.outstanding) })),
  };
}

/**
 * Works out one worker's pay for one month with the engine. It never guesses: a figure the engine
 * cannot give is `null` in the result, and the rule is listed in `rateNotVerified`.
 */
export async function buildPayRun(args: BuildArgs): Promise<BuildResult> {
  const { inputs, worker, advances, requirements, today } = args;
  let rules: readonly StatutoryRule[] = args.rules;

  const month = engineMonth(inputs.month);
  if (!month) return { ok: false, errors: [{ code: 'month', message: copy.payRun.errors.monthInvalid }] };
  if (monthKey(inputs.month) < monthKey(worker.startDate)) {
    return { ok: false, errors: [{ code: 'month', message: copy.payRun.errors.monthBeforeStart }] };
  }
  if (monthKey(inputs.month) > monthKey(today)) {
    return { ok: false, errors: [{ code: 'month', message: copy.payRun.errors.monthInFuture }] };
  }

  const advancesTakenIn: AdvanceTakenIn[] = advances.map((a) => ({
    id: a.id,
    outstanding: a.repayPerMonthNgwee ? Math.min(a.repayPerMonthNgwee, a.outstandingNgwee) : a.outstandingNgwee,
    fullOutstanding: a.outstandingNgwee,
  }));
  let payInput: PayInput;
  try {
    payInput = toPayInput(inputs, worker.workerType, advancesTakenIn);
  } catch {
    return { ok: false, errors: [{ code: 'engine', message: copy.payRun.errors.engineFailed }] };
  }

  let answer = calculatePay(payInput, rules, month, { requirements: [...requirements] });
  if (answer.ok) {
    // Gross pay does not depend on any contribution rule, so the first answer says whether a guard applies.
    const gross = answer.value.gross;
    const kept = withholdRules(rules, args.guards ?? [], {
      month: inputs.month,
      gross,
      isGuard: worker.isGuard === true,
      holidaysWorked: inputs.holidaysWorked.length,
    });
    if (kept.length !== rules.length) {
      rules = kept;
      answer = calculatePay(payInput, rules, month, { requirements: [...requirements] });
    }
  }
  if (!answer.ok) {
    return { ok: false, errors: answer.errors.map((e) => ({ code: 'engine' as const, message: e.message })) };
  }

  const result = withAgreedTerms(answer.value, advancesTakenIn);
  const ruleIdsUsed = [...result.ruleIdsUsed];
  const rulesUsed = rulesInForce(rules, inputs.month, worker.workerType).map((r) => structuredClone(r));
  const digest = await digestOf({ result, ruleIdsUsed });
  return { ok: true, value: { result, rulesUsed, ruleIdsUsed, advancesTakenIn, digest } };
}
