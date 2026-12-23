'use client';

import { useRef, useState } from 'react';
import type { AdvanceRow } from '@/lib/api';
import { copy } from '@/lib/copy';
import { useApi, useClock } from './Providers';

export interface AdvanceListProps {
  workerName: string;
  advances: readonly AdvanceRow[];
  /** What is still to be taken from pay, in whole ngwee, by advance id. An advance that is not here has nothing outstanding. */
  outstanding: Readonly<Record<string, number>>;
  /** Called with the changed advance after the employer records the confirmation. */
  onChanged: (advance: AdvanceRow) => void;
}

/** Every advance with its amount, date, note, whether the worker confirmed, and what is still outstanding. */
export function AdvanceList({ workerName, advances, outstanding, onChanged }: AdvanceListProps) {
  const api = useApi();
  const today = useClock().today();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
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

  if (advances.length === 0) return <p>{copy.advances.empty}</p>;
  return (
    <section>
      {[...advances].reverse().map((a) => {
        const left = outstanding[a.id] ?? 0;
        return (
          <article className="card" key={a.id}>
            <h3 className="money">{copy.advances.amount(a.amountNgwee)}</h3>
            <p>{copy.advances.given(a.dateGiven)}</p>
            {a.note !== '' ? <p>{copy.advances.noteLine(a.note)}</p> : null}
            <p>{left > 0 ? copy.advances.outstanding(left) : copy.advances.settled}</p>
            {a.acknowledgedOn !== null ? (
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