// Share-link tokens. A token is 32 random bytes in base64url (43 characters). Only its SHA-256
// hash is ever stored. Pure: it uses only the Web Crypto API.
import { sha256Hex } from './canonical';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A new random token. It is shown once and never stored. */
export function newToken(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The hash that is stored: 64 lowercase hex characters. */
export const hashToken = (token: string): Promise<string> => sha256Hex(token);

/** Whether a string could be a token. A route refuses anything else without looking anything up. */
export const isWellFormedToken = (value: unknown): value is string => typeof value === 'string' && TOKEN.test(value);

export type ShareStatus = 'active' | 'expired' | 'revoked';

/** The state of a link. Revoked wins over expired. A link is expired from the instant it expires. */
export function shareStatus(share: { expiresAt: string; revokedAt: string | null }, nowMs: number): ShareStatus {
  if (share.revokedAt !== null) return 'revoked';
  return Date.parse(share.expiresAt) <= nowMs ? 'expired' : 'active';
}
