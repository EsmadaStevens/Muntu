// The Pay page's months: newest first, from this month back to the first month any worker started (at most 24
// months). Under each month, every worker who had started by then, with the final pay run of that month if there is one.
import type { PayRunListItem, WorkerWithPay } from './api';

export const MAX_PAY_MONTHS = 24;

export interface PayMonthRow {
  worker: WorkerWithPay;
  /** The final pay run for this worker and month, or null. A draft is not a payslip. */
  run: PayRunListItem | null;
}
export interface PayMonth {
  /** `YYYY-MM-01`. */
  month: string;
  rows: PayMonthRow[];
}

const key = (iso: string) => iso.slice(0, 7);
function previous(month: string): string {
  let y = Number(month.slice(0, 4));
  let m = Number(month.slice(5, 7)) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
}

export function payMonths(workers: readonly WorkerWithPay[], runs: readonly PayRunListItem[], thisMonth: string): PayMonth[] {
  if (workers.length === 0) return [];
  const sorted = [...workers].sort((a, b) => a.name.localeCompare(b.name));
  const earliest = sorted.reduce((min, w) => (key(w.startDate) < min ? key(w.startDate) : min), key(sorted[0]!.startDate));
  const out: PayMonth[] = [];
  let month = `${key(thisMonth)}-01`;
  while (out.length < MAX_PAY_MONTHS && key(month) >= earliest) {
    const rows = sorted
      .filter((w) => key(w.startDate) <= key(month))
      .map((w) => ({ worker: w, run: runs.find((r) => r.workerId === w.id && r.status === 'final' && key(r.month) === key(month)) ?? null }));
    if (rows.length > 0) out.push({ month, rows });
    month = previous(month);
  }
  return out;
}
