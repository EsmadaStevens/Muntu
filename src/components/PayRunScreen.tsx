'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import type { ApiResult, FinalRunSummary, PayRunRow, WorkerWithPay } from '@/lib/api';
import type { StoredAdvance } from '@/lib/advances';
import { copy } from '@/lib/copy';
import { MONTH_NAMES } from '@/lib/dates';
import { clampMonth, monthChoices, monthStart, yearChoices } from '@/lib/payRunMonths';
import { Field } from './Field';
import { LoadState } from './LoadState';
import { PayRunForm } from './PayRunForm';
import { useApi, useClock } from './Providers';
import { useLoad } from './useLoad';

interface RunData {
  run: PayRunRow | null;
  advances: StoredAdvance[];
  finalRuns: FinalRunSummary[];
}

export interface PayRunScreenProps {
  /** From the address, or null. */
  workerId: string | null;
  /** `YYYY-MM` or `YYYY-MM-01` from the address, or null. */
  month: string | null;
}

/** Pick a worker and a month, then fill in the pay run. A month with a final pay run opens its payslip instead. */
export function PayRunScreen({ workerId: initialWorker, month: initialMonth }: PayRunScreenProps) {
  const api = useApi();
  const router = useRouter();
  const thisMonth = useClock().thisMonth();
  const workersLoad = useCallback(() => api.workers.list(), [api]);
  const workers = useLoad(workersLoad);

  const [workerId, setWorkerId] = useState<string | null>(initialWorker);
  // Opened from a worker: show that worker, not the list, until "Change" is chosen.
  const [choosing, setChoosing] = useState(initialWorker === null);
  const [wanted, setWanted] = useState<string | null>(initialMonth === null ? null : initialMonth.length === 7 ? `${initialMonth}-01` : initialMonth);

  const list = workers.result.state === 'ready' ? workers.result.data : [];
  const worker = list.find((w) => w.id === workerId) ?? null;
  const month = worker ? clampMonth(worker.startDate, thisMonth, wanted) : null;

  const load = useCallback(async (): Promise<ApiResult<RunData | null>> => {
    if (workerId === null || month === null) return { ok: true, data: null };
    const [run, advances, finals] = await Promise.all([
      api.payRuns.get(workerId, month),
      api.advances.list(workerId),
      api.payRuns.listFinalForWorker(workerId),
    ]);
    if (!run.ok) return run;
    if (!advances.ok) return advances;
    if (!finals.ok) return finals;
    return { ok: true, data: { run: run.data, advances: advances.data, finalRuns: finals.data } };
  }, [api, workerId, month]);
  const data = useLoad(load);

  return (
    <LoadState state={workers.result.state} message={workers.result.state === 'error' ? workers.result.message : undefined} onRetry={workers.reload}>
      <div>
        <h1>{copy.payRunPage.heading}</h1>
        {list.length === 0 ? (
          <p>
            {copy.payRunPage.noWorkers}{' '}
            <Link href="/workers/new">{copy.dashboard.addWorker}</Link>
          </p>
        ) : (
          <div>
            {!choosing && worker ? (
              <p className="fixed-worker">
                <span className="fixed-worker-label">{copy.payRunPage.worker}</span>
                <strong>{worker.name}</strong> <span className="muted">{worker.role}</span>{' '}
                <button type="button" className="link" aria-label={copy.payRunPage.changeFor(worker.name)} onClick={() => setChoosing(true)}>
                  {copy.payRunPage.change}
                </button>
              </p>
            ) : (
            <Field id="worker" label={copy.payRunPage.worker}>
              {(aria) => (
                <select
                  {...aria}
                  value={workerId ?? ''}
                  onChange={(e) => {
                    setWorkerId(e.target.value === '' ? null : e.target.value);
                    setWanted(null);
                  }}
                >
                  <option value="">{copy.payRunPage.chooseWorker}</option>
                  {list.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            )}
            {worker && month ? <MonthPicker worker={worker} thisMonth={thisMonth} month={month} onChange={setWanted} /> : null}
            {worker && month ? (
              <LoadState state={data.result.state} message={data.result.state === 'error' ? data.result.message : undefined} onRetry={data.reload}>
                {data.result.state === 'ready' && data.result.data ? (
                  data.result.data.run?.status === 'final' ? (
                    <section>
                      <p role="status">{copy.payRunPage.alreadyFinal}</p>
                      <p>
                        <Link className="button" href={`/pay-runs/${data.result.data.run.id}`}>
                          {copy.payRunPage.openPayslip}
                        </Link>
                      </p>
                    </section>
                  ) : (
                    <PayRunForm
                      key={`${worker.id}|${month}`}
                      worker={worker}
                      month={month}
                      advances={data.result.data.advances}
                      finalRuns={data.result.data.finalRuns}
                      draft={data.result.data.run}
                      onFinalised={(id) => router.push(`/pay-runs/${id}`)}
                    />
                  )
                ) : null}
              </LoadState>
            ) : null}
          </div>
        )}
      </div>
    </LoadState>
  );
}

function MonthPicker({ worker, thisMonth, month, onChange }: { worker: WorkerWithPay; thisMonth: string; month: string; onChange: (month: string) => void }) {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const years = useMemo(() => yearChoices(worker.startDate, thisMonth), [worker.startDate, thisMonth]);
  const months = useMemo(() => monthChoices(worker.startDate, thisMonth, year), [worker.startDate, thisMonth, year]);
  return (
    <fieldset>
      <legend className="visually-hidden">{copy.payRunPage.month}</legend>
      <div className="row">
        <div className="field">
          <label htmlFor="monthMonth">{copy.payRunPage.monthMonth}</label>
          <select id="monthMonth" value={String(monthNumber)} onChange={(e) => onChange(monthStart(year, Number(e.target.value)))}>
            {months.map((m) => (
              <option key={m} value={String(m)}>
                {MONTH_NAMES[m - 1]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="monthYear">{copy.payRunPage.monthYear}</label>
          <select
            id="monthYear"
            value={String(year)}
            onChange={(e) => onChange(clampMonth(worker.startDate, thisMonth, monthStart(Number(e.target.value), monthNumber)))}
          >
            {years.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>
    </fieldset>
  );
}