// The one shape the signed-in payslip and the public payslip both render. It is made from a stored final pay-run row
// only: the frozen names, the stored result and the stored rule copies. It never reads a live table.
import type { PayResult, StatutoryRule } from '@muntu/engine';
import type { PayRunRow } from './api';

export interface PayslipData {
  /** `YYYY-MM-01`. */
  month: string;
  /** The household name as it was when the pay run was finalised, or null. */
  employerName: string | null;
  workerName: string;
  workerRole: string;
  result: PayResult;
  rulesUsed: StatutoryRule[];
  paymentReference: string | null;
}

/** The payslip for a stored row, or `null` when the row is a draft or lacks its frozen figures. */
export function payslipFromRow(row: PayRunRow): PayslipData | null {
  if (row.status !== 'final' || row.result === null || row.rulesUsed === null || row.workerName === null || row.workerRole === null) return null;
  return {
    month: row.month,
    employerName: row.employerName,
    workerName: row.workerName,
    workerRole: row.workerRole,
    result: row.result,
    rulesUsed: row.rulesUsed,
    paymentReference: row.paymentReference,
  };
}