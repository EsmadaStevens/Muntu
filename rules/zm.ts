// Zambian statutory rules for the household app.
//
// Verified by Esmada Zimba on 2026-12-21: the minimum wage, NAPSA, NHIMA, Workers' Compensation and
// holiday pay. The public holidays are NOT verified. A rule is verified only with `verifiedAt`,
// `verifiedBy` and an https `sourceUrl`; `zm.sources.md` says what each one was checked against.
// Figures not found, and rules that start or end mid-month, are left out and listed in
// `zm.sources.md`. Nothing is guessed or rounded. For anything uncertain, follow the Employment Code.
const VERIFIED = { verified: true, verifiedAt: '2026-12-21', verifiedBy: 'Esmada Zimba' } as const;
import { ngwee } from '@muntu/engine';
import type { AppliesTo, RuleRequirement, StatutoryRule } from '@muntu/engine';

const HOUSEHOLD_REGULAR: AppliesTo = { employerTypes: ['household'], workerTypes: ['regular'] };
const HOUSEHOLD_ANY: AppliesTo = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] };

const MIN_WAGE_SOURCE = 'https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2023/049.pdf';
const HOLIDAYS_ACT_SOURCE = 'https://www.parliament.gov.zm/sites/default/files/documents/acts/Public%20Holidays%20Act.pdf';

/**
 * SI No. 49 of 2023, paragraph 4(1): for a domestic worker, basic pay of at least K1,100.00 a month, not counting an amount
 * paid in lieu of rations. In operation from 1 January 2024. The rule has the basic minimum only. Paragraph 6 makes the K200.00
 * transport allowance due only when the worker lives more than 3 km from work and the employer provides no transport, so the
 * app adds the transport minimum to this rule only when the worker's answer is "yes" (`zmSeparateAllowances` holds the K200.00).
 * The old K1,300.00 total no longer applies. The hourly rate (K5.29) is data only, for later short-term jobs.
 */
const minimumWage: StatutoryRule[] = [
  {
    id: 'zm-minwage-domestic-2024-01',
    name: 'Domestic worker minimum wage',
    kind: 'minimumWage',
    components: [{ name: 'basic', minimum: ngwee(110000) }],
    appliesTo: HOUSEHOLD_REGULAR,
    effectiveFrom: '2024-01-01',
    sourceUrl: MIN_WAGE_SOURCE,
    ...VERIFIED,
  },
];

const NAPSA_FAQ_SOURCE = 'https://napsa.co.zm/faq/Domestic%20Workers';
const NAPSA_2025_SOURCE = 'https://www.napsa.co.zm/news/details?id=df81c3bb-5416-4a43-b521-73923e0ccf93';
const NAPSA_2026_SOURCE = 'https://www.napsa.co.zm/self-service/calculators';

/**
 * NAPSA, from the NAPSA domestic workers FAQ: 5% from the employee and 5% from the employer, on gross
 * pay, paid by the 10th of the following month. The earnings ceiling is set each January from the
 * national average earnings figure, so there is one rule for each year. `ceiling` is the most pay the 5%
 * is worked out on (K34,164.00 gives at most K1,708.20 each side; K37,236.00 gives K1,861.80).
 *   2024: no official figure found, so no ceiling and a guard (`zmRateGuards`): above K29,816.00 gross the
 *         figure says "rate not verified". K29,816.00 is 4 x K7,454, the 2024 average earnings figure,
 *         worked out by us and not stated by NAPSA.
 *   2025 and 2026: the ceiling from NAPSA's own pages.
 *   2027 on: not announced, so no ceiling and a guard at K37,236.00 until the 2027 figure is added.
 * The start month 2024-01 is the first month the app supports, not a date in the source.
 */
const NAPSA_YEARS = [
  { tag: '2024-01', from: '2024-01-01', to: '2024-12-31', ceiling: undefined, source: NAPSA_FAQ_SOURCE, verifiedAt: '2026-12-21' },
  { tag: '2025-01', from: '2025-01-01', to: '2025-12-31', ceiling: 3_416_400, source: NAPSA_2025_SOURCE, verifiedAt: '2026-12-22' },
  { tag: '2026-01', from: '2026-01-01', to: '2026-12-31', ceiling: 3_723_600, source: NAPSA_2026_SOURCE, verifiedAt: '2026-12-22' },
  { tag: '2027-01', from: '2027-01-01', to: undefined, ceiling: undefined, source: NAPSA_FAQ_SOURCE, verifiedAt: '2026-12-21' },
] as const;

const napsa: StatutoryRule[] = NAPSA_YEARS.flatMap((y) =>
  (['employee', 'employer'] as const).map((party) => ({
    id: `zm-napsa-${party === 'employee' ? 'ee' : 'er'}-${y.tag}`,
    name: 'NAPSA contribution',
    kind: 'contribution' as const,
    party,
    rate: '0.05',
    calculationBasis: 'gross' as const,
    ...(y.ceiling !== undefined ? { ceiling: ngwee(y.ceiling) } : {}),
    appliesTo: HOUSEHOLD_REGULAR,
    effectiveFrom: y.from,
    ...(y.to !== undefined ? { effectiveTo: y.to } : {}),
    sourceUrl: y.source,
    verified: true as const,
    verifiedAt: y.verifiedAt,
    verifiedBy: 'Esmada Zimba',
  })),
);

/**
 * Where a rule is not used, because its figures are not confirmed: above the gross pay named, in the
 * months named, every rule of that kind and name is left out and the figure says "rate not verified".
 * The app applies it in `buildPayRun`; the engine is not changed. Amounts are whole ngwee.
 *   2024 (K29,816.00) and 2027 on (K37,236.00): the NAPSA ceiling is not confirmed for those years.
 * Remove a guard when its year's ceiling is confirmed and set on that year's rule.
 */
export const zmRateGuards = [
  { kind: 'contribution' as const, ruleName: 'NAPSA contribution', withholdWhenGrossAbove: 2_981_600, effectiveFrom: '2024-01-01', effectiveTo: '2024-12-31' },
  { kind: 'contribution' as const, ruleName: 'NAPSA contribution', withholdWhenGrossAbove: 3_723_600, effectiveFrom: '2027-01-01' },
  // Employment Code section 75(4)(b): a guard or watchperson's hourly rate is the month's basic pay divided by 240 hours.
  // The engine cannot hold 240 yet, so for a worker marked as a guard, holiday pay is not worked out when a holiday was worked.
  { kind: 'holidayPay' as const, ruleName: 'Holiday pay', withholdForGuardWithHolidays: true as const },
];

/**
 * The order lists transport (K200.00) as its own allowance. A pay can meet the minimum with a higher basic
 * pay alone, so a missing transport allowance is not a shortfall, but the live check adds a caution note.
 */
/**
 * How a payslip names each rule by its source, by rule name. A contribution has an employee and an employer rule with the same name,
 * so it shows once. A public holiday is shown only when it was worked, as "<holiday>, Public Holidays Act".
 */
export const zmSourceLabels: Record<string, string> = {
  'Domestic worker minimum wage': 'Domestic worker minimum wage, SI 49 of 2023',
  'NAPSA contribution': 'NAPSA contribution (employee and employer shares)',
  'NHIMA contribution': 'NHIMA contribution (employee and employer shares)',
  'Holiday pay': 'Holiday pay, Employment Code s.75',
  "Workers' Compensation assessment": "Workers' Compensation assessment, SI 13 of 2021 (employer pays)",
  'Deduction limit (no statutory cap)': 'Deduction limit, Employment Code s.68 (no statutory cap)',
};
/** "Independence Day, Public Holidays Act". The holiday's own name always comes first; with no name it is just the Act. */
export const zmHolidayLabel = (holidayName: string): string => (holidayName.trim() === '' ? 'Public Holidays Act' : `${holidayName.trim()}, Public Holidays Act`);

export const zmSeparateAllowances = [{ component: 'transport' as const, ngwee: 20000 }];
const LAST_DAY: Record<string, string> = {
  '01': '31', '02': '28', '03': '31', '04': '30', '05': '31', '06': '30',
  '07': '31', '08': '31', '09': '30', '10': '31', '11': '30', '12': '31',
};

/** One public holiday from the Schedule of the Public Holidays Act, in the month it falls. */
function holiday(year: number, month: string, day: string, slug: string, name: string): StatutoryRule {
  const monthLast = month === '02' && year % 4 === 0 ? '29' : LAST_DAY[month]!;
  return {
    id: `zm-ph-${year}-${month}-${day}-${slug}`,
    name,
    kind: 'publicHoliday',
    date: `${year}-${month}-${day}`,
    appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: `${year}-${month}-01`,
    effectiveTo: `${year}-${month}-${monthLast}`,
    sourceUrl: HOLIDAYS_ACT_SOURCE,
    verified: false,
  };
}

/**
 * Holidays in the Schedule of the Public Holidays Act (Cap. 272), for 2026 and 2027.
 * Dates from Easter and "first Monday" are derived by calculation, not copied. 24 October 2027
 * is a Sunday, so it is left out (see zm.sources.md). Women's Day and other holidays declared
 * by statutory instrument are not in this Schedule and are not listed here.
 */
const publicHolidays: StatutoryRule[] = [
  holiday(2026, '01', '01', 'new-years-day', "New Year's Day"),
  holiday(2026, '03', '12', 'youth-day', 'Youth Day'),
  holiday(2026, '04', '03', 'good-friday', 'Good Friday'),
  holiday(2026, '04', '04', 'holy-saturday', 'Holy Saturday'),
  holiday(2026, '05', '01', 'labour-day', 'Labour Day'),
  holiday(2026, '05', '25', 'african-freedom-day', 'African Freedom Day'),
  holiday(2026, '07', '06', 'heroes-day', 'Heroes Day'),
  holiday(2026, '07', '07', 'unity-day', 'Unity Day'),
  holiday(2026, '08', '03', 'farmers-day', 'Farmers Day'),
  holiday(2026, '10', '24', 'independence-day', 'Independence Day'),
  holiday(2026, '12', '25', 'christmas-day', 'Christmas Day'),
  holiday(2027, '01', '01', 'new-years-day', "New Year's Day"),
  holiday(2027, '03', '12', 'youth-day', 'Youth Day'),
  holiday(2027, '03', '26', 'good-friday', 'Good Friday'),
  holiday(2027, '03', '27', 'holy-saturday', 'Holy Saturday'),
  holiday(2027, '05', '01', 'labour-day', 'Labour Day'),
  holiday(2027, '05', '25', 'african-freedom-day', 'African Freedom Day'),
  holiday(2027, '07', '05', 'heroes-day', 'Heroes Day'),
  holiday(2027, '07', '06', 'unity-day', 'Unity Day'),
  holiday(2027, '08', '02', 'farmers-day', 'Farmers Day'),
  holiday(2027, '12', '25', 'christmas-day', 'Christmas Day'),
];

const NHIMA_SOURCE = 'https://www.nhima.co.zm/wp-content/uploads/2025/09/All-you-need-to-know-Brochure-2025.pdf';
const EMPLOYMENT_CODE_SOURCE = 'https://www.hcwpolicylab.org/wp-content/uploads/2024/04/2019_Zambia_Employment-code-act.pdf';

/**
 * NHIMA's own brochure: the employer pays 1% of basic salary and 1% is deducted from the
 * employee. The brochure is the authority's publication, not the law. It may move to gross pay from
 * January 2027 (unconfirmed). The rule starts on 2019-10-01 because the scheme began on 20 September
 * 2019 and a start in September is not estimated.
 */
const nhima: StatutoryRule[] = (['employee', 'employer'] as const).map((party) => ({
  id: `zm-nhima-${party === 'employee' ? 'ee' : 'er'}-2019-10`,
  name: 'NHIMA contribution',
  kind: 'contribution' as const,
  party,
  rate: '0.01',
  calculationBasis: 'basic' as const,
  appliesTo: HOUSEHOLD_REGULAR,
  effectiveFrom: '2019-10-01',
  sourceUrl: NHIMA_SOURCE,
  ...VERIFIED,
}));

/**
 * Employment Code Act, 2019, section 75(3) and (4): double the hourly rate for work on a public holiday
 * that is not part of the normal working week, with the hourly rate the month's basic pay divided by 208
 * hours for a full-time employee. 48 hours a week gives exactly 208 hours a month (48 x 52 / 12), and an
 * 8-hour day (section 74(1)). The Act says 240 hours for a full-time watchperson or guard. The engine
 * cannot hold 240 (a week of 55.38 hours), so for a worker marked as a guard this rule is not used and the
 * holiday pay says "rate not verified" (see zmRateGuards) until the engine is changed. The Act
 * comes into operation on a date set by statutory instrument that was not read, so the rule
 * starts on 2020-01-01 by decision.
 */
const holidayPay: StatutoryRule[] = [
  {
    id: 'zm-holidaypay-2020-01',
    name: 'Holiday pay',
    kind: 'holidayPay',
    multiplier: '2',
    hoursPerWeek: 48,
    standardDayHours: '8',
    appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2020-01-01',
    sourceUrl: EMPLOYMENT_CODE_SOURCE,
    ...VERIFIED,
  },
];

/**
 * Workers' Compensation (Domestic Workers) Regulations, SI No. 13 of 2021: the employer pays
 * ZMW 10.00 for every month a domestic worker is employed. Gazetted on 11 March 2021, so the rule
 * starts on 2021-04-01 by decision. The commencement paragraph was not read.
 */
const workersCompensation: StatutoryRule[] = [
  {
    id: 'zm-wcfcb-domestic-2021-04',
    name: "Workers' Compensation assessment",
    kind: 'fixedFee',
    party: 'employer',
    fixedAmount: ngwee(1000),
    appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2021-04-01',
    sourceUrl: 'https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2021/013.pdf',
    ...VERIFIED,
  },
];

/**
 * Employment Code, section 68 and section 69: the Code lists what an employer may deduct and bans a deduction for providing or keeping
 * the job, but sets NO cap on the total deducted or on the monthly recovery of an advance (it is "on the terms agreed", section 68(1)(c)).
 * Verified by Esmada Zimba on 2026-12-26. The engine's `maxDeduction` rule needs an amount, so "no statutory cap" is held as the largest
 * amount the engine can hold. Deductions are still limited by the net-pay floor (pay never goes below zero), which is our own safeguard.
 * Starts on 2020-01-01 by decision, like the holiday pay rule.
 */
const NO_CAP = 9_007_199_254_740_991;
const deductionLimit: StatutoryRule[] = [
  {
    id: 'zm-maxdeduction-none-2020-01',
    name: 'Deduction limit (no statutory cap)',
    kind: 'maxDeduction',
    fixedAmount: ngwee(NO_CAP),
    appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2020-01-01',
    sourceUrl: EMPLOYMENT_CODE_SOURCE,
    verified: true,
    verifiedAt: '2026-12-26',
    verifiedBy: 'Esmada Zimba',
  },
];

export const zmRules: StatutoryRule[] = [...minimumWage, ...napsa, ...nhima, ...holidayPay, ...workersCompensation, ...deductionLimit, ...publicHolidays];

/**
 * Rules the app needs in force for a household with a regular worker. A requirement may name a
 * rule that is not in `zmRules` only if `zm.sources.md` lists it as
 * missing. The app then shows "rate not verified" for it.
 */
export const zmRequirements: RuleRequirement[] = [
  { kind: 'minimumWage', name: 'Domestic worker minimum wage', appliesTo: HOUSEHOLD_REGULAR },
  { kind: 'contribution', name: 'NAPSA contribution', party: 'employee', appliesTo: HOUSEHOLD_REGULAR },
  { kind: 'contribution', name: 'NAPSA contribution', party: 'employer', appliesTo: HOUSEHOLD_REGULAR },
  { kind: 'contribution', name: 'NHIMA contribution', party: 'employee', appliesTo: HOUSEHOLD_REGULAR },
  { kind: 'contribution', name: 'NHIMA contribution', party: 'employer', appliesTo: HOUSEHOLD_REGULAR },
  { kind: 'fixedFee', name: "Workers' Compensation assessment", party: 'employer', appliesTo: HOUSEHOLD_REGULAR },
  { kind: 'holidayPay', name: 'Holiday pay', appliesTo: HOUSEHOLD_REGULAR },
];
