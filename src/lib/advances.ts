// Advances: what is still outstanding, and the form's validation. Pure.
import { copy } from './copy';
import { isIsoDate } from './dates';
import { parseKwacha } from './kwacha';
import type { OutstandingAdvance } from './payRun';

export interface StoredAdvance {
  id: string;
  amountNgwee: number;
  /** `YYYY-MM-DD`. */
  dateGiven: string;
  /** The agreed monthly repayment, or empty for the whole advance. */
  repayPerMonthNgwee?: number | null;
  /** When the employer cancelled it. A cancelled advance is never taken from pay. */
  cancelledAt?: string | null;
}

/** What a final pay run recorded for an advance. Only these fields of the stored result are read. */
export interface FinalRunRecord {
  /** `YYYY-MM-01`. */
  month: string;
  result: { advances: { id: string; deducted: number }[] };
}

const monthKey = (date: string) => date.slice(0, 7);

/**
 * Outstanding amounts as they stand when a pay run for `month` is worked out: advances given on or
 * before the end of `month`, minus what final pay runs for **earlier** months deducted. An amount
 * is never below zero, and an advance with nothing outstanding is left out. Input order is kept.
 */
export function outstandingAdvances(
  advances: readonly StoredAdvance[],
  finalRuns: readonly FinalRunRecord[],
  month: string,
): OutstandingAdvance[] {
  return outstanding(advances, finalRuns.filter((r) => monthKey(r.month) < monthKey(month)), (a) => monthKey(a.dateGiven) <= monthKey(month));
}

/** Outstanding amounts today: every advance, minus everything final pay runs deducted. */
export function outstandingNow(advances: readonly StoredAdvance[], finalRuns: readonly FinalRunRecord[]): OutstandingAdvance[] {
  return outstanding(advances, finalRuns, () => true);
}

function outstanding(
  advances: readonly StoredAdvance[],
  runs: readonly FinalRunRecord[],
  include: (a: StoredAdvance) => boolean,
): OutstandingAdvance[] {
  const deducted = new Map<string, number>();
  for (const run of runs) {
    for (const line of run.result.advances) deducted.set(line.id, (deducted.get(line.id) ?? 0) + line.deducted);
  }
  const out: OutstandingAdvance[] = [];
  for (const a of advances) {
    if (!include(a) || (a.cancelledAt ?? null) !== null) continue;
    const left = Math.max(0, a.amountNgwee - (deducted.get(a.id) ?? 0));
    if (left > 0) out.push(a.repayPerMonthNgwee ? { id: a.id, outstandingNgwee: left, repayPerMonthNgwee: a.repayPerMonthNgwee } : { id: a.id, outstandingNgwee: left });
  }
  return out;
}

// ---- The "Log an advance" form ----

export interface AdvanceValues {
  amount: string;
  /** Optional. Empty means the whole advance. */
  repay: string;
  dateGiven: string;
  note: string;
}

export type AdvanceField = 'amount' | 'repay' | 'dateGiven' | 'note';
export const ADVANCE_FIELD_ORDER: readonly AdvanceField[] = ['amount', 'repay', 'dateGiven', 'note'];

export type AdvanceValidation =
  | { ok: true; value: { amountNgwee: number; repayPerMonthNgwee: number | null; dateGiven: string; note: string } }
  | { ok: false; errors: Partial<Record<AdvanceField, string>>; firstInvalid: AdvanceField };

const EARLIEST = '1990-01-01';

/** The agreed monthly repayment: empty is the whole advance (`null`); otherwise more than zero and at most the advance. */
export function validateRepay(text: string, amountNgwee: number | null): { ok: true; value: number | null } | { ok: false; message: string } {
  if (text.trim() === '') return { ok: true, value: null };
  const parsed = parseKwacha(text);
  if (!parsed.ok) return { ok: false, message: copy.kwachaError(parsed.reason, copy.advance.fields.repay) };
  if (parsed.ngwee === 0) return { ok: false, message: copy.advance.errors.repayZero };
  if (amountNgwee !== null && parsed.ngwee > amountNgwee) return { ok: false, message: copy.advance.errors.repayTooMuch };
  return { ok: true, value: parsed.ngwee };
}

export function validateAdvance(values: AdvanceValues, today: string): AdvanceValidation {
  const errors: Partial<Record<AdvanceField, string>> = {};
  let amountNgwee = 0;

  const parsed = parseKwacha(values.amount);
  if (!parsed.ok) errors.amount = copy.kwachaError(parsed.reason, copy.advance.fields.amount);
  else if (parsed.ngwee === 0) errors.amount = copy.advance.errors.amountZero;
  else amountNgwee = parsed.ngwee;

  let repayPerMonthNgwee: number | null = null;
  const repay = validateRepay(values.repay, amountNgwee > 0 ? amountNgwee : null);
  if (!repay.ok) errors.repay = repay.message;
  else repayPerMonthNgwee = repay.value;

  if (!isIsoDate(values.dateGiven)) errors.dateGiven = copy.advance.errors.dateInvalid;
  else if (values.dateGiven < EARLIEST) errors.dateGiven = copy.advance.errors.dateTooEarly;
  else if (values.dateGiven > today) errors.dateGiven = copy.advance.errors.dateInFuture;

  const note = values.note.trim();
  if (Array.from(note).length > 200) errors.note = copy.advance.errors.noteTooLong;

  const firstInvalid = ADVANCE_FIELD_ORDER.find((f) => errors[f] !== undefined);
  if (firstInvalid !== undefined) return { ok: false, errors, firstInvalid };
  return { ok: true, value: { amountNgwee, repayPerMonthNgwee, dateGiven: values.dateGiven, note } };
}
