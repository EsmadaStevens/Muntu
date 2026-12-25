// The real data sources for "Finalise": the user's own client for reading, the server-only role for the one write.
import { zmRateGuards, zmRequirements, zmRules } from '@rules/zm';
import { lusakaToday } from '@/lib/clock';
import { adminClient, userClient } from './clients';
import type { FinaliseDeps, SourceResult, UserSource } from './finalise';

interface Resp {
  data?: unknown;
  error?: { message?: string } | null;
  status?: number;
}
interface Query extends PromiseLike<Resp> {
  eq(column: string, value: string): Query;
  maybeSingle(): PromiseLike<Resp>;
}
interface ReadClient {
  from(table: string): { select(columns: string): Query };
}

const rows = (data: unknown): Record<string, unknown>[] => (Array.isArray(data) ? (data as Record<string, unknown>[]) : []);

async function read<T>(request: PromiseLike<Resp>, map: (data: unknown) => T): Promise<SourceResult<T>> {
  try {
    const r = await request;
    if (r.error) return { ok: false, kind: r.status === 401 ? 'signedOut' : 'failed' };
    return { ok: true, data: map(r.data) };
  } catch {
    return { ok: false, kind: 'failed' };
  }
}

function userSource(accessToken: string): UserSource {
  const c = userClient(accessToken) as unknown as ReadClient;
  return {
    worker: (id) =>
      read(c.from('workers').select('id,name,role,worker_type,start_date,is_guard').eq('id', id).maybeSingle(), (d) => {
        if (d === null || d === undefined) return null;
        const r = d as Record<string, unknown>;
        return {
          id: String(r.id),
          name: String(r.name),
          role: String(r.role),
          workerType: r.worker_type === 'shortTerm' ? ('shortTerm' as const) : ('regular' as const),
          startDate: String(r.start_date),
          isGuard: r.is_guard === true,
        };
      }),
    displayName: () =>
      read(c.from('employers').select('display_name').maybeSingle(), (d) => {
        const v = (d as { display_name?: unknown } | null)?.display_name;
        return typeof v === 'string' ? v : null;
      }),
    advances: (workerId) =>
      read(c.from('advances').select('id,amount_ngwee,date_given,repay_per_month_ngwee,cancelled_at').eq('worker_id', workerId), (d) =>
        rows(d).map((r) => ({
          id: String(r.id),
          amountNgwee: Number(r.amount_ngwee),
          dateGiven: String(r.date_given),
          repayPerMonthNgwee: r.repay_per_month_ngwee === null || r.repay_per_month_ngwee === undefined ? null : Number(r.repay_per_month_ngwee),
          cancelledAt: typeof r.cancelled_at === 'string' ? r.cancelled_at : null,
        })),
      ),
    finalRuns: (workerId) =>
      read(c.from('pay_runs').select('id,month,result').eq('worker_id', workerId).eq('status', 'final'), (d) =>
        rows(d).map((r) => ({ id: String(r.id), month: String(r.month), result: r.result as { advances: { id: string; deducted: number }[] } })),
      ),
  };
}

export function realFinaliseDeps(): FinaliseDeps {
  return {
    today: () => lusakaToday(),
    rules: zmRules,
    requirements: zmRequirements,
    guards: zmRateGuards,
    userSource,
    async writeFinal(write) {
      try {
        const admin = adminClient() as unknown as { rpc(fn: string, args: Record<string, unknown>): PromiseLike<Resp> };
        const r = await admin.rpc('finalise_pay_run', { ...write });
        if (r.error) return { ok: false, code: String(r.error.message ?? '').includes('already_final') ? 'already_final' : 'failed' };
        return typeof r.data === 'string' ? { ok: true, id: r.data } : { ok: false, code: 'failed' };
      } catch {
        return { ok: false, code: 'failed' };
      }
    },
    // The kind of failure only. Never the token, a name or an amount.
    log: (kind) => console.error(`finalise: ${kind}`),
  };
}