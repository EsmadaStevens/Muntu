// The dashboard's "To do" list and its tiles, from the household's own records. Pure.
import type { AdvanceRow, PayRunListItem, WorkerWithPay } from './api';
import { lastMonth } from './arrearsInput';
import { monthlyTotal, payInForce } from './pay';

export type TodoKind = 'napsa' | 'advance' | 'payRun';
export interface TodoItem {
  kind: TodoKind;
  workerId: string;
  workerName: string;
  href: string;
  /** For an advance: its amount and date. For a pay run: the month, `YYYY-MM-01`. */
  amountNgwee?: number;
  date?: string;
  month?: string;
}

const monthKey = (iso: string) => iso.slice(0, 7);

/**
 * In this order: workers whose NAPSA answer is "no" or "not sure"; advances not yet confirmed (and not cancelled); and
 * workers who had started by last month but have no final pay run for it. Each item links to where it is done.
 */
export function buildTodo(workers: readonly WorkerWithPay[], advances: readonly AdvanceRow[], runs: readonly PayRunListItem[], thisMonth: string): TodoItem[] {
  const byName = [...workers].sort((a, b) => a.name.localeCompare(b.name));
  const name = new Map(workers.map((w) => [w.id, w.name]));
  const items: TodoItem[] = [];
  for (const w of byName) {
    if (w.napsaRegistered !== true) items.push({ kind: 'napsa', workerId: w.id, workerName: w.name, href: '/law/register#napsa' });
  }
  for (const a of [...advances].sort((x, y) => (x.dateGiven < y.dateGiven ? -1 : 1))) {
    if (a.acknowledgedOn !== null || a.cancelledAt !== null) continue;
    const n = name.get(a.workerId);
    if (n === undefined) continue;
    items.push({ kind: 'advance', workerId: a.workerId, workerName: n, href: `/workers/${a.workerId}/advances`, amountNgwee: a.amountNgwee, date: a.dateGiven });
  }
  const last = lastMonth(thisMonth);
  for (const w of byName) {
    if (monthKey(w.startDate) > monthKey(last)) continue;
    const done = runs.some((r) => r.workerId === w.id && r.status === 'final' && monthKey(r.month) === monthKey(last));
    if (!done) items.push({ kind: 'payRun', workerId: w.id, workerName: w.name, href: `/pay-runs/new?worker=${w.id}&month=${monthKey(last)}`, month: last });
  }
  return items;
}

/** The pay in force this month for every worker, added up; `null` when one of them cannot be added up exactly. */
export function monthlyPayTotal(workers: readonly WorkerWithPay[], thisMonth: string): number | null {
  let total = 0;
  for (const w of workers) {
    const found = payInForce(w.payChanges, thisMonth);
    if (found.kind !== 'inForce') continue;
    const t = monthlyTotal(found.change);
    if (t === null) return null;
    total += t;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}
