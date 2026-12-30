'use client';

import { useMemo, useRef, useState, type FormEvent } from 'react';
import { FIELD_ORDER, GUARD_ROLE, OTHER_ROLE, validateAddWorker, type AddWorkerValues, type FieldKey } from '@/lib/addWorker';
import { copy } from '@/lib/copy';
import { MONTH_NAMES, parseIsoDate } from '@/lib/dates';
import { parseKwacha } from '@/lib/kwacha';
import { describeMinimumWageCheck, type CheckInput, type PayComponent } from '@/lib/minimumWageCheck';
import { ErrorSummary } from './ErrorSummary';
import { Field } from './Field';
import { KwachaField } from './KwachaField';
import { MinimumWageCheck } from './MinimumWageCheck';
import { NapsaRegisterLink } from './NapsaRegisterLink';
import { useApi, useClock, useRules, useSeparateAllowances } from './Providers';

/** The id of the element that gets focus and the error text for each field. */
const DOM_ID: Record<FieldKey, string> = {
  name: 'name',
  role: 'role',
  otherRole: 'otherRole',
  startDate: 'startDate',
  appliesFrom: 'appliesFromMonth',
  basic: 'basic',
  transport: 'transport',
  housing: 'housing',
  meals: 'meals',
  other: 'other',
};

const MONEY_KEYS = ['basic', 'transport', 'housing', 'meals', 'other'] as const satisfies readonly PayComponent[];

/** The pay the user has typed so far, for the live check. `null` until basic pay and every filled allowance can be read. */
function liveComponents(values: AddWorkerValues): CheckInput['components'] {
  const out: Partial<Record<PayComponent, number>> = {};
  for (const key of MONEY_KEYS) {
    const text = values[key].trim();
    if (key !== 'basic' && text === '') continue;
    const parsed = parseKwacha(text);
    if (!parsed.ok) return null;
    out[key] = parsed.ngwee;
  }
  return out;
}

export interface AddWorkerFormProps {
  /** Called once the worker is saved. The page goes to the worker list. */
  onSaved: () => void;
}

export function AddWorkerForm({ onSaved }: AddWorkerFormProps) {
  const api = useApi();
  const rules = useRules();
  const separateAllowances = useSeparateAllowances();
  const clock = useClock();
  const today = clock.today();
  const thisMonth = parseIsoDate(clock.thisMonth())!;

  const [values, setValues] = useState<AddWorkerValues>({
    name: '',
    role: '',
    otherRole: '',
    workerType: 'regular',
    startDate: '',
    appliesFromMonth: String(thisMonth.month),
    appliesFromYear: String(thisMonth.year),
    basic: '',
    transport: '',
    housing: '',
    meals: '',
    other: '',
    napsa: 'unsure',
    livesFar: 'unsure',
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const set = <K extends keyof AddWorkerValues>(key: K, value: AddWorkerValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  const validation = validateAddWorker(values, today);
  const errors = submitted && !validation.ok ? validation.errors : {};
  const summary = FIELD_ORDER.filter((k) => errors[k] !== undefined).map((k) => ({ id: DOM_ID[k], message: errors[k]! }));

  const checkMonth = useMemo(() => {
    const m = /^\d{1,2}$/.test(values.appliesFromMonth) ? Number(values.appliesFromMonth) : 0;
    const y = /^\d{4}$/.test(values.appliesFromYear) ? values.appliesFromYear : '';
    return m >= 1 && m <= 12 && y !== '' ? `${y}-${String(m).padStart(2, '0')}-01` : null;
  }, [values.appliesFromMonth, values.appliesFromYear]);

  const view = describeMinimumWageCheck({
    rules,
    month: checkMonth ?? clock.thisMonth(),
    workerType: values.workerType,
    components: checkMonth === null ? null : liveComponents(values),
    separateAllowances,
    transportAnswer: values.livesFar,
  });

  // Years: from the start-date year (or this year) to a year after this year, plus the one chosen.
  const startYear = parseIsoDate(values.startDate)?.year;
  const firstYear = startYear !== undefined && startYear >= 1990 ? startYear : thisMonth.year;
  const years = new Set<number>();
  for (let y = firstYear; y <= Math.max(firstYear, thisMonth.year) + 1; y += 1) years.add(y);
  if (/^\d{4}$/.test(values.appliesFromYear)) years.add(Number(values.appliesFromYear));
  const yearList = [...years].sort((a, b) => a - b);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    setSubmitted(true);
    setSaveError(null);
    const result = validateAddWorker(values, today);
    if (!result.ok) {
      document.getElementById(DOM_ID[result.firstInvalid])?.focus();
      return;
    }
    inFlight.current = true;
    setSaving(true);
    try {
      const saved = await api.workers.add(result.payload);
      if (!saved.ok) {
        setSaveError(saved.message);
        return;
      }
      onSaved();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const F = copy.addWorker.fields;
  const monthErrorId = errors.appliesFrom ? 'appliesFrom-error' : undefined;
  const monthAria = errors.appliesFrom ? { 'aria-invalid': true as const, 'aria-describedby': monthErrorId } : {};

  return (
    <form onSubmit={onSubmit} noValidate>
      <h1>{copy.addWorker.heading}</h1>
      <ErrorSummary errors={summary} />

      <Field id="name" label={F.name} error={errors.name}>
        {(aria) => (
          <input {...aria} name="name" type="text" autoComplete="off" value={values.name} onChange={(e) => set('name', e.target.value)} />
        )}
      </Field>

      <Field id="role" label={F.role} error={errors.role}>
        {(aria) => (
          <select {...aria} name="role" value={values.role} onChange={(e) => set('role', e.target.value)}>
            <option value="">{copy.addWorker.chooseRole}</option>
            {copy.addWorker.roles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
            <option value={OTHER_ROLE}>{copy.addWorker.otherRoleOption}</option>
          </select>
        )}
      </Field>
      {values.role === GUARD_ROLE ? <p className="field-hint">{copy.addWorker.guardNote}</p> : null}
      {values.role === OTHER_ROLE ? (
        <Field id="otherRole" label={F.otherRole} error={errors.otherRole}>
          {(aria) => (
            <input
              {...aria}
              name="otherRole"
              type="text"
              autoComplete="off"
              value={values.otherRole}
              onChange={(e) => set('otherRole', e.target.value)}
            />
          )}
        </Field>
      ) : null}

      <fieldset>
        <legend>{F.workerType}</legend>
        {(['regular', 'shortTerm'] as const).map((type) => (
          <label className="choice" key={type}>
            <input
              type="radio"
              name="workerType"
              value={type}
              checked={values.workerType === type}
              onChange={() => set('workerType', type)}
            />
            {copy.addWorker.workerTypeOptions[type]}
          </label>
        ))}
        {values.workerType === 'shortTerm' ? <p role="note">{copy.addWorker.shortTermNote}</p> : null}
      </fieldset>

      <Field id="startDate" label={F.startDate} error={errors.startDate}>
        {(aria) => (
          <input {...aria} name="startDate" type="date" value={values.startDate} onChange={(e) => set('startDate', e.target.value)} />
        )}
      </Field>
      {validation.notes.futureStart ? <p role="note">{copy.addWorker.futureStartNote}</p> : null}

      <h2>{copy.addWorker.payHeading}</h2>
      <fieldset>
        <legend>{F.appliesFrom}</legend>
        <div className="row">
          <div className="field">
            <label htmlFor="appliesFromMonth">{F.appliesFromMonth}</label>
            <select
              id="appliesFromMonth"
              name="appliesFromMonth"
              {...monthAria}
              value={values.appliesFromMonth}
              onChange={(e) => set('appliesFromMonth', e.target.value)}
            >
              {MONTH_NAMES.map((m, i) => (
                <option key={m} value={String(i + 1)}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="appliesFromYear">{F.appliesFromYear}</label>
            <select
              id="appliesFromYear"
              name="appliesFromYear"
              {...monthAria}
              value={values.appliesFromYear}
              onChange={(e) => set('appliesFromYear', e.target.value)}
            >
              {yearList.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
        {errors.appliesFrom ? (
          <p className="field-error" id={monthErrorId}>
            {errors.appliesFrom}
          </p>
        ) : null}
      </fieldset>

      <KwachaField id="basic" label={F.basic} value={values.basic} onChange={(v) => set('basic', v)} error={errors.basic} />
      <p>{copy.addWorker.allowancesHeading}</p>
      <KwachaField id="transport" label={F.transport} value={values.transport} onChange={(v) => set('transport', v)} error={errors.transport} />
      <KwachaField id="housing" label={F.housing} value={values.housing} onChange={(v) => set('housing', v)} error={errors.housing} />
      <KwachaField id="meals" label={F.meals} value={values.meals} onChange={(v) => set('meals', v)} error={errors.meals} />
      <KwachaField id="other" label={F.other} value={values.other} onChange={(v) => set('other', v)} error={errors.other} />

      <fieldset>
        <legend>{F.livesFar}</legend>
        {(['yes', 'no', 'unsure'] as const).map((answer) => (
          <label className="choice" key={answer}>
            <input type="radio" name="livesFar" value={answer} checked={values.livesFar === answer} onChange={() => set('livesFar', answer)} />
            {copy.addWorker.transportOptions[answer]}
          </label>
        ))}
        <p className="field-hint">{copy.addWorker.transportHelp}</p>
      </fieldset>
      <MinimumWageCheck view={view} />


      <fieldset>
        <legend>{F.napsa}</legend>
        {(['yes', 'no', 'unsure'] as const).map((answer) => (
          <label className="choice" key={answer}>
            <input type="radio" name="napsa" value={answer} checked={values.napsa === answer} onChange={() => set('napsa', answer)} />
            {copy.addWorker.napsaOptions[answer]}
          </label>
        ))}
        <p className="field-hint">{copy.addWorker.napsaHelp}</p>
        <NapsaRegisterLink answer={values.napsa} />
      </fieldset>

      {saveError ? <p className="error" role="alert">{saveError}</p> : null}
      <button type="submit" disabled={saving}>
        {saving ? copy.addWorker.saving : copy.addWorker.save}
      </button>
    </form>
  );
}
