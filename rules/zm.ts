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
 * SI No. 49 of 2023: for a domestic worker, K1,100.00 basic pay and K200.00 transport a month,
 * not counting an amount paid in lieu of rations. In operation from 1 January 2024.
 * The engine compares each component and the total (K1,300.00).
 */
const minimumWage: StatutoryRule[] = [
  {
    id: 'zm-minwage-domestic-2024-01',
    name: 'Domestic worker minimum wage',
    kind: 'minimumWage',
    components: [
      { name: 'basic', minimum: ngwee(110000) },
      { name: 'transport', minimum: ngwee(20000) },
    ],
    appliesTo: HOUSEHOLD_REGULAR,
    effectiveFrom: '2024-01-01',
    sourceUrl: MIN_WAGE_SOURCE,
    ...VERIFIED,
  },
];

const NAPSA_SOURCE = 'https://www.napsa.co.zm/';

/**
 * NAPSA, from the NAPSA domestic workers FAQ: 5% from the employee and 5% from the employer, on gross
 * pay, paid by the 10th of the following month. The earnings ceiling is NOT confirmed, so the rule has no
 * ceiling and the app withholds it above K37,000 gross (see `zmRateGuards`). The start month is the
 * first month the app supports, not a date in the source.
 */
const napsa: StatutoryRule[] = (['employee', 'employer'] as const).map((party) => ({
  id: `zm-napsa-${party === 'employee' ? 'ee' : 'er'}-2024-01`,
  name: 'NAPSA contribution',
  kind: 'contribution' as const,
  party,
  rate: '0.05',
  calculationBasis: 'gross' as const,
  appliesTo: HOUSEHOLD_REGULAR,
  effectiveFrom: '2024-01-01',
  sourceUrl: NAPSA_SOURCE,
  ...VERIFIED,
}));

/**
 * Above this gross pay a month (K37,000.00), the NAPSA rule is not used and the figure says "rate not
 * verified", because the earnings ceiling is not confirmed. The app applies it in `buildPayRun`; the
 * engine is not changed. Remove this guard when the ceiling is confirmed and set the rule's `ceiling`.
 */
export const zmRateGuards = [
  { kind: 'contribution' as const, ruleName: 'NAPSA contribution', withholdWhenGrossAbove: 3_700_000 },
];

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
 * cannot hold 240 (a week of 55.38 hours), so a guard is paid on 208 until that is decided. The Act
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

export const zmRules: StatutoryRule[] = [...minimumWage, ...napsa, ...nhima, ...holidayPay, ...workersCompensation, ...publicHolidays];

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
