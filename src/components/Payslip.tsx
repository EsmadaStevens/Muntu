import { copy } from '@/lib/copy';
import type { PayslipData } from '@/lib/payslipData';
import { ResultLines } from './ResultLines';

// Presentational only: no hook, no context, no router, so the server can render it with `renderToStaticMarkup`
// for the public page. It shows the stored result and never calculates anything.

export function Payslip({ data }: { data: PayslipData }) {
  return (
    <article className="payslip">
      <h1>{copy.payslip.title}</h1>
      <p className="payslip-meta">{copy.payslip.month(data.month)}</p>
      {data.employerName !== null ? <p className="payslip-meta">{data.employerName}</p> : null}
      <p className="payslip-meta">{copy.payslip.worker(data.workerName, data.workerRole)}</p>
      <p className="payslip-record">{copy.payslip.signedRecord}</p>
      <ResultLines result={data.result} rulesUsed={data.rulesUsed} />
      {data.paymentReference !== null ? (
        <p>
          {copy.payslip.referenceLabel}: <span className="money">{data.paymentReference}</span>
        </p>
      ) : null}
      <p className="payslip-closing">{copy.payslip.closing}</p>
      <div className="print-only payslip-signatures">
        <p>
          {copy.payslip.employerSignature} <span className="sign-line" /> {copy.payslip.signatureDate} <span className="sign-line sign-date" />
        </p>
        <p>
          {copy.payslip.workerReceipt} <span className="sign-line" /> {copy.payslip.signatureDate} <span className="sign-line sign-date" />
        </p>
      </div>
    </article>
  );
}