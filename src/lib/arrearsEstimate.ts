// The estimate of contributions that may not have been paid, month by month. Pure: the engine, the rules and the guards come in as
// arguments, so tests need no network. Every figure comes from the engine (contributions from `estimateArrears`, the Workers'
// Compensation fee from `calculatePay`); this file only picks the right month's pay and rules, adds whole-ngwee figures and sorts them.
// It never works out a penalty or interest.
import { calculatePay, estimateArrears, ngwee } from '@muntu/engine';
import type { PayChange, RuleRequirement, StatutoryRule } from '@muntu/engine';
import { withholdRules, type RateGuard } from './payRun';

export type SchemeKey = 'napsa' | 'nhima' | 'wcfcb';
export const SCHEMES: readonly SchemeKey[] = ['napsa', 'nhima', 'wcfcb'];

/** The rule names the three schemes go by in the rules and requirements. */
export const ZM_SCHEME_NAMES: Readonly<Record<SchemeKey, string>> = {
  napsa: 'NAPSA contribution',
  nhima: 'NHIMA contribution',
  wcfcb: "Workers' Compensation assessment",
};

export interface PayPeriod {
  /** `YYYY-MM-01`: the month this pay starts to apply. */
  from: string;
  basicNgwee: number;
  otherNgwee: number;
}

/**
 * - `estimated`: the engine gave a figure.
 * - `paid`: the employer ticked it. It is left out of every total.
 * - `gap`: the rate is missing or not verified. It is left out of every total.
 * - `error`: the engine could not work the month out. It is left out of every total.
 */
export type CellStatus = 'estimated' | 'paid' | 'gap' | 'error';

export interface Cell {
  status: CellStatus;
  /** Whole ngwee, or `null` unless `estimated`. Workers' Compensation has no employee share: it is 0 when estimated. */
  employee: number | null;
  employer: number | null;
}

export interface MonthEstimate {
  /** `YYYY-MM-01`. */
  month: string;
  /** The month's estimated schemes, employee and employer shares together (whole ngwee). 0 when none is estimated. */
  total: number;
  /** Basic plus other pay for the month, or `null` when the pay could not be read. */
  gross: number | null;
  cells: Record<SchemeKey, Cell>;
}

export interface ArrearsSummary {
  /** Employee and employer shares together. */
  total: number;
  employeeTotal: number;
  employerTotal: number;
  byScheme: Record<SchemeKey, { employee: number; employer: number }>;
  /** Months with at least one scheme in the total. */
  monthsIncluded: number;
  /** Schemes in months left out because the rate is missing or not verified. */
  leftOut: { month: string; scheme: SchemeKey }[];
  /** Schemes in months the engine could not work out. */
  errors: { month: string; scheme: SchemeKey }[];
  /** How many schemes (in all months) the employer ticked as paid. */
  paidCount: number;
  /** Months where the employer ticked all three schemes. */
  fullyPaidMonths: number;
  /** Schemes ticked as paid in months that are not fully paid. */
  otherPaidSchemes: number;
  /** Every scheme in every month was ticked as paid. */
  allPaid: boolean;
  /** Nothing is in the total, and not because everything was ticked as paid. */
  nothingCounted: boolean;
}

export interface ArrearsView {
  months: MonthEstimate[];
  summary: ArrearsSummary;
  /** The start dates (`YYYY-MM-DD`) of the rules each scheme's figures were worked out with. */
  ruleDates: Record<SchemeKey, string[]>;
}

export interface ArrearsArgs {
  workerType: 'regular' | 'shortTerm';
  /** `YYYY-MM-01`. */
  from: string;
  to: string;
  /** Sorted by `from`. The first starts on or before `from`. */
  periods: readonly PayPeriod[];
  /** Schemes the employer ticked as paid, as `YYYY-MM|napsa`. */
  paid: ReadonlySet<string>;
  rules: readonly StatutoryRule[];
  requirements: readonly RuleRequirement[];
  guards: readonly RateGuard[];
  schemeNames?: Readonly<Record<SchemeKey, string>>;
}

export const paidKey = (month: string, scheme: SchemeKey) => `${month.slice(0, 7)}|${scheme}`;

/** The months from `from` to `to`, both `YYYY-MM-01`, oldest first. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endY = Number(to.slice(0, 4));
  const endM = Number(to.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

const monthOf = (iso: string) => ({ year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) });
const failCell = (status: CellStatus): Cell => ({ status, employee: null, employer: null });
const allCells = (status: CellStatus): Record<SchemeKey, Cell> => ({ napsa: failCell(status), nhima: failCell(status), wcfcb: failCell(status) });

export function estimateForWorker(args: ArrearsArgs): ArrearsView {
  const names = args.schemeNames ?? ZM_SCHEME_NAMES;
  const scope = { employerType: 'household' as const, workerType: args.workerType };
  const ruleDates: Record<SchemeKey, Set<string>> = { napsa: new Set(), nhima: new Set(), wcfcb: new Set() };
  const dateOf = (ruleId: string | null) => args.rules.find((r) => r.id === ruleId)?.effectiveFrom;
  const months: MonthEstimate[] = [];

  for (const month of monthRange(args.from, args.to)) {
    const period = [...args.periods].reverse().find((p) => p.from.slice(0, 7) <= month.slice(0, 7));
    const gross = period ? period.basicNgwee + period.otherNgwee : null;
    let cells: Record<SchemeKey, Cell>;

    if (!period || gross === null || !Number.isSafeInteger(gross) || !Number.isSafeInteger(period.basicNgwee) || period.basicNgwee < 0 || period.otherNgwee < 0 || !Number.isSafeInteger(period.otherNgwee)) {
      cells = allCells('error');
      months.push(withTotal({ month, gross: null, cells: applyPaid(cells, month, args.paid) }));
      continue;
    }

    try {
      const m = monthOf(month);
      const rules = withholdRules(args.rules, args.guards, { month, gross });
      const otherPay = period.otherNgwee > 0 ? [{ name: 'Other pay', amount: ngwee(period.otherNgwee) }] : [];
      const history: PayChange[] = [{ from: monthOf(period.from), basic: ngwee(period.basicNgwee), otherPay }];
      // The history is one entry that applies to this month: the engine then reads that month's pay from it.
      const est = estimateArrears(history.map((h) => ({ ...h, from: m })), rules, m, m, scope, { requirements: [...args.requirements] });
      cells = { napsa: failCell('error'), nhima: failCell('error'), wcfcb: failCell('error') };

      if (est.ok) {
        const row = est.value.months[0]!;
        for (const key of ['napsa', 'nhima'] as const) {
          const line = row.contributions.find((c) => c.name === names[key]);
          if (!line) cells[key] = failCell('gap');
          else if (line.employee.amount === null || line.employer.amount === null) cells[key] = failCell('gap');
          else {
            cells[key] = { status: 'estimated', employee: line.employee.amount, employer: line.employer.amount };
            for (const share of [line.employee, line.employer]) {
              const d = dateOf(share.ruleId);
              if (d) ruleDates[key].add(d);
            }
          }
        }
      }

      const pay = calculatePay({ employerType: 'household', workerType: args.workerType, basic: ngwee(period.basicNgwee), otherPay }, rules, m, {
        requirements: [...args.requirements],
      });
      if (pay.ok) {
        const fee = pay.value.fixedFees.find((f) => f.name === names.wcfcb && f.party === 'employer');
        const unverified = pay.value.rateNotVerified.some((r) => r.kind === 'fixedFee' && r.name === names.wcfcb);
        if (fee && !unverified) {
          cells.wcfcb = { status: 'estimated', employee: 0, employer: fee.amount };
          const d = dateOf(fee.ruleId);
          if (d) ruleDates.wcfcb.add(d);
        } else cells.wcfcb = failCell('gap');
      }
    } catch {
      cells = allCells('error');
    }
    months.push(withTotal({ month, gross, cells: applyPaid(cells, month, args.paid) }));
  }

  return { months, summary: summarise(months), ruleDates: { napsa: [...ruleDates.napsa].sort(), nhima: [...ruleDates.nhima].sort(), wcfcb: [...ruleDates.wcfcb].sort() } };
}

function withTotal(m: Omit<MonthEstimate, 'total'>): MonthEstimate {
  let total = 0;
  for (const key of SCHEMES) {
    const c = m.cells[key];
    if (c.status === 'estimated') total += (c.employee ?? 0) + (c.employer ?? 0);
  }
  return { ...m, total };
}

/** A scheme ticked as paid is left out of that month, whatever the engine said. */
function applyPaid(cells: Record<SchemeKey, Cell>, month: string, paid: ReadonlySet<string>): Record<SchemeKey, Cell> {
  const out = { ...cells };
  for (const key of SCHEMES) if (paid.has(paidKey(month, key))) out[key] = failCell('paid');
  return out;
}

function summarise(months: readonly MonthEstimate[]): ArrearsSummary {
  const by: Record<SchemeKey, { employee: bigint; employer: bigint }> = {
    napsa: { employee: 0n, employer: 0n },
    nhima: { employee: 0n, employer: 0n },
    wcfcb: { employee: 0n, employer: 0n },
  };
  const leftOut: ArrearsSummary['leftOut'] = [];
  const errors: ArrearsSummary['errors'] = [];
  let paidCount = 0;
  let fullyPaidMonths = 0;
  let cellCount = 0;
  let included = 0;
  let counted = 0;
  for (const m of months) {
    let any = false;
    if (SCHEMES.every((key) => m.cells[key].status === 'paid')) fullyPaidMonths += 1;
    for (const key of SCHEMES) {
      const c = m.cells[key];
      cellCount += 1;
      if (c.status === 'paid') paidCount += 1;
      else if (c.status === 'gap') leftOut.push({ month: m.month, scheme: key });
      else if (c.status === 'error') errors.push({ month: m.month, scheme: key });
      else {
        by[key].employee += BigInt(c.employee ?? 0);
        by[key].employer += BigInt(c.employer ?? 0);
        any = true;
        counted += 1;
      }
    }
    if (any) included += 1;
  }
  const num = (v: bigint) => {
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('The total is too large to show exactly.');
    return Number(v);
  };
  const employee = by.napsa.employee + by.nhima.employee + by.wcfcb.employee;
  const employer = by.napsa.employer + by.nhima.employer + by.wcfcb.employer;
  const allPaid = cellCount > 0 && paidCount === cellCount;
  return {
    total: num(employee + employer),
    employeeTotal: num(employee),
    employerTotal: num(employer),
    byScheme: {
      napsa: { employee: num(by.napsa.employee), employer: num(by.napsa.employer) },
      nhima: { employee: num(by.nhima.employee), employer: num(by.nhima.employer) },
      wcfcb: { employee: num(by.wcfcb.employee), employer: num(by.wcfcb.employer) },
    },
    monthsIncluded: included,
    leftOut,
    errors,
    paidCount,
    fullyPaidMonths,
    otherPaidSchemes: paidCount - fullyPaidMonths * SCHEMES.length,
    allPaid,
    nothingCounted: counted === 0 && !allPaid,
  };
}
/** A line of the month-by-month list: one month, or a run of months that were all marked as paid in every scheme. */
export type MonthRow = { kind: 'month'; month: MonthEstimate } | { kind: 'paid'; from: string; to: string; count: number };

/** The months as rows. Consecutive months that are fully paid (all three schemes ticked) become one row. */
export function monthRows(months: readonly MonthEstimate[]): MonthRow[] {
  const rows: MonthRow[] = [];
  for (const m of months) {
    const fullyPaid = SCHEMES.every((key) => m.cells[key].status === 'paid');
    const last = rows[rows.length - 1];
    if (fullyPaid && last && last.kind === 'paid' && nextMonth(last.to) === m.month) {
      last.to = m.month;
      last.count += 1;
    } else if (fullyPaid) rows.push({ kind: 'paid', from: m.month, to: m.month, count: 1 });
    else rows.push({ kind: 'month', month: m });
  }
  return rows;
}

const nextMonth = (iso: string): string => monthRange(iso, `${Number(iso.slice(0, 4)) + 1}-12-01`)[1]!;

/** The schemes left out for a gap, with consecutive months of one scheme joined: "NHIMA, March 2025 to May 2025". */
export function groupGaps(leftOut: readonly { month: string; scheme: SchemeKey }[]): { scheme: SchemeKey; from: string; to: string; count: number }[] {
  const out: { scheme: SchemeKey; from: string; to: string; count: number }[] = [];
  for (const scheme of SCHEMES) {
    const months = leftOut.filter((x) => x.scheme === scheme).map((x) => x.month).sort();
    let run: { scheme: SchemeKey; from: string; to: string; count: number } | null = null;
    for (const month of months) {
      if (run && nextMonth(run.to) === month) {
        run.to = month;
        run.count += 1;
      } else {
        run = { scheme, from: month, to: month, count: 1 };
        out.push(run);
      }
    }
  }
  return out;
}
