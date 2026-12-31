// The real dependencies of the sample-household server code. Server only.
import { createHash, randomBytes } from 'node:crypto';
import { zmRateGuards, zmRequirements, zmRules } from '@rules/zm';
import { lusakaToday, systemNow } from '@/lib/clock';
import { adminClient, authAdmin } from './clients';
import type { CleanupDeps } from './demoCleanup';
import type { DemoDeps, DemoSeed } from './demo';
import { realFinaliseDeps } from './finaliseDeps';

interface Resp {
  data?: unknown;
  error?: { message?: string } | null;
}
type Admin = {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<Resp>;
  from(table: string): {
    select(columns: string): {
      lt(column: string, value: string): { order(c: string, o: { ascending: boolean }): { limit(n: number): PromiseLike<Resp> } };
      eq(column: string, value: string | boolean): { eq(column: string, value: string | boolean): PromiseLike<Resp> };
    };
    delete(o: { count: 'exact' }): { lt(column: string, value: string): PromiseLike<Resp & { count?: number | null }> };
  };
};

const backendUrl = () => process.env.AMPLIFY_BACKEND_URL ?? '';
const admin = () => adminClient() as unknown as Admin;

async function deleteUser(userId: string): Promise<boolean> {
  try {
    const r = await authAdmin().deleteUser({ userId });
    return !r.error;
  } catch {
    return false;
  }
}

function readSeed(value: unknown): DemoSeed | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.months) || !Array.isArray(v.workers) || !Array.isArray(v.advances) || typeof v.expiresAt !== 'string') return null;
  return {
    expiresAt: v.expiresAt,
    months: v.months.map(String),
    workers: (v.workers as Record<string, unknown>[]).map((w) => ({
      id: String(w.id),
      name: String(w.name),
      role: String(w.role),
      startDate: String(w.startDate),
      basicNgwee: Number(w.basicNgwee),
      transportNgwee: Number(w.transportNgwee),
    })),
    advances: (v.advances as Record<string, unknown>[]).map((a) => ({
      id: String(a.id),
      workerId: String(a.workerId),
      amountNgwee: Number(a.amountNgwee),
      dateGiven: String(a.dateGiven),
      repayPerMonthNgwee: a.repayPerMonthNgwee === null || a.repayPerMonthNgwee === undefined ? null : Number(a.repayPerMonthNgwee),
    })),
  };
}

export function realDemoDeps(): DemoDeps {
  const salt = process.env.DEMO_IP_SALT ?? '';
  return {
    configured: () => salt.length >= 16 && backendUrl() !== '',
    hashAddress: (address) => createHash('sha256').update(`${salt}:${address}`).digest('hex'),
    async claimSlot(hash) {
      try {
        const r = await admin().rpc('claim_demo_slot', { p_ip_hash: hash });
        if (r.error) return 'failed';
        return r.data === true ? 'ok' : 'limited';
      } catch {
        return 'failed';
      }
    },
    randomHex: (bytes) => randomBytes(bytes).toString('hex'),
    // 32 random bytes: 43 base64url characters.
    randomPassword: () => randomBytes(32).toString('base64url'),
    async createUser(email, password) {
      try {
        const r = (await authAdmin().createUser({ email, password, name: 'Sample household' })) as { data?: { user?: { id?: unknown }; id?: unknown } | null; error?: unknown };
        const id = r.data?.user?.id ?? r.data?.id;
        return !r.error && typeof id === 'string' ? { ok: true, id } : { ok: false };
      } catch {
        return { ok: false };
      }
    },
    deleteUser,
    async createHousehold(ownerId, today) {
      try {
        const r = await admin().rpc('create_demo_household', { p_owner_id: ownerId, p_today: today });
        return r.error ? null : readSeed(r.data);
      } catch {
        return null;
      }
    },
    writeFinal: (write) => realFinaliseDeps().writeFinal(write),
    today: () => lusakaToday(),
    rules: zmRules,
    requirements: zmRequirements,
    guards: zmRateGuards,
    // The kind of failure only: never an address, a password, a network address or the request.
    log: (kind) => console.error(`demo: ${kind}`),
  };
}

export function realCleanupDeps(): CleanupDeps {
  return {
    async expiredDemoUsers(limit) {
      const r = await admin().from('demo_accounts').select('user_id').lt('expires_at', systemNow().toISOString()).order('expires_at', { ascending: true }).limit(limit);
      if (r.error) throw new Error('read');
      return Array.isArray(r.data) ? (r.data as { user_id: unknown }[]).map((x) => String(x.user_id)) : [];
    },
    async ownsRealHousehold(userId) {
      const r = await admin().from('employers').select('id').eq('owner_id', userId).eq('is_demo', false);
      if (r.error) throw new Error('read');
      return Array.isArray(r.data) && r.data.length > 0;
    },
    deleteUser,
    async removeOldSlots() {
      const weekAgo = systemNow();
      weekAgo.setTime(weekAgo.getTime() - 7 * 86_400_000);
      const r = await admin().from('demo_slots').delete({ count: 'exact' }).lt('created_at', weekAgo.toISOString());
      if (r.error) throw new Error('slots');
      return r.count ?? 0;
    },
    log: (kind) => console.error(`cleanup-demos: ${kind}`),
  };
}
