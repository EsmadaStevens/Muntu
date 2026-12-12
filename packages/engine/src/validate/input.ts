import { isValidMonth } from '../dates';
import { parseDecimal } from '../decimal';
import { engineError, fail, ok, type EngineError, type Result } from '../errors';
import { moneyError } from '../money';
import type { CalcOptions, Month, PayBreakdown, PayChange, PayInput, Scope } from '../types';

// Validators for everything a caller passes in. Each one returns every problem it finds and
// never throws. On success it returns the same value, typed.

type Raw = Record<string, unknown>;

const EMPLOYER_TYPES = ['household', 'business'];
const WORKER_TYPES = ['regular', 'shortTerm'];

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function show(value: unknown): string {
  if (typeof value === 'string') return `"${value}"`;
  if (value === undefined || value === null) return 'missing';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function finish<T>(value: unknown, errors: EngineError[]): Result<T> {
  return errors.length === 0 ? ok(value as T) : fail(errors);
}

/** Check a month, for example `{ year: 2027, month: 3 }`. */
export function validateMonth(value: unknown, path = 'month'): Result<Month> {
  const errors: EngineError[] = [];
  checkMonth(value, path, 'The month', errors);
  return finish(value, errors);
}

function checkMonth(value: unknown, path: string, label: string, errors: EngineError[]): void {
  if (!isValidMonth(value)) {
    errors.push(
      engineError('invalidMonth', path, `${label} is ${show(value)}. A month needs a whole-number year and a month from 1 to 12.`),
    );
  }
}

/** Check an employer type and worker category. */
export function validateScope(value: unknown, path = 'scope'): Result<Scope> {
  const errors: EngineError[] = [];
  if (!isRecord(value)) {
    errors.push(engineError('invalidChoice', path, 'The employer type and worker category are missing.'));
    return fail(errors);
  }
  checkScope(value, path, errors);
  return finish(value, errors);
}

function checkScope(value: Raw, path: string, errors: EngineError[]): void {
  if (!EMPLOYER_TYPES.includes(value.employerType as string)) {
    errors.push(engineError('invalidChoice', `${path}.employerType`, `The employer type is ${show(value.employerType)}. Use "household" or "business".`));
  }
  if (!WORKER_TYPES.includes(value.workerType as string)) {
    errors.push(engineError('invalidChoice', `${path}.workerType`, `The worker category is ${show(value.workerType)}. Use "regular" or "shortTerm".`));
  }
}

/** Check a hours value such as "8" or "7.5": a decimal with at most 2 places, above 0 and at most 24. */
function checkHours(value: unknown, path: string, label: string, errors: EngineError[]): void {
  const hours = typeof value === 'string' ? parseDecimal(value) : null;
  if (hours === null || hours.scale > 100n) {
    errors.push(engineError('invalidDecimal', path, `${label} is ${show(value)}. Write hours as a decimal with at most 2 decimal places, such as "8" or "7.5".`));
  } else if (hours.units === 0n || hours.units > 24n * hours.scale) {
    errors.push(engineError('valueOutOfRange', path, `${label} is ${show(value)}. Hours must be above 0 and at most 24.`));
  }
}

function checkNamedAmounts(
  list: unknown,
  path: string,
  what: string,
  errors: EngineError[],
): void {
  if (list === undefined) return;
  if (!Array.isArray(list)) {
    errors.push(engineError('ruleFieldMissing', path, `${what} must be a list.`));
    return;
  }
  const seen = new Set<string>();
  list.forEach((item: unknown, i: number) => {
    const p = `${path}[${i}]`;
    if (!isRecord(item) || !nonEmpty(item.name)) {
      errors.push(engineError('emptyValue', `${p}.name`, `Item ${i} of ${what} has no name.`));
      return;
    }
    if (seen.has(item.name)) {
      errors.push(engineError('duplicateValue', `${p}.name`, `${what} lists "${item.name}" twice. Combine them into one amount.`));
    }
    seen.add(item.name);
    const e = moneyError(item.amount, `${p}.amount`, `${what}: "${item.name}"`);
    if (e) errors.push(e);
  });
}

/** Check the input to `calculatePay`. */
export function validatePayInput(value: unknown, path = 'input'): Result<PayInput> {
  const errors: EngineError[] = [];
  if (!isRecord(value)) return fail([engineError('ruleFieldMissing', path, 'The pay input is missing.')]);

  checkScope(value, path, errors);
  const basic = moneyError(value.basic, `${path}.basic`, 'Basic pay');
  if (basic) errors.push(basic);

  checkNamedAmounts(value.otherPay, `${path}.otherPay`, 'Other pay', errors);

  if (value.holidaysWorked !== undefined) {
    if (!Array.isArray(value.holidaysWorked)) {
      errors.push(engineError('ruleFieldMissing', `${path}.holidaysWorked`, 'Holidays worked must be a list.'));
    } else {
      const seen = new Set<string>();
      value.holidaysWorked.forEach((h: unknown, i: number) => {
        const p = `${path}.holidaysWorked[${i}]`;
        if (!isRecord(h) || !nonEmpty(h.ruleId)) {
          errors.push(engineError('emptyValue', `${p}.ruleId`, `Holiday ${i} has no rule id.`));
          return;
        }
        if (seen.has(h.ruleId)) {
          errors.push(engineError('duplicateValue', `${p}.ruleId`, `Holiday "${h.ruleId}" is listed twice. List each holiday once.`));
        }
        seen.add(h.ruleId);
        if (h.hoursWorked !== undefined) checkHours(h.hoursWorked, `${p}.hoursWorked`, `Hours worked on holiday "${h.ruleId}"`, errors);
      });
    }
  }

  if (value.otherDeductions !== undefined) {
    if (!Array.isArray(value.otherDeductions)) {
      errors.push(engineError('ruleFieldMissing', `${path}.otherDeductions`, 'Other deductions must be a list.'));
    } else {
      value.otherDeductions.forEach((d: unknown, i: number) => {
        const p = `${path}.otherDeductions[${i}]`;
        if (!isRecord(d) || !nonEmpty(d.label)) {
          errors.push(engineError('emptyValue', `${p}.label`, `Deduction ${i} has no label.`));
          return;
        }
        const e = moneyError(d.amount, `${p}.amount`, `Deduction "${d.label}"`);
        if (e) errors.push(e);
      });
    }
  }

  if (value.advances !== undefined) {
    if (!Array.isArray(value.advances)) {
      errors.push(engineError('ruleFieldMissing', `${path}.advances`, 'Advances must be a list.'));
    } else {
      const seen = new Set<string>();
      value.advances.forEach((a: unknown, i: number) => {
        const p = `${path}.advances[${i}]`;
        if (!isRecord(a) || !nonEmpty(a.id)) {
          errors.push(engineError('emptyValue', `${p}.id`, `Advance ${i} has no id.`));
          return;
        }
        if (seen.has(a.id)) {
          errors.push(engineError('duplicateValue', `${p}.id`, `Advance "${a.id}" is listed twice. List each advance once.`));
        }
        seen.add(a.id);
        const e = moneyError(a.outstanding, `${p}.outstanding`, `Advance "${a.id}" outstanding balance`);
        if (e) errors.push(e);
      });
    }
  }

  return finish(value, errors);
}

const RULE_KINDS = ['contribution', 'minimumWage', 'fixedFee', 'payeBands', 'publicHoliday', 'holidayPay', 'maxDeduction'];

/** Check the options passed to a calculation: the required rules, and optional recorded rule ids. */
export function validateCalcOptions(value: unknown, path = 'options'): Result<CalcOptions> {
  const errors: EngineError[] = [];
  if (!isRecord(value) || !Array.isArray(value.requirements)) {
    return fail([engineError('ruleFieldMissing', `${path}.requirements`, 'The options need a list of required rules, even if it is empty.')]);
  }
  value.requirements.forEach((req: unknown, i: number) => {
    const p = `${path}.requirements[${i}]`;
    if (!isRecord(req)) {
      errors.push(engineError('ruleFieldMissing', p, `Requirement ${i} is not a record.`));
      return;
    }
    if (!RULE_KINDS.includes(req.kind as string)) {
      errors.push(engineError('invalidChoice', `${p}.kind`, `Requirement ${i} has the kind ${show(req.kind)}. That is not a known kind.`));
    }
    if (!nonEmpty(req.name)) errors.push(engineError('emptyValue', `${p}.name`, `Requirement ${i} has no rule name.`));
    if (req.party !== undefined && req.party !== 'employee' && req.party !== 'employer') {
      errors.push(engineError('invalidChoice', `${p}.party`, `Requirement ${i} has the party ${show(req.party)}. Use "employee" or "employer".`));
    }
    const at = req.appliesTo;
    const okList = (list: unknown, allowed: string[]) =>
      Array.isArray(list) && list.length > 0 && list.every((x) => allowed.includes(x as string));
    if (!isRecord(at) || !okList(at.employerTypes, EMPLOYER_TYPES) || !okList(at.workerTypes, WORKER_TYPES)) {
      errors.push(engineError('ruleFieldMissing', `${p}.appliesTo`, `Requirement ${i} needs at least one valid employer type and worker category.`));
    }
  });
  if (value.recordedRuleIds !== undefined) {
    const ids = value.recordedRuleIds;
    if (!Array.isArray(ids) || ids.some((id) => !nonEmpty(id))) {
      errors.push(engineError('emptyValue', `${path}.recordedRuleIds`, 'The recorded rule ids must be a list of non-empty ids.'));
    }
  }
  return finish(value, errors);
}

/** Check a pay breakdown for the minimum-wage check. */
export function validatePayBreakdown(value: unknown, path = 'pay'): Result<PayBreakdown> {
  const errors: EngineError[] = [];
  if (!isRecord(value) || !isRecord(value.components)) {
    return fail([engineError('ruleFieldMissing', path, 'The pay breakdown needs a list of named components, such as basic and transport.')]);
  }
  for (const [name, amount] of Object.entries(value.components)) {
    if (!nonEmpty(name)) {
      errors.push(engineError('emptyValue', `${path}.components`, 'A pay component has no name.'));
      continue;
    }
    const e = moneyError(amount, `${path}.components.${name}`, `Pay component "${name}"`);
    if (e) errors.push(e);
  }
  return finish(value, errors);
}

/** Check a pay history: a non-empty list of changes, one per starting month. */
export function validatePayChanges(value: unknown, path = 'history'): Result<PayChange[]> {
  const errors: EngineError[] = [];
  if (!Array.isArray(value) || value.length === 0) {
    return fail([engineError('historyInvalid', path, 'The pay history needs at least one entry, such as "K1,000 from March 2023".')]);
  }
  const seen = new Set<string>();
  value.forEach((change: unknown, i: number) => {
    const p = `${path}[${i}]`;
    if (!isRecord(change)) {
      errors.push(engineError('historyInvalid', p, `Pay history entry ${i} is not a pay change.`));
      return;
    }
    if (!isValidMonth(change.from)) {
      checkMonth(change.from, `${p}.from`, `The start month of pay history entry ${i}`, errors);
    } else {
      const key = `${change.from.year}-${change.from.month}`;
      if (seen.has(key)) {
        errors.push(engineError('historyInvalid', `${p}.from`, `Pay history has two entries starting in ${key}. Use one entry for each starting month.`));
      }
      seen.add(key);
    }
    const basic = moneyError(change.basic, `${p}.basic`, `Basic pay in pay history entry ${i}`);
    if (basic) errors.push(basic);
    checkNamedAmounts(change.otherPay, `${p}.otherPay`, `Other pay in pay history entry ${i}`, errors);
  });
  return finish(value, errors);
}
