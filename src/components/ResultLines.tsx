import type { PayResult, StatutoryRule } from '@muntu/engine';
import { Fragment } from 'react';
import { copy } from '@/lib/copy';
import { formatKwacha } from '@/lib/kwacha';
import { ruleLines } from '@/lib/ruleLabels';

// Presentational only: no hook, no context, no router. The signed-in payslip, the public payslip (rendered on the
// server) and the pay-run preview all use it, so the three always show the same lines.

type Amount = number | null;

/**
 * Everything taken from the worker's pay: the employee shares of contributions and fees, the other deductions that were taken, and the advances
 * taken. `null` when an employee share could not be worked out. Net pay is gross pay minus this.
 */
export function takenFromPay(result: PayResult): number | null {
  if (result.employeeStatutoryTotal === null) return null;
  return result.employeeStatutoryTotal + result.otherDeductions.reduce((s, d) => s + d.deducted, 0) + result.advances.reduce((s, a) => s + a.deducted, 0);
}

/** A figure, or the words that stand in for it. `missing` is "Rate not verified" for a share, "Not calculated" for a total. */
function Value({ amount, missing }: { amount: Amount; missing: 'rate' | 'total' }) {
  if (amount === null) return <span className="caution">{missing === 'rate' ? copy.payResult.rateNotVerified : copy.payResult.notCalculated}</span>;
  return <span className="money">{formatKwacha(amount)}</span>;
}

function Line({ label, note, amount, missing = 'total', total = false }: { label: string; note?: string; amount: Amount; missing?: 'rate' | 'total'; total?: boolean }) {
  return (
    <div className={total ? 'line line-total' : 'line'}>
      <dt>
        {label}
        {note ? <small className="line-note"> {note}</small> : null}
      </dt>
      <dd>
        <Value amount={amount} missing={missing} />
      </dd>
    </div>
  );
}

export interface ResultLinesProps {
  result: PayResult;
  /** The copies of the rules the result used, for the "rules dated" lines. */
  rulesUsed?: readonly StatutoryRule[] | null;
}

/** Every line of a stored or previewed result. A figure that is `null` shows "Rate not verified" or "Not calculated", never a number. */
export function ResultLines({ result, rulesUsed }: ResultLinesProps) {
  const holidayNotVerified = result.rateNotVerified.some((r) => r.kind === 'holidayPay');
  const holidayGuardNote = result.rateNotVerified.some((r) => r.kind === 'holidayPay' && r.reason === 'missing');
  const flags = result.flags;
  const totalTaken = takenFromPay(result);
  const advancesTaken = result.advances.reduce((sum, a) => sum + a.deducted, 0);
  const lines = rulesUsed ? ruleLines(rulesUsed, result) : [];
  const flagNotes = ([
    flags.netPayFloorReached ? copy.payResult.flags.netPayFloorReached : null,
    flags.deductionCapExceeded ? copy.payResult.flags.deductionCapExceeded : null,
    flags.deductionLimitNotVerified ? copy.payResult.flags.deductionLimitNotVerified : null,
    flags.employeeFeeSkippedZeroPay ? copy.payResult.flags.employeeFeeSkippedZeroPay : null,
  ] as (string | null)[]).filter((n): n is string => n !== null);

  return (
    <div>
      <h3>{copy.payResult.payHeading}</h3>
      <dl className="lines">
        <Line label={copy.payResult.basic} amount={result.basic} />
        {result.otherPay.map((p, i) => (
          <Line key={`op${i}`} label={p.name} amount={p.amount} />
        ))}
        {result.holidayPay.map((h) => (
          <Line key={h.ruleId} label={copy.payResult.holiday(h.name, h.date, h.hoursWorked)} amount={h.amount} />
        ))}
        {holidayNotVerified ? <Line label={copy.payResult.holidayPay} amount={null} missing="rate" /> : null}
        <Line label={copy.payResult.gross} amount={result.gross} total />
      </dl>
      {holidayGuardNote ? <p className="line-note">{copy.holidayGuardNote}</p> : null}

      {result.contributions.length > 0 ? (
        <section>
          <h3>{copy.payResult.contributionsHeading}</h3>
          {result.contributions.map((c) => (
            <div key={c.name}>
              <h4>{c.name}</h4>
              <dl className="lines">
                <Line label={copy.payResult.employeeShare} amount={c.employee.amount} missing="rate" />
                <Line label={copy.payResult.employerShare} note={copy.payResult.employerShareNote} amount={c.employer.amount} missing="rate" />
              </dl>
            </div>
          ))}
        </section>
      ) : null}

      {result.fixedFees.length > 0 ? (
        <section>
          <h3>{copy.payResult.feesHeading}</h3>
          <dl className="lines">
            {result.fixedFees.map((f) => (
              <Line key={`${f.ruleId}${f.party}`} label={copy.payResult.fee(f.name, f.party)} amount={f.amount} />
            ))}
          </dl>
        </section>
      ) : null}

      {result.otherDeductions.length > 0 ? (
        <section>
          <h3>{copy.payResult.deductionsHeading}</h3>
          <dl className="lines">
            {result.otherDeductions.map((d, i) => (
              <Fragment key={`od${i}`}>
                <Line label={copy.payResult.deductionAskedFor(d.label)} amount={d.requested} />
                <Line label={copy.payResult.deductionTaken(d.label)} amount={d.deducted} />
                {d.excess > 0 ? <Line label={copy.payResult.deductionExcess(d.label)} amount={d.excess} /> : null}
              </Fragment>
            ))}
          </dl>
        </section>
      ) : null}

      {result.advances.length > 0 ? (
        <section>
          <h3>{copy.payResult.advancesHeading}</h3>
          <dl className="lines">
            {result.advances.map((a, i) => (
              <Fragment key={a.id}>
                <Line label={copy.payResult.advanceOutstanding(i + 1)} amount={a.outstanding} />
                <Line label={copy.payResult.advanceDeducted(i + 1)} amount={a.deducted} />
                <Line label={copy.payResult.advanceCarried(i + 1)} amount={a.carriedForward} />
              </Fragment>
            ))}
          </dl>
        </section>
      ) : null}

      <h3>{copy.payResult.totalsHeading}</h3>
      <dl className="lines">
        {result.advances.length > 0 ? <Line label={copy.payResult.advancesTaken} amount={advancesTaken} /> : null}
        <Line label={copy.payResult.employeeTotal} amount={totalTaken} />
        <Line label={copy.payResult.net} amount={result.netPay} total />
        <Line label={copy.payResult.employerSharesTotal} amount={result.employerShareTotal} />
        <Line label={copy.payResult.employerTotalCost} amount={result.employerTotalCost} total />
      </dl>

      {flagNotes.length > 0 ? (
        <ul>
          {flagNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}

      {result.rateNotVerified.length > 0 ? (
        <section>
          <h3>{copy.payResult.rateNotVerifiedHeading}</h3>
          <ul>
            {result.rateNotVerified.map((r, i) => (
              <li key={`rnv${i}`}>{copy.payResult.rateNotVerifiedItem(r.name, r.party, r.reason)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {lines.length > 0 ? (
        <section>
          <h3>{copy.payResult.rulesHeading}</h3>
          <ul>
            {lines.map((l) => (
              <li key={`${l.label}|${l.dateIso}`}>{copy.payResult.rulesDated(l.label, l.dateIso)}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}