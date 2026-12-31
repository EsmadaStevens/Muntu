// The only door to the backend. Components talk to `AppApi` and never to the SDK, so the SDK is
// in one place and tests can use a plain fake. Records are read and written with the signed-in
// user's token only; row level security in the database decides who sees which row, and nothing
// here filters by employer as a substitute for it.
import type { PayResult, StatutoryRule } from '@muntu/engine';
import { systemNow } from './clock';
import { isGuardRole } from './guardRole';
import { copy } from './copy';
import type { BuiltPayRun, FinaliseOutcome, FinaliseRequest, PayRunInputs } from './payRun';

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

/** SI 49 paragraph 6: does the worker live more than 3 km from work, with no transport from the employer? What the employer says. */
export type TransportAnswer = 'yes' | 'no' | 'unsure';
export const TRANSPORT_ANSWERS: readonly TransportAnswer[] = ['yes', 'no', 'unsure'];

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
  livesBeyond3kmNoTransport: TransportAnswer;
  payChanges: StoredPay[];
}

/** The parameters of the database function `add_worker_v3`, with its own snake_case names. */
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
  p_lives_beyond_3km_no_transport: TransportAnswer;
}

/** What the edit screen can change. `is_guard` is not here: it is set from the role, in the same update. */
export interface WorkerEdit {
  role: string;
  workerType: 'regular' | 'shortTerm';
  napsaRegistered: boolean | null;
  livesBeyond3kmNoTransport: TransportAnswer;
}

/** One advance. */
export interface AdvanceRow {
  id: string;
  workerId: string;
  amountNgwee: number;
  /** `YYYY-MM-DD`. */
  dateGiven: string;
  note: string;
  /** The date the employer says the worker confirmed receipt, or null. */
  acknowledgedOn: string | null;
  /** The agreed monthly repayment, or null for the whole advance. */
  repayPerMonthNgwee: number | null;
  /** When the employer cancelled it, or null. */
  cancelledAt: string | null;
}

export interface NewAdvance {
  workerId: string;
  amountNgwee: number;
  dateGiven: string;
  note: string;
  /** The agreed monthly repayment. Left out: the whole advance. */
  repayPerMonthNgwee?: number | null;
}

/** One pay run, as stored. A draft has only its inputs; a final run also holds the frozen result and names. */
export interface PayRunRow {
  id: string;
  workerId: string;
  /** `YYYY-MM-01`. */
  month: string;
  status: 'draft' | 'final';
  basicNgwee: number;
  otherPay: PayRunInputs['otherPay'];
  holidaysWorked: PayRunInputs['holidaysWorked'];
  otherDeductions: PayRunInputs['otherDeductions'];
  paymentReference: string | null;
  result: PayResult | null;
  rulesUsed: StatutoryRule[] | null;
  ruleIdsUsed: string[] | null;
  employerName: string | null;
  workerName: string | null;
  workerRole: string | null;
  finalisedAt: string | null;
}

/** One pay run in the household's list: which worker and month, draft or final, and whether a figure said "rate not verified". */
export interface PayRunListItem {
  id: string;
  workerId: string;
  /** `YYYY-MM-01`. */
  month: string;
  status: 'draft' | 'final';
  rateNotVerified: boolean;
}
export interface FinalRunSummary {
  month: string;
  result: { advances: { id: string; deducted: number }[] };
}

/** A share link. The token itself is never stored or read back, so it is not here. */
export interface ShareRow {
  id: string;
  payRunId: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export type FinaliseResult =
  | { kind: 'final'; payRunId: string; alreadyFinal: boolean }
  | { kind: 'changed'; figures: BuiltPayRun; message: string };

/** The server action that finalises a pay run. The app passes the real one; a test passes a fake. */
export type FinaliseAction = (request: FinaliseRequest) => Promise<FinaliseOutcome>;

export interface AppApi {
  auth: {
    /** A fresh short-lived token for the signed-in user, for the finalise action. */
    token(): Promise<ApiResult<string>>;
    getSession(): Promise<ApiResult<{ email: string } | null>>;
    signIn(email: string, password: string): Promise<ApiResult<{ email: string }>>;
    /** Creates the account, then signs in. */
    signUp(email: string, password: string): Promise<ApiResult<{ email: string }>>;
    signOut(): Promise<void>;
  };
  /** "Try a sample household": asks this site's own server to make one. The details are for signing in at once, never to keep. */
  demo: {
    create(): Promise<ApiResult<{ email: string; password: string }>>;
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
    /** Changes the role (and `is_guard` with it), the job type, the NAPSA answer and the transport answer of one worker, in one update. */
    update(id: string, edit: WorkerEdit): Promise<ApiResult<WorkerWithPay>>;
  };
  advances: {
    /** Every advance of one worker, oldest first. */
    list(workerId: string): Promise<ApiResult<AdvanceRow[]>>;
    /** Every advance in the household, oldest first. */
    listAll(): Promise<ApiResult<AdvanceRow[]>>;
    create(input: NewAdvance): Promise<ApiResult<AdvanceRow>>;
    /** Records the date the worker confirmed receipt. It can be set once. */
    acknowledge(id: string, date: string): Promise<ApiResult<AdvanceRow>>;
    /** Sets or clears (null) the agreed monthly repayment. The database refuses it once anything has been deducted. */
    setRepayment(id: string, repayPerMonthNgwee: number | null): Promise<ApiResult<AdvanceRow>>;
    /** Cancels an advance. The database refuses it once the worker confirmed it or anything has been deducted. */
    cancel(id: string): Promise<ApiResult<AdvanceRow>>;
  };
  payRuns: {
    /** The pay run for this worker and month, or null. */
    get(workerId: string, month: string): Promise<ApiResult<PayRunRow | null>>;
    getById(id: string): Promise<ApiResult<PayRunRow | null>>;
    /** Every final run of one worker: the month and what each advance had deducted. Used for what is outstanding. */
    listFinalForWorker(workerId: string): Promise<ApiResult<FinalRunSummary[]>>;
    /** Every pay run in the household, newest month first. */
    listAll(): Promise<ApiResult<PayRunListItem[]>>;
    /** Makes a draft (id null) or changes one. Only the input columns are ever sent. */
    saveDraft(input: { id: string | null; workerId: string; inputs: PayRunInputs }): Promise<ApiResult<{ id: string }>>;
    deleteDraft(id: string): Promise<ApiResult<null>>;
    finalise(workerId: string, inputs: PayRunInputs, previewDigest: string): Promise<ApiResult<FinaliseResult>>;
  };
  shares: {
    list(payRunId: string): Promise<ApiResult<ShareRow[]>>;
    /** Stores only the hash of a token made in the browser. */
    create(payRunId: string, tokenHash: string): Promise<ApiResult<ShareRow>>;
    /** Turns a link off. Once. */
    revoke(id: string): Promise<ApiResult<ShareRow>>;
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
  eq(column: string, value: string): SelectBuilder;
  order(column: string, options?: { ascending?: boolean }): SelectBuilder;
  maybeSingle(): PromiseLike<Resp>;
}
interface InsertBuilder {
  select(columns: string): { single(): PromiseLike<Resp> };
}
interface DeleteBuilder extends PromiseLike<Resp> {
  eq(column: string, value: string): DeleteBuilder;
}
interface TableBuilder {
  select(columns: string): SelectBuilder;
  delete(): DeleteBuilder;
  insert(row: Record<string, unknown>): InsertBuilder;
  update(row: Record<string, unknown>): { eq(column: string, value: string): { select(columns: string): { single(): PromiseLike<Resp> } } };
}
export interface BackendLike {
  auth: {
    getSession(): Promise<Resp>;
    signIn: { email(args: { email: string; password: string }): Promise<Resp> };
    signUp: { email(args: { email: string; password: string; name: string }): Promise<Resp> };
    signOut(): Promise<unknown>;
    token(): Promise<Resp>;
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

/** The words the database's guards raise, each with its own plain sentence. The word itself is never shown. */
const TRIGGER_SENTENCES: readonly (readonly [string, string])[] = [
  ['pay_run_final', copy.errors.payRunFinal],
  ['already_final', copy.errors.alreadyFinal],
  ['share_limit', copy.errors.shareLimit],
  ['share_revoked', copy.errors.shareRevoked],
  ['advance_date_in_future', copy.errors.advanceDateInFuture],
  ['advance_ack_in_future', copy.errors.advanceDateInFuture],
  ['advance_ack_set', copy.errors.advanceAckSet],
  ['advance_has_deductions', copy.errors.advanceHasDeductions],
  ['advance_confirmed', copy.errors.advanceConfirmed],
  ['advance_cancelled', copy.errors.advanceCancelled],
];

/** Turns a status and database code into one plain sentence. No code or database text is returned. */
export function mapError(e: { status?: number; code?: string; message?: string }): MappedError {
  const status = e.status ?? 0;
  const code = e.code ?? '';
  const message = e.message ?? '';
  if (status === 0) return { kind: 'network', message: copy.errors.network };
  if (message.includes('no_household')) return { kind: 'refused', message: copy.errors.noHousehold };
  if (message.includes('pay_before_start')) return { kind: 'refused', message: copy.errors.payBeforeStart };
  for (const [word, sentence] of TRIGGER_SENTENCES) if (message.includes(word)) return { kind: 'refused', message: sentence };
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
  if (r.lives_beyond_3km_no_transport !== 'yes' && r.lives_beyond_3km_no_transport !== 'no' && r.lives_beyond_3km_no_transport !== 'unsure') throw new BadRow();
  if (!Array.isArray(r.pay_changes)) throw new BadRow();
  return {
    id: str(r.id),
    name: str(r.name),
    role: str(r.role),
    workerType: r.worker_type,
    startDate: str(r.start_date),
    napsaRegistered: r.napsa_registered,
    isGuard: r.is_guard,
    livesBeyond3kmNoTransport: r.lives_beyond_3km_no_transport,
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

const optStr = (value: unknown): string | null => (value === null || value === undefined ? null : str(value));
function rows<T>(data: unknown, read: (value: unknown) => T): T[] {
  if (!Array.isArray(data)) throw new BadRow();
  return data.map(read);
}

function readAdvance(value: unknown): AdvanceRow {
  const r = record(value);
  return {
    id: str(r.id),
    workerId: str(r.worker_id),
    amountNgwee: ngwee(r.amount_ngwee),
    dateGiven: str(r.date_given),
    note: str(r.note),
    acknowledgedOn: optStr(r.acknowledged_on),
    repayPerMonthNgwee: r.repay_per_month_ngwee === null || r.repay_per_month_ngwee === undefined ? null : ngwee(r.repay_per_month_ngwee),
    cancelledAt: optStr(r.cancelled_at),
  };
}

function readPayRun(value: unknown): PayRunRow {
  const r = record(value);
  if (r.status !== 'draft' && r.status !== 'final') throw new BadRow();
  const list = (v: unknown) => {
    if (!Array.isArray(v)) throw new BadRow();
    return v;
  };
  const resultValue = r.result === null || r.result === undefined ? null : record(r.result);
  const rulesValue = r.rules_used === null || r.rules_used === undefined ? null : list(r.rules_used).map(record);
  const idsValue = r.rule_ids_used === null || r.rule_ids_used === undefined ? null : list(r.rule_ids_used).map(str);
  return {
    id: str(r.id),
    workerId: str(r.worker_id),
    month: str(r.month),
    status: r.status,
    basicNgwee: ngwee(r.basic_ngwee),
    otherPay: list(r.other_pay).map((p) => {
      const x = record(p);
      return { name: str(x.name), amountNgwee: ngwee(x.amountNgwee) };
    }),
    holidaysWorked: list(r.holidays_worked).map((h) => {
      const x = record(h);
      const hours = optStr(x.hoursWorked);
      return hours === null ? { ruleId: str(x.ruleId) } : { ruleId: str(x.ruleId), hoursWorked: hours };
    }),
    otherDeductions: list(r.other_deductions).map((d) => {
      const x = record(d);
      return { label: str(x.label), amountNgwee: ngwee(x.amountNgwee) };
    }),
    paymentReference: optStr(r.payment_reference),
    result: resultValue as unknown as PayResult | null,
    rulesUsed: rulesValue as unknown as StatutoryRule[] | null,
    ruleIdsUsed: idsValue,
    employerName: optStr(r.employer_name),
    workerName: optStr(r.worker_name),
    workerRole: optStr(r.worker_role),
    finalisedAt: optStr(r.finalised_at),
  };
}

/** The list columns: the ids, the month and status, and only the "rate not verified" part of the result. */
export const PAY_RUN_LIST_COLUMNS = 'id,worker_id,month,status,rate_not_verified:result->rateNotVerified';
function readPayRunListItem(value: unknown): PayRunListItem {
  const r = record(value);
  if (r.status !== 'draft' && r.status !== 'final') throw new BadRow();
  return { id: str(r.id), workerId: str(r.worker_id), month: str(r.month), status: r.status, rateNotVerified: Array.isArray(r.rate_not_verified) && r.rate_not_verified.length > 0 };
}
function readFinalSummary(value: unknown): FinalRunSummary {
  const r = record(value);
  const result = record(r.result);
  if (!Array.isArray(result.advances)) throw new BadRow();
  return {
    month: str(r.month),
    result: {
      advances: result.advances.map((a) => {
        const x = record(a);
        return { id: str(x.id), deducted: ngwee(x.deducted) };
      }),
    },
  };
}

function readShare(value: unknown): ShareRow {
  const r = record(value);
  return { id: str(r.id), payRunId: str(r.pay_run_id), expiresAt: str(r.expires_at), revokedAt: optStr(r.revoked_at), createdAt: str(r.created_at) };
}

const HOUSEHOLD_COLUMNS = 'id,employer_type,is_demo,expires_at,display_name';

/** The exact select for the worker list: workers with their pay changes embedded. */
export const WORKERS_SELECT =
  'id,name,role,worker_type,start_date,napsa_registered,is_guard,lives_beyond_3km_no_transport,pay_changes(effective_month,basic_ngwee,transport_ngwee,housing_ngwee,meals_ngwee,other_allowance_ngwee)';

export const ADVANCE_COLUMNS = 'id,worker_id,amount_ngwee,date_given,note,acknowledged_on,repay_per_month_ngwee,cancelled_at';
export const PAY_RUN_COLUMNS =
  'id,worker_id,month,status,basic_ngwee,other_pay,holidays_worked,other_deductions,payment_reference,result,rules_used,rule_ids_used,employer_name,worker_name,worker_role,finalised_at';
export const FINAL_RUN_COLUMNS = 'month,result';
/** The share columns the app reads. The token hash is never one of them. */
export const SHARE_COLUMNS = 'id,pay_run_id,expires_at,revoked_at,created_at';

/** The input columns of a pay run: the only ones a draft is ever written with. */
function draftColumns(inputs: PayRunInputs): Record<string, unknown> {
  return {
    basic_ngwee: inputs.basicNgwee,
    other_pay: inputs.otherPay,
    holidays_worked: inputs.holidaysWorked,
    other_deductions: inputs.otherDeductions,
    payment_reference: inputs.paymentReference,
  };
}

function wholeNgwee(n: unknown): boolean {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}

const NGWEE_FIELDS = [
  'p_basic_ngwee',
  'p_transport_ngwee',
  'p_housing_ngwee',
  'p_meals_ngwee',
  'p_other_allowance_ngwee',
] as const;

/**
 * The backend can be the client, or a function that returns it. A function lets a page build the API while it renders on the server without touching the client, which only exists in the browser.
 */
export function createAppApi(source: BackendLike | (() => BackendLike), options: { finalise?: FinaliseAction; now?: () => Date; fetch?: typeof fetch } = {}): AppApi {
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

  async function getToken(): Promise<ApiResult<string>> {
    let response: Resp;
    try {
      response = await be().auth.token();
    } catch {
      return fail({ kind: 'network', message: copy.errors.network });
    }
    const token = (response.data as { token?: unknown } | null | undefined)?.token;
    if (response.error || typeof token !== 'string' || token === '') return fail({ kind: 'signedOut', message: copy.errors.signedOut });
    return { ok: true, data: token };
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
      token: getToken,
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

    demo: {
      async create() {
        const fetcher = options.fetch ?? globalThis.fetch;
        try {
          const r = await fetcher('/api/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', cache: 'no-store', credentials: 'same-origin' });
          const body = (await r.json().catch(() => null)) as { email?: unknown; password?: unknown; message?: unknown } | null;
          if (r.status === 201 && typeof body?.email === 'string' && typeof body.password === 'string') return { ok: true, data: { email: body.email, password: body.password } };
          if (r.status === 429) return fail({ kind: 'refused', message: copy.demo.tooMany });
          if (r.status === 503) return fail({ kind: 'refused', message: copy.demo.unavailable });
          return fail({ kind: 'failed', message: copy.demo.failed });
        } catch {
          return fail({ kind: 'network', message: copy.errors.network });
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
          () => be().rpc('add_worker_v3', { ...payload }),
          (data) => ({ id: str(data) }),
        );
      },
      update: (id, edit) =>
        run(
          () =>
            be()
              .from('workers')
              .update({
                role: edit.role,
                is_guard: isGuardRole(edit.role),
                worker_type: edit.workerType,
                napsa_registered: edit.napsaRegistered,
                lives_beyond_3km_no_transport: edit.livesBeyond3kmNoTransport,
              })
              .eq('id', id)
              .select(WORKERS_SELECT)
              .single(),
          readWorker,
        ),
    },

    advances: {
      list: (workerId) =>
        run(
          () => be().from('advances').select(ADVANCE_COLUMNS).eq('worker_id', workerId).order('date_given', { ascending: true }),
          (data) => rows(data, readAdvance),
        ),
      listAll: () =>
        run(
          () => be().from('advances').select(ADVANCE_COLUMNS).order('date_given', { ascending: true }),
          (data) => rows(data, readAdvance),
        ),
      async create(input) {
        if (!wholeNgwee(input.amountNgwee) || input.amountNgwee < 1) return fail({ kind: 'refused', message: copy.errors.refused });
        if (input.repayPerMonthNgwee !== undefined && input.repayPerMonthNgwee !== null && (!wholeNgwee(input.repayPerMonthNgwee) || input.repayPerMonthNgwee < 1)) {
          return fail({ kind: 'refused', message: copy.errors.refused });
        }
        const row: Record<string, unknown> = { worker_id: input.workerId, amount_ngwee: input.amountNgwee, date_given: input.dateGiven, note: input.note };
        if (input.repayPerMonthNgwee) row.repay_per_month_ngwee = input.repayPerMonthNgwee;
        return run(() => be().from('advances').insert(row).select(ADVANCE_COLUMNS).single(), readAdvance);
      },
      acknowledge: (id, date) =>
        run(() => be().from('advances').update({ acknowledged_on: date }).eq('id', id).select(ADVANCE_COLUMNS).single(), readAdvance),
      async setRepayment(id, repayPerMonthNgwee) {
        if (repayPerMonthNgwee !== null && (!wholeNgwee(repayPerMonthNgwee) || repayPerMonthNgwee < 1)) return fail({ kind: 'refused', message: copy.errors.refused });
        return run(() => be().from('advances').update({ repay_per_month_ngwee: repayPerMonthNgwee }).eq('id', id).select(ADVANCE_COLUMNS).single(), readAdvance);
      },
      cancel: (id) => {
        // The database sets the time itself; the value sent only has to be a time.
        const now = options.now ?? systemNow;
        return run(() => be().from('advances').update({ cancelled_at: now().toISOString() }).eq('id', id).select(ADVANCE_COLUMNS).single(), readAdvance);
      },
    },

    payRuns: {
      get: (workerId, month) =>
        run(
          () => be().from('pay_runs').select(PAY_RUN_COLUMNS).eq('worker_id', workerId).eq('month', month).maybeSingle(),
          (data) => (data === null || data === undefined ? null : readPayRun(data)),
        ),
      getById: (id) =>
        run(
          () => be().from('pay_runs').select(PAY_RUN_COLUMNS).eq('id', id).maybeSingle(),
          (data) => (data === null || data === undefined ? null : readPayRun(data)),
        ),
      listFinalForWorker: (workerId) =>
        run(
          () => be().from('pay_runs').select(FINAL_RUN_COLUMNS).eq('worker_id', workerId).eq('status', 'final').order('month', { ascending: true }),
          (data) => rows(data, readFinalSummary),
        ),
      listAll: () =>
        run(
          () => be().from('pay_runs').select(PAY_RUN_LIST_COLUMNS).order('month', { ascending: false }),
          (data) => rows(data, readPayRunListItem),
        ),
      async saveDraft({ id, workerId, inputs }) {
        const amounts = [inputs.basicNgwee, ...inputs.otherPay.map((p) => p.amountNgwee), ...inputs.otherDeductions.map((d) => d.amountNgwee)];
        if (!amounts.every(wholeNgwee)) return fail({ kind: 'refused', message: copy.errors.refused });
        const idOnly = (data: unknown) => ({ id: str(record(data).id) });
        if (id === null) {
          const row = { worker_id: workerId, month: inputs.month, ...draftColumns(inputs) };
          return run(() => be().from('pay_runs').insert(row).select('id').single(), idOnly);
        }
        return run(() => be().from('pay_runs').update(draftColumns(inputs)).eq('id', id).select('id').single(), idOnly);
      },
      deleteDraft: (id) =>
        run(
          () => be().from('pay_runs').delete().eq('id', id),
          () => null,
        ),
      async finalise(workerId, inputs, previewDigest) {
        const action = options.finalise;
        if (!action) return fail({ kind: 'failed', message: copy.errors.failed });
        const token = await getToken();
        if (!token.ok) return token;
        let outcome: FinaliseOutcome;
        try {
          outcome = await action({ accessToken: token.data, workerId, inputs, previewDigest });
        } catch {
          return fail({ kind: 'network', message: copy.errors.network });
        }
        if (outcome.ok) return { ok: true, data: { kind: 'final', payRunId: outcome.payRunId, alreadyFinal: outcome.alreadyFinal } };
        if (outcome.kind === 'changed') return { ok: true, data: { kind: 'changed', figures: outcome.figures, message: outcome.message } };
        return fail({ kind: outcome.kind === 'invalid' ? 'refused' : outcome.kind, message: outcome.message });
      },
    },

    shares: {
      list: (payRunId) =>
        run(
          () => be().from('payslip_shares').select(SHARE_COLUMNS).eq('pay_run_id', payRunId).order('created_at', { ascending: false }),
          (data) => rows(data, readShare),
        ),
      async create(payRunId, tokenHash) {
        if (!/^[0-9a-f]{64}$/.test(tokenHash)) return fail({ kind: 'refused', message: copy.errors.refused });
        return run(() => be().from('payslip_shares').insert({ pay_run_id: payRunId, token_hash: tokenHash }).select(SHARE_COLUMNS).single(), readShare);
      },
      revoke: (id) => {
        const now = options.now ?? systemNow;
        return run(
          () => be().from('payslip_shares').update({ revoked_at: now().toISOString() }).eq('id', id).select(SHARE_COLUMNS).single(),
          readShare,
        );
      },
    },
  };
}
