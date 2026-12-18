// A fake AppApi for component tests. Every method is a spy with a sensible default, and a test
// replaces only what it cares about.
import { vi } from 'vitest';
import type { AppApi, ApiResult, Household, WorkerWithPay } from '@/lib/api';

export const HOUSEHOLD: Household = { id: 'h1', employerType: 'household', isDemo: false, expiresAt: null };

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
  const api = {
    auth: {
      getSession: vi.fn(async () => ok<{ email: string } | null>({ email: 'mary@example.org' })),
      signIn: vi.fn(async (email: string) => ok({ email })),
      signUp: vi.fn(async (email: string) => ok({ email })),
      signOut: vi.fn(async () => undefined),
      ...overrides.auth,
    },
    household: {
      get: vi.fn(async () => ok<Household | null>(HOUSEHOLD)),
      create: vi.fn(async () => ok(HOUSEHOLD)),
      ...overrides.household,
    },
    workers: {
      list: vi.fn(async () => ok<WorkerWithPay[]>([])),
      add: vi.fn(async () => ok({ id: 'w-new' })),
      ...overrides.workers,
    },
  };
  return api;
}

export type FakeApi = ReturnType<typeof fakeApi>;
