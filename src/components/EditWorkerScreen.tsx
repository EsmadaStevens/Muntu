'use client';

import Link from 'next/link';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import type { ApiResult, WorkerWithPay } from '@/lib/api';
import { copy } from '@/lib/copy';
import { validateEditWorker, valuesFromWorker, type EditWorkerValues } from '@/lib/editWorker';
import { GUARD_ROLE } from '@/lib/guardRole';
import { Field } from './Field';
import { LoadState } from './LoadState';
import { NapsaRegisterLink } from './NapsaRegisterLink';
import { useApi } from './Providers';
import { useLoad } from './useLoad';

const A = copy.addWorker;

/** "Edit worker": the role (and so the guard flag), the job type, the NAPSA answer and the transport answer. Pay is not changed here. */
export function EditWorkerScreen({ workerId }: { workerId: string }) {
  const api = useApi();
  const load = useCallback(async (): Promise<ApiResult<WorkerWithPay>> => {
    const workers = await api.workers.list();
    if (!workers.ok) return workers;
    const worker = workers.data.find((w) => w.id === workerId);
    return worker ? { ok: true, data: worker } : { ok: false, kind: 'refused', message: copy.editWorker.notFound };
  }, [api, workerId]);
  const { result, reload } = useLoad(load);
  return (
    <LoadState state={result.state} message={result.state === 'error' ? result.message : undefined} onRetry={reload}>
      {result.state === 'ready' ? <EditForm worker={result.data} /> : null}
    </LoadState>
  );
}

function EditForm({ worker }: { worker: WorkerWithPay }) {
  const api = useApi();
  const [values, setValues] = useState<EditWorkerValues>(() => valuesFromWorker(worker));
  const [errors, setErrors] = useState<{ role?: string; otherRole?: string }>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const set = <K extends keyof EditWorkerValues>(key: K, value: EditWorkerValues[K]) => {
    setSaved(false);
    setValues((v) => ({ ...v, [key]: value }));
  };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    setSaved(false);
    setSaveError(null);
    const checked = validateEditWorker(values);
    if (!checked.ok) {
      setErrors({ ...(checked.errors.role ? { role: checked.errors.role } : {}), ...(checked.errors.otherRole ? { otherRole: checked.errors.otherRole } : {}) });
      return;
    }
    setErrors({});
    inFlight.current = true;
    setSaving(true);
    try {
      const done = await api.workers.update(worker.id, checked.edit);
      if (!done.ok) setSaveError(done.message);
      else setSaved(true);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const summary = Object.values(errors).filter((m): m is string => typeof m === 'string');
  return (
    <form onSubmit={onSubmit} noValidate>
      <h1>{copy.editWorker.heading(worker.name)}</h1>
      <p>{copy.editWorker.intro}</p>
      {summary.length > 0 ? (
        <div role="alert" className="summary">
          <p>
            <strong>{copy.editWorker.errorSummary}</strong>
          </p>
          <ul>
            {summary.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <Field id="role" label={A.fields.role} error={errors.role}>
        {(aria) => (
          <select {...aria} name="role" value={values.role} onChange={(e) => set('role', e.target.value)}>
            {copy.addWorker.roles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
            <option value={A.otherRoleOption}>{A.otherRoleOption}</option>
          </select>
        )}
      </Field>
      {values.role === GUARD_ROLE ? <p className="field-hint">{A.guardNote}</p> : null}
      {values.role === A.otherRoleOption ? (
        <Field id="otherRole" label={A.fields.otherRole} error={errors.otherRole}>
          {(aria) => <input {...aria} name="otherRole" type="text" autoComplete="off" value={values.otherRole} onChange={(e) => set('otherRole', e.target.value)} />}
        </Field>
      ) : null}
      <fieldset>
        <legend>{A.fields.workerType}</legend>
        {(['regular', 'shortTerm'] as const).map((type) => (
          <label className="choice" key={type}>
            <input type="radio" name="workerType" value={type} checked={values.workerType === type} onChange={() => set('workerType', type)} />
            {A.workerTypeOptions[type]}
          </label>
        ))}
        <p className="field-hint">{copy.editWorker.jobTypeNote}</p>
      </fieldset>
      <fieldset>
        <legend>{A.fields.napsa}</legend>
        {(['yes', 'no', 'unsure'] as const).map((answer) => (
          <label className="choice" key={answer}>
            <input type="radio" name="napsa" value={answer} checked={values.napsa === answer} onChange={() => set('napsa', answer)} />
            {A.napsaOptions[answer]}
          </label>
        ))}
        <p className="field-hint">{A.napsaHelp}</p>
        <NapsaRegisterLink answer={values.napsa} />
      </fieldset>
      <fieldset>
        <legend>{A.fields.livesFar}</legend>
        {(['yes', 'no', 'unsure'] as const).map((answer) => (
          <label className="choice" key={answer}>
            <input type="radio" name="livesFar" value={answer} checked={values.livesFar === answer} onChange={() => set('livesFar', answer)} />
            {A.transportOptions[answer]}
          </label>
        ))}
        <p className="field-hint">{A.transportHelp}</p>
      </fieldset>
      {saveError ? (
        <p className="error" role="alert">
          {saveError}
        </p>
      ) : null}
      {saved ? <p role="status">{copy.editWorker.saved}</p> : null}
      <button type="submit" disabled={saving}>
        {saving ? A.saving : copy.editWorker.save}
      </button>
      <p>
        <Link href="/workers">{copy.editWorker.back}</Link>
      </p>
    </form>
  );
}
