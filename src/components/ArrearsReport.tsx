import { Fragment } from 'react';
import { SCHEMES, type ArrearsView, type Cell, type SchemeKey } from '@/lib/arrearsEstimate';
import { copy } from '@/lib/copy';
import { formatKwacha } from '@/lib/kwacha';

// Presentational only: no hook, no context, no router. It shows what the estimate gave and works nothing out. On paper it uses the
// payslip's print rules (it carries the same `payslip` class, plus `estimate`).

const A = copy.arrears;
const schemeName = (key: SchemeKey) => A.schemes[key];

function Line({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="line">
      <dt>{label}</dt>
      <dd>
        <span className="money">{formatKwacha(amount)}</span>
      </dd>
    </div>
  );
}

function Note({ children, caution = false }: { children: string; caution?: boolean }) {
  return (
    <div className="line">
      <dt>{caution ? <span className="caution">{children}</span> : children}</dt>
    </div>
  );
}

function CellLines({ scheme, cell }: { scheme: SchemeKey; cell: Cell }) {
  if (cell.status === 'estimated') {
    return (
      <dl className="lines">
        {scheme === 'wcfcb' ? null : <Line label={A.employeeShare} amount={cell.employee ?? 0} />}
        <Line label={A.employerShare} amount={cell.employer ?? 0} />
      </dl>
    );
  }
  return (
    <dl className="lines">
      {cell.status === 'gap' ? <Note caution>{A.rateNotVerified}</Note> : cell.status === 'paid' ? <Note>{A.markedPaid}</Note> : <Note caution>{A.errors.engine}</Note>}
    </dl>
  );
}

export interface ArrearsReportProps {
  workerName: string;
  /** `YYYY-MM-01`. */
  from: string;
  to: string;
  view: ArrearsView;
}

export function ArrearsReport({ workerName, from, to, view }: ArrearsReportProps) {
  const s = view.summary;
  return (
    <article className="payslip estimate">
      <h1>{A.heading(workerName)}</h1>
      <p className="payslip-meta">{A.rangeLine(from, to)}</p>
      <p className="print-only">{A.printRange(from, to, s.paidCount)}</p>

      <section className="estimate-summary">
        <h2>{A.summary.heading}</h2>
        {s.allPaid ? (
          <p>{A.summary.allPaid}</p>
        ) : s.nothingCounted ? (
          <p>{A.summary.nothingCounted}</p>
        ) : null}
        <p className="estimate-headline">{A.summary.headline(s.total)}</p>
        <p>{A.summary.monthsIncluded(s.monthsIncluded)}</p>

        <h3>{A.summary.bySchemeHeading}</h3>
        <dl className="lines">
          {SCHEMES.map((key) => (
            <Fragment key={key}>
              {key === 'wcfcb' ? null : <Line label={`${A.summary.byScheme(schemeName(key))}: ${A.employeeShare}`} amount={s.byScheme[key].employee} />}
              <Line label={`${A.summary.byScheme(schemeName(key))}: ${A.employerShare}`} amount={s.byScheme[key].employer} />
            </Fragment>
          ))}
          <div className="line line-total">
            <dt>{A.summary.employeeTotal}</dt>
            <dd>
              <span className="money">{formatKwacha(s.employeeTotal)}</span>
            </dd>
          </div>
          <div className="line line-total">
            <dt>{A.summary.employerTotal}</dt>
            <dd>
              <span className="money">{formatKwacha(s.employerTotal)}</span>
            </dd>
          </div>
        </dl>

        {s.leftOut.length > 0 ? (
          <div>
            <h3>{A.summary.leftOutHeading}</h3>
            <ul>
              {s.leftOut.map((x) => (
                <li key={`${x.month}${x.scheme}`}>{A.summary.leftOutItem(x.month, schemeName(x.scheme))}</li>
              ))}
            </ul>
            <p>{A.summary.leftOutNote}</p>
          </div>
        ) : null}
        {s.errors.length > 0 ? (
          <div>
            <h3>{A.summary.errorsHeading}</h3>
            <ul>
              {s.errors.map((x) => (
                <li key={`${x.month}${x.scheme}`}>{A.summary.leftOutItem(x.month, schemeName(x.scheme))}</li>
              ))}
            </ul>
            <p>{A.summary.leftOutNote}</p>
          </div>
        ) : null}
        {s.paidCount > 0 && !s.allPaid ? <p>{A.summary.markedPaid(s.paidCount)}</p> : null}
        <p className="estimate-penalty">{A.penalty}</p>
      </section>

      {view.months.map((m) => (
        <section className="estimate-month" key={m.month}>
          <h3>{A.monthHeading(m.month)}</h3>
          {m.gross !== null ? <p className="line-note">{A.grossUsed(m.gross)}</p> : null}
          {SCHEMES.map((key) => (
            <div key={key}>
              <h4>{schemeName(key)}</h4>
              <CellLines scheme={key} cell={m.cells[key]} />
            </div>
          ))}
        </section>
      ))}

      <section>
        <h3>{A.ratesHeading}</h3>
        <ul>
          {SCHEMES.flatMap((key) => view.ruleDates[key].map((d) => <li key={`${key}${d}`}>{A.rulesDated(schemeName(key), d)}</li>))}
        </ul>
      </section>
      <p className="payslip-closing">{A.closing}</p>
    </article>
  );
}