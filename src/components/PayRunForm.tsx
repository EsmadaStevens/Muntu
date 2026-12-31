'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { FinalRunSummary, PayRunRow, WorkerWithPay } from '@/lib/api';
import { outstandingAdvances, type StoredAdvance } from '@/lib/advances';
import { copy } from '@/lib/copy';
import { kwachaInput } from '@/lib/kwacha';
import { payInForce } from '@/lib/pay';
import { buildPayRun, rulesInForce } from '@/lib/payRun';
import { validatePayRunValues, type PayRunValues } from '@/lib/payRunInput';
import { describeMinimumWageCheck } from '@/lib/minimumWageCheck';
import { payRunComponents } from '@/lib/payRunCheck';
import { ErrorSummary } from './ErrorSummary';
import { FinaliseDialog } from './FinaliseDialog';
import { Field } from './Field';
import { KwachaField } from './KwachaField';
import { LawLink } from './LawLink';
import { MinimumWageCheck } from './MinimumWageCheck';
import { FiguresPanel } from './FiguresPanel';
import { useWide } from './useWide';
import { PayRunPreview, type PreviewState } from './PayRunPreview';
import { useApi, useClock, useGuards, useRequirements, useRules, useSeparateAllowances } from './Providers';

export interface PayRunFormProps {
  worker: WorkerWithPay;
  /** `YYYY-MM-01`. */
  month: string;
  advances: readonly StoredAdvance[];
  finalRuns: readonly FinalRunSummary[];
  /** The saved draft for this worker and month, or null. */
  draft: PayRunRow | null;
  /** Called with the id of the pay run once it is final. The page goes to the payslip. */
  onFinalised: (payRunId: string) => void;
}

const domId = (key: string) => key.replace(/\./g, '-');

/** The starting values: the saved draft if there is one, otherwise the pay in force for the month. */
export function initialValues(worker: WorkerWithPay, month: string, draft: PayRunRow | null): { values: PayRunValues; hasPay: boolean } {
  const base = { monthYear: month.slice(0, 4), monthMonth: String(Number(month.slice(5, 7))) };
  if (draft) {
    return {
      hasPay: true,
      values: {
        ...base,
        basic: kwachaInput(draft.basicNgwee),
        otherPay: draft.otherPay.map((p) => ({ name: p.name, amount: kwachaInput(p.amountNgwee) })),
        holidays: draft.holidaysWorked.map((h) => ({ ruleId: h.ruleId, hours: h.hoursWorked ?? '' })),
        deductions: draft.otherDeductions.map((d) => ({ label: d.label, amount: kwachaInput(d.amountNgwee) })),
        reference: draft.paymentReference ?? '',
      },
    };
  }
  const found = payInForce(worker.payChanges, month);
  if (found.kind !== 'inForce') {
    return { hasPay: false, values: { ...base, basic: '', otherPay: [], holidays: [], deductions: [], reference: '' } };
  }
  const p = found.change;
  const F = copy.addWorker.fields;
  const allowances = [
    { name: F.transport, ngwee: p.transportNgwee },
    { name: F.housing, ngwee: p.housingNgwee },
    { name: F.meals, ngwee: p.mealsNgwee },
    { name: F.other, ngwee: p.otherAllowanceNgwee },
  ].filter((a) => a.ngwee > 0);
  return {
    hasPay: true,
    values: {
      ...base,
      basic: kwachaInput(p.basicNgwee),
      otherPay: allowances.map((a) => ({ name: a.name, amount: kwachaInput(a.ngwee) })),
      holidays: [],
      deductions: [],
      reference: '',
    },
  };
}

/** The pay-run form for one worker and month, with the engine preview and Save draft. */
export function PayRunForm({ worker, month, advances, finalRuns, draft, onFinalised }: PayRunFormProps) {
  const api = useApi();
  const rules = useRules();
  const requirements = useRequirements();
  const guards = useGuards();
  const separateAllowances = useSeparateAllowances();
  const today = useClock().today();

  const start = useMemo(() => initialValues(worker, month, draft), [worker, month, draft]);
  const [values, setValues] = useState<PayRunValues>(start.values);
  const [draftId, setDraftId] = useState<string | null>(draft?.id ?? null);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState>({ kind: 'working' });
  const [confirming, setConfirming] = useState(false);
  const [finalising, setFinalising] = useState(false);
  const [finaliseMessage, setFinaliseMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  const finaliseInFlight = useRef(false);

  const validation = useMemo(() => validatePayRunValues(values), [values]);
  const outstanding = useMemo(() => outstandingAdvances(advances, finalRuns, month), [advances, finalRuns, month]);
  const holidays = useMemo(
    () =>
      rulesInForce(rules, month, worker.workerType)
        .filter((r) => r.kind === 'publicHoliday' && r.date !== undefined && r.date.slice(0, 7) === month.slice(0, 7))
        .sort((a, b) => (a.date! < b.date! ? -1 : 1)),
    [rules, month, worker.workerType],
  );

  // The preview. It runs the shared function in the browser. It is never run on invalid input.
  useEffect(() => {
    if (!validation.ok) {
      setPreview({ kind: 'missing', problems: Object.values(validation.errors) });
      return;
    }
    let cancelled = false;
    setPreview({ kind: 'working' });
    void buildPayRun({
      inputs: validation.inputs,
      worker: { workerType: worker.workerType, startDate: worker.startDate, isGuard: worker.isGuard },
      advances: outstanding,
      rules,
      requirements,
      guards,
      today,
    }).then((built) => {
      if (cancelled) return;
      setPreview(built.ok ? { kind: 'ready', built: built.value } : { kind: 'errors', messages: built.errors.map((e) => e.message) });
    });
    return () => {
      cancelled = true;
    };
  }, [validation, worker, outstanding, rules, requirements, guards, today]);

  const wageView = useMemo(
    () => describeMinimumWageCheck({ rules, month, workerType: worker.workerType, components: payRunComponents(values), transportAnswer: worker.livesBeyond3kmNoTransport, separateAllowances }),
    [rules, month, worker.workerType, worker.livesBeyond3kmNoTransport, values, separateAllowances],
  );

  const set = (patch: Partial<PayRunValues>) => {
    setNotice(null);
    setValues((v) => ({ ...v, ...patch }));
  };
  const errors = submitted && !validation.ok ? validation.errors : {};
  const summary = Object.entries(errors).map(([key, message]) => ({ id: domId(key), message }));

  const holidayIndex = (ruleId: string) => values.holidays.findIndex((h) => h.ruleId === ruleId);

  async function saveDraft(e?: FormEvent) {
    e?.preventDefault();
    if (inFlight.current) return;
    setSubmitted(true);
    setError(null);
    setNotice(null);
    const checked = validatePayRunValues(values);
    if (!checked.ok) {
      document.getElementById(domId(checked.firstInvalid))?.focus();
      return;
    }
    inFlight.current = true;
    setBusy('save');
    try {
      const saved = await api.payRuns.saveDraft({ id: draftId, workerId: worker.id, inputs: checked.inputs });
      if (!saved.ok) setError(saved.message);
      else {
        setDraftId(saved.data.id);
        setNotice(copy.payRunPage.draftSaved);
      }
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  function askToFinalise() {
    setSubmitted(true);
    setError(null);
    setNotice(null);
    const checked = validatePayRunValues(values);
    if (!checked.ok) {
      document.getElementById(domId(checked.firstInvalid))?.focus();
      return;
    }
    if (preview.kind !== 'ready') {
      setError(preview.kind === 'working' ? copy.finalise.notReady : copy.payRun.errors.engineFailed);
      return;
    }
    setFinaliseMessage(null);
    setConfirming(true);
  }

  async function confirmFinalise() {
    if (finaliseInFlight.current || !validation.ok || preview.kind !== 'ready') return;
    finaliseInFlight.current = true;
    setFinalising(true);
    setFinaliseMessage(null);
    try {
      const done = await api.payRuns.finalise(worker.id, validation.inputs, preview.built.digest);
      if (!done.ok) setFinaliseMessage(done.message);
      else if (done.data.kind === 'changed') {
        // Show the server's figures and ask again. Nothing was stored.
        setPreview({ kind: 'ready', built: done.data.figures });
        setFinaliseMessage(done.data.message);
      } else onFinalised(done.data.payRunId);
    } finally {
      finaliseInFlight.current = false;
      setFinalising(false);
    }
  }

  async function deleteDraft() {
    if (inFlight.current || draftId === null) return;
    inFlight.current = true;
    setBusy('delete');
    setError(null);
    setNotice(null);
    try {
      const done = await api.payRuns.deleteDraft(draftId);
      if (!done.ok) setError(done.message);
      else {
        setDraftId(null);
        setNotice(copy.payRunPage.draftDeleted);
      }
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  const P = copy.payRun.fields;
  const wide = useWide();
  return (
    <div className="split">
    <form className="split-main" onSubmit={saveDraft} noValidate>
      {worker.workerType === 'shortTerm' ? <p role="note">{copy.workerList.shortTermNote}</p> : null}
      <ErrorSummary errors={summary} />
      {!start.hasPay ? <p role="note">{copy.payRunPage.noPayInForce}</p> : null}

      <KwachaField id="basic" label={P.basic} hint={copy.payRunPage.partMonthHint} value={values.basic} onChange={(v) => set({ basic: v })} error={errors.basic} />

      <h2>{copy.payRunPage.otherPayHeading}</h2>
      {values.otherPay.map((item, i) => (
        <div className="pay-item" key={`op${i}`}>
          <Field id={`otherPay-${i}-name`} label={P.otherPayName} error={errors[`otherPay.${i}.name`]}>
            {(aria) => (
              <input
                {...aria}
                type="text"
                autoComplete="off"
                value={item.name}
                onChange={(e) => set({ otherPay: values.otherPay.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
              />
            )}
          </Field>
          <KwachaField
            id={`otherPay-${i}-amount`}
            label={P.otherPayAmount}
            value={item.amount}
            onChange={(v) => set({ otherPay: values.otherPay.map((x, j) => (j === i ? { ...x, amount: v } : x)) })}
            error={errors[`otherPay.${i}.amount`]}
          />
          <button type="button" className="secondary" onClick={() => set({ otherPay: values.otherPay.filter((_, j) => j !== i) })}>
            {copy.payRunPage.removeOtherPay(i + 1)}
          </button>
        </div>
      ))}
      <p>
        <button type="button" className="secondary" onClick={() => set({ otherPay: [...values.otherPay, { name: '', amount: '' }] })}>
          {copy.payRunPage.addOtherPay}
        </button>
      </p>

      <h2>{copy.payRunPage.minimumWageHeading}</h2>
      <MinimumWageCheck view={wageView} />
      <p className="field-hint">{copy.payRunPage.minimumWagePartMonth}</p>

      <h2>{copy.payRunPage.holidaysHeading}</h2>
      <LawLink to="holidayPay" />
      {holidays.length === 0 ? <p>{copy.payRunPage.holidaysNone}</p> : null}
      {holidays.map((h) => {
        const index = holidayIndex(h.id);
        return (
          <div key={h.id}>
            <label className="choice">
              <input
                type="checkbox"
                checked={index >= 0}
                onChange={(e) =>
                  set({ holidays: e.target.checked ? [...values.holidays, { ruleId: h.id, hours: '' }] : values.holidays.filter((x) => x.ruleId !== h.id) })
                }
              />
              {copy.payRunPage.holidayChoice(h.name, h.date!)}
            </label>
            {index >= 0 ? (
              <Field id={`holidays-${index}-hours`} label={P.holidayHours} hint={copy.payRunPage.holidayHoursHint} error={errors[`holidays.${index}.hours`]}>
                {(aria) => (
                  <input
                    {...aria}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={values.holidays[index]!.hours}
                    onChange={(e) => set({ holidays: values.holidays.map((x, j) => (j === index ? { ...x, hours: e.target.value } : x)) })}
                  />
                )}
              </Field>
            ) : null}
          </div>
        );
      })}

      <h2>{copy.payRunPage.deductionsHeading}</h2>
      {values.deductions.map((item, i) => (
        <div className="pay-item" key={`d${i}`}>
          <Field id={`deductions-${i}-label`} label={P.deductionLabel} error={errors[`deductions.${i}.label`]}>
            {(aria) => (
              <input
                {...aria}
                type="text"
                autoComplete="off"
                value={item.label}
                onChange={(e) => set({ deductions: values.deductions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
              />
            )}
          </Field>
          <KwachaField
            id={`deductions-${i}-amount`}
            label={P.deductionAmount}
            value={item.amount}
            onChange={(v) => set({ deductions: values.deductions.map((x, j) => (j === i ? { ...x, amount: v } : x)) })}
            error={errors[`deductions.${i}.amount`]}
          />
          <button type="button" className="secondary" onClick={() => set({ deductions: values.deductions.filter((_, j) => j !== i) })}>
            {copy.payRunPage.removeDeduction(i + 1)}
          </button>
        </div>
      ))}
      <p>
        <button type="button" className="secondary" onClick={() => set({ deductions: [...values.deductions, { label: '', amount: '' }] })}>
          {copy.payRunPage.addDeduction}
        </button>
      </p>

      <h2>{copy.payRunPage.advancesHeading}</h2>
      {outstanding.length === 0 ? (
        <p>{copy.payRunPage.advancesNone}</p>
      ) : (
        <div>
          <ul>
            {outstanding.map((o) => {
              const a = advances.find((x) => x.id === o.id)!;
              return (
                <li key={o.id}>
                  {copy.payRunPage.advanceItem(a.amountNgwee, a.dateGiven, o.outstandingNgwee)}
                  {a.repayPerMonthNgwee ? ` ${copy.payRunPage.advanceRepay(a.repayPerMonthNgwee)}` : ''}
                </li>
              );
            })}
          </ul>
          <p className="field-hint">{copy.payRunPage.advancesHint}</p>
        </div>
      )}

      <Field id="reference" label={P.reference} hint={copy.payRunPage.referenceHint} error={errors.reference}>
        {(aria) => <input {...aria} type="text" autoComplete="off" value={values.reference} onChange={(e) => set({ reference: e.target.value })} />}
      </Field>

      <PayRunPreview state={preview} />

      {confirming ? <FinaliseDialog busy={finalising} message={finaliseMessage} onConfirm={() => void confirmFinalise()} onCancel={() => setConfirming(false)} /> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {confirming ? null : (
        <div className="row">
          <button type="submit" disabled={busy !== null}>
            {busy === 'save' ? copy.payRunPage.savingDraft : copy.payRunPage.saveDraft}
          </button>
          <button type="button" disabled={busy !== null || finalising} onClick={askToFinalise}>
            {copy.finalise.button}
          </button>
          {draftId !== null ? (
            <button type="button" className="secondary" disabled={busy !== null} onClick={() => void deleteDraft()}>
              {busy === 'delete' ? copy.payRunPage.deletingDraft : copy.payRunPage.deleteDraft}
            </button>
          ) : null}
        </div>
      )}
    </form>
      {wide ? (
        <aside className="split-aside">
          <FiguresPanel preview={preview} wage={wageView} />
        </aside>
      ) : null}
    </div>
  );
}