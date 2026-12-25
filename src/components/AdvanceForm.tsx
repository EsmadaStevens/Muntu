'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { AdvanceRow } from '@/lib/api';
import { ADVANCE_FIELD_ORDER, validateAdvance, type AdvanceField, type AdvanceValues } from '@/lib/advances';
import { copy } from '@/lib/copy';
import { ErrorSummary } from './ErrorSummary';
import { Field } from './Field';
import { KwachaField } from './KwachaField';
import { useApi, useClock } from './Providers';

export interface AdvanceFormProps {
  workerId: string;
  onSaved: (advance: AdvanceRow) => void;
}

/** "Log an advance": amount, the date it was given (today by default) and an optional note. */
export function AdvanceForm({ workerId, onSaved }: AdvanceFormProps) {
  const api = useApi();
  const today = useClock().today();
  const [values, setValues] = useState<AdvanceValues>({ amount: '', repay: '', dateGiven: today, note: '' });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const set = (key: AdvanceField, value: string) => setValues((v) => ({ ...v, [key]: value }));
  const validation = validateAdvance(values, today);
  const errors = submitted && !validation.ok ? validation.errors : {};
  const summary = ADVANCE_FIELD_ORDER.filter((k) => errors[k] !== undefined).map((k) => ({ id: k, message: errors[k]! }));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    setSubmitted(true);
    setSaveError(null);
    const checked = validateAdvance(values, today);
    if (!checked.ok) {
      document.getElementById(checked.firstInvalid)?.focus();
      return;
    }
    inFlight.current = true;
    setSaving(true);
    try {
      const saved = await api.advances.create({ workerId, ...checked.value });
      if (!saved.ok) {
        setSaveError(saved.message);
        return;
      }
      onSaved(saved.data);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const F = copy.advance.fields;
  return (
    <form onSubmit={onSubmit} noValidate>
      <ErrorSummary errors={summary} />
      <KwachaField id="amount" label={F.amount} value={values.amount} onChange={(v) => set('amount', v)} error={errors.amount} />
      <KwachaField id="repay" label={F.repay} hint={copy.advance.repayHint} value={values.repay} onChange={(v) => set('repay', v)} error={errors.repay} />
      <Field id="dateGiven" label={F.dateGiven} error={errors.dateGiven}>
        {(aria) => <input {...aria} name="dateGiven" type="date" value={values.dateGiven} onChange={(e) => set('dateGiven', e.target.value)} />}
      </Field>
      <Field id="note" label={F.note} error={errors.note}>
        {(aria) => <input {...aria} name="note" type="text" autoComplete="off" value={values.note} onChange={(e) => set('note', e.target.value)} />}
      </Field>
      {saveError ? (
        <p className="error" role="alert">
          {saveError}
        </p>
      ) : null}
      <button type="submit" disabled={saving}>
        {saving ? copy.advances.saving : copy.advances.save}
      </button>
    </form>
  );
}