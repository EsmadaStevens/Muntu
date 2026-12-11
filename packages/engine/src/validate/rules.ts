import { isFirstOfMonth, isIsoDate, isLastOfMonth } from '../dates';
import { parseDecimal } from '../decimal';
import { engineError, fail, ok, type EngineError, type Result } from '../errors';
import { moneyError } from '../money';
import type { StatutoryRule } from '../types';

const RULE_KINDS = [
  'contribution',
  'minimumWage',
  'fixedFee',
  'payeBands',
  'publicHoliday',
  'holidayPay',
  'maxDeduction',
] as const;
const PARTIES = ['employee', 'employer'] as const;
const BASES = ['basic', 'gross'] as const;
const EMPLOYER_TYPES = ['household', 'business'] as const;
const WORKER_TYPES = ['regular', 'shortTerm'] as const;

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function show(value: unknown): string {
  if (typeof value === 'string') return `"${value}"`;
  if (value === undefined || value === null) return 'missing';
  return String(value);
}

/**
 * Check a rules list from outside the engine (for example JSON from the database).
 * Returns every problem found, never throws, and never returns a partly valid list.
 * On success it returns the same list, typed as `StatutoryRule[]`.
 *
 * What it checks: shape and types; a unique `id`; month-aligned dates for every kind; rates from
 * 0 to 1; the fields each `kind` needs; verified rules carry `verifiedAt` and `verifiedBy`;
 * `publicHoliday` dates lie inside the rule's own dates; and that no two versions of the same
 * rule (same kind, name and party) overlap in time for the same employer type and worker category.
 */
export function validateRules(rules: unknown): Result<StatutoryRule[]> {
  if (!Array.isArray(rules)) {
    return fail([engineError('ruleFieldMissing', 'rules', 'The rules must be a list.')]);
  }
  const errors: EngineError[] = [];
  const seenIds = new Map<string, number>();

  rules.forEach((raw, index) => {
    const path = `rules[${index}]`;
    if (!isRecord(raw)) {
      errors.push(engineError('ruleFieldMissing', path, `Rule ${index} is not a rule record.`));
      return;
    }
    const id = raw.id;
    if (nonEmptyString(id)) {
      const first = seenIds.get(id);
      if (first !== undefined) {
        errors.push(
          engineError('duplicateRuleId', `${path}.id`, `Rule id "${id}" is used twice, at rules[${first}] and ${path}. Each version needs its own id.`),
        );
      } else {
        seenIds.set(id, index);
      }
    }
    checkOneRule(raw, path, errors);
  });

  errors.push(...findAmbiguousRules(rules.filter(isRecord)));

  return errors.length === 0 ? ok(rules as StatutoryRule[]) : fail(errors);
}

function checkOneRule(rule: Raw, path: string, errors: EngineError[]): void {
  const label = nonEmptyString(rule.id)
    ? `Rule "${rule.id}"${nonEmptyString(rule.name) ? ` (${rule.name})` : ''}`
    : `Rule at ${path}`;
  const add = (code: EngineError['code'], field: string, message: string) =>
    errors.push(engineError(code, `${path}.${field}`, message));

  if (!nonEmptyString(rule.id)) add('ruleFieldMissing', 'id', `${label} has no id. Every rule version needs a unique id.`);
  if (!nonEmptyString(rule.name)) add('ruleFieldMissing', 'name', `${label} has no name.`);
  if (!nonEmptyString(rule.sourceUrl)) add('ruleFieldMissing', 'sourceUrl', `${label} has no source URL. Every rule must say where it comes from.`);
  if (typeof rule.verified !== 'boolean') {
    add('ruleFieldMissing', 'verified', `${label} has no verified flag. It must be true or false.`);
  }

  const kind = RULE_KINDS.find((k) => k === rule.kind);
  if (kind === undefined) {
    add('ruleFieldMissing', 'kind', `${label} has the kind ${show(rule.kind)}. That is not a known kind.`);
  }

  checkAppliesTo(rule, path, label, errors);
  checkDates(rule, path, label, errors);

  if (rule.verified === true) {
    if (!isIsoDate(rule.verifiedAt)) {
      add('ruleFieldMissing', 'verifiedAt', `${label} is marked verified but has no valid verifiedAt date.`);
    }
    if (!nonEmptyString(rule.verifiedBy)) {
      add('ruleFieldMissing', 'verifiedBy', `${label} is marked verified but does not say who verified it.`);
    }
  }

  // Optional fields: when present they must be well formed, whatever the kind.
  if (rule.party !== undefined && !PARTIES.some((p) => p === rule.party)) {
    add('ruleFieldMissing', 'party', `${label} has the party ${show(rule.party)}. Use "employee" or "employer".`);
  }
  if (rule.calculationBasis !== undefined && !BASES.some((b) => b === rule.calculationBasis)) {
    add('ruleFieldMissing', 'calculationBasis', `${label} has the basis ${show(rule.calculationBasis)}. Use "basic" or "gross".`);
  }
  if (rule.rate !== undefined) checkRate(rule.rate, `${path}.rate`, `${label} has the rate ${show(rule.rate)}`, errors);
  if (rule.multiplier !== undefined && parseDecimal(rule.multiplier as string) === null) {
    add('invalidDecimal', 'multiplier', `${label} has the multiplier ${show(rule.multiplier)}. Write it as a decimal such as "2" or "1.5", with up to 6 decimal places.`);
  }
  if (rule.standardDayHours !== undefined) {
    const hours = parseDecimal(rule.standardDayHours as string);
    if (hours === null) {
      add('invalidDecimal', 'standardDayHours', `${label} has standard day hours of ${show(rule.standardDayHours)}. Write it as a decimal such as "8".`);
    } else if (hours.units > 24n * hours.scale || hours.units === 0n) {
      add('valueOutOfRange', 'standardDayHours', `${label} has standard day hours of ${show(rule.standardDayHours)}. They must be above 0 and at most 24.`);
    }
  }
  if (rule.hoursPerWeek !== undefined) {
    const h = rule.hoursPerWeek;
    if (typeof h !== 'number' || !Number.isInteger(h) || h < 1 || h > 168) {
      add('valueOutOfRange', 'hoursPerWeek', `${label} has ${show(h)} hours per week. It must be a whole number from 1 to 168.`);
    }
  }
  for (const field of ['fixedAmount', 'ceiling'] as const) {
    if (rule[field] !== undefined) {
      const e = moneyError(rule[field], `${path}.${field}`, `${label}, ${field}`);
      if (e) errors.push(e);
    }
  }
  checkBands(rule, path, label, errors);
  checkComponents(rule, path, label, errors);

  if (kind !== undefined) checkKindFields(kind, rule, path, label, errors);
}

function checkRate(value: unknown, path: string, subject: string, errors: EngineError[]): void {
  const rate = typeof value === 'string' ? parseDecimal(value) : null;
  if (rate === null) {
    errors.push(engineError('invalidDecimal', path, `${subject}. Write a rate as a decimal such as "0.05".`));
  } else if (rate.units > rate.scale) {
    errors.push(engineError('rateOutOfRange', path, `${subject}. A rate must be from 0 to 1.`));
  }
}

function checkAppliesTo(rule: Raw, path: string, label: string, errors: EngineError[]): void {
  const at = rule.appliesTo;
  if (!isRecord(at)) {
    errors.push(engineError('ruleFieldMissing', `${path}.appliesTo`, `${label} has no appliesTo. Say which employer types and worker categories it covers.`));
    return;
  }
  const lists = [
    ['employerTypes', EMPLOYER_TYPES],
    ['workerTypes', WORKER_TYPES],
  ] as const;
  for (const [field, allowed] of lists) {
    const list = at[field];
    if (!Array.isArray(list) || list.length === 0) {
      errors.push(engineError('ruleFieldMissing', `${path}.appliesTo.${field}`, `${label} has an empty or missing appliesTo.${field}. List at least one.`));
    } else {
      for (const item of list) {
        if (!(allowed as readonly unknown[]).includes(item)) {
          errors.push(engineError('ruleFieldMissing', `${path}.appliesTo.${field}`, `${label} lists ${show(item)} in appliesTo.${field}. That is not allowed.`));
        }
      }
    }
  }
}

function checkDates(rule: Raw, path: string, label: string, errors: EngineError[]): void {
  const from = rule.effectiveFrom;
  const to = rule.effectiveTo;
  let fromOk = false;
  let toOk = true;
  if (!isIsoDate(from)) {
    errors.push(engineError('invalidDate', `${path}.effectiveFrom`, `${label} has the start date ${show(from)}. Use a real date written YYYY-MM-DD.`));
  } else if (!isFirstOfMonth(from)) {
    errors.push(engineError('ruleDatesNotMonthAligned', `${path}.effectiveFrom`, `${label} starts on ${from}. A rule must start on the first day of a month.`));
  } else {
    fromOk = true;
  }
  if (to !== undefined) {
    if (!isIsoDate(to)) {
      toOk = false;
      errors.push(engineError('invalidDate', `${path}.effectiveTo`, `${label} has the end date ${show(to)}. Use a real date written YYYY-MM-DD.`));
    } else if (!isLastOfMonth(to)) {
      toOk = false;
      errors.push(engineError('ruleDatesNotMonthAligned', `${path}.effectiveTo`, `${label} ends on ${to}. A rule must end on the last day of a month.`));
    }
  }
  if (fromOk && toOk && typeof to === 'string' && to < (from as string)) {
    errors.push(engineError('ruleDatesInvalid', `${path}.effectiveTo`, `${label} ends on ${to}, before it starts on ${from as string}.`));
  }
}

function checkBands(rule: Raw, path: string, label: string, errors: EngineError[]): void {
  if (rule.bands === undefined) return;
  if (!Array.isArray(rule.bands)) {
    errors.push(engineError('ruleFieldMissing', `${path}.bands`, `${label} has bands that are not a list.`));
    return;
  }
  rule.bands.forEach((band: unknown, i: number) => {
    const bp = `${path}.bands[${i}]`;
    if (!isRecord(band)) {
      errors.push(engineError('ruleFieldMissing', bp, `${label} has a band that is not a record.`));
      return;
    }
    const from = moneyError(band.from, `${bp}.from`, `${label}, band ${i} start`);
    if (from) errors.push(from);
    if (band.to !== undefined) {
      const to = moneyError(band.to, `${bp}.to`, `${label}, band ${i} end`);
      if (to) errors.push(to);
      else if (!from && (band.to as number) < (band.from as number)) {
        errors.push(engineError('valueOutOfRange', `${bp}.to`, `${label}, band ${i} ends at ${String(band.to)}, before it starts at ${String(band.from)}.`));
      }
    }
    checkRate(band.rate, `${bp}.rate`, `${label}, band ${i} has the rate ${show(band.rate)}`, errors);
  });
}

function checkComponents(rule: Raw, path: string, label: string, errors: EngineError[]): void {
  if (rule.components === undefined) return;
  if (!Array.isArray(rule.components)) {
    errors.push(engineError('ruleFieldMissing', `${path}.components`, `${label} has components that are not a list.`));
    return;
  }
  const names = new Set<string>();
  rule.components.forEach((c: unknown, i: number) => {
    const cp = `${path}.components[${i}]`;
    if (!isRecord(c) || !nonEmptyString(c.name)) {
      errors.push(engineError('ruleFieldMissing', cp, `${label} has a component with no name.`));
      return;
    }
    if (names.has(c.name)) {
      errors.push(engineError('duplicateValue', `${cp}.name`, `${label} lists the component "${c.name}" twice.`));
    }
    names.add(c.name);
    const m = moneyError(c.minimum, `${cp}.minimum`, `${label}, component "${c.name}" minimum`);
    if (m) errors.push(m);
  });
}

function checkKindFields(
  kind: (typeof RULE_KINDS)[number],
  rule: Raw,
  path: string,
  label: string,
  errors: EngineError[],
): void {
  const need = (field: string, present: boolean, what = field) => {
    if (!present) errors.push(engineError('ruleFieldMissing', `${path}.${field}`, `${label} is a ${kind} rule. It needs ${what}.`));
  };
  switch (kind) {
    case 'contribution':
      need('party', rule.party !== undefined, 'a party');
      need('rate', rule.rate !== undefined, 'a rate');
      need('calculationBasis', rule.calculationBasis !== undefined, 'a calculation basis ("basic" or "gross")');
      break;
    case 'fixedFee':
      need('party', rule.party !== undefined, 'a party');
      need('fixedAmount', rule.fixedAmount !== undefined, 'a fixed amount');
      break;
    case 'minimumWage':
      need(
        'components',
        (Array.isArray(rule.components) && rule.components.length > 0) || rule.fixedAmount !== undefined,
        'a list of components or a fixed amount',
      );
      break;
    case 'payeBands':
      need('bands', Array.isArray(rule.bands) && rule.bands.length > 0, 'at least one band');
      break;
    case 'publicHoliday':
      checkHolidayDate(rule, path, label, errors);
      break;
    case 'holidayPay':
      need('multiplier', rule.multiplier !== undefined, 'a multiplier');
      need('hoursPerWeek', rule.hoursPerWeek !== undefined, 'hours per week');
      break;
    case 'maxDeduction':
      need('rate', rule.rate !== undefined || rule.fixedAmount !== undefined, 'a rate or a fixed amount');
      if (rule.rate !== undefined) need('calculationBasis', rule.calculationBasis !== undefined, 'a calculation basis when it has a rate');
      break;
  }
}

function checkHolidayDate(rule: Raw, path: string, label: string, errors: EngineError[]): void {
  const date = rule.date;
  if (date === undefined) {
    errors.push(engineError('ruleFieldMissing', `${path}.date`, `${label} is a publicHoliday rule. It needs the date of the holiday.`));
    return;
  }
  if (!isIsoDate(date)) {
    errors.push(engineError('invalidDate', `${path}.date`, `${label} has the holiday date ${show(date)}. Use a real date written YYYY-MM-DD.`));
    return;
  }
  const from = rule.effectiveFrom;
  const to = rule.effectiveTo;
  const before = isIsoDate(from) && date < from;
  const after = typeof to === 'string' && isIsoDate(to) && date > to;
  if (before || after) {
    errors.push(
      engineError('holidayDateOutsideRule', `${path}.date`, `${label} has the holiday date ${date}, which is outside the dates the rule is valid for (${String(from)} to ${typeof to === 'string' ? to : 'no end'}).`),
    );
  }
}

/** Two versions of one rule (same kind, name and party) must not overlap for the same category. */
function findAmbiguousRules(rules: Raw[]): EngineError[] {
  const errors: EngineError[] = [];
  const usable = rules
    .map((rule, index) => ({ rule, index }))
    .filter(
      ({ rule }) =>
        nonEmptyString(rule.id) &&
        nonEmptyString(rule.name) &&
        RULE_KINDS.some((k) => k === rule.kind) &&
        isIsoDate(rule.effectiveFrom) &&
        (rule.effectiveTo === undefined || isIsoDate(rule.effectiveTo)) &&
        isRecord(rule.appliesTo),
    );
  for (let i = 0; i < usable.length; i++) {
    for (let j = i + 1; j < usable.length; j++) {
      const a = usable[i]!;
      const b = usable[j]!;
      if (a.rule.kind !== b.rule.kind || a.rule.name !== b.rule.name || a.rule.party !== b.rule.party) continue;
      if (a.rule.id === b.rule.id) continue; // already reported as a duplicate id
      if (!sharesCategory(a.rule.appliesTo as Raw, b.rule.appliesTo as Raw)) continue;
      if (!datesOverlap(a.rule, b.rule)) continue;
      errors.push(
        engineError(
          'ambiguousRules',
          `rules[${b.index}]`,
          `Rules "${String(a.rule.id)}" and "${String(b.rule.id)}" are both ${String(a.rule.kind)} rules named "${String(a.rule.name)}" and are in force at the same time. End one before the other starts.`,
        ),
      );
    }
  }
  return errors;
}

function intersects(a: unknown, b: unknown): boolean {
  return Array.isArray(a) && Array.isArray(b) && a.some((x) => b.includes(x));
}

function sharesCategory(a: Raw, b: Raw): boolean {
  return intersects(a.employerTypes, b.employerTypes) && intersects(a.workerTypes, b.workerTypes);
}

function datesOverlap(a: Raw, b: Raw): boolean {
  const aFrom = a.effectiveFrom as string;
  const bFrom = b.effectiveFrom as string;
  const aTo = (a.effectiveTo as string | undefined) ?? '9999-12-31';
  const bTo = (b.effectiveTo as string | undefined) ?? '9999-12-31';
  return aFrom <= bTo && bFrom <= aTo;
}
