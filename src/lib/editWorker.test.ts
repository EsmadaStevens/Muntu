import { describe, expect, it } from 'vitest';
import { copy } from './copy';
import { validateEditWorker, valuesFromWorker, type EditWorkerValues } from './editWorker';

const base = { role: 'Cook', workerType: 'regular' as const, napsaRegistered: null, livesBeyond3kmNoTransport: 'unsure' as const };
const values = (patch: Partial<EditWorkerValues> = {}): EditWorkerValues => ({ ...valuesFromWorker(base), ...patch });

describe('the starting values', () => {
  it('puts a listed role in the list and any other role under Other', () => {
    expect(valuesFromWorker(base)).toEqual({ role: 'Cook', otherRole: '', workerType: 'regular', napsa: 'unsure', livesFar: 'unsure' });
    expect(valuesFromWorker({ ...base, role: 'Night watch' })).toMatchObject({ role: copy.addWorker.otherRoleOption, otherRole: 'Night watch' });
  });
  it('turns the NAPSA answer into yes, no or not sure', () => {
    expect(valuesFromWorker({ ...base, napsaRegistered: true }).napsa).toBe('yes');
    expect(valuesFromWorker({ ...base, napsaRegistered: false }).napsa).toBe('no');
    expect(valuesFromWorker({ ...base, napsaRegistered: null }).napsa).toBe('unsure');
  });
  it('keeps the transport answer and the job type', () => {
    expect(valuesFromWorker({ ...base, workerType: 'shortTerm', livesBeyond3kmNoTransport: 'yes' })).toMatchObject({ workerType: 'shortTerm', livesFar: 'yes' });
  });
});

describe('the checks', () => {
  it('gives the changes, with the role from the list or the typed one', () => {
    expect(validateEditWorker(values({ role: 'Driver', napsa: 'yes', livesFar: 'no', workerType: 'shortTerm' }))).toEqual({
      ok: true,
      edit: { role: 'Driver', workerType: 'shortTerm', napsaRegistered: true, livesBeyond3kmNoTransport: 'no' },
    });
    const other = validateEditWorker(values({ role: copy.addWorker.otherRoleOption, otherRole: '  Tutor ' }));
    expect(other).toMatchObject({ ok: true, edit: { role: 'Tutor' } });
  });
  it('has no guard flag of its own: the role is all the screen sends (the flag follows it in the api)', () => {
    const r = validateEditWorker(values({ role: copy.addWorker.guardRole }));
    expect(r).toMatchObject({ ok: true, edit: { role: copy.addWorker.guardRole } });
    if (r.ok) expect(Object.keys(r.edit).sort()).toEqual(['livesBeyond3kmNoTransport', 'napsaRegistered', 'role', 'workerType']);
  });
  it('refuses an empty or too long typed role, and names the field', () => {
    expect(validateEditWorker(values({ role: copy.addWorker.otherRoleOption, otherRole: '  ' }))).toEqual({ ok: false, errors: { role: undefined, otherRole: copy.fieldError.otherRoleEmpty } });
    expect(validateEditWorker(values({ role: copy.addWorker.otherRoleOption, otherRole: 'x'.repeat(61) }))).toMatchObject({ ok: false, errors: { otherRole: copy.fieldError.roleTooLong } });
    expect(validateEditWorker(values({ role: '' }))).toMatchObject({ ok: false, errors: { role: copy.fieldError.roleEmpty } });
  });
});
