// The real data source for the public payslip: one read, by the hash of the token, with server-only access.
import { systemNow } from '@/lib/clock';
import { adminClient } from './clients';
import type { FoundShare, LookupDeps } from './payslipLookup';

/** Exactly what the payslip shows. No ids, no worker id, nothing about the household beyond its frozen name. */
export const PUBLIC_SELECT =
  'expires_at,revoked_at,pay_runs(month,status,result,rules_used,employer_name,worker_name,worker_role,payment_reference)';

interface Resp {
  data?: unknown;
  error?: unknown;
}
interface Query {
  eq(column: string, value: string): { maybeSingle(): PromiseLike<Resp> };
}

export const realPayslipDeps: LookupDeps = {
  nowMs: () => systemNow().getTime(),
  async find(tokenHash) {
    const admin = adminClient() as unknown as { from(table: string): { select(columns: string): Query } };
    const { data, error } = await admin.from('payslip_shares').select(PUBLIC_SELECT).eq('token_hash', tokenHash).maybeSingle();
    if (error) throw new Error('read failed');
    if (data === null || data === undefined) return null;
    const row = data as { expires_at: string; revoked_at: string | null; pay_runs: Record<string, unknown> | Record<string, unknown>[] | null };
    const run = Array.isArray(row.pay_runs) ? row.pay_runs[0] : row.pay_runs;
    if (!run) return null;
    const found: FoundShare = {
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at,
      payRun: {
        month: String(run.month),
        status: run.status === 'final' ? 'final' : 'draft',
        result: (run.result ?? null) as FoundShare['payRun']['result'],
        rulesUsed: (run.rules_used ?? null) as FoundShare['payRun']['rulesUsed'],
        employerName: typeof run.employer_name === 'string' ? run.employer_name : null,
        workerName: typeof run.worker_name === 'string' ? run.worker_name : null,
        workerRole: typeof run.worker_role === 'string' ? run.worker_role : null,
        paymentReference: typeof run.payment_reference === 'string' ? run.payment_reference : null,
      },
    };
    return found;
  },
};