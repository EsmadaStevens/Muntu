// The household's display name: optional, what the employer typed, 1 to 60 characters. Pure.
import { copy } from './copy';

export type HouseholdNameResult = { ok: true; value: string | null } | { ok: false; message: string };

/** Empty or blank means no name (`null`). More than 60 characters is refused with a message that names the field. */
export function validateHouseholdName(text: string): HouseholdNameResult {
  const name = text.trim();
  if (name === '') return { ok: true, value: null };
  if (Array.from(name).length > 60) return { ok: false, message: copy.householdName.tooLong };
  return { ok: true, value: name };
}
