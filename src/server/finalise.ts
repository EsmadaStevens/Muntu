// The testable heart of "Finalise". It takes everything it touches as arguments, so a test gives it a fake data
// source. The browser sends only inputs, a token and a digest; the worker, the household name, the advances and
// the earlier pay runs are read here from the database, as the signed-in user.
import type { RuleRequirement, StatutoryRule } from '@muntu/engine';
import { outstandingAdvances, type FinalRunRecord, type StoredAdvance } from '@/lib/advances';
import { copy } from '@/lib/copy';
import { isIsoDate } from '@/lib/dates';
import { buildPayRun, type FinaliseOutcome, type FinaliseRequest, type PayRunInputs, type RateGuard } from '@/lib/payRun';

export type SourceResult<T> = { ok: true; data: T } | { ok: false; kind: 'signedOut' | 'failed' };

export interface FinaliseWorker {
  id: string;
  name: string;
  role: string;
  workerType: 'regular' | 'shortTerm';
  /** `YYYY-MM-DD`. */
  startDate: string;
  isGuard: boolean;
}

/** What may be read as the signed-in user. Row level security decides what comes back. */
export interface UserSource {
  /** `null` when the user cannot see this worker, for any reason. */
  worker(id: string): Promise<SourceResult<FinaliseWorker | null>>;
  displayName(): Promise<SourceResult<string | null>>;
  advances(workerId: string): Promise<SourceResult<StoredAdvance[]>>;
  finalRuns(workerId: string): Promise<SourceResult<(FinalRunRecord & { id: string })[]>>;
}

/** The arguments of the database function `finalise_pay_run`. */
export interface FinaliseWrite {
  p_worker_id: string;
  p_month: string;
  p_basic_ngwee: number;
  p_other_pay: unknown;
  p_holidays_worked: unknown;
  p_other_deductions: unknown;
  p_payment_reference: string | null;
  p_advances_taken_in: unknown;
  p_result: unknown;
  p_rules_used: unknown;
  p_rule_ids_used: string[];
  p_employer_name: string | null;
  p_worker_name: string;
  p_worker_role: string;
}

export interface FinaliseDeps {
  /** Today's date in Lusaka, `YYYY-MM-DD`. */
  today(): string;
  rules: readonly StatutoryRule[];
  requirements: readonly RuleRequirement[];
  guards: readonly RateGuard[];
  userSource(accessToken: string): UserSource;
  /** Makes the final row with server-only access. */
  writeFinal(write: FinaliseWrite): Promise<{ ok: true; id: string } | { ok: false; code: 'already_final' | 'failed' }>;
  /** Logs the kind of failure only: never the token, a name or an amount. */
  log(kind: string): void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT = /^[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*$/;
const DIGEST = /^[0-9a-f]{64}$/;
const HOURS = /^\d{1,2}(\.\d{1,2})?$/;
const MAX_ITEMS = 40;
const charLength = (s: string) => Array.from(s).length;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const wholeNgwee = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown, min: number, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  const n = charLength(t);
  return n >= min && n <= max ? t : null;
};

function parseInputs(raw: unknown): PayRunInputs | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.month !== 'string' || !isIsoDate(raw.month) || !raw.month.endsWith('-01')) return null;
  if (!wholeNgwee(raw.basicNgwee)) return null;
  const { otherPay, holidaysWorked, otherDeductions } = raw;
  if (!Array.isArray(otherPay) || !Array.isArray(holidaysWorked) || !Array.isArray(otherDeductions)) return null;
  if (otherPay.length > MAX_ITEMS || holidaysWorked.length > MAX_ITEMS || otherDeductions.length > MAX_ITEMS) return null;

  const pay: PayRunInputs['otherPay'] = [];
  for (const p of otherPay) {
    if (!isRecord(p)) return null;
    const name = text(p.name, 1, 40);
    if (name === null || !wholeNgwee(p.amountNgwee)) return null;
    pay.push({ name, amountNgwee: p.amountNgwee });
  }
  const holidays: PayRunInputs['holidaysWorked'] = [];
  for (const h of holidaysWorked) {
    if (!isRecord(h)) return null;
    const ruleId = text(h.ruleId, 1, 100);
    if (ruleId === null) return null;
    if (h.hoursWorked === undefined) holidays.push({ ruleId });
    else {
      if (typeof h.hoursWorked !== 'string' || !HOURS.test(h.hoursWorked) || Number(h.hoursWorked) < 0.25 || Number(h.hoursWorked) > 24) return null;
      holidays.push({ ruleId, hoursWorked: h.hoursWorked });
    }
  }
  const deductions: PayRunInputs['otherDeductions'] = [];
  for (const d of otherDeductions) {
    if (!isRecord(d)) return null;
    const label = text(d.label, 1, 40);
    if (label === null || !wholeNgwee(d.amountNgwee)) return null;
    deductions.push({ label, amountNgwee: d.amountNgwee });
  }
  let reference: string | null = null;
  if (raw.paymentReference !== null && raw.paymentReference !== undefined) {
    reference = text(raw.paymentReference, 1, 40);
    if (reference === null) return null;
  }
  return { month: raw.month, basicNgwee: raw.basicNgwee, otherPay: pay, holidaysWorked: holidays, otherDeductions: deductions, paymentReference: reference };
}

/** Keeps only the allowed fields, checked. Anything else in the request is dropped. `null` when something is wrong. */
export function parseFinaliseRequest(raw: unknown): FinaliseRequest | null {
  if (!isRecord(raw)) return null;
  const { accessToken, workerId, previewDigest } = raw;
  if (typeof accessToken !== 'string' || accessToken.length > 8192 || !JWT.test(accessToken)) return null;
  if (typeof workerId !== 'string' || !UUID.test(workerId)) return null;
  if (typeof previewDigest !== 'string' || !DIGEST.test(previewDigest)) return null;
  const inputs = parseInputs(raw.inputs);
  if (inputs === null) return null;
  return { accessToken, workerId, inputs, previewDigest };
}

const fail = (kind: 'signedOut' | 'refused' | 'invalid' | 'failed', message: string): FinaliseOutcome => ({ ok: false, kind, message });

export async function finalisePayRunCore(raw: unknown, deps: FinaliseDeps): Promise<FinaliseOutcome> {
  try {
    const request = parseFinaliseRequest(raw);
    if (request === null) {
      deps.log('invalid');
      return fail('invalid', copy.finalise.invalid);
    }
    const { workerId, inputs } = request;
    const source = deps.userSource(request.accessToken);

    // As the user: the worker must be visible to them.
    const worker = await source.worker(workerId);
    if (!worker.ok) {
      deps.log(worker.kind);
      return worker.kind === 'signedOut' ? fail('signedOut', copy.errors.signedOut) : fail('failed', copy.errors.failed);
    }
    if (worker.data === null) {
      deps.log('refused');
      return fail('refused', copy.finalise.refused);
    }
    const w = worker.data;

    const [name, advances, runs] = await Promise.all([source.displayName(), source.advances(workerId), source.finalRuns(workerId)]);
    for (const part of [name, advances, runs]) {
      if (!part.ok) {
        deps.log(part.kind);
        return part.kind === 'signedOut' ? fail('signedOut', copy.errors.signedOut) : fail('failed', copy.errors.failed);
      }
    }
    if (!name.ok || !advances.ok || !runs.ok) return fail('failed', copy.errors.failed);

    // A final pay run for this worker and month already exists: show it, calculate nothing.
    const existing = runs.data.find((r) => r.month.slice(0, 7) === inputs.month.slice(0, 7));
    if (existing) return { ok: true, payRunId: existing.id, alreadyFinal: true };

    const built = await buildPayRun({
      inputs,
      worker: { workerType: w.workerType, startDate: w.startDate, isGuard: w.isGuard },
      advances: outstandingAdvances(advances.data, runs.data, inputs.month),
      rules: deps.rules,
      requirements: deps.requirements,
      guards: deps.guards,
      today: deps.today(),
    });
    if (!built.ok) {
      deps.log('invalid');
      return fail('invalid', built.errors.map((e) => e.message).join(' '));
    }
    const figures = built.value;
    if (figures.digest !== request.previewDigest) {
      deps.log('changed');
      return { ok: false, kind: 'changed', figures, message: copy.finalise.changed };
    }

    const written = await deps.writeFinal({
      p_worker_id: w.id,
      p_month: inputs.month,
      p_basic_ngwee: inputs.basicNgwee,
      p_other_pay: inputs.otherPay,
      p_holidays_worked: inputs.holidaysWorked,
      p_other_deductions: inputs.otherDeductions,
      p_payment_reference: inputs.paymentReference,
      p_advances_taken_in: figures.advancesTakenIn,
      p_result: figures.result,
      p_rules_used: figures.rulesUsed,
      p_rule_ids_used: figures.ruleIdsUsed,
      p_employer_name: name.data,
      p_worker_name: w.name,
      p_worker_role: w.role,
    });
    if (written.ok) return { ok: true, payRunId: written.id, alreadyFinal: false };
    if (written.code === 'already_final') {
      // Two finalises at once: the other one won. Show its payslip.
      const again = await source.finalRuns(workerId);
      const won = again.ok ? again.data.find((r) => r.month.slice(0, 7) === inputs.month.slice(0, 7)) : undefined;
      if (won) return { ok: true, payRunId: won.id, alreadyFinal: true };
    }
    deps.log('write-failed');
    return fail('failed', copy.errors.failed);
  } catch {
    deps.log('error');
    return fail('failed', copy.errors.failed);
  }
}