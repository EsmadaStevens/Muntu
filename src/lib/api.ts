// The only door to the backend. Components talk to `AppApi` and never to the SDK, so the SDK is
// in one place and tests can use a plain fake. Records are read and written with the signed-in
// user's token only; row level security in the database decides who sees which row, and nothing
// here filters by employer as a substitute for it.
import { copy } from './copy';

export type ApiFailureKind = 'network' | 'signedOut' | 'refused' | 'failed';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; kind: ApiFailureKind; message: string };

export interface Household {
  id: string;
  employerType: 'household' | 'business';
  isDemo: boolean;
  expiresAt: string | null;
  /** The name the employer typed, for example "Zimba household", or null. */
  displayName: string | null;
}

/** One pay change, in whole ngwee. */
export interface StoredPay {
  /** The first day of a month, `YYYY-MM-01`. */
  effectiveMonth: string;
  basicNgwee: number;
  transportNgwee: number;
  housingNgwee: number;
  mealsNgwee: number;
  otherAllowanceNgwee: number;
}

export interface WorkerWithPay {
  id: string;
  name: string;
  role: string;
  workerType: 'regular' | 'shortTerm';
  startDate: string;
  /** `true`, `false`, or `null` for "not sure". What the employer says, not a fact. */
  napsaRegistered: boolean | null;
  /** "Guard or watchperson": holiday pay for this worker is not worked out (section 75(4)(b) uses 240 hours). */
  isGuard: boolean;
  payChanges: StoredPay[];
}

/** The parameters of the database function `add_worker_v2`, with its own snake_case names. */
export interface AddWorkerPayload {
  p_name: string;
  p_role: string;
  p_worker_type: 'regular' | 'shortTerm';
  p_start_date: string;
  p_napsa_registered: boolean | null;
  p_is_guard: boolean;
  p_effective_month: string;
  p_basic_ngwee: number;
  p_transport_ngwee: number;
  p_housing_ngwee: number;
  p_meals_ngwee: number;
  p_other_allowance_ngwee: number;
}

export interface AppApi {
  auth: {
    getSession(): Promise<ApiResult<{ email: string } | null>>;
    signIn(email: string, password: string): Promise<ApiResult<{ email: string }>>;
    /** Creates the account, then signs in. */
    signUp(email: string, password: string): Promise<ApiResult<{ email: string }>>;
    signOut(): Promise<void>;
  };
  household: {
    /** `null` when the user has no household yet. */
    get(): Promise<ApiResult<Household | null>>;
    /** Makes the household. The display name is optional and is sent only when there is one. */
    create(displayName?: string | null): Promise<ApiResult<Household>>;
    /** Changes or clears (null) the display name of the household with this id. */
    updateName(id: string, displayName: string | null): Promise<ApiResult<Household>>;
  };
  workers: {
    list(): Promise<ApiResult<WorkerWithPay[]>>;
    add(payload: AddWorkerPayload): Promise<ApiResult<{ id: string }>>;
  };
}

// ---- What the API needs from the SDK client, so a test can pass a fake. ----

interface ErrorLike {
  code?: string;
  message?: string;
  status?: number;
}
interface Resp {
  data?: unknown;
  error?: ErrorLike | null;
  status?: number;
}
interface SelectBuilder extends PromiseLike<Resp> {
  order(column: string, options?: { ascending?: boolean }): SelectBuilder;
  maybeSingle(): PromiseLike<Resp>;
}
interface InsertBuilder {
  select(columns: string): { single(): PromiseLike<Resp> };
}
interface TableBuilder {
  select(columns: string): SelectBuilder;
  insert(row: Record<string, unknown>): InsertBuilder;
  update(row: Record<string, unknown>): { eq(column: string, value: string): { select(columns: string): { single(): PromiseLike<Resp> } } };
}
export interface BackendLike {
  auth: {
    getSession(): Promise<Resp>;
    signIn: { email(args: { email: string; password: string }): Promise<Resp> };
    signUp: { email(args: { email: string; password: string; name: string }): Promise<Resp> };
    signOut(): Promise<unknown>;
  };
  from(table: string): TableBuilder;
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<Resp>;
}

// ---- Errors: one place turns anything into a plain sentence. ----

export interface MappedError {
  kind: ApiFailureKind;
  message: string;
}

const REFUSAL_CODES = new Set(['42501', '23505', '23503', '23514', '23502', '22001', '22003', '22007', '22008']);

/** Turns a status and database code into one plain sentence. No code or database text is returned. */
export function mapError(e: { status?: number; code?: string; message?: string }): MappedError {
  const status = e.status ?? 0;
  const code = e.code ?? '';
  const message = e.message ?? '';
  if (status === 0) return { kind: 'network', message: copy.errors.network };
  if (message.includes('no_household')) return { kind: 'refused', message: copy.errors.noHousehold };
  if (message.includes('pay_before_start')) return { kind: 'refused', message: copy.errors.payBeforeStart };
  if (status === 409 || REFUSAL_CODES.has(code)) return { kind: 'refused', message: copy.errors.refused };
  if (status === 401 || status === 403) return { kind: 'signedOut', message: copy.errors.signedOut };
  return { kind: 'failed', message: copy.errors.failed };
}

function mapAuthError(e: { status?: number; code?: string }): MappedError {
  switch (e.code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return { kind: 'refused', message: copy.errors.invalidLogin };
    case 'PASSWORD_TOO_SHORT':
      return { kind: 'refused', message: copy.errors.passwordTooShort };
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return { kind: 'refused', message: copy.errors.emailTaken };
    default:
      if (e.status === 0 || e.status === undefined) return { kind: 'network', message: copy.errors.network };
      return { kind: 'failed', message: copy.errors.failed };
  }
}

const fail = <T>(e: MappedError): ApiResult<T> => ({ ok: false, kind: e.kind, message: e.message });

// ---- Reading rows. A row that does not look right is a failure, not a guess. ----

class BadRow extends Error {}

function str(value: unknown): string {
  if (typeof value !== 'string') throw new BadRow();
  return value;
}
function ngwee(value: unknown): number {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw new BadRow();
  return n;
}
function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new BadRow();
  return value as Record<string, unknown>;
}

function readHousehold(value: unknown): Household {
  const r = record(value);
  if (r.employer_type !== 'household' && r.employer_type !== 'business') throw new BadRow();
  if (typeof r.is_demo !== 'boolean') throw new BadRow();
  if (r.expires_at !== null && typeof r.expires_at !== 'string') throw new BadRow();
  if (r.display_name !== null && r.display_name !== undefined && typeof r.display_name !== 'string') throw new BadRow();
  return { id: str(r.id), employerType: r.employer_type, isDemo: r.is_demo, expiresAt: r.expires_at, displayName: r.display_name ?? null };
}

function readWorker(value: unknown): WorkerWithPay {
  const r = record(value);
  if (r.worker_type !== 'regular' && r.worker_type !== 'shortTerm') throw new BadRow();
  if (r.napsa_registered !== null && typeof r.napsa_registered !== 'boolean') throw new BadRow();
  if (typeof r.is_guard !== 'boolean') throw new BadRow();
  if (!Array.isArray(r.pay_changes)) throw new BadRow();
  return {
    id: str(r.id),
    name: str(r.name),
    role: str(r.role),
    workerType: r.worker_type,
    startDate: str(r.start_date),
    napsaRegistered: r.napsa_registered,
    isGuard: r.is_guard,
    payChanges: r.pay_changes.map((p) => {
      const pr = record(p);
      return {
        effectiveMonth: str(pr.effective_month),
        basicNgwee: ngwee(pr.basic_ngwee),
        transportNgwee: ngwee(pr.transport_ngwee),
        housingNgwee: ngwee(pr.housing_ngwee),
        mealsNgwee: ngwee(pr.meals_ngwee),
        otherAllowanceNgwee: ngwee(pr.other_allowance_ngwee),
      };
    }),
  };
}

const HOUSEHOLD_COLUMNS = 'id,employer_type,is_demo,expires_at,display_name';

/** The exact select for the worker list: workers with their pay changes embedded. */
export const WORKERS_SELECT =
  'id,name,role,worker_type,start_date,napsa_registered,is_guard,pay_changes(effective_month,basic_ngwee,transport_ngwee,housing_ngwee,meals_ngwee,other_allowance_ngwee)';

const NGWEE_FIELDS = [
  'p_basic_ngwee',
  'p_transport_ngwee',
  'p_housing_ngwee',
  'p_meals_ngwee',
  'p_other_allowance_ngwee',
] as const;

/**
 * ackend can be the client, or a function that returns it. A function lets a page build the API while it renders on the server without touching the client, which only exists in the browser.
 */
export function createAppApi(source: BackendLike | (() => BackendLike)): AppApi {
  const be = (): BackendLike => (typeof source === 'function' ? source() : source);
  /** Runs one request. A thrown error is a network problem; a database error is mapped; a bad row is a failure. */
  async function run<T>(request: () => PromiseLike<Resp>, read: (data: unknown) => T): Promise<ApiResult<T>> {
    let response: Resp;
    try {
      response = await request();
    } catch {
      return fail({ kind: 'network', message: copy.errors.network });
    }
    if (response.error) {
      return fail(mapError({ status: response.status, code: response.error.code, message: response.error.message }));
    }
    try {
      return { ok: true, data: read(response.data) };
    } catch {
      return fail({ kind: 'failed', message: copy.errors.failed });
    }
  }

  const getHousehold = () =>
    run(
      () => be().from('employers').select(HOUSEHOLD_COLUMNS).maybeSingle(),
      (data) => (data === null || data === undefined ? null : readHousehold(data)),
    );

  const sessionEmail = (data: unknown): string | null => {
    if (data === null || data === undefined) return null;
    const user = (data as { session?: { user?: { email?: unknown } } }).session?.user;
    return typeof user?.email === 'string' ? user.email : null;
  };

  async function authCall(request: () => Promise<Resp>, fallbackEmail: string): Promise<ApiResult<{ email: string }>> {
    let response: Resp;
    try {
      response = await request();
    } catch {
      return fail({ kind: 'network', message: copy.errors.network });
    }
    if (response.error) return fail(mapAuthError({ status: response.error.status ?? response.status, code: response.error.code }));
    return { ok: true, data: { email: sessionEmail(response.data) ?? fallbackEmail } };
  }

  return {
    auth: {
      async getSession() {
        let response: Resp;
        try {
          response = await be().auth.getSession();
        } catch {
          return fail({ kind: 'network', message: copy.errors.network });
        }
        if (response.error) return fail(mapAuthError({ status: response.error.status ?? response.status, code: response.error.code }));
        const email = sessionEmail(response.data);
        return { ok: true, data: email === null ? null : { email } };
      },
      signIn: (email, password) => authCall(() => be().auth.signIn.email({ email, password }), email),
      async signUp(email, password) {
        const created = await authCall(() => be().auth.signUp.email({ email, password, name: email }), email);
        if (!created.ok) return created;
        return authCall(() => be().auth.signIn.email({ email, password }), email);
      },
      async signOut() {
        try {
          await be().auth.signOut();
        } catch {
          // Signing out must always succeed on screen. The page drops what it holds either way.
        }
      },
    },

    household: {
      get: getHousehold,
      async create(displayName) {
        const row: Record<string, unknown> = { employer_type: 'household' };
        if (displayName) row.display_name = displayName;
        const created = await run(() => be().from('employers').insert(row).select(HOUSEHOLD_COLUMNS).single(), readHousehold);
        if (created.ok) return created;
        // Two tabs at once: the unique key refuses the second row. If the household now exists, that is success.
        if (created.kind === 'refused') {
          const existing = await getHousehold();
          if (existing.ok && existing.data) return { ok: true, data: existing.data };
        }
        return created;
      },
      updateName: (id, displayName) =>
        run(() => be().from('employers').update({ display_name: displayName }).eq('id', id).select(HOUSEHOLD_COLUMNS).single(), readHousehold),
    },

    workers: {
      list: () =>
        run(
          () => be().from('workers').select(WORKERS_SELECT).order('name', { ascending: true }),
          (data) => {
            if (!Array.isArray(data)) throw new BadRow();
            return data.map(readWorker);
          },
        ),
      async add(payload) {
        for (const field of NGWEE_FIELDS) {
          const n = payload[field];
          if (!Number.isSafeInteger(n) || n < 0) return fail({ kind: 'refused', message: copy.errors.refused });
        }
        return run(
          () => be().rpc('add_worker_v2', { ...payload }),
          (data) => ({ id: str(data) }),
        );
      },
    },
  };
}
