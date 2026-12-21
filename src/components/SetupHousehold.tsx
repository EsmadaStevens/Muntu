'use client';

import { useRef, useState } from 'react';
import type { Household } from '@/lib/api';
import { copy } from '@/lib/copy';
import { validateHouseholdName } from '@/lib/householdName';
import { Field } from './Field';
import { useApi } from './Providers';

/** The one-time step for a new user. It creates a household, with an optional name, and offers nothing else. */
export function SetupHousehold({ onCreated }: { onCreated: (household: Household) => void }) {
  const api = useApi();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function confirm() {
    if (inFlight.current) return;
    const checked = validateHouseholdName(name);
    if (!checked.ok) {
      setNameError(checked.message);
      document.getElementById('householdName')?.focus();
      return;
    }
    inFlight.current = true;
    setNameError(null);
    setError(null);
    setBusy(true);
    try {
      const result = await api.household.create(checked.value);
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
      <Field id="householdName" label={copy.householdName.label} hint={copy.householdName.hint} error={nameError}>
        {(aria) => (
          <input {...aria} name="householdName" type="text" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      {error ? <p role="alert">{error}</p> : null}
      <button type="button" disabled={busy} onClick={confirm}>
        {busy ? copy.setup.confirming : copy.setup.confirm}
      </button>
    </section>
  );
}
