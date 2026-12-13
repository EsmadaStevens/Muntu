import { describe, expect, expectTypeOf, it } from 'vitest';
import type {
  CalcOptions,
  EmployerType,
  Money,
  PayInput,
  PayResult,
  RuleKind,
  Share,
  StatutoryRule,
  WorkerType,
} from './types';

// These checks are enforced by `tsc --noEmit` (the typecheck script), not at run time.

describe('public types', () => {
  it('Money is not a plain number', () => {
    const plain = 1300.5;
    // @ts-expect-error a plain number cannot be used as Money
    const bad: Money = plain;
    expect(bad).toBe(1300.5);

    // A Money can be used wherever a number is read.
    const m = 130000 as Money;
    expectTypeOf(m).toExtend<number>();
    expectTypeOf<number>().not.toExtend<Money>();
  });

  it('lists the allowed employer types, worker types and rule kinds', () => {
    expectTypeOf<EmployerType>().toEqualTypeOf<'household' | 'business'>();
    expectTypeOf<WorkerType>().toEqualTypeOf<'regular' | 'shortTerm'>();
    expectTypeOf<RuleKind>().toEqualTypeOf<
      | 'contribution'
      | 'minimumWage'
      | 'fixedFee'
      | 'payeBands'
      | 'publicHoliday'
      | 'holidayPay'
      | 'maxDeduction'
    >();
  });

  it('a rule needs appliesTo, dates, a source and a verified flag', () => {
    // @ts-expect-error appliesTo, effectiveFrom, sourceUrl and verified are required
    const bad: StatutoryRule = { id: 'r1', name: 'Fixture', kind: 'contribution' };
    expect(bad.id).toBe('r1');

    const good: StatutoryRule = {
      id: 'r1',
      name: 'Fixture',
      kind: 'contribution',
      party: 'employee',
      rate: '0.05',
      calculationBasis: 'basic',
      appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] },
      effectiveFrom: '2027-01-01',
      sourceUrl: 'https://example.invalid/fixture',
      verified: false,
    };
    expect(good.rate).toBe('0.05');
  });

  it('a rule carries the holiday fields and a date', () => {
    expectTypeOf<StatutoryRule['date']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<StatutoryRule['multiplier']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<StatutoryRule['hoursPerWeek']>().toEqualTypeOf<number | undefined>();
  });

  it('pay input and options have the approved shape', () => {
    expectTypeOf<PayInput['basic']>().toEqualTypeOf<Money>();
    expectTypeOf<PayInput['advances']>().toEqualTypeOf<
      { id: string; outstanding: Money }[] | undefined
    >();
    expectTypeOf<CalcOptions['recordedRuleIds']>().toEqualTypeOf<string[] | undefined>();
  });

  it('results use null, never undefined, for figures that could not be calculated', () => {
    expectTypeOf<PayResult['netPay']>().toEqualTypeOf<Money | null>();
    expectTypeOf<PayResult['employerTotalCost']>().toEqualTypeOf<Money | null>();
    expectTypeOf<Share['amount']>().toEqualTypeOf<Money | null>();
    expectTypeOf<PayResult['flags']>().toEqualTypeOf<{
      deductionCapExceeded: boolean;
      netPayFloorReached: boolean;
      deductionLimitNotVerified: boolean;
      employeeFeeSkippedZeroPay: boolean;
    }>();
  });
});
