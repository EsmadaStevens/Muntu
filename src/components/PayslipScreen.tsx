'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import type { ApiResult, PayRunRow } from '@/lib/api';
import { copy } from '@/lib/copy';
import { payslipFromRow } from '@/lib/payslipData';
import { LoadState } from './LoadState';
import { Payslip } from './Payslip';
import { SharePanel } from './SharePanel';
import { useApi } from './Providers';
import { useLoad } from './useLoad';

/** The signed-in payslip page. It reads the pay run with the user's token and shows the stored result. A draft sends the employer back to the form. */
export function PayslipScreen({ payRunId }: { payRunId: string }) {
  const api = useApi();
  const load = useCallback(async (): Promise<ApiResult<PayRunRow>> => {
    const r = await api.payRuns.getById(payRunId);
    if (!r.ok) return r;
    if (r.data === null) return { ok: false, kind: 'refused', message: copy.payslip.notFound };
    return { ok: true, data: r.data };
  }, [api, payRunId]);
  const { result, reload } = useLoad(load);

  return (
    <LoadState state={result.state} message={result.state === 'error' ? result.message : undefined} onRetry={reload}>
      {result.state === 'ready' ? <Body row={result.data} /> : null}
    </LoadState>
  );
}

function Body({ row }: { row: PayRunRow }) {
  const data = payslipFromRow(row);
  if (data === null) {
    return (
      <section>
        <p role="status">{copy.payslip.isDraft}</p>
        <p>
          <Link className="button" href={`/pay-runs/new?worker=${row.workerId}&month=${row.month.slice(0, 7)}`}>
            {copy.payslip.backToForm}
          </Link>
        </p>
      </section>
    );
  }
  return (
    <div>
      <Payslip data={data} />
      <p className="no-print">
        <button type="button" className="secondary" onClick={() => window.print()}>
          {copy.payslip.print}
        </button>
      </p>
      <SharePanel payRunId={row.id} workerName={data.workerName} month={row.month} />
    </div>
  );
}