// The public API of @muntu/engine. Pure TypeScript: no AWS, network, clock or I/O.
// Fixtures and test helpers are not exported.

export { calculatePay } from './calculatePay';
export { checkMinimumWage } from './minimumWage';
export { estimateArrears } from './arrears';
export { selectRules } from './select';
export { roundHalfUp } from './rounding';
export { validateRules } from './validate/rules';
export { ngwee } from './money';
export { ARREARS_NOTICE } from './types';

export type { EngineError, ErrorCode, Result } from './errors';
export type {
  AppliesTo,
  ArrearsMonth,
  ArrearsResult,
  Band,
  CalcOptions,
  CalculationBasis,
  ContributionLine,
  Decimal,
  EmployerType,
  FeeLine,
  HolidayLine,
  IsoDate,
  MinimumComponent,
  MinimumWageResult,
  Money,
  Month,
  NamedAmount,
  Party,
  PayBreakdown,
  PayChange,
  PayInput,
  PayResult,
  RateNotVerified,
  RuleKind,
  RuleRequirement,
  Scope,
  Selection,
  Share,
  StatutoryRule,
  WorkerType,
} from './types';
