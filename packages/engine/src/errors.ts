// Error model. The engine returns errors as values and never throws for bad data.

export type ErrorCode =
  | 'negativeMoney'
  | 'notWholeNumber'
  | 'unsafeInteger'
  | 'invalidMonth'
  | 'invalidDate'
  | 'rateOutOfRange'
  | 'invalidDecimal'
  | 'duplicateRuleId'
  | 'ruleDatesInvalid'
  | 'ruleDatesNotMonthAligned'
  | 'ruleFieldMissing'
  | 'holidayDateOutsideRule'
  | 'ambiguousRules'
  | 'unknownRuleId'
  | 'holidayNotInMonth'
  | 'statutoryExceedsGross'
  | 'recordedRuleMissing'
  | 'recordedRuleNotInForce'
  | 'rangeInvalid'
  | 'rangeTooLong'
  | 'historyInvalid'
  | 'moneyOverflow'
  | 'valueOutOfRange'
  | 'duplicateValue'
  | 'invalidChoice'
  | 'emptyValue';

export interface EngineError {
  code: ErrorCode;
  /** Where the problem is, for example `input.basic` or `rules[2].rate`. */
  path: string;
  /** A short, plain-English sentence that names the value and what is wrong. */
  message: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; errors: EngineError[] };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail<T = never>(errors: EngineError[]): Result<T> {
  return { ok: false, errors };
}

export function engineError(code: ErrorCode, path: string, message: string): EngineError {
  return { code, path, message };
}
