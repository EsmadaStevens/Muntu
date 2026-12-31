'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import type { ApiResult, WorkerWithPay } from '@/lib/api';
import { estimateForWorker } from '@/lib/arrearsEstimate';
import { EARLIEST_MONTH, everyKey, keepInRange, validateArrears, valuesFromWorker, type ArrearsValues } from '@/lib/arrearsInput';
import { copy } from '@/lib/copy';
import { formatKwacha } from '@/lib/kwacha';
import { ArrearsForm, type PaidMode } from './ArrearsForm';
import { ArrearsReport } from './ArrearsReport';
import { LawLink } from './LawLink';
import { useWide } from './useWide';
import { LoadState } from './LoadState';
import { useApi, useClock, useGuards, useRequirements, useRules } from './Providers';
import { useLoad } from './useLoad';

const A = copy.arrears;

/**
 * "Check past contributions" for one worker. It reads the worker with the user's token, like the other pages, and everything else
 * happens in the browser. Nothing is saved or sent.
 */
export function ArrearsScreen({ workerId }: { workerId: string }) {
  const api = useApi();
  const load = useCallback(async (): Promise<ApiResult<WorkerWithPay>> => {
    const workers = await api.workers.list();
    if (!workers.ok) return workers;
    const worker = workers.data.find((w) => w.id === workerId);
    return worker ? { ok: true, data: worker } : { ok: false, kind: 'refused', message: A.notFound };
  }, [api, workerId]);
  const { result, reload } = useLoad(load);

  return (
    <LoadState state={result.state} message={result.state === 'error' ? result.message : undefined} onRetry={reload}>
      {result.state === 'ready' ? <Estimate worker={result.data} /> : null}
    </LoadState>
  );
}

function Estimate({ worker }: { worker: WorkerWithPay }) {
  const clock = useClock();
  const rules = useRules();
  const requirements = useRequirements();
  const guards = useGuards();
  const wide = useWide();
  const thisMonth = clock.thisMonth();
  const start = useMemo(() => valuesFromWorker(worker, thisMonth), [worker, thisMonth]);
  const [values, setValuesState] = useState<ArrearsValues | null>(start);
  const [paid, setPaidState] = useState<Set<string>>(new Set());
  // "Were any contributions already paid?" None (the default), All, or Some months (the tick table).
  const [paidMode, setPaidModeState] = useState<PaidMode>('none');
  // Nothing is flagged until the user changes something.
  const [touched, setTouched] = useState(false);
  const [startNote, setStartNote] = useState<string | null>(null);
  const startMonth = `${worker.startDate.slice(0, 7)}-01`;
  const setValues = (v: ArrearsValues | null) => {
    setTouched(true);
    // An estimate never includes months before the worker started.
    const picked = v ? `${v.fromYear.padStart(4, '0')}-${v.fromMonth.padStart(2, '0')}-01` : '';
    if (v && v.fromYear !== '' && v.fromMonth !== '' && picked < startMonth && startMonth > EARLIEST_MONTH) {
      setStartNote(startMonth);
      setValuesState({ ...v, fromYear: String(Number(startMonth.slice(0, 4))), fromMonth: String(Number(startMonth.slice(5, 7))) });
      return;
    }
    setStartNote(null);
    setValuesState(v);
  };
  const setPaidMode = (m: PaidMode) => {
    setTouched(true);
    setPaidModeState(m);
  };
  const setPaid = (p: Set<string>) => {
    setTouched(true);
    setPaidState(p);
  };

  const checked = useMemo(() => (values ? validateArrears(values, thisMonth) : null), [values, thisMonth]);
  const range = checked?.ok ? { from: checked.from, to: checked.to } : null;
  const view = useMemo(
    () =>
      checked?.ok
        ? estimateForWorker({
            workerType: worker.workerType,
            from: checked.from,
            to: checked.to,
            periods: checked.periods,
            paid: paidMode === 'none' ? new Set<string>() : paidMode === 'all' ? new Set(everyKey(checked.from, checked.to)) : keepInRange(paid, checked.from, checked.to),
            rules,
            requirements,
            guards,
          })
        : null,
    [checked, paid, paidMode, worker.workerType, rules, requirements, guards],
  );

  const thisYear = Number(thisMonth.slice(0, 4));
  const years = useMemo(() => Array.from({ length: Math.max(1, thisYear - Number(EARLIEST_MONTH.slice(0, 4)) + 1) }, (_, i) => Number(EARLIEST_MONTH.slice(0, 4)) + i), [thisYear]);

  if (values === null) {
    return (
      <section>
        <h1>{A.heading(worker.name)}</h1>
        <p role="status">{A.startedThisMonth}</p>
        <p>
          <Link href="/workers">{A.back}</Link>
        </p>
      </section>
    );
  }

  const errors = touched && checked && !checked.ok ? checked.errors : {};
  // The side summary exists only on a wide screen; phones keep the one column with the summary in the report.
  const panel = wide && view && checked?.ok;
  return (
    <div className="split">
    <div className="split-main">
      <h1 className="no-print">{A.heading(worker.name)}</h1>
      <div className="no-print">
        <p>{A.intro}</p>
        <LawLink to="napsa" />
        {startNote ? <p role="status">{A.startsFrom(startNote, worker.name)}</p> : null}
        <ArrearsForm values={values} onValues={setValues} errors={errors} range={range} paid={paid} onPaid={setPaid} paidMode={paidMode} onPaidMode={setPaidMode} currentYear={thisYear} years={years} />
        {touched && checked && !checked.ok ? (
          <div role="alert" className="summary">
            <p>
              <strong>{A.missing}</strong>
            </p>
            <ul>
              {Object.values(errors).map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {view && checked?.ok ? (
        <div>
          <ArrearsReport workerName={worker.name} from={checked.from} to={checked.to} view={view} />
          <p className="no-print">
            <button type="button" className="secondary" onClick={() => window.print()}>
              {A.print}
            </button>
          </p>
        </div>
      ) : null}
      <p className="no-print">
        <Link href="/workers">{A.back}</Link>
      </p>
    </div>
      {panel ? (
        <aside className="split-aside no-print">
          <section className="figures card" aria-label={A.summary.heading}>
            <h2>{A.summary.heading}</h2>
            {view.summary.allPaid ? (
              <p>{A.summary.allPaid}</p>
            ) : (
              <>
                <p className="figure-big">{A.summary.headline(view.summary.total)}</p>
                <p>{A.summary.monthsIncluded(view.summary.monthsIncluded)}</p>
                <dl className="lines">
                  <div className="line">
                    <dt>{A.summary.employeeTotal}</dt>
                    <dd>{formatKwacha(view.summary.employeeTotal)}</dd>
                  </div>
                  <div className="line">
                    <dt>{A.summary.employerTotal}</dt>
                    <dd>{formatKwacha(view.summary.employerTotal)}</dd>
                  </div>
                </dl>
              </>
            )}
            <button type="button" className="secondary" onClick={() => window.print()}>
              {A.print}
            </button>
          </section>
        </aside>
      ) : null}
    </div>
  );
}