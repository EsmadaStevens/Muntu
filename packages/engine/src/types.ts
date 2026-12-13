// Public types for the Muntu payroll engine.
// Everything here is plain JSON data. Money is a whole number of ngwee (K1.00 = 100).

declare const ngweeBrand: unique symbol;

/**
 * A whole number of ngwee (K1.00 = 100), as a safe integer.
 * The brand stops a plain `number` (for example a kwacha amount with decimals)
 * being passed as money by mistake. Use `ngwee()` or a validator to create one.
 */
export type Money = number & { readonly [ngweeBrand]: 'ngwee' };

/** An exact decimal written as a string, such as "0.05" or "2". Up to 6 decimal places. */
export type Decimal = string;

/** A calendar date as `YYYY-MM-DD`. The engine never uses a `Date` object. */
export type IsoDate = string;

/** A calendar month. `month` is 1 to 12. Always passed in, never read from a clock. */
export interface Month {
  year: number;
  month: number;
}

export type EmployerType = 'household' | 'business';
export type WorkerType = 'regular' | 'shortTerm';
export type Party = 'employee' | 'employer';
export type CalculationBasis = 'basic' | 'gross';

export type RuleKind =
  | 'contribution'
  | 'minimumWage'
  | 'fixedFee'
  | 'payeBands'
  | 'publicHoliday'
  | 'holidayPay'
  | 'maxDeduction';

/** Which employer types and worker categories a rule applies to. Neither list may be empty. */
export interface AppliesTo {
  employerTypes: EmployerType[];
  workerTypes: WorkerType[];
}

/** One band of a `payeBands` rule. Stored as data only. The engine does not apply it in v1. */
export interface Band {
  from: Money;
  to?: Money;
  rate: Decimal;
}

/** One named monthly minimum in a `minimumWage` rule, for example `basic` or `transport`. */
export interface MinimumComponent {
  name: string;
  minimum: Money;
}

/**
 * One version of a statutory rule. Rules are data, not code, and the list is append-only:
 * end a rule with `effectiveTo` and add a new version with a new `id`.
 * `name` is the stable key shared by all versions of the same rule.
 */
export interface StatutoryRule {
  id: string;
  name: string;
  kind: RuleKind;
  /** Required for `contribution` and `fixedFee`. */
  party?: Party;
  /** A share from 0 to 1, as an exact decimal. */
  rate?: Decimal;
  fixedAmount?: Money;
  /** Monthly cap on the base a contribution is calculated on. */
  ceiling?: Money;
  bands?: Band[];
  components?: MinimumComponent[];
  calculationBasis?: CalculationBasis;
  appliesTo: AppliesTo;
  /** First day of a month. */
  effectiveFrom: IsoDate;
  /** Last day of a month, inclusive. Absent means no end date. */
  effectiveTo?: IsoDate;
  sourceUrl: string;
  verified: boolean;
  verifiedAt?: IsoDate;
  verifiedBy?: string;
  /** `holidayPay`: a factor of 0 or more, as an exact decimal. */
  multiplier?: Decimal;
  /** `holidayPay`: the working week, in whole hours. */
  hoursPerWeek?: number;
  /** `holidayPay`: default hours for a worked holiday. */
  standardDayHours?: Decimal;
  /** `publicHoliday`: the date of the holiday. */
  date?: IsoDate;
}

/** A rule that must be in force for a kind of employer and worker. Data, not code. */
export interface RuleRequirement {
  kind: RuleKind;
  name: string;
  party?: Party;
  appliesTo: AppliesTo;
}

export interface NamedAmount {
  name: string;
  amount: Money;
}

export interface PayInput {
  employerType: EmployerType;
  workerType: WorkerType;
  basic: Money;
  /** Other pay, such as a transport allowance. */
  otherPay?: NamedAmount[];
  /** Public holidays worked this month, by `publicHoliday` rule id. */
  holidaysWorked?: { ruleId: string; hoursWorked?: Decimal }[];
  otherDeductions?: { label: string; amount: Money }[];
  advances?: { id: string; outstanding: Money }[];
}

/** Which employer type and worker category a check or estimate is for. */
export interface Scope {
  employerType: EmployerType;
  workerType: WorkerType;
}

/** A pay breakdown for the minimum-wage check: named monthly components, such as `basic`. */
export interface PayBreakdown {
  components: Record<string, Money>;
}

/** One change in pay history, for example "K1,000 from March 2023". */
export interface PayChange {
  from: Month;
  basic: Money;
  otherPay?: NamedAmount[];
}

export interface CalcOptions {
  requirements: RuleRequirement[];
  /** Rule ids recorded with a saved result, for frozen recalculation. */
  recordedRuleIds?: string[];
}

/** Why a figure could not be calculated. */
export interface RateNotVerified {
  kind: RuleKind;
  name: string;
  party: Party | null;
  reason: 'missing' | 'unverified';
  /** Set when the reason is `unverified`. */
  ruleId: string | null;
}

/** One side of a contribution. All three are `null` when no verified rule could be used. */
export interface Share {
  ruleId: string | null;
  base: Money | null;
  amount: Money | null;
}

/**
 * One contribution, by name, with each party's share.
 * A share is `null` when a rule for that party is missing or unverified (see `rateNotVerified`).
 * When no rule for that party exists and none is required, nothing applies: the amount is 0
 * and `ruleId` and `base` are `null`.
 */
export interface ContributionLine {
  name: string;
  employee: Share;
  employer: Share;
}

/** Pay for one public holiday that was worked. The hourly rate is never rounded or shown. */
export interface HolidayLine {
  /** The id of the `publicHoliday` rule. */
  ruleId: string;
  name: string;
  date: IsoDate;
  hoursWorked: Decimal;
  amount: Money;
}

export interface FeeLine {
  name: string;
  party: Party;
  ruleId: string;
  amount: Money;
}

/** The rules chosen for one month, employer type and worker category. */
export interface Selection {
  month: Month;
  /** Verified rules in force that apply. These are the only rules the engine uses. */
  rules: StatutoryRule[];
  /** The ids of `rules`, sorted. */
  ruleIds: string[];
  /** Rules that are in force but unverified, and required rules that are missing. */
  rateNotVerified: RateNotVerified[];
}

export interface PayResult {
  month: Month;
  employerType: EmployerType;
  workerType: WorkerType;
  basic: Money;
  otherPay: NamedAmount[];
  holidayPay: HolidayLine[];
  gross: Money;
  contributions: ContributionLine[];
  fixedFees: FeeLine[];
  otherDeductions: { label: string; requested: Money; deducted: Money; excess: Money }[];
  advances: { id: string; outstanding: Money; deducted: Money; carriedForward: Money }[];
  deductionCap: { ruleId: string; amount: Money } | null;
  flags: {
    deductionCapExceeded: boolean;
    netPayFloorReached: boolean;
    deductionLimitNotVerified: boolean;
    /** True when gross pay was zero and a verified employee-party fixed fee in force was not charged (R7.7). */
    employeeFeeSkippedZeroPay: boolean;
  };
  employeeStatutoryTotal: Money | null;
  netPay: Money | null;
  employerShareTotal: Money | null;
  employerTotalCost: Money | null;
  rateNotVerified: RateNotVerified[];
  /** Sorted and unique. */
  ruleIdsUsed: string[];
}

/** The result of `checkMinimumWage`. There is a verdict only when a verified minimum-wage rule applies. */
export type MinimumWageResult =
  | { status: 'pass'; ruleId: string }
  | {
      status: 'shortfall';
      ruleId: string;
      /** Only the components that fall short. Empty when only the total is short. */
      components: { name: string; minimum: Money; paid: Money; shortfall: Money }[];
      total: { minimum: Money; paid: Money; shortfall: Money };
    }
  | {
      /** No verified rule applies, so there is no pass or fail. Never read this as a pass. */
      status: 'rateNotVerified';
      ruleName: string;
      reason: 'missing' | 'unverified';
      /** Set when the reason is `unverified`. */
      ruleId: string | null;
    };

/** The fixed notice every arrears estimate carries. */
export const ARREARS_NOTICE = 'NAPSA makes the final assessment.';

/** One month of an arrears estimate. A share is `null` when a contribution rule for that party is missing or unverified. */
export interface ArrearsMonth {
  month: Month;
  basic: Money;
  /** Basic pay plus other pay. Holiday pay, advances and other deductions are not part of arrears. */
  gross: Money;
  employeeShare: Money | null;
  employerShare: Money | null;
  contributions: ContributionLine[];
  rateNotVerified: RateNotVerified[];
  /** Sorted and unique. */
  ruleIdsUsed: string[];
}

/**
 * An estimate of contributions that may not have been paid. It is an estimated exposure, not an
 * assessment, and it never includes penalties or interest.
 */
export interface ArrearsResult {
  months: ArrearsMonth[];
  estimatedExposure: {
    /** Employee shares for the months that have a figure. */
    employee: Money;
    /** Employer shares for the months that have a figure. */
    employer: Money;
    combined: Money;
    /** True when any month has no figure for a party, so the totals are not complete. */
    incomplete: boolean;
  };
  penaltiesCalculated: false;
  notice: typeof ARREARS_NOTICE;
}
