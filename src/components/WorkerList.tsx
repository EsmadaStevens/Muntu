'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import type { WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { monthlyTotal, payInForce } from '@/lib/pay';
import { LoadState } from './LoadState';
import { StatusBadge } from './StatusBadge';
import { useApi, useClock } from './Providers';
import { useLoad } from './useLoad';

/** The pay in force this month: the amount as the largest text, and when it applies from. */
function PayFigure({ w, month }: { w: WorkerWithPay; month: string }) {
  const found = payInForce(w.payChanges, month);
  if (found.kind === 'startsLater') return <p className="worker-pay-note">{copy.workerList.payStartsLater(found.startsOn)}</p>;
  const total = found.kind === 'inForce' ? monthlyTotal(found.change) : null;
  if (found.kind === 'none' || total === null) return <p className="worker-pay-note">{copy.workerList.noPay}</p>;
  return (
    <div className="worker-pay-block">
      <p className="worker-pay">{copy.workerList.payAmount(total)}</p>
      <p className="worker-pay-note muted">{copy.workerList.payFrom(found.change.effectiveMonth)}</p>
    </div>
  );
}
/** Up to two capital letters from the name, for the round picture. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((x) => x !== '');
  const letters = (words.length > 1 ? [words[0]!, words[words.length - 1]!] : words).map((x) => Array.from(x)[0]!.toUpperCase());
  return letters.join('');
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
              <div className="worker-grid">
              {[...result.data].sort(byName).map((w) => (
                <article className="card" key={w.id}>
                  <div className="worker-head">
                    <span className="avatar" aria-hidden="true">
                      {initials(w.name)}
                    </span>
                    <div className="worker-title">
                      <h3>{w.name}</h3>
                      <p className="worker-meta muted">
                        <span>{w.role}</span> · <span>{copy.workerList.workerType[w.workerType]}</span> · <span>{copy.workerList.startedOn(w.startDate)}</span>
                      </p>
                    </div>
                    <StatusBadge kind={w.napsaRegistered === true ? 'registered' : 'actionNeeded'} />
                  </div>
                  <PayFigure w={w} month={month} />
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
              </div>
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
