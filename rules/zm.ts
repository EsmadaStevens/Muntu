// Zambian statutory rules for the household app.
//
// NOTHING HERE IS VERIFIED. Every rule has `verified: false`. A person must check each rule
// against `zm.sources.md` and then set `verified: true` with `verifiedAt` and `verifiedBy`.
// Figures not found, and rules that start or end mid-month, are left out and listed in
// `zm.sources.md`. Nothing is guessed or rounded.
import { ngwee } from '@muntu/engine';
import type { AppliesTo, RuleRequirement, StatutoryRule } from '@muntu/engine';

const HOUSEHOLD_REGULAR: AppliesTo = { employerTypes: ['household'], workerTypes: ['regular'] };
const HOUSEHOLD_ANY: AppliesTo = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] };

const MIN_WAGE_SOURCE = 'https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2023/049.pdf';
const HOLIDAYS_ACT_SOURCE = 'https://www.parliament.gov.zm/sites/default/files/documents/acts/Public%20Holidays%20Act.pdf';

/**
 * SI No. 49 of 2023, para 5(1): K1,100.00 a month for a domestic worker, not counting an
 * amount paid in lieu of rations. In operation from 1 January 2024 (para 1(2)).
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
    verified: false,
  },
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

export const zmRules: StatutoryRule[] = [...minimumWage, ...publicHolidays];

/**
 * Rules the app needs in force for a household with a regular worker. Only rules that exist in
 * `zmRules` can be listed (the rules test checks this). NAPSA, NHIMA and holiday pay were not
 * found or start mid-month, so they are not required yet; see `zm.sources.md`.
 */
export const zmRequirements: RuleRequirement[] = [
  { kind: 'minimumWage', name: 'Domestic worker minimum wage', appliesTo: HOUSEHOLD_REGULAR },
];
