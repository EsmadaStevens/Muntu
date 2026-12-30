import { copy } from './copy';

/** The role in the list that makes a worker a guard or watchperson. */
export const GUARD_ROLE = copy.addWorker.guardRole;

/** `is_guard` follows the role: true only for the guard or watchperson role, whatever else is typed. */
export const isGuardRole = (role: string): boolean => role === GUARD_ROLE;
