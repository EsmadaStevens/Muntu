// Validation and payload for the add-worker form. Pure: no React, no network, no clock (the
// caller passes today's date). Every problem is returned at once, keyed by field.
import type { AddWorkerPayload, TransportAnswer } from './api';
import { copy } from './copy';
import { isIsoDate } from './dates';
import { GUARD_ROLE, isGuardRole } from './guardRole';
import { parseKwacha } from './kwacha';

/** The value of the role choice that reveals the free-text role. */
export const OTHER_ROLE = copy.addWorker.otherRoleOption;
/** The role in the list that makes a worker a guard or watchperson. The flag follows the role; there is no separate tick box. */
export { GUARD_ROLE };

export interface AddWorkerValues {
  name: string;
  /** One of the suggested roles, `OTHER_ROLE`, or empty when nothing is chosen. */
  role: string;
  /** Used only when `role` is `OTHER_ROLE`. */
  otherRole: string;
  workerType: 'regular' | 'shortTerm';
  /** `YYYY-MM-DD` from the date input, or empty. */
  startDate: string;
  /** `1` to `12`, from a select, or empty. */
  appliesFromMonth: string;
  /** Four digits, from a select, or empty. */
  appliesFromYear: string;
  /** Kwacha text. */
  basic: string;
  transport: string;
  housing: string;
  meals: string;
  other: string;
  napsa: 'yes' | 'no' | 'unsure';
  /** SI 49 paragraph 6. Starts as 'unsure'. */
  livesFar: TransportAnswer;
}

export type FieldKey =
  | 'name'
  | 'role'
  | 'otherRole'
  | 'startDate'
  | 'appliesFrom'
  | 'basic'
  | 'transport'
  | 'housing'
  | 'meals'
  | 'other';

/** The order the fields appear on the form. The first invalid one gets focus. */
export const FIELD_ORDER: readonly FieldKey[] = [
  'name',
  'role',
  'otherRole',
  'startDate',
  'appliesFrom',
  'basic',
  'transport',
  'housing',
  'meals',
  'other',
];

export interface AddWorkerNotes {
  /** The start date is a real date after today. It is allowed. */
  futureStart: boolean;
  shortTerm: boolean;
}

export type AddWorkerValidation =
  | { ok: true; payload: AddWorkerPayload; notes: AddWorkerNotes }
  | { ok: false; errors: Partial<Record<FieldKey, string>>; firstInvalid: FieldKey; notes: AddWorkerNotes };

const EARLIEST_START = '1990-01-01';

/** Length in characters, counting a character outside the basic plane once, as the database does. */
const charLength = (text: string) => Array.from(text).length;

const MONEY_FIELDS = [
  ['basic', 'basic'],
  ['transport', 'transport'],
  ['housing', 'housing'],
  ['meals', 'meals'],
  ['other', 'other'],
] as const;

export function validateAddWorker(values: AddWorkerValues, today: string): AddWorkerValidation {
  const errors: Partial<Record<FieldKey, string>> = {};

  const name = values.name.trim();
  if (name.length === 0) errors.name = copy.fieldError.nameEmpty;
  else if (charLength(name) > 100) errors.name = copy.fieldError.nameTooLong;

  let role = '';
  if (values.role === '') {
    errors.role = copy.fieldError.roleEmpty;
  } else if (values.role === OTHER_ROLE) {
    role = values.otherRole.trim();
    if (role.length === 0) errors.otherRole = copy.fieldError.otherRoleEmpty;
    else if (charLength(role) > 60) errors.otherRole = copy.fieldError.roleTooLong;
  } else {
    role = values.role.trim();
    if (role.length === 0) errors.role = copy.fieldError.roleEmpty;
    else if (charLength(role) > 60) errors.role = copy.fieldError.roleTooLong;
  }

  const startDate = values.startDate;
  const startIsReal = isIsoDate(startDate);
  if (!startIsReal) errors.startDate = copy.fieldError.startDateInvalid;
  else if (startDate < EARLIEST_START) errors.startDate = copy.fieldError.startDateTooEarly;

  let effectiveMonth = '';
  const month = /^\d{1,2}$/.test(values.appliesFromMonth) ? Number(values.appliesFromMonth) : 0;
  const year = /^\d{4}$/.test(values.appliesFromYear) ? Number(values.appliesFromYear) : 0;
  if (month < 1 || month > 12 || year === 0) {
    errors.appliesFrom = copy.fieldError.appliesFromInvalid;
  } else {
    effectiveMonth = `${values.appliesFromYear}-${String(month).padStart(2, '0')}-01`;
    if (startIsReal && effectiveMonth < `${startDate.slice(0, 7)}-01`) {
      errors.appliesFrom = copy.fieldError.appliesFromBeforeStart;
    }
  }

  const ngwee: Record<string, number> = {};
  for (const [key, labelKey] of MONEY_FIELDS) {
    const text = values[key].trim();
    if (key !== 'basic' && text === '') {
      ngwee[key] = 0;
      continue;
    }
    const parsed = parseKwacha(text);
    if (parsed.ok) ngwee[key] = parsed.ngwee;
    else errors[key] = copy.kwachaError(parsed.reason, copy.addWorker.fields[labelKey]);
  }

  const notes: AddWorkerNotes = {
    futureStart: startIsReal && startDate > today,
    shortTerm: values.workerType === 'shortTerm',
  };

  const firstInvalid = FIELD_ORDER.find((f) => errors[f] !== undefined);
  if (firstInvalid !== undefined) return { ok: false, errors, firstInvalid, notes };

  const napsa = values.napsa === 'yes' ? true : values.napsa === 'no' ? false : null;
  return {
    ok: true,
    notes,
    payload: {
      p_name: name,
      p_role: role,
      p_worker_type: values.workerType,
      p_start_date: startDate,
      p_napsa_registered: napsa,
      p_is_guard: isGuardRole(role),
      p_effective_month: effectiveMonth,
      p_basic_ngwee: ngwee.basic!,
      p_transport_ngwee: ngwee.transport!,
      p_housing_ngwee: ngwee.housing!,
      p_meals_ngwee: ngwee.meals!,
      p_other_allowance_ngwee: ngwee.other!,
      p_lives_beyond_3km_no_transport: values.livesFar,
    },
  };
}
