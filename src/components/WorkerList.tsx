'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import type { StoredPay, WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { payInForce } from '@/lib/pay';
import { LoadState } from './LoadState';
import { StatusBadge } from './StatusBadge';
import { useApi, useClock } from './Providers';
import { useLoad } from './useLoad';

/** Basic pay plus allowances, in whole ngwee, or `null` when the total is too large to add up exactly. */
function totalPay(p: StoredPay): number | null {
  const total = p.basicNgwee + p.transportNgwee + p.housingNgwee + p.mealsNgwee + p.otherAllowanceNgwee;
  return Number.isSafeInteger(total) ? total : null;
}

function payLine(w: WorkerWithPay, month: string): string {
  const found = payInForce(w.payChanges, month);
  if (found.kind === 'startsLater') return copy.workerList.payStartsLater(found.startsOn);
  if (found.kind === 'none') return copy.workerList.noPay;
  const total = totalPay(found.change);
  return total === null ? copy.workerList.noPay : copy.workerList.payInForce(total, found.change.effectiveMonth);
}

/** The NAPSA line: what the employer told us, or, for "no" and "not sure", a caution with the duty and the way to register. */
function NapsaStatus({ worker }: { worker: WorkerWithPay }) {
  const N = copy.workerList.napsa;
  if (worker.napsaRegistered === true) return <p className="status-line">{N.yes}</p>;
  return (
    <div className="caution-box" role="note">
      <p>
        <strong>{N.notYet}</strong> {N.deadline(worker.name)}{' '}
        <Link href="/law/register#napsa" aria-label={copy.law.register.workerCardLinkFor(worker.name)}>
          {N.howTo}
        </Link>
      </p>
    </div>
  );
}

const byName = (a: WorkerWithPay, b: WorkerWithPay) => {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

/** Each worker as a card, so the list fits 320 px wide. The NAPSA line is what the employer says. */
export function WorkerList() {
  const api = useApi();
  const month = useClock().thisMonth();
  const load = useCallback(() => api.workers.list(), [api]);
  const { result, reload } = useLoad(load);

  return (
    <div>
      <h1>{copy.workerList.heading}</h1>
      <LoadState
        state={result.state}
        message={result.state === 'error' ? result.message : undefined}
        onRetry={reload}
      >
        {result.state === 'ready' ? (
          result.data.length === 0 ? (
            <section>
              <p>{copy.workerList.emptyPrompt}</p>
              <p>
                <Link className="button" href="/workers/new">
                  {copy.dashboard.addWorker}
                </Link>
              </p>
            </section>
          ) : (
            <section>
              {[...result.data].sort(byName).map((w) => (
                <article className="card" key={w.id}>
                  <div className="worker-head">
                    <StatusBadge kind={w.napsaRegistered === true ? 'registered' : 'actionNeeded'} />
                    <h3>{w.name}</h3>
                    <p className="worker-meta muted">
                      <span>{w.role}</span> · <span>{copy.workerList.workerType[w.workerType]}</span> · <span>{copy.workerList.startedOn(w.startDate)}</span>
                    </p>
                  </div>
                  <p className="worker-pay">{payLine(w, month)}</p>
                  <NapsaStatus worker={w} />
                  {w.workerType === 'shortTerm' ? <p>{copy.workerList.shortTermNote}</p> : null}
                  {w.isGuard ? <p>{copy.workerList.guard}</p> : null}
                  <div className="worker-actions">
                    <Link className="button" href={`/pay-runs/new?worker=${w.id}`} aria-label={copy.workerList.runPayLinkFor(w.name)}>
                      {copy.workerList.runPayLink}
                    </Link>
                    <Link className="button secondary small" href={`/workers/${w.id}/advances`} aria-label={copy.workerList.advancesLinkFor(w.name)}>
                      {copy.workerList.advancesLink}
                    </Link>
                    <Link className="button secondary small" href={`/workers/${w.id}/arrears`} aria-label={copy.arrears.linkFor(w.name)}>
                      {copy.arrears.linkText}
                    </Link>
                    <Link className="button secondary small" href={`/workers/${w.id}/edit`} aria-label={copy.workerList.editLinkFor(w.name)}>
                      {copy.workerList.editLink}
                    </Link>
                  </div>
                </article>
              ))}
              <p>
                <Link className="button" href="/workers/new">
                  {copy.dashboard.addWorker}
                </Link>
              </p>
            </section>
          )
        ) : null}
      </LoadState>
    </div>
  );
}
