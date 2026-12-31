import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CLEANUP_BATCH, cleanupDemosCore, type CleanupDeps } from './demoCleanup';

const deps = (patch: Partial<CleanupDeps> = {}): CleanupDeps => ({
  expiredDemoUsers: vi.fn(async () => ['u1', 'u2', 'u3']),
  ownsRealHousehold: vi.fn(async () => false),
  deleteUser: vi.fn(async () => true),
  removeOldSlots: vi.fn(async () => 4),
  log: vi.fn(),
  ...patch,
});

describe('the daily cleanup of sample households', () => {
  it('deletes every expired sample user it is given, in one batch of at most 500, and removes old rate-limit rows', async () => {
    const d = deps();
    expect(await cleanupDemosCore(d)).toEqual({ deleted: 3, skipped: 0, failed: 0, slotsRemoved: 4 });
    expect(d.expiredDemoUsers).toHaveBeenCalledWith(CLEANUP_BATCH);
    expect(CLEANUP_BATCH).toBe(500);
    expect(d.deleteUser).toHaveBeenCalledTimes(3);
  });
  it('never deletes a user who owns a real household', async () => {
    const d = deps({ ownsRealHousehold: vi.fn(async (id: string) => id === 'u2') });
    expect(await cleanupDemosCore(d)).toMatchObject({ deleted: 2, skipped: 1 });
    expect(d.deleteUser).not.toHaveBeenCalledWith('u2');
  });
  it('counts a failed delete and goes on with the rest', async () => {
    const d = deps({ deleteUser: vi.fn(async (id: string) => id !== 'u1') });
    expect(await cleanupDemosCore(d)).toMatchObject({ deleted: 2, failed: 1 });
    const thrown = deps({ ownsRealHousehold: vi.fn(async () => { throw new Error('x'); }) });
    expect(await cleanupDemosCore(thrown)).toMatchObject({ deleted: 0, failed: 3 });
  });
  it('reads the users to delete from demo_accounts only, never by email, and keeps the bearer check', () => {
    const real = readFileSync(join(__dirname, 'demoDeps.ts'), 'utf8');
    expect(real).toContain("from('demo_accounts').select('user_id').lt('expires_at'");
    expect(real).not.toMatch(/listUsers|email.*like|ilike/);
    const route = readFileSync(join(__dirname, '..', 'app', 'api', 'internal', 'cleanup-demos', 'route.ts'), 'utf8');
    expect(route).toContain('CLEANUP_TOKEN');
    expect(route).toContain('timingSafeEqual');
    expect(route).not.toMatch(/export async function GET/);
  });
});
