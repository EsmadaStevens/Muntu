'use client';

import { SCHEMES, monthRange, paidKey, type SchemeKey } from '@/lib/arrearsEstimate';
import { monthKeys, type ArrearsValues, type PeriodValues } from '@/lib/arrearsInput';
import { copy } from '@/lib/copy';
import { MONTH_NAMES } from '@/lib/dates';
import { KwachaField } from './KwachaField';

const A = copy.arrears;

export interface ArrearsFormProps {
  values: ArrearsValues;
  onValues: (values: ArrearsValues) => void;
  /** Errors by key (`fromMonth`, `toMonth`, `periods`, `periods.0.basic`...). */
  errors: Record<string, string>;
  /** The months to list ticks for: the checked range, or empty when the range is not valid yet. */
  range: { from: string; to: string } | null;
  paid: ReadonlySet<string>;
  onPaid: (paid: Set<string>) => void;
  /** The years that can be chosen. */
  years: number[];
}

function MonthYear({ id, label, year, month, years, error, onYear, onMonth }: {
  id: string;
  label: string;
  year: string;
  month: string;
  years: number[];
  error?: string;
  onYear: (v: string) => void;
  onMonth: (v: string) => void;
}) {
  const errorId = error ? `${id}-error` : undefined;
  const aria = error ? { 'aria-invalid': true as const, 'aria-describedby': errorId } : {};
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="row">
        <div className="field">
          <label htmlFor={`${id}`}>{A.fields.month}</label>
          <select id={id} {...aria} value={month} onChange={(e) => onMonth(e.target.value)}>
            <option value="">{A.fields.month}</option>
            {MONTH_NAMES.map((n, i) => (
              <option key={n} value={String(i + 1)}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-year`}>{A.fields.year}</label>
          <select id={`${id}-year`} {...aria} value={year} onChange={(e) => onYear(e.target.value)}>
            <option value="">{A.fields.year}</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>
      {error ? (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** The range, the pay periods and the "already paid" ticks. It checks nothing itself: the screen does, and passes the errors in. */
export function ArrearsForm({ values, onValues, errors, range, paid, onPaid, years }: ArrearsFormProps) {
  const set = (patch: Partial<ArrearsValues>) => onValues({ ...values, ...patch });
  const setPeriod = (i: number, patch: Partial<PeriodValues>) => set({ periods: values.periods.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const months = range ? monthRange(range.from, range.to) : [];
  const toggle = (key: string, on: boolean) => {
    const next = new Set(paid);
    if (on) next.add(key);
    else next.delete(key);
    onPaid(next);
  };

  return (
    <div>
      <MonthYear
        id="fromMonth"
        label={A.fields.fromMonth}
        year={values.fromYear}
        month={values.fromMonth}
        years={years}
        error={errors.fromMonth}
        onYear={(v) => set({ fromYear: v })}
        onMonth={(v) => set({ fromMonth: v })}
      />
      <MonthYear
        id="toMonth"
        label={A.fields.toMonth}
        year={values.toYear}
        month={values.toMonth}
        years={years}
        error={errors.toMonth}
        onYear={(v) => set({ toYear: v })}
        onMonth={(v) => set({ toMonth: v })}
      />

      <h2>{A.payHeading}</h2>
      <p className="field-hint">{A.payHint}</p>
      {errors.periods ? <p className="field-error">{errors.periods}</p> : null}
      {values.periods.some((p) => p.basic.trim() === '') && !errors.periods ? <p role="note">{A.earlierPayAsk}</p> : null}
      {values.periods.map((p, i) => (
        <div className="pay-item" key={i}>
          <h3>{A.periodHeading(i + 1)}</h3>
          <MonthYear
            id={`period-${i}-from`}
            label={A.fields.periodFrom}
            year={p.fromYear}
            month={p.fromMonth}
            years={years}
            error={errors[`periods.${i}.from`]}
            onYear={(v) => setPeriod(i, { fromYear: v })}
            onMonth={(v) => setPeriod(i, { fromMonth: v })}
          />
          <KwachaField id={`period-${i}-basic`} label={A.fields.basic} value={p.basic} onChange={(v) => setPeriod(i, { basic: v })} error={errors[`periods.${i}.basic`]} />
          <KwachaField id={`period-${i}-other`} label={A.fields.other} value={p.other} onChange={(v) => setPeriod(i, { other: v })} error={errors[`periods.${i}.other`]} />
          {values.periods.length > 1 ? (
            <button type="button" className="secondary" onClick={() => set({ periods: values.periods.filter((_, j) => j !== i) })}>
              {A.removePeriod(i + 1)}
            </button>
          ) : null}
        </div>
      ))}
      <p>
        <button
          type="button"
          className="secondary"
          onClick={() => set({ periods: [...values.periods, { fromYear: values.fromYear, fromMonth: values.fromMonth, basic: '', other: '' }] })}
        >
          {A.addPeriod}
        </button>
      </p>

      {months.length > 0 ? (
        <section>
          <h2>{A.paid.heading}</h2>
          <p className="field-hint">{A.paid.hint}</p>
          <div className="row">
            <button type="button" className="secondary" onClick={() => onPaid(new Set())}>
              {A.paid.none}
            </button>
            <button type="button" className="secondary" onClick={() => onPaid(new Set(months.flatMap(monthKeys)))}>
              {A.paid.everything}
            </button>
          </div>
          {months.map((month) => (
            <fieldset key={month}>
              <legend>{A.monthHeading(month)}</legend>
              {SCHEMES.map((scheme: SchemeKey) => (
                <label className="choice" key={scheme}>
                  <input type="checkbox" checked={paid.has(paidKey(month, scheme))} onChange={(e) => toggle(paidKey(month, scheme), e.target.checked)} aria-label={A.paid.tick(month, A.schemes[scheme])} />
                  {A.schemes[scheme]}
                </label>
              ))}
              <button type="button" className="secondary" aria-label={A.paid.tickAllFor(month)} onClick={() => onPaid(new Set([...paid, ...monthKeys(month)]))}>
                {A.paid.tickAll}
              </button>
            </fieldset>
          ))}
        </section>
      ) : null}
    </div>
  );
}