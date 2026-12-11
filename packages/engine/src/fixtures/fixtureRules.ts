// TEST FIXTURES ONLY. Every rate, amount, name and date here is made up so that engine
// tests do not depend on real statutory figures. Real rules go in a separate file once a
// person has verified them. This file is not exported from `src/index.ts`.

import { ngwee } from '../money';
import type { AppliesTo, RuleRequirement, StatutoryRule } from '../types';

const HOUSEHOLD_ANY: AppliesTo = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] };
const HOUSEHOLD_REGULAR: AppliesTo = { employerTypes: ['household'], workerTypes: ['regular'] };
const HOUSEHOLD_SHORT_TERM: AppliesTo = { employerTypes: ['household'], workerTypes: ['shortTerm'] };
const BUSINESS_REGULAR: AppliesTo = { employerTypes: ['business'], workerTypes: ['regular'] };

const verifiedFields = {
  verified: true,
  verifiedAt: '2026-12-01',
  verifiedBy: 'Fixture reviewer',
} as const;

const src = (path: string) => `https://example.invalid/fixture/${path}`;

/**
 * Pension-like contribution on basic pay, with a ceiling.
 *   2026 version: employee 4%, employer 8%, ceiling K1,500.00. Ends 2026-12-31.
 *   2027 version: employee 5%, employer 10%, ceiling K2,000.00.
 * The employee and employer rates always differ, so a swapped share is caught.
 */
const pension: StatutoryRule[] = [
  {
    id: 'fx-pension-ee-2026', name: 'Fixture pension', kind: 'contribution', party: 'employee',
    rate: '0.04', ceiling: ngwee(150000), calculationBasis: 'basic', appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31', sourceUrl: src('pension-2026'), ...verifiedFields,
  },
  {
    id: 'fx-pension-er-2026', name: 'Fixture pension', kind: 'contribution', party: 'employer',
    rate: '0.08', ceiling: ngwee(150000), calculationBasis: 'basic', appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31', sourceUrl: src('pension-2026'), ...verifiedFields,
  },
  {
    id: 'fx-pension-ee-2027', name: 'Fixture pension', kind: 'contribution', party: 'employee',
    rate: '0.05', ceiling: ngwee(200000), calculationBasis: 'basic', appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2027-01-01', sourceUrl: src('pension-2027'), ...verifiedFields,
  },
  {
    id: 'fx-pension-er-2027', name: 'Fixture pension', kind: 'contribution', party: 'employer',
    rate: '0.10', ceiling: ngwee(200000), calculationBasis: 'basic', appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2027-01-01', sourceUrl: src('pension-2027'), ...verifiedFields,
  },
];

/** Levy-like contribution on gross pay (so it includes holiday pay), no ceiling: employee 1%, employer 2%. */
const levy: StatutoryRule[] = [
  {
    id: 'fx-levy-ee-2027', name: 'Fixture levy', kind: 'contribution', party: 'employee',
    rate: '0.01', calculationBasis: 'gross', appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2027-01-01', sourceUrl: src('levy-2027'), ...verifiedFields,
  },
  {
    id: 'fx-levy-er-2027', name: 'Fixture levy', kind: 'contribution', party: 'employer',
    rate: '0.02', calculationBasis: 'gross', appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2027-01-01', sourceUrl: src('levy-2027'), ...verifiedFields,
  },
];

/** Fixed fees: the employee pays K10.00 and the employer pays K25.00. */
const fees: StatutoryRule[] = [
  {
    id: 'fx-fee-ee-2027', name: 'Fixture employee fee', kind: 'fixedFee', party: 'employee',
    fixedAmount: ngwee(1000), appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2027-01-01', sourceUrl: src('fee-employee'), ...verifiedFields,
  },
  {
    id: 'fx-fee-er-2027', name: 'Fixture employer fee', kind: 'fixedFee', party: 'employer',
    fixedAmount: ngwee(2500), appliesTo: HOUSEHOLD_ANY,
    effectiveFrom: '2027-01-01', sourceUrl: src('fee-employer'), ...verifiedFields,
  },
];

/** Minimum wage with two components: basic K1,500.00 and transport K300.00 (total K1,800.00). */
const minimumWage: StatutoryRule[] = [
  {
    id: 'fx-minwage-2026', name: 'Fixture minimum wage', kind: 'minimumWage',
    components: [{ name: 'basic', minimum: ngwee(140000) }, { name: 'transport', minimum: ngwee(25000) }],
    appliesTo: HOUSEHOLD_REGULAR, effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31',
    sourceUrl: src('minwage-2026'), ...verifiedFields,
  },
  {
    id: 'fx-minwage-2027', name: 'Fixture minimum wage', kind: 'minimumWage',
    components: [{ name: 'basic', minimum: ngwee(150000) }, { name: 'transport', minimum: ngwee(30000) }],
    appliesTo: HOUSEHOLD_REGULAR, effectiveFrom: '2027-01-01',
    sourceUrl: src('minwage-2027'), ...verifiedFields,
  },
];

/** Holiday pay: 48 hours a week, a day is 8 hours, multiplier 2. */
const holidayPay: StatutoryRule = {
  id: 'fx-holidaypay-2027', name: 'Fixture holiday pay', kind: 'holidayPay',
  multiplier: '2', hoursPerWeek: 48, standardDayHours: '8', appliesTo: HOUSEHOLD_REGULAR,
  effectiveFrom: '2027-01-01', sourceUrl: src('holidaypay-2027'), ...verifiedFields,
};

/** Four made-up holidays in 2027, in different months. The list is valid for the whole of 2027. */
const holidays: StatutoryRule[] = [
  ['a', 'Fixture holiday A', '2027-02-10'],
  ['b', 'Fixture holiday B', '2027-05-20'],
  ['c', 'Fixture holiday C', '2027-08-12'],
  ['d', 'Fixture holiday D', '2027-11-15'],
].map(([key, name, date]) => ({
  id: `fx-holiday-${key}-2027`, name: name!, kind: 'publicHoliday' as const, date: date!,
  appliesTo: HOUSEHOLD_REGULAR, effectiveFrom: '2027-01-01', effectiveTo: '2027-12-31',
  sourceUrl: src(`holiday-${key}-2027`), ...verifiedFields,
}));

/** Cap on non-statutory deductions: 40% of gross. Deliberately not in `fixtureRequirements`. */
const maxDeduction: StatutoryRule = {
  id: 'fx-cap-2027', name: 'Fixture deduction cap', kind: 'maxDeduction',
  rate: '0.40', calculationBasis: 'gross', appliesTo: HOUSEHOLD_REGULAR,
  effectiveFrom: '2027-01-01', sourceUrl: src('cap-2027'), ...verifiedFields,
};

/** A payeBands rule that the engine must store and ignore (D9). */
const payeBands: StatutoryRule = {
  id: 'fx-paye-2027', name: 'Fixture bands', kind: 'payeBands',
  bands: [{ from: ngwee(0), to: ngwee(500000), rate: '0.10' }, { from: ngwee(500000), rate: '0.20' }],
  appliesTo: BUSINESS_REGULAR, effectiveFrom: '2027-01-01', sourceUrl: src('bands-2027'), ...verifiedFields,
};

/** Rules for other categories, used to test selection by employer type and worker category. */
const otherCategories: StatutoryRule[] = [
  {
    id: 'fx-business-ee-2027', name: 'Fixture business levy', kind: 'contribution', party: 'employee',
    rate: '0.02', calculationBasis: 'basic', appliesTo: BUSINESS_REGULAR,
    effectiveFrom: '2027-01-01', sourceUrl: src('business-levy'), ...verifiedFields,
  },
  {
    id: 'fx-business-er-2027', name: 'Fixture business levy', kind: 'contribution', party: 'employer',
    rate: '0.03', calculationBasis: 'basic', appliesTo: BUSINESS_REGULAR,
    effectiveFrom: '2027-01-01', sourceUrl: src('business-levy'), ...verifiedFields,
  },
  {
    id: 'fx-shortterm-fee-2027', name: 'Fixture short-term fee', kind: 'fixedFee', party: 'employer',
    fixedAmount: ngwee(500), appliesTo: HOUSEHOLD_SHORT_TERM,
    effectiveFrom: '2027-01-01', sourceUrl: src('shortterm-fee'), ...verifiedFields,
  },
];

/** The whole fixture list. Every rule is verified, and the list passes `validateRules`. */
export const fixtureRules: StatutoryRule[] = [
  ...pension, ...levy, ...fees, ...minimumWage, holidayPay, ...holidays, maxDeduction, payeBands, ...otherCategories,
];

/** An in-force rule that is not verified. Add it to a list to test `rateNotVerified`. */
export const unverifiedFixtureRule: StatutoryRule = {
  id: 'fx-unverified-ee-2027', name: 'Fixture unverified levy', kind: 'contribution', party: 'employee',
  rate: '0.03', calculationBasis: 'basic', appliesTo: HOUSEHOLD_ANY,
  effectiveFrom: '2027-01-01', sourceUrl: src('unverified'), verified: false,
};

function required(
  kind: RuleRequirement['kind'], name: string, party: RuleRequirement['party'], appliesTo: AppliesTo,
): RuleRequirement {
  return party ? { kind, name, party, appliesTo } : { kind, name, appliesTo };
}

/**
 * Rules that must be in force. `maxDeduction` and `minimumWage` are not listed: the cap is
 * optional until its legal limit is verified, and the pay calculation does not use minimum wage.
 * `holidayPay` is not listed either: it is only needed when a holiday was worked.
 */
export const fixtureRequirements: RuleRequirement[] = [
  required('contribution', 'Fixture pension', 'employee', HOUSEHOLD_ANY),
  required('contribution', 'Fixture pension', 'employer', HOUSEHOLD_ANY),
  required('contribution', 'Fixture levy', 'employee', HOUSEHOLD_ANY),
  required('contribution', 'Fixture levy', 'employer', HOUSEHOLD_ANY),
  required('fixedFee', 'Fixture employee fee', 'employee', HOUSEHOLD_ANY),
  required('fixedFee', 'Fixture employer fee', 'employer', HOUSEHOLD_ANY),
  required('fixedFee', 'Fixture short-term fee', 'employer', HOUSEHOLD_SHORT_TERM),
  required('contribution', 'Fixture business levy', 'employee', BUSINESS_REGULAR),
  required('contribution', 'Fixture business levy', 'employer', BUSINESS_REGULAR),
];
