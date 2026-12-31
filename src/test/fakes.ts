// A fake AppApi for component tests. Every method is a spy with a sensible default, and a test
// replaces only what it cares about. A replacement is wrapped in a spy too, so calls can be counted.
import { vi } from 'vitest';
import type { AdvanceRow, AppApi, ApiResult, FinalRunSummary, Household, PayRunRow, ShareRow, WorkerWithPay, PayRunListItem } from '@/lib/api';

export const HOUSEHOLD: Household = { id: 'h1', employerType: 'household', isDemo: false, expiresAt: null, displayName: null };

export const ok = <T,>(data: T): ApiResult<T> => ({ ok: true, data });
export const failure = <T,>(message: string, kind: 'network' | 'signedOut' | 'refused' | 'failed' = 'failed'): ApiResult<T> => ({
  ok: false,
  kind,
  message,
});

export interface FakeApiOverrides {
  auth?: Partial<AppApi['auth']>;
  demo?: Partial<AppApi['demo']>;
  household?: Partial<AppApi['household']>;
  workers?: Partial<AppApi['workers']>;
  advances?: Partial<AppApi['advances']>;
  payRuns?: Partial<AppApi['payRuns']>;
  shares?: Partial<AppApi['shares']>;
}

const SHARE: ShareRow = { id: 's1', payRunId: 'p1', expiresAt: '2027-01-20T00:00:00.000Z', revokedAt: null, createdAt: '2026-12-21T00:00:00.000Z' };
const ADVANCE: AdvanceRow = { id: 'a1', workerId: 'w1', amountNgwee: 50000, dateGiven: '2026-12-05', note: '', acknowledgedOn: null, repayPerMonthNgwee: null, cancelledAt: null };

export function fakeApi(overrides: FakeApiOverrides = {}) {
  const a = overrides.auth ?? {};
  const dm = overrides.demo ?? {};
  const h = overrides.household ?? {};
  const w = overrides.workers ?? {};
  const adv = overrides.advances ?? {};
  const pr = overrides.payRuns ?? {};
  const sh = overrides.shares ?? {};
  return {
    auth: {
      token: vi.fn(a.token ?? (async () => ok('test-token'))),
      getSession: vi.fn(a.getSession ?? (async () => ok<{ email: string } | null>({ email: 'mary@example.org' }))),
      signIn: vi.fn(a.signIn ?? (async (email: string) => ok({ email }))),
      signUp: vi.fn(a.signUp ?? (async (email: string) => ok({ email }))),
      signOut: vi.fn(a.signOut ?? (async () => undefined)),
    },
    demo: {
      create: vi.fn(dm.create ?? (async () => ok({ email: 'demo-0123456789abcdef0123456789abcdef@demo.muntu.invalid', password: 'p'.repeat(43) }))),
    },
    household: {
      get: vi.fn(h.get ?? (async () => ok<Household | null>(HOUSEHOLD))),
      create: vi.fn(h.create ?? (async (displayName?: string | null) => ok({ ...HOUSEHOLD, displayName: displayName ?? null }))),
      updateName: vi.fn(h.updateName ?? (async (_id: string, displayName: string | null) => ok({ ...HOUSEHOLD, displayName }))),
    },
    workers: {
      list: vi.fn(w.list ?? (async () => ok<WorkerWithPay[]>([]))),
      add: vi.fn(w.add ?? (async () => ok({ id: 'w-new' }))),
      update: vi.fn(
        w.update ??
          (async (id: string, edit: Parameters<AppApi['workers']['update']>[1]) =>
            ok<WorkerWithPay>({ id, name: 'Mary Banda', startDate: '2026-03-01', isGuard: edit.role === 'Guard or watchperson', payChanges: [], ...edit })),
      ),
    },
    advances: {
      list: vi.fn(adv.list ?? (async () => ok<AdvanceRow[]>([]))),
      listAll: vi.fn(adv.listAll ?? (async () => ok<AdvanceRow[]>([]))),
      create: vi.fn(adv.create ?? (async (input: Parameters<AppApi['advances']['create']>[0]) => ok<AdvanceRow>({ ...ADVANCE, ...input, repayPerMonthNgwee: input.repayPerMonthNgwee ?? null, acknowledgedOn: null }))),
      acknowledge: vi.fn(adv.acknowledge ?? (async (id: string, date: string) => ok<AdvanceRow>({ ...ADVANCE, id, acknowledgedOn: date }))),
      setRepayment: vi.fn(adv.setRepayment ?? (async (id: string, repay: number | null) => ok<AdvanceRow>({ ...ADVANCE, id, repayPerMonthNgwee: repay }))),
      cancel: vi.fn(adv.cancel ?? (async (id: string) => ok<AdvanceRow>({ ...ADVANCE, id, cancelledAt: '2026-12-16T10:00:00.000Z' }))),
    },
    payRuns: {
      get: vi.fn(pr.get ?? (async () => ok<PayRunRow | null>(null))),
      getById: vi.fn(pr.getById ?? (async () => ok<PayRunRow | null>(null))),
      listFinalForWorker: vi.fn(pr.listFinalForWorker ?? (async () => ok<FinalRunSummary[]>([]))),
      listAll: vi.fn(pr.listAll ?? (async () => ok<PayRunListItem[]>([]))),
      saveDraft: vi.fn(pr.saveDraft ?? (async () => ok({ id: 'p-new' }))),
      deleteDraft: vi.fn(pr.deleteDraft ?? (async () => ok<null>(null))),
      finalise: vi.fn(
        pr.finalise ??
          (async () => ok<Awaited<ReturnType<AppApi['payRuns']['finalise']>> extends ApiResult<infer D> ? D : never>({ kind: 'final', payRunId: 'p-final', alreadyFinal: false })),
      ),
    },
    shares: {
      list: vi.fn(sh.list ?? (async () => ok<ShareRow[]>([]))),
      create: vi.fn(sh.create ?? (async (payRunId: string) => ok<ShareRow>({ ...SHARE, payRunId }))),
      revoke: vi.fn(sh.revoke ?? (async (id: string) => ok<ShareRow>({ ...SHARE, id, revokedAt: '2026-12-22T00:00:00.000Z' }))),
    },
  };
}

export type FakeApi = ReturnType<typeof fakeApi>;
