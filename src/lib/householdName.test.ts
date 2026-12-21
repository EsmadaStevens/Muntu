import { describe, expect, it } from 'vitest';
import { copy } from './copy';
import { validateHouseholdName } from './householdName';

describe('validateHouseholdName', () => {
  it('empty or blank means no name', () => {
    expect(validateHouseholdName('')).toEqual({ ok: true, value: null });
    expect(validateHouseholdName('   ')).toEqual({ ok: true, value: null });
  });
  it('trims and keeps a name of 1 to 60 characters', () => {
    expect(validateHouseholdName('  Zimba household ')).toEqual({ ok: true, value: 'Zimba household' });
    expect(validateHouseholdName('Z')).toEqual({ ok: true, value: 'Z' });
    expect(validateHouseholdName('n'.repeat(60))).toEqual({ ok: true, value: 'n'.repeat(60) });
  });
  it('refuses 61 characters, with a message that names the field', () => {
    const r = validateHouseholdName('n'.repeat(61));
    expect(r).toEqual({ ok: false, message: copy.householdName.tooLong });
    expect(copy.householdName.tooLong.toLowerCase()).toContain('household name');
  });
  it('counts a character outside the basic plane once', () => {
    expect(validateHouseholdName('\u{1F600}'.repeat(60)).ok).toBe(true);
    expect(validateHouseholdName('\u{1F600}'.repeat(61)).ok).toBe(false);
  });
});
