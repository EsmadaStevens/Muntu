'use client';

import { useRef, useState } from 'react';
import type { Household } from '@/lib/api';
import { copy } from '@/lib/copy';
import { useApi } from './Providers';

/** The one-time step for a new user. It creates a household and offers nothing else. */
export function SetupHousehold({ onCreated }: { onCreated: (household: Household) => void }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setBusy(true);
    try {
      const result = await api.household.create();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onCreated(result.data);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>{copy.setup.heading}</h2>
      <p>{copy.setup.body}</p>
      {error ? <p role="alert">{error}</p> : null}
      <button type="button" disabled={busy} onClick={confirm}>
        {busy ? copy.setup.confirming : copy.setup.confirm}
      </button>
    </section>
  );
}
