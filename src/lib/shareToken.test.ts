import { describe, expect, it } from 'vitest';
import { hashToken, isWellFormedToken, newToken, shareStatus } from './shareToken';

describe('newToken', () => {
  it('is 43 base64url characters', () => {
    for (let i = 0; i < 50; i += 1) expect(newToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
  it('differs every time', () => {
    const tokens = new Set(Array.from({ length: 200 }, () => newToken()));
    expect(tokens.size).toBe(200);
  });
  it('is well formed by its own check', () => {
    expect(isWellFormedToken(newToken())).toBe(true);
  });
});

describe('hashToken', () => {
  it('is the SHA-256 of the token as 64 hex characters (known vector)', async () => {
    expect(await hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('is stable, and different tokens give different hashes', async () => {
    const t = newToken();
    expect(await hashToken(t)).toBe(await hashToken(t));
    expect(await hashToken(t)).not.toBe(await hashToken(newToken()));
    expect(await hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
  });
  it('does not contain the token', async () => {
    const t = newToken();
    expect(await hashToken(t)).not.toContain(t.slice(0, 8));
  });
});

describe('isWellFormedToken', () => {
  it('accepts exactly 43 base64url characters', () => {
    expect(isWellFormedToken('A'.repeat(43))).toBe(true);
    expect(isWellFormedToken('a-_9'.repeat(10) + 'abc')).toBe(true);
  });
  it.each([
    '',
    'A'.repeat(42),
    'A'.repeat(44),
    `${'A'.repeat(42)}=`,
    `${'A'.repeat(42)}/`,
    `${'A'.repeat(42)}+`,
    `${'A'.repeat(42)} `,
    `${'A'.repeat(42)}\n`,
    `${'A'.repeat(42)}%`,
    `../${'A'.repeat(40)}`,
    null,
    undefined,
    123,
  ])('rejects %j', (value) => {
    expect(isWellFormedToken(value)).toBe(false);
  });
});

describe('shareStatus', () => {
  const NOW = Date.parse('2027-01-10T12:00:00Z');
  it('is active before the expiry', () => {
    expect(shareStatus({ expiresAt: '2027-01-10T12:00:01Z', revokedAt: null }, NOW)).toBe('active');
  });
  it('is expired from the exact instant of the expiry', () => {
    expect(shareStatus({ expiresAt: '2027-01-10T12:00:00Z', revokedAt: null }, NOW)).toBe('expired');
    expect(shareStatus({ expiresAt: '2027-01-09T00:00:00Z', revokedAt: null }, NOW)).toBe('expired');
  });
  it('is revoked when turned off, even if it has expired too', () => {
    expect(shareStatus({ expiresAt: '2027-02-10T00:00:00Z', revokedAt: '2027-01-05T00:00:00Z' }, NOW)).toBe('revoked');
    expect(shareStatus({ expiresAt: '2027-01-01T00:00:00Z', revokedAt: '2027-01-05T00:00:00Z' }, NOW)).toBe('revoked');
  });
  it('reads a database timestamp with an offset', () => {
    expect(shareStatus({ expiresAt: '2027-01-10T14:00:00+02:00', revokedAt: null }, NOW)).toBe('expired');
    expect(shareStatus({ expiresAt: '2027-01-10T14:00:01+02:00', revokedAt: null }, NOW)).toBe('active');
  });
});
