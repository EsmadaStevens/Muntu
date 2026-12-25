'use client';

import { useRef, useState } from 'react';
import type { AdvanceRow } from '@/lib/api';
import { copy } from '@/lib/copy';
import { validateRepay } from '@/lib/advances';
import { kwachaInput } from '@/lib/kwacha';
import { KwachaField } from './KwachaField';
import { useApi, useClock } from './Providers';

export interface AdvanceListProps {
  workerName: string;
  advances: readonly AdvanceRow[];
  /** What is still to be taken from pay, in whole ngwee, by advance id. An advance that is not here has nothing outstanding. */
  outstanding: Readonly<Record<string, number>>;
  /** What final pay runs have already taken from each advance, in whole ngwee. Terms and cancelling are locked once it is above zero. */
  deducted?: Readonly<Record<string, number>>;
  /** Called with the changed advance after the employer records the confirmation. */
  onChanged: (advance: AdvanceRow) => void;
}

/** Every advance with its amount, date, note, whether the worker confirmed, and what is still outstanding. */
export function AdvanceList({ workerName, advances, outstanding, deducted = {}, onChanged }: AdvanceListProps) {
  const api = useApi();
  const today = useClock().today();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [repayText, setRepayText] = useState('');
  const [repayError, setRepayError] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function confirm(advance: AdvanceRow) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusyId(advance.id);
    setErrors((e) => ({ ...e, [advance.id]: '' }));
    try {
      const result = await api.advances.acknowledge(advance.id, today);
      if (!result.ok) setErrors((e) => ({ ...e, [advance.id]: result.message }));
      else onChanged(result.data);
    } finally {
      inFlight.current = false;
      setBusyId(null);
    }
  }

  async function run(advance: AdvanceRow, call: () => ReturnType<typeof api.advances.cancel>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusyId(advance.id);
    setErrors((e) => ({ ...e, [advance.id]: '' }));
    try {
      const result = await call();
      if (!result.ok) setErrors((e) => ({ ...e, [advance.id]: result.message }));
      else {
        onChanged(result.data);
        setEditing(null);
        setAsking(null);
      }
    } finally {
      inFlight.current = false;
      setBusyId(null);
    }
  }

  function saveRepay(advance: AdvanceRow) {
    const checked = validateRepay(repayText, advance.amountNgwee);
    if (!checked.ok) {
      setRepayError(checked.message);
      return;
    }
    setRepayError(null);
    void run(advance, () => api.advances.setRepayment(advance.id, checked.value));
  }

  if (advances.length === 0) return <p>{copy.advances.empty}</p>;
  return (
    <section>
      {[...advances].reverse().map((a) => {
        const left = outstanding[a.id] ?? 0;
        const taken = deducted[a.id] ?? 0;
        const isCancelled = a.cancelledAt !== null;
        return (
          <article className="card" key={a.id}>
            <h3 className="money">{copy.advances.amount(a.amountNgwee)}</h3>
            <p>{copy.advances.given(a.dateGiven)}</p>
            {a.note !== '' ? <p>{copy.advances.noteLine(a.note)}</p> : null}
            <p>{copy.advances.terms(a.repayPerMonthNgwee)}</p>
            {isCancelled ? (
              <p>{copy.advances.cancelled(a.cancelledAt!.slice(0, 10))}</p>
            ) : (
              <p>{left > 0 ? copy.advances.outstanding(left) : copy.advances.settled}</p>
            )}
            {isCancelled ? null : taken > 0 ? <p className="field-hint">{copy.advances.repayLocked}</p> : null}
            {isCancelled ? null : a.acknowledgedOn !== null ? (
              <p>{copy.advances.confirmed(a.acknowledgedOn)}</p>
            ) : (
              <div>
                <p>{copy.advances.notConfirmed}</p>
                <button
                  type="button"
                  className="secondary"
                  disabled={busyId === a.id}
                  aria-label={copy.advances.confirmButtonFor(workerName, a.dateGiven)}
                  onClick={() => void confirm(a)}
                >
                  {busyId === a.id ? copy.advances.confirming : copy.advances.confirmButton}
                </button>
              </div>
            )}
            {!isCancelled && taken === 0 ? (
              <div>
                {editing === a.id ? (
                  <div>
                    <KwachaField id={`repay-${a.id}`} label={copy.advance.fields.repay} hint={copy.advance.repayHint} value={repayText} onChange={setRepayText} error={repayError} />
                    <div className="row">
                      <button type="button" disabled={busyId === a.id} onClick={() => saveRepay(a)}>
                        {copy.advances.saveRepay}
                      </button>
                      <button type="button" className="secondary" onClick={() => setEditing(null)}>
                        {copy.advances.cancelNo}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setEditing(a.id);
                      setAsking(null);
                      setRepayError(null);
                      setRepayText(a.repayPerMonthNgwee ? kwachaInput(a.repayPerMonthNgwee) : '');
                    }}
                  >
                    {copy.advances.changeRepay}
                  </button>
                )}
                {a.acknowledgedOn === null ? (
                  asking === a.id ? (
                    <div role="alertdialog" aria-label={copy.advances.cancelButton}>
                      <p>{copy.advances.cancelAsk}</p>
                      <div className="row">
                        <button type="button" disabled={busyId === a.id} onClick={() => void run(a, () => api.advances.cancel(a.id))}>
                          {copy.advances.cancelYes}
                        </button>
                        <button type="button" className="secondary" onClick={() => setAsking(null)}>
                          {copy.advances.cancelNo}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setAsking(a.id);
                        setEditing(null);
                      }}
                    >
                      {copy.advances.cancelButton}
                    </button>
                  )
                ) : null}
              </div>
            ) : null}
            {errors[a.id] ? (
              <p className="error" role="alert">
                {errors[a.id]}
              </p>
            ) : null}
          </article>
        );
      })}
    </section>
  );
}