'use client';

import { useState } from 'react';
import { SCHEMES, monthRange, paidKey, type SchemeKey } from '@/lib/arrearsEstimate';
import { monthKeys, type ArrearsValues, type PeriodValues } from '@/lib/arrearsInput';
import { copy } from '@/lib/copy';
import { MONTH_NAMES, formatMonth } from '@/lib/dates';
import { formatKwacha, parseKwacha } from '@/lib/kwacha';
import { KwachaField } from './KwachaField';

const A = copy.arrears;

export type PaidMode = 'none' | 'all' | 'some';

export interface ArrearsFormProps {
  values: ArrearsValues;
  onValues: (values: ArrearsValues) => void;
  /** Errors by key (`fromMonth`, `toMonth`, `periods`, `periods.0.basic`...). */
  errors: Record<string, string>;
  /** The months to list ticks for: the checked range, or empty when the range is not valid yet. */
  range: { from: string; to: string } | null;
  paid: ReadonlySet<string>;
  onPaid: (paid: Set<string>) => void;
  /** None (default), All, or Some months: only Some months shows the tick table. */
  paidMode: PaidMode;
  onPaidMode: (mode: PaidMode) => void;
  /** This year: its group of the tick table starts open, the others closed. */
  currentYear: number;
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
export function ArrearsForm({ values, onValues, errors, range, paid, onPaid, paidMode, onPaidMode, currentYear, years }: ArrearsFormProps) {
  // Pay periods that arrive filled in (from the worker's pay) show as one line. Periods the user adds or edits stay open.
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set(values.periods.flatMap((p, i) => (p.basic.trim() !== '' && !p.assumed ? [i] : []))));
  const set = (patch: Partial<ArrearsValues>) => onValues({ ...values, ...patch });
  const setPeriod = (i: number, patch: Partial<PeriodValues>) => set({ periods: values.periods.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const months = range ? monthRange(range.from, range.to) : [];
  const periodStart = (p: PeriodValues) => `${p.fromYear}-${p.fromMonth.padStart(2, '0')}-01`;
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
      {values.periods.map((p, i) => {
        const basic = parseKwacha(p.basic);
        const other = parseKwacha(p.other);
        const hasError = Object.keys(errors).some((k) => k.startsWith(`periods.${i}.`));
        if (collapsed.has(i) && basic.ok && p.fromYear !== '' && p.fromMonth !== '' && !hasError) {
          return (
            <p className="pay-line" key={i}>
              {A.periodLine(formatKwacha(basic.ngwee + (other.ok ? other.ngwee : 0)), periodStart(p))} {'\u00b7'}{' '}
              <button type="button" className="link" aria-label={A.editPeriod(i + 1)} onClick={() => setCollapsed(new Set([...collapsed].filter((c) => c !== i)))}>
                {A.edit}
              </button>
            </p>
          );
        }
        return (
          <div className="pay-item" key={i}>
            <h3>{A.periodHeading(i + 1)}</h3>
            {p.assumed ? <p className="field-hint">{A.assumedPayNote}</p> : null}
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
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  set({ periods: values.periods.filter((_, j) => j !== i) });
                  setCollapsed(new Set([...collapsed].filter((c) => c !== i).map((c) => (c > i ? c - 1 : c))));
                }}
              >
                {A.removePeriod(i + 1)}
              </button>
            ) : null}
          </div>
        );
      })}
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
          <fieldset>
            <legend>{A.paid.question}</legend>
            {(['none', 'all', 'some'] as const).map((m) => (
              <label className="choice" key={m}>
                <input type="radio" name="paidMode" value={m} checked={paidMode === m} onChange={() => onPaidMode(m)} />
                {A.paid.modes[m]}
              </label>
            ))}
          </fieldset>
          {paidMode === 'some' ? (
            <div>
              <h2>{A.paid.heading}</h2>
              <p className="field-hint">{A.paid.hint}</p>
              {[...new Set(months.map((m) => Number(m.slice(0, 4))))].map((year) => {
                const inYear = months.filter((m) => Number(m.slice(0, 4)) === year);
                const keys = inYear.flatMap(monthKeys);
                const ticked = keys.filter((k) => paid.has(k)).length;
                const openYear = months.some((m) => Number(m.slice(0, 4)) === currentYear) ? currentYear : Number(months[months.length - 1]!.slice(0, 4));
                return (
                  <div className="paid-year" key={year}>
                    <label className="choice">
                      <input
                        type="checkbox"
                        checked={ticked === keys.length}
                        onChange={(e) => {
                          const next = new Set(paid);
                          for (const k of keys) {
                            if (e.target.checked) next.add(k);
                            else next.delete(k);
                          }
                          onPaid(next);
                        }}
                      />
                      {A.paid.tickYear(year)}
                    </label>
                    <details className="paid-year-details" open={year === openYear}>
                      <summary>{A.paid.yearSummary(year, ticked, keys.length)}</summary>
                      <table className="paid-table" aria-label={`${A.paid.tableCaption}, ${year}`}>
                        <thead>
                          <tr>
                            <th scope="col">{A.paid.monthColumn}</th>
                            {SCHEMES.map((scheme: SchemeKey) => (
                              <th scope="col" key={scheme}>
                                {A.schemes[scheme]}
                              </th>
                            ))}
                            <th scope="col">{A.paid.all}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {inYear.map((month) => (
                            <tr key={month}>
                              <th scope="row">{formatMonth(month)}</th>
                              {SCHEMES.map((scheme: SchemeKey) => (
                                <td key={scheme}>
                                  <input type="checkbox" checked={paid.has(paidKey(month, scheme))} onChange={(e) => toggle(paidKey(month, scheme), e.target.checked)} aria-label={A.paid.tick(month, A.schemes[scheme])} />
                                </td>
                              ))}
                              <td>
                                <input
                                  type="checkbox"
                                  checked={monthKeys(month).every((k) => paid.has(k))}
                                  aria-label={A.paid.tickAllFor(month)}
                                  onChange={(e) => {
                                    const next = new Set(paid);
                                    for (const k of monthKeys(month)) {
                                      if (e.target.checked) next.add(k);
                                      else next.delete(k);
                                    }
                                    onPaid(next);
                                  }}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </details>
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}