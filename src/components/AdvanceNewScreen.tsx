'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import type { AdvanceRow, ApiResult, WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { advanceMessage } from '@/lib/whatsapp';
import { AdvanceForm } from './AdvanceForm';
import { LawLink } from './LawLink';
import { LoadState } from './LoadState';
import { useApi } from './Providers';
import { useLoad } from './useLoad';
import { WhatsAppButton } from './WhatsAppButton';

/** "Log an advance". After it is saved, a WhatsApp button opens a message asking the worker to confirm receipt. */
export function AdvanceNewScreen({ workerId }: { workerId: string }) {
  const api = useApi();
  const load = useCallback(async (): Promise<ApiResult<WorkerWithPay>> => {
    const workers = await api.workers.list();
    if (!workers.ok) return workers;
    const worker = workers.data.find((w) => w.id === workerId);
    return worker ? { ok: true, data: worker } : { ok: false, kind: 'refused', message: copy.advances.workerNotFound };
  }, [api, workerId]);
  const { result, reload } = useLoad(load);
  const [saved, setSaved] = useState<AdvanceRow | null>(null);

  return (
    <LoadState state={result.state} message={result.state === 'error' ? result.message : undefined} onRetry={reload}>
      {result.state === 'ready' ? (
        <div>
          <h1>{copy.advances.newHeading(result.data.name)}</h1>
          <LawLink to="advances" />
          {saved === null ? (
            <div>
              <AdvanceForm workerId={workerId} onSaved={setSaved} />
              <p>
                <Link href={`/workers/${workerId}/advances`}>{copy.advances.cancel}</Link>
              </p>
            </div>
          ) : (
            <section>
              <p role="status">{copy.advances.saved}</p>
              <p>
                <WhatsAppButton
                  label={copy.advances.whatsappButton}
                  message={advanceMessage({ workerName: result.data.name, amountNgwee: saved.amountNgwee, dateGiven: saved.dateGiven, repayPerMonthNgwee: saved.repayPerMonthNgwee })}
                />
              </p>
              <p className="field-hint">{copy.advances.whatsappHint}</p>
              <p className="field-hint">{copy.advances.confirmNote}</p>
              <p>
                <Link href={`/workers/${workerId}/advances`}>{copy.advances.backToList}</Link>
              </p>
            </section>
          )}
        </div>
      ) : null}
    </LoadState>
  );
}