'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import type { AdvanceRow, ApiResult, WorkerWithPay } from '@/lib/api';
import { outstandingNow } from '@/lib/advances';
import { copy } from '@/lib/copy';
import { AdvanceList } from './AdvanceList';
import { LawLink } from './LawLink';
import { LoadState } from './LoadState';
import { useApi } from './Providers';
import { useLoad } from './useLoad';

interface Loaded {
  worker: WorkerWithPay;
  advances: AdvanceRow[];
  outstanding: Record<string, number>;
  deducted: Record<string, number>;
}

/** Reads one worker and the records that belong to them, with the signed-in user's own token. Row level security decides who can see them. */
export async function loadWorkerAdvances(api: ReturnType<typeof useApi>, workerId: string): Promise<ApiResult<Loaded>> {
  const [workers, advances, runs] = await Promise.all([api.workers.list(), api.advances.list(workerId), api.payRuns.listFinalForWorker(workerId)]);
  if (!workers.ok) return workers;
  if (!advances.ok) return advances;
  if (!runs.ok) return runs;
  const worker = workers.data.find((w) => w.id === workerId);
  if (!worker) return { ok: false, kind: 'refused', message: copy.advances.workerNotFound };
  const outstanding: Record<string, number> = {};
  for (const o of outstandingNow(advances.data, runs.data)) outstanding[o.id] = o.outstandingNgwee;
  const deducted: Record<string, number> = {};
  for (const run of runs.data) for (const line of run.result.advances) deducted[line.id] = (deducted[line.id] ?? 0) + line.deducted;
  return { ok: true, data: { worker, advances: advances.data, outstanding, deducted } };
}

/** The worker's advances: the list, what is outstanding, and a way to log another. */
export function AdvancesScreen({ workerId }: { workerId: string }) {
  const api = useApi();
  const load = useCallback(() => loadWorkerAdvances(api, workerId), [api, workerId]);
  const { result, reload } = useLoad(load);
  const [changed, setChanged] = useState<Record<string, AdvanceRow>>({});

  return (
    <LoadState state={result.state} message={result.state === 'error' ? result.message : undefined} onRetry={reload}>
      {result.state === 'ready' ? (
        <div>
          <h1>{copy.advances.heading(result.data.worker.name)}</h1>
          <LawLink to="advances" />
          <p>
            <Link className="button" href={`/workers/${workerId}/advances/new`}>
              {copy.advances.logButton}
            </Link>
          </p>
          <AdvanceList
            workerName={result.data.worker.name}
            advances={result.data.advances.map((a) => changed[a.id] ?? a)}
            outstanding={result.data.outstanding}
            deducted={result.data.deducted}
            onChanged={(a) => setChanged((c) => ({ ...c, [a.id]: a }))}
          />
          <p>
            <Link href="/workers">{copy.advances.backToWorkers}</Link>
          </p>
        </div>
      ) : null}
    </LoadState>
  );
}