'use client';

import { useRef, useState } from 'react';
import { copy } from '@/lib/copy';
import { validateHouseholdName } from '@/lib/householdName';
import { useHouseholdMaybe } from './AuthGate';
import { Field } from './Field';
import { useApi } from './Providers';

/**
 * The household's name on the dashboard: shown, or an "Add a household name" button, with a small form to
 * change or clear it. It changes only the live household. A payslip that was already frozen keeps its own copy.
 * It shows nothing outside a signed-in household.
 */
export function HouseholdName() {
  const gate = useHouseholdMaybe();
  const api = useApi();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  if (gate === null) return null;
  const { household, updateHousehold } = gate;

  async function save() {
    if (inFlight.current) return;
    const checked = validateHouseholdName(text);
    if (!checked.ok) {
      setFieldError(checked.message);
      document.getElementById('householdNameEdit')?.focus();
      return;
    }
    inFlight.current = true;
    setFieldError(null);
    setError(null);
    setBusy(true);
    try {
      const result = await api.household.updateName(household.id, checked.value);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      updateHousehold(result.data);
      setEditing(false);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <p>
        {household.displayName ? <span>{copy.householdName.show(household.displayName)} </span> : null}
        <button
          type="button"
          className="link small-link"
          onClick={() => {
            setText(household.displayName ?? '');
            setEditing(true);
          }}
        >
          {household.displayName ? copy.householdName.change : copy.householdName.add}
        </button>
      </p>
    );
  }

  return (
    <div>
      <Field id="householdNameEdit" label={copy.householdName.label} hint={copy.householdName.hint} error={fieldError}>
        {(aria) => <input {...aria} name="householdNameEdit" type="text" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      {error ? <p role="alert">{error}</p> : null}
      <div className="row">
        <button type="button" disabled={busy} onClick={save}>
          {busy ? copy.householdName.saving : copy.householdName.save}
        </button>
        <button type="button" className="secondary" onClick={() => setEditing(false)}>
          {copy.householdName.cancel}
        </button>
      </div>
    </div>
  );
}
