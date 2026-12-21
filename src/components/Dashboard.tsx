'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { copy } from '@/lib/copy';
import { HouseholdName } from './HouseholdName';
import { LoadState } from './LoadState';
import { useApi } from './Providers';
import { UnverifiedRatesNotice } from './UnverifiedRatesNotice';
import { useLoad } from './useLoad';

/** The first page: how many workers, what to do next, and the notice about unchecked rates. It shows no money. */
export function Dashboard() {
  const api = useApi();
  const load = useCallback(() => api.workers.list(), [api]);
  const { result, reload } = useLoad(load);

  return (
    <div>
      <h1>{copy.dashboard.heading}</h1>
      <HouseholdName />
      <UnverifiedRatesNotice />
      <LoadState
        state={result.state}
        message={result.state === 'error' ? result.message : undefined}
        onRetry={reload}
      >
        {result.state === 'ready' ? (
          <section>
            <p>{copy.dashboard.workerCount(result.data.length)}</p>
            {result.data.length === 0 ? <p>{copy.dashboard.emptyPrompt}</p> : null}
            <p>
              <Link className="button" href="/workers/new">
                {copy.dashboard.addWorker}
              </Link>
            </p>
            <p>
              <Link href="/workers">{copy.dashboard.seeWorkers}</Link>
            </p>
          </section>
        ) : null}
      </LoadState>
    </div>
  );
}
