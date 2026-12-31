'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import type { AdvanceRow, ApiResult, PayRunListItem, WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { formatKwacha } from '@/lib/kwacha';
import { buildTodo, monthlyPayTotal, type TodoItem } from '@/lib/todo';
import { HouseholdName } from './HouseholdName';
import { LoadState } from './LoadState';
import { useApi, useClock } from './Providers';
import { StatusBadge } from './StatusBadge';
import { useLoad } from './useLoad';

const D = copy.dashboard;

interface DashboardData {
  workers: WorkerWithPay[];
  advances: AdvanceRow[];
  runs: PayRunListItem[];
}

function todoText(t: TodoItem): string {
  if (t.kind === 'napsa') return D.todoNapsa(t.workerName);
  if (t.kind === 'advance') return D.todoAdvance(t.workerName, t.amountNgwee!, t.date!);
  return D.todoPayRun(t.workerName, t.month!);
}

/**
 * The first page: three tiles (workers, the monthly pay total, actions needed) and a "To do" list from the household's
 * own records. No figure here depends on a rate, so there is no "rate not verified" notice.
 */
export function Dashboard() {
  const api = useApi();
  const thisMonth = useClock().thisMonth();
  const load = useCallback(async (): Promise<ApiResult<DashboardData>> => {
    const [workers, advances, runs] = await Promise.all([api.workers.list(), api.advances.listAll(), api.payRuns.listAll()]);
    if (!workers.ok) return workers;
    if (!advances.ok) return advances;
    if (!runs.ok) return runs;
    return { ok: true, data: { workers: workers.data, advances: advances.data, runs: runs.data } };
  }, [api]);
  const { result, reload } = useLoad(load);
  return (
    <div>
      <h1>{D.heading}</h1>
      <HouseholdName />
      <LoadState state={result.state} message={result.state === 'error' ? result.message : undefined} onRetry={reload}>
        {result.state === 'ready' ? <Ready data={result.data} thisMonth={thisMonth} /> : null}
      </LoadState>
    </div>
  );
}

function Ready({ data, thisMonth }: { data: DashboardData; thisMonth: string }) {
  const todo = buildTodo(data.workers, data.advances, data.runs, thisMonth);
  const total = monthlyPayTotal(data.workers, thisMonth);
  return (
    <div>
      <section className="tiles" aria-label={D.heading}>
        <div className="tile card">
          <p className="tile-label">{D.tiles.workers}</p>
          <p className="tile-value">{data.workers.length}</p>
          <p className="muted">{D.workerCount(data.workers.length)}</p>
        </div>
        <div className="tile card">
          <p className="tile-label">{D.tiles.payTotal}</p>
          <p className="tile-value">{total === null ? D.payTotalUnknown : formatKwacha(total)}</p>
          <p className="muted">{D.payTotalNote}</p>
        </div>
        <div className="tile card">
          <p className="tile-label">{D.tiles.actions}</p>
          <p className="tile-value">{todo.length}</p>
          {todo.length > 0 ? <StatusBadge kind="actionNeeded" /> : null}
        </div>
      </section>
      {data.workers.length === 0 ? <p>{D.emptyPrompt}</p> : null}
      <section className="card">
        <h2>{D.todoHeading}</h2>
        {todo.length === 0 ? (
          <p>{D.todoNone}</p>
        ) : (
          <ul className="todo-list">
            {todo.map((t) => (
              <li key={`${t.kind}|${t.workerId}|${t.date ?? ''}|${t.month ?? ''}`}>
                <StatusBadge kind="actionNeeded" /> <Link href={t.href}>{todoText(t)}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="row">
        <Link className="button" href="/workers/new">
          {D.addWorker}
        </Link>
        <Link className="button secondary" href="/workers">
          {D.seeWorkers}
        </Link>
      </p>
    </div>
  );
}
