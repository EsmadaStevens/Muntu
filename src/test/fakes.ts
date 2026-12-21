// A fake AppApi for component tests. Every method is a spy with a sensible default, and a test
// replaces only what it cares about. A replacement is wrapped in a spy too, so calls can be counted.
import { vi } from 'vitest';
import type { AppApi, ApiResult, Household, WorkerWithPay } from '@/lib/api';

export const HOUSEHOLD: Household = { id: 'h1', employerType: 'household', isDemo: false, expiresAt: null, displayName: null };

export const ok = <T,>(data: T): ApiResult<T> => ({ ok: true, data });
export const failure = <T,>(message: string, kind: 'network' | 'signedOut' | 'refused' | 'failed' = 'failed'): ApiResult<T> => ({
  ok: false,
  kind,
  message,
});

export interface FakeApiOverrides {
  auth?: Partial<AppApi['auth']>;
  household?: Partial<AppApi['household']>;
  workers?: Partial<AppApi['workers']>;
}

export function fakeApi(overrides: FakeApiOverrides = {}) {
  const a = overrides.auth ?? {};
  const h = overrides.household ?? {};
  const w = overrides.workers ?? {};
  return {
    auth: {
      getSession: vi.fn(a.getSession ?? (async () => ok<{ email: string } | null>({ email: 'mary@example.org' }))),
      signIn: vi.fn(a.signIn ?? (async (email: string) => ok({ email }))),
      signUp: vi.fn(a.signUp ?? (async (email: string) => ok({ email }))),
      signOut: vi.fn(a.signOut ?? (async () => undefined)),
    },
    household: {
      get: vi.fn(h.get ?? (async () => ok<Household | null>(HOUSEHOLD))),
      create: vi.fn(h.create ?? (async (displayName?: string | null) => ok({ ...HOUSEHOLD, displayName: displayName ?? null }))),
      updateName: vi.fn(h.updateName ?? (async (_id: string, displayName: string | null) => ok({ ...HOUSEHOLD, displayName }))),
    },
    workers: {
      list: vi.fn(w.list ?? (async () => ok<WorkerWithPay[]>([]))),
      add: vi.fn(w.add ?? (async () => ok({ id: 'w-new' }))),
    },
  };
}

export type FakeApi = ReturnType<typeof fakeApi>;
