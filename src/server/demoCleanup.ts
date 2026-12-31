// The daily cleanup of sample households: the testable heart of POST /api/internal/cleanup-demos.
// It deletes only sign-in users listed in demo_accounts (only create_demo_household writes there, and only the server can
// call it), whose time has passed, and who own no real household. Deleting the user removes the sample household and
// everything under it, and its demo_accounts row. It also removes rate-limit rows older than 7 days.
export interface CleanupDeps {
  /** Users in demo_accounts whose expires_at has passed, at most `limit`. */
  expiredDemoUsers(limit: number): Promise<string[]>;
  /** True when this user owns a household that is not a sample. Such a user is never deleted. */
  ownsRealHousehold(userId: string): Promise<boolean>;
  deleteUser(userId: string): Promise<boolean>;
  /** Removes demo_slots rows older than 7 days and returns how many. */
  removeOldSlots(): Promise<number>;
  log(kind: string): void;
}

export const CLEANUP_BATCH = 500;

export async function cleanupDemosCore(deps: CleanupDeps): Promise<{ deleted: number; skipped: number; failed: number; slotsRemoved: number }> {
  let deleted = 0;
  let skipped = 0;
  let failed = 0;
  const users = await deps.expiredDemoUsers(CLEANUP_BATCH);
  for (const id of users) {
    try {
      if (await deps.ownsRealHousehold(id)) {
        skipped += 1;
        deps.log('skipped-real-household');
        continue;
      }
      if (await deps.deleteUser(id)) deleted += 1;
      else {
        failed += 1;
        deps.log('delete-failed');
      }
    } catch {
      failed += 1;
      deps.log('delete-failed');
    }
  }
  let slotsRemoved = 0;
  try {
    slotsRemoved = await deps.removeOldSlots();
  } catch {
    deps.log('slots-failed');
  }
  return { deleted, skipped, failed, slotsRemoved };
}
