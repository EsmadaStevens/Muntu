'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import type { ApiResult, PayRunListItem, WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { payMonths, type PayMonth } from '@/lib/payOverview';

/** This month and the two before it are shown; older months sit behind "Show older months". */
export const RECENT_MONTHS = 3;
import { LoadState } from './LoadState';
import { useApi, useClock } from './Providers';
import { StatusBadge } from './StatusBadge';
import { useLoad } from './useLoad';

const P = copy.payPage;

interface Data {
  workers: WorkerWithPay[];
  runs: PayRunListItem[];
}

/** Pay, month by month, newest first: for each worker, the payslip when there is one, or a way to run pay. */
export function PayOverview() {
  const api = useApi();
  const thisMonth = useClock().thisMonth();
  const load = useCallback(async (): Promise<ApiResult<Data>> => {
    const [workers, runs] = await Promise.all([api.workers.list(), api.payRuns.listAll()]);
    if (!workers.ok) return workers;
    if (!runs.ok) return runs;
    return { ok: true, data: { workers: workers.data, runs: runs.data } };
  }, [api]);
  const { result, reload } = useLoad(load);
  return (
    <div>
      <h1>{P.heading}</h1>
      <LoadState state={result.state} message={result.state === 'error' ? result.message : undefined} onRetry={reload}>
        {result.state === 'ready' ? (
          result.data.workers.length === 0 ? (
            <p>
              {copy.payRunPage.noWorkers} <Link href="/workers/new">{copy.dashboard.addWorker}</Link>
            </p>
          ) : (
            <div>
              {(() => {
                const months = payMonths(result.data.workers, result.data.runs, thisMonth);
                const month = (m: PayMonth) => (<section className="card" key={m.month}>
                  <h2>{P.monthHeading(m.month)}</h2>
                  <ul className="pay-list">
                    {m.rows.map((r) => (
                      <li key={r.worker.id}>
                        <span className="pay-name">{r.worker.name}</span>
                        {r.run ? (
                          <>
                            <StatusBadge kind="payslipReady" />
                            {r.run.rateNotVerified ? <StatusBadge kind="rateNotVerified" /> : null}
                            <Link href={`/pay-runs/${r.run.id}`} aria-label={P.openFor(r.worker.name, m.month)}>
                              {P.open}
                            </Link>
                          </>
                        ) : (
                          <>
                            <StatusBadge kind="notRunYet" />
                            <Link className="button small" href={`/pay-runs/new?worker=${r.worker.id}&month=${m.month.slice(0, 7)}`} aria-label={P.runFor(r.worker.name, m.month)}>
                              {P.run}
                            </Link>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>);
                return (
                  <>
                    {months.slice(0, RECENT_MONTHS).map(month)}
                    {months.length > RECENT_MONTHS ? (
                      <details className="older-months">
                        <summary>{P.older}</summary>
                        {months.slice(RECENT_MONTHS).map(month)}
                      </details>
                    ) : null}
                  </>
                );
              })()}
            </div>
          )
        ) : null}
      </LoadState>
    </div>
  );
}
