import { Fragment } from 'react';
import { SCHEMES, groupGaps, monthRows, type ArrearsView, type Cell, type SchemeKey } from '@/lib/arrearsEstimate';
import { copy } from '@/lib/copy';
import { formatKwacha } from '@/lib/kwacha';

// Presentational only: no hook, no context, no router. It shows what the estimate gave and works nothing out. On screen the month-by-month
// detail sits behind a closed <details>. On paper the detail is hidden and one compact table is shown instead. The article carries the
// payslip's class (plus `estimate`), so the payslip's print rules apply.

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

/** One cell of the compact table: the scheme's two shares together, or the short words. */
function TableCell({ cell }: { cell: Cell }) {
  if (cell.status === 'estimated') return <td className="money">{formatKwacha((cell.employee ?? 0) + (cell.employer ?? 0))}</td>;
  if (cell.status === 'paid') return <td>{A.table.paidShort}</td>;
  return (
    <td>
      <span className="caution">{cell.status === 'gap' ? A.table.gapShort : A.table.errorShort}</span>
    </td>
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
  const rows = monthRows(view.months);
  const gaps = groupGaps(s.leftOut);
  const errorGaps = groupGaps(s.errors);
  return (
    <article className="payslip estimate">
      <h1>{A.heading(workerName)}</h1>
      <p className="payslip-meta">{A.rangeLine(from, to)}</p>
      <p className="print-only">{A.printRange(from, to, s.fullyPaidMonths, s.otherPaidSchemes)}</p>

      <section className="estimate-summary">
        <h2>{A.summary.heading}</h2>
        {s.allPaid ? <p>{A.summary.allPaid}</p> : s.nothingCounted ? <p>{A.summary.nothingCounted}</p> : null}
        {s.allPaid ? null : <>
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

        {gaps.length > 0 ? (
          <div>
            <h3>{A.summary.leftOutHeading}</h3>
            <ul>
              {gaps.map((g) => (
                <li key={`${g.scheme}${g.from}`}>{A.summary.leftOutItem(schemeName(g.scheme), g.from, g.to, g.count)}</li>
              ))}
            </ul>
            <p>{A.summary.leftOutNote}</p>
          </div>
        ) : null}
        {errorGaps.length > 0 ? (
          <div>
            <h3>{A.summary.errorsHeading}</h3>
            <ul>
              {errorGaps.map((g) => (
                <li key={`${g.scheme}${g.from}`}>{A.summary.leftOutItem(schemeName(g.scheme), g.from, g.to, g.count)}</li>
              ))}
            </ul>
            <p>{A.summary.leftOutNote}</p>
          </div>
        ) : null}
        {s.paidCount > 0 && !s.allPaid ? <p>{A.summary.markedPaid(s.fullyPaidMonths, s.otherPaidSchemes)}</p> : null}
        <p className="estimate-penalty">{A.penalty}</p>
        </>}
      </section>

      {s.allPaid ? null : <>
      <details className="no-print estimate-details">
        <summary>{A.monthByMonth}</summary>
        {rows.map((row) =>
          row.kind === 'paid' ? (
            <p key={row.from} className="estimate-paid-run">
              {A.paidRun(row.from, row.to)}
            </p>
          ) : (
            <section className="estimate-month" key={row.month.month}>
              <h3>{A.monthHeading(row.month.month)}</h3>
              {row.month.gross !== null ? <p className="line-note">{A.grossUsed(row.month.gross)}</p> : null}
              {SCHEMES.map((key) => (
                <div key={key}>
                  <h4>{schemeName(key)}</h4>
                  <CellLines scheme={key} cell={row.month.cells[key]} />
                </div>
              ))}
            </section>
          ),
        )}
      </details>

      <table className="print-only estimate-table">
        <caption>{A.table.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{A.table.month}</th>
            {SCHEMES.map((key) => (
              <th scope="col" key={key}>
                {schemeName(key)}
              </th>
            ))}
            <th scope="col">{A.table.total}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) =>
            row.kind === 'paid' ? (
              <tr key={row.from}>
                <td colSpan={5}>{A.paidRun(row.from, row.to)}</td>
              </tr>
            ) : (
              <tr key={row.month.month}>
                <th scope="row">{A.monthHeading(row.month.month)}</th>
                {SCHEMES.map((key) => (
                  <TableCell key={key} cell={row.month.cells[key]} />
                ))}
                <td className="money">{formatKwacha(row.month.total)}</td>
              </tr>
            ),
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{A.summary.total}</th>
            {SCHEMES.map((key) => (
              <td className="money" key={key}>
                {formatKwacha(s.byScheme[key].employee + s.byScheme[key].employer)}
              </td>
            ))}
            <td className="money">{formatKwacha(s.total)}</td>
          </tr>
        </tfoot>
      </table>
      </>}

      {/* On screen the rules sit behind a closed toggle; on paper they print in full. */}
      <details className="rules-details no-print">
        <summary>{A.ratesToggle}</summary>
        <h3>{A.ratesHeading}</h3>
        <ul>
          {SCHEMES.flatMap((key) => view.ruleDates[key].map((d) => <li key={`${key}${d}`}>{A.rulesDated(schemeName(key), d)}</li>))}
        </ul>
      </details>
      <section className="print-only">
        <h3>{A.ratesHeading}</h3>
        <ul>
          {SCHEMES.flatMap((key) => view.ruleDates[key].map((d) => <li key={`p${key}${d}`}>{A.rulesDated(schemeName(key), d)}</li>))}
        </ul>
      </section>
      <p className="payslip-closing">{A.closing}</p>
    </article>
  );
}