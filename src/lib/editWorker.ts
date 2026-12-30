// The values and the checks for the Edit worker screen. Pure. The role, the job type, the NAPSA answer and the transport answer can
// change; the name, the start date and the pay cannot. `is_guard` is not a value here: it follows the role (see `isGuardRole`).
import type { TransportAnswer, WorkerEdit, WorkerWithPay } from './api';
import { copy } from './copy';

const OTHER = copy.addWorker.otherRoleOption;
const charLength = (text: string) => Array.from(text).length;

export interface EditWorkerValues {
  /** One of the suggested roles, or the "Other" option. */
  role: string;
  /** Used only when `role` is the "Other" option. */
  otherRole: string;
  workerType: 'regular' | 'shortTerm';
  napsa: 'yes' | 'no' | 'unsure';
  livesFar: TransportAnswer;
}

export type EditWorkerValidation = { ok: true; edit: WorkerEdit } | { ok: false; errors: Record<'role' | 'otherRole', string | undefined> };

/** The form's starting values: a role that is in the list is chosen in the list, any other role starts under "Other". */
export function valuesFromWorker(w: Pick<WorkerWithPay, 'role' | 'workerType' | 'napsaRegistered' | 'livesBeyond3kmNoTransport'>): EditWorkerValues {
  const listed = copy.addWorker.roles.some((r) => r === w.role);
  return {
    role: listed ? w.role : OTHER,
    otherRole: listed ? '' : w.role,
    workerType: w.workerType,
    napsa: w.napsaRegistered === true ? 'yes' : w.napsaRegistered === false ? 'no' : 'unsure',
    livesFar: w.livesBeyond3kmNoTransport,
  };
}

export function validateEditWorker(values: EditWorkerValues): EditWorkerValidation {
  const errors: Record<'role' | 'otherRole', string | undefined> = { role: undefined, otherRole: undefined };
  let role = values.role.trim();
  if (values.role === OTHER) {
    role = values.otherRole.trim();
    if (role.length === 0) errors.otherRole = copy.fieldError.otherRoleEmpty;
    else if (charLength(role) > 60) errors.otherRole = copy.fieldError.roleTooLong;
  } else if (role.length === 0) errors.role = copy.fieldError.roleEmpty;
  else if (charLength(role) > 60) errors.role = copy.fieldError.roleTooLong;
  if (errors.role !== undefined || errors.otherRole !== undefined) return { ok: false, errors };
  return {
    ok: true,
    edit: {
      role,
      workerType: values.workerType,
      napsaRegistered: values.napsa === 'yes' ? true : values.napsa === 'no' ? false : null,
      livesBeyond3kmNoTransport: values.livesFar,
    },
  };
}
