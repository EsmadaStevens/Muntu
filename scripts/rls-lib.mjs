// Pure helpers for scripts/rls-check.mjs. Nothing here touches the network, the CLI or the clock,
// so every rule that keeps the script safe is tested offline (scripts/rls-lib.test.ts).
import { createHash } from 'node:crypto';

/** The exact columns each table must have. A column added by mistake fails the check. */
export const TABLE_COLUMNS = {
  employers: ['id', 'owner_id', 'employer_type', 'is_demo', 'expires_at', 'created_at', 'display_name'],
  workers: ['id', 'employer_id', 'name', 'role', 'worker_type', 'start_date', 'napsa_registered', 'created_at', 'is_guard', 'lives_beyond_3km_no_transport'],
  pay_changes: [
    'id',
    'worker_id',
    'effective_month',
    'basic_ngwee',
    'transport_ngwee',
    'housing_ngwee',
    'meals_ngwee',
    'other_allowance_ngwee',
    'created_at',
  ],
  advances: ['id', 'worker_id', 'amount_ngwee', 'date_given', 'note', 'acknowledged_on', 'created_at', 'repay_per_month_ngwee', 'cancelled_at'],
  pay_runs: [
    'id',
    'worker_id',
    'month',
    'status',
    'basic_ngwee',
    'other_pay',
    'holidays_worked',
    'other_deductions',
    'advances_taken_in',
    'payment_reference',
    'result',
    'rules_used',
    'rule_ids_used',
    'employer_name',
    'worker_name',
    'worker_role',
    'finalised_at',
    'created_at',
  ],
  payslip_shares: ['id', 'pay_run_id', 'token_hash', 'expires_at', 'revoked_at', 'created_at'],
};

export const TABLES = Object.keys(TABLE_COLUMNS);

/** Every check, in the order it runs. `--list` prints this and does nothing else. */
export const CHECKS = [
  { id: 'rls-enabled', title: 'Row level security is on for every table (employers, workers, pay_changes, advances, pay_runs, payslip_shares)' },
  { id: 'no-anon-grants', title: 'No table or column grant to anon (or PUBLIC) on any of the tables' },
  { id: 'columns-exact', title: 'Each table has exactly the allowed columns (no phone, NRC, ID, bank or address)' },
  { id: 'a-sees-own-rows', title: 'User A can create a household, a worker, a pay change, and a worker through add_worker, and read them' },
  { id: 'b-reads-nothing', title: "User B reads none of A's rows in all three tables" },
  { id: 'b-cannot-change', title: "User B cannot update or delete A's rows (no row changes, confirmed by operator SQL)" },
  { id: 'b-cannot-insert', title: "User B cannot insert a worker under A's employer, a pay change under A's worker, or an employer with A's owner_id" },
  { id: 'signed-out-refused', title: 'A signed-out request is refused on all three tables' },
  { id: 'a-cannot-set-protected', title: 'A cannot set is_demo or expires_at, and cannot create a second employer' },
  { id: 'expired-household-hidden', title: "An employer whose expires_at has passed hides itself and its children from its own owner" },
  { id: 'add-worker-atomic', title: 'add_worker creates the worker and first pay change together, and creates nothing when the pay is invalid or before the start month' },
  { id: 'advances-rls', title: "Advances: A logs and confirms one once, cannot change an amount, delete, or use a future date; B reads and changes nothing" },
  { id: 'pay-run-drafts', title: 'Pay runs: A saves, edits and deletes a draft, and cannot write status, result or any frozen column; B reads and changes nothing' },
  { id: 'finalise-server-only', title: 'finalise_pay_run is refused to a signed-in user and to a signed-out request' },
  { id: 'frozen-as-user', title: 'A final pay run cannot be changed or deleted by its owner, and B cannot see it' },
  { id: 'frozen-as-operator', title: 'A final pay run cannot be changed or deleted directly even by the operator, and nothing in it moved' },
  { id: 'advance-terms-and-cancel', title: 'Advance terms: A sets, changes and cancels while nothing is deducted; after a deduction, a change or a cancel is refused; a confirmed or cancelled advance cannot be cancelled or changed; B can do none of it' },
  { id: 'share-limit-and-revoke', title: 'Share links: five active at most, final pay runs only, revoked once and never undone, B sees none' },
  { id: 'public-route', title: 'The deployed payslip route: a good link opens, and a wrong, expired, revoked or malformed link give the same 404, all with no-store, noindex and no-referrer' },
  { id: 'demo-households', title: 'Sample households: the two tables and both functions are server-only; a sample household is private, ends after 24 hours, caps its links, and goes with its user' },
  { id: 'cascades', title: 'Deleting a worker removes its pay changes, and deleting an employer removes its workers, pay changes, advances, final pay runs and share links' },
  { id: 'user-delete-cascade', title: "Deleting a sign-in user removes that user's employer, workers and pay changes" },
  { id: 'lint', title: 'db lint reports no error-level finding' },
];

// ---- Pay runs, shares and the deployed route ----

const MONTH = /^\d{4}-\d{2}-01$/;
const HASH = /^[0-9a-f]{64}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** The preview site, used when RLS_PREVIEW_SITE is not set. */
export const DEFAULT_PREVIEW_SITE = 'https://preview-cmti--muntu.amplify.app';

export function assertMonth(v) {
  if (typeof v !== 'string' || !MONTH.test(v)) throw new RlsCheckError('Refusing to build SQL: the month is not the first day of a month.');
  return v;
}
export function assertHash(v) {
  if (typeof v !== 'string' || !HASH.test(v)) throw new RlsCheckError('Refusing to build SQL: the hash is not 64 lowercase hex digits.');
  return v;
}
export const isToken = (v) => typeof v === 'string' && TOKEN.test(v);

/** A share token from 32 random bytes the caller supplies: base64url, 43 characters. Same shape as the app's. */
export function tokenFromBytes(bytes) {
  if (!bytes || bytes.length !== 32) throw new RlsCheckError('A token needs exactly 32 random bytes.');
  return Buffer.from(bytes).toString('base64url');
}
export function hashToken(token) {
  if (!isToken(token)) throw new RlsCheckError('Refusing to hash: the token is not 43 base64url characters.');
  return createHash('sha256').update(token).digest('hex');
}

/** The preview site address, or a throw. It must be an https amplify.app address with "preview" in its name, so production cannot be named. */
export function previewSiteUrl(value) {
  let u;
  try {
    u = new URL(String(value));
  } catch {
    throw new RlsCheckError('Refusing to run the route check: the preview site address is not a URL.');
  }
  const ok = u.protocol === 'https:' && /^[a-z0-9-]*preview[a-z0-9-]*\.amplify\.app$/.test(u.host) && u.pathname === '/' && u.search === '' && u.hash === '' && u.username === '' && u.password === '';
  if (!ok) throw new RlsCheckError('Refusing to run the route check: the preview site must be an https amplify.app address with "preview" in its name.');
  return u.origin;
}

/** The payslip address for a token, built only from the checked site address and a checked token. */
export function routeUrl(site, token) {
  if (!isToken(token)) throw new RlsCheckError('Refusing to build the route address: the token is not 43 base64url characters.');
  return `${previewSiteUrl(site)}/payslip/${token}`;
}

/** The answers the route must give on every response. */
export const ROUTE_HEADERS = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' };

/** Problems with a Content-Security-Policy value for the payslip page. Empty means it is strict enough. */
export function cspProblems(value) {
  if (typeof value !== 'string' || value === '') return ['there is no Content-Security-Policy header'];
  const problems = [];
  const directive = (name) => value.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `));
  if (directive('default-src') !== "default-src 'none'") problems.push("default-src is not 'none'");
  const script = directive('script-src') ?? '';
  const style = directive('style-src') ?? '';
  for (const [name, d] of [['script-src', script], ['style-src', style]]) {
    if (d === '') problems.push(`there is no ${name}`);
    if (/'unsafe-inline'|'unsafe-eval'|\*|https?:|data:|blob:/.test(d)) problems.push(`${name} allows more than hashed content`);
    if (d !== '' && !/'sha256-[A-Za-z0-9+/]{43}='/.test(d)) problems.push(`${name} has no hash`);
  }
  if (!/frame-ancestors 'none'/.test(value)) problems.push("frame-ancestors is not 'none'");
  if (!/base-uri 'none'/.test(value)) problems.push("base-uri is not 'none'");
  return problems;
}

/**
 * Operator SQL for pay runs, advances and shares. Fixed text; the only values are checked UUIDs, a checked month and a
 * checked hash. The two statements that try to break the frozen rule (frozenUpdate, frozenDelete) are expected to FAIL.
 */
export const payRunSql = {
  counts: (employerId) => {
    const id = assertUuid(employerId, 'employer id');
    const workers = `select id from public.workers where employer_id = '${id}'`;
    const runs = `select id from public.pay_runs where worker_id in (${workers})`;
    return (
      `select (select count(*) from public.advances where worker_id in (${workers})) as advances, ` +
      `(select count(*) from public.pay_runs where worker_id in (${workers})) as pay_runs, ` +
      `(select count(*) from public.payslip_shares where pay_run_id in (${runs})) as shares`
    );
  },

  /** The ids of every pay run and advance under an employer, as comma-separated text, so a later check can prove they are gone. */
  ids: (employerId) => {
    const workers = `select id from public.workers where employer_id = '${assertUuid(employerId, 'employer id')}'`;
    return (
      `select (select coalesce(string_agg(id::text, ','), '') from public.pay_runs where worker_id in (${workers})) as runs, ` +
      `(select coalesce(string_agg(id::text, ','), '') from public.advances where worker_id in (${workers})) as advances`
    );
  },

  /** How many of these pay runs, advances and the share links of these pay runs still exist. */
  remaining: (runIds, advanceIds) => {
    const list = (values, what) => (values.length === 0 ? "'00000000-0000-0000-0000-000000000000'" : values.map((v) => `'${assertUuid(v, what)}'`).join(', '));
    const runs = list(runIds, 'pay run id');
    return (
      `select (select count(*) from public.pay_runs where id in (${runs})) as pay_runs, ` +
      `(select count(*) from public.advances where id in (${list(advanceIds, 'advance id')})) as advances, ` +
      `(select count(*) from public.payslip_shares where pay_run_id in (${runs})) as shares`
    );
  },

  /** What a pay run holds, to prove nothing moved. */
  runSnapshot: (payRunId) =>
    `select id, status, basic_ngwee, worker_name, worker_role, employer_name, result, rules_used, rule_ids_used, finalised_at from public.pay_runs where id = '${assertUuid(payRunId, 'pay run id')}'`,

  /** Makes a final pay run, as the server does. The figures are fixed text. */
  finalise: (workerId, month) =>
    `select public.finalise_pay_run('${assertUuid(workerId, 'worker id')}', '${assertMonth(month)}', 130000, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, '[]'::jsonb, ` +
    `'{"month":{"year":2026,"month":6},"employerType":"household","workerType":"regular","basic":130000,"otherPay":[],"holidayPay":[],"gross":130000,"contributions":[],"fixedFees":[],"otherDeductions":[],"advances":[],"deductionCap":null,"flags":{"deductionCapExceeded":false,"netPayFloorReached":false,"deductionLimitNotVerified":false,"employeeFeeSkippedZeroPay":false},"employeeStatutoryTotal":0,"netPay":130000,"employerShareTotal":0,"employerTotalCost":130000,"rateNotVerified":[],"ruleIdsUsed":[]}'::jsonb, '[]'::jsonb, array[]::text[], 'RLS check household', 'RLS check worker', 'Cook') as id`,

  /** Makes a final pay run that took `deducted` ngwee of one advance, as the server would. */
  finaliseWithAdvance: (workerId, month, advanceId, deducted) => {
    const adv = assertUuid(advanceId, 'advance id');
    if (!Number.isSafeInteger(deducted) || deducted < 1) throw new RlsCheckError('Refusing to build SQL: the deducted amount must be a whole number of ngwee above zero.');
    return (
      `select public.finalise_pay_run('${assertUuid(workerId, 'worker id')}', '${assertMonth(month)}', 130000, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, '[]'::jsonb, ` +
      `'{"month":{"year":2026,"month":6},"employerType":"household","workerType":"regular","basic":130000,"otherPay":[],"holidayPay":[],"gross":130000,"contributions":[],"fixedFees":[],"otherDeductions":[],"advances":[{"id":"${adv}","outstanding":${deducted},"deducted":${deducted},"carriedForward":0}],"deductionCap":null,"flags":{"deductionCapExceeded":false,"netPayFloorReached":false,"deductionLimitNotVerified":false,"employeeFeeSkippedZeroPay":false},"employeeStatutoryTotal":0,"netPay":130000,"employerShareTotal":0,"employerTotalCost":130000,"rateNotVerified":[],"ruleIdsUsed":[]}'::jsonb, ` +
      `'[]'::jsonb, array[]::text[], 'RLS check household', 'RLS check worker', 'Cook') as id`
    );
  },

  /** Expected to fail: the frozen trigger refuses it, even for the operator. */
  frozenUpdate: (payRunId) => `update public.pay_runs set basic_ngwee = 1 where id = '${assertUuid(payRunId, 'pay run id')}'`,
  /** Expected to fail: a direct delete of a final row is refused. */
  frozenDelete: (payRunId) => `delete from public.pay_runs where id = '${assertUuid(payRunId, 'pay run id')}'`,

  /** A share row with a known hash. mode: 'active' | 'expired' | 'revoked'. */
  insertShare: (payRunId, hash, mode) => {
    const id = assertUuid(payRunId, 'pay run id');
    const h = assertHash(hash);
    const when = { active: "now() + interval '30 days', null", expired: "now() - interval '1 hour', null", revoked: "now() + interval '30 days', now()" }[mode];
    if (!when) throw new RlsCheckError('Refusing to build SQL: the share mode must be "active", "expired" or "revoked".');
    return `insert into public.payslip_shares (pay_run_id, token_hash, expires_at, revoked_at) values ('${id}', '${h}', ${when})`;
  },
};

export class RlsCheckError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RlsCheckError';
  }
}

// ---- Arguments and the preview-only guard ----

/** Reads the command line. Only `--confirm <value>`, `--list` and `--help` exist. */
export function parseArgs(argv) {
  const args = { confirm: null, list: false, help: false, unknown: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--list') args.list = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--confirm') {
      args.confirm = argv[i + 1] ?? '';
      i += 1;
    } else if (a.startsWith('--confirm=')) args.confirm = a.slice('--confirm='.length);
    else args.unknown.push(a);
  }
  return args;
}

function hostOf(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.host.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Throws unless the caller said the target is preview. Called before anything else happens. */
export function assertConfirmed(args) {
  if (args.unknown.length > 0) throw new RlsCheckError(`Unknown option: ${args.unknown[0]}`);
  if (args.confirm !== 'preview') {
    throw new RlsCheckError('Refusing to run. Pass "--confirm preview" to say the target is the preview environment.');
  }
}

/**
 * Throws unless it is safe to run: `--confirm preview` was given, both backend addresses are real
 * https addresses, and they are different. The script never reads or writes production.
 */
export function assertCanRun({ args, previewUrl, productionUrl }) {
  if (args.unknown.length > 0) throw new RlsCheckError(`Unknown option: ${args.unknown[0]}`);
  if (args.confirm !== 'preview') {
    throw new RlsCheckError('Refusing to run. Pass "--confirm preview" to say the target is the preview environment.');
  }
  const preview = hostOf(previewUrl);
  const production = hostOf(productionUrl);
  if (!preview) throw new RlsCheckError('Refusing to run: the preview backend address is missing or is not an https address.');
  if (!production) throw new RlsCheckError('Refusing to run: the production backend address is missing or is not an https address, so it cannot be told apart from preview.');
  if (preview === production) throw new RlsCheckError('Refusing to run: the preview and production backend addresses are the same.');
}

// ---- Values that go into SQL ----

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TEST_EMAIL = /^rls-check-[0-9a-f]{16}@example\.com$/;

export const isUuid = (v) => typeof v === 'string' && UUID.test(v);
export const isTestEmail = (v) => typeof v === 'string' && TEST_EMAIL.test(v);

export function assertUuid(v, what = 'id') {
  if (!isUuid(v)) throw new RlsCheckError(`Refusing to build SQL: ${what} is not a UUID.`);
  return v;
}
export function assertTestEmail(v) {
  if (!isTestEmail(v)) throw new RlsCheckError('Refusing to build SQL: the email is not one of this script\u2019s test emails.');
  return v;
}

/** A fresh test email, from random bytes the caller supplies (16 hex digits). */
export function testEmail(hex16) {
  return assertTestEmail(`rls-check-${hex16}@example.com`);
}

const LIST = (names) => names.map((n) => `'${n}'`).join(', ');

/**
 * Operator SQL. Each statement is fixed text. The only values put into it are UUIDs and test
 * emails that were checked first, so no string from a user or from the network can reach the SQL.
 */
/** A sign-in user id from the auth service: letters, digits, _ and -, 8 to 64 long. Anything else is refused before it reaches SQL. */
export function assertUserId(v) {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(v)) throw new RlsCheckError('Refusing to build SQL: that is not a user id.');
  return v;
}
/** Operator SQL for the sample-household check. */
export const demoSql = {
  tables: ['demo_slots', 'demo_accounts'],
  rlsFlags: () => "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname in ('demo_slots', 'demo_accounts') order by relname",
  userGrants: () =>
    "select table_name, privilege_type, grantee from information_schema.role_table_grants where table_schema = 'public' and table_name in ('demo_slots', 'demo_accounts') and grantee in ('anon', 'authenticated', 'PUBLIC') " +
    "union all select table_name, privilege_type, grantee from information_schema.column_privileges where table_schema = 'public' and table_name in ('demo_slots', 'demo_accounts') and grantee in ('anon', 'authenticated', 'PUBLIC')",
  create: (userId) => `select public.create_demo_household('${assertUserId(userId)}', current_date) as seed`,
  leftovers: (userId, employerId) => {
    const u = assertUserId(userId);
    const e = assertUuid(employerId, 'employer id');
    return (
      `select (select count(*) from public.demo_accounts where user_id = '${u}') as accounts, ` +
      `(select count(*) from public.employers where id = '${e}') as employers, ` +
      `(select count(*) from public.workers where employer_id = '${e}') as workers`
    );
  },
};
export const operatorSql = {
  rlsFlags: () =>
    `select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname in (${LIST(TABLES)}) order by relname`,

  anonGrants: () =>
    `select 'table' as kind, table_name as name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name in (${LIST(TABLES)}) and grantee in ('anon', 'PUBLIC') ` +
    `union all select 'column', table_name || '.' || column_name, privilege_type from information_schema.column_privileges where table_schema = 'public' and table_name in (${LIST(TABLES)}) and grantee in ('anon', 'PUBLIC')`,

  columns: () =>
    `select table_name, column_name from information_schema.columns where table_schema = 'public' and table_name in (${LIST(TABLES)}) order by table_name, ordinal_position`,

  userIdByEmail: (email) => `select id from auth."user" where email = '${assertTestEmail(email)}'`,

  employerExpiry: (employerId, mode) => {
    const id = assertUuid(employerId, 'employer id');
    if (mode === 'past') return `update public.employers set expires_at = now() - interval '1 hour' where id = '${id}'`;
    if (mode === 'clear') return `update public.employers set expires_at = null where id = '${id}'`;
    throw new RlsCheckError('Refusing to build SQL: the expiry mode must be "past" or "clear".');
  },

  counts: (employerId) => {
    const id = assertUuid(employerId, 'employer id');
    return (
      `select (select count(*) from public.employers where id = '${id}') as employers, ` +
      `(select count(*) from public.workers where employer_id = '${id}') as workers, ` +
      `(select count(*) from public.pay_changes where worker_id in (select id from public.workers where employer_id = '${id}')) as pay_changes`
    );
  },

  snapshot: (employerId) => {
    const id = assertUuid(employerId, 'employer id');
    return (
      `select w.id, w.name, w.role, w.worker_type, w.start_date, p.effective_month, p.basic_ngwee ` +
      `from public.workers w left join public.pay_changes p on p.worker_id = w.id where w.employer_id = '${id}' order by w.id, p.effective_month`
    );
  },

  employerById: (employerId) => `select id, owner_id, is_demo, expires_at from public.employers where id = '${assertUuid(employerId, 'employer id')}'`,

  deleteEmployer: (employerId) => `delete from public.employers where id = '${assertUuid(employerId, 'employer id')}'`,
  deleteWorker: (workerId) => `delete from public.workers where id = '${assertUuid(workerId, 'worker id')}'`,
};

// ---- Results ----

/**
 * Builds the report and the exit code. The exit code is 1 when any check failed, when any cleanup
 * step failed, or when no check ran at all.
 * @param {{id: string, status: 'PASS'|'FAIL', detail?: string}[]} results
 * @param {{what: string, ok: boolean, detail?: string}[]} cleanup
 * @param {string[]} createdEmails
 */
export function summarize(results, cleanup, createdEmails = []) {
  const lines = [];
  for (const r of results) lines.push(`${r.status} ${r.id}${r.detail ? `: ${r.detail}` : ''}`);
  for (const c of cleanup) lines.push(`${c.ok ? 'CLEANED' : 'CLEANUP FAILED'} ${c.what}${c.detail ? `: ${c.detail}` : ''}`);
  if (createdEmails.length > 0) lines.push(`Test users: ${createdEmails.join(', ')}`);
  const failed = results.filter((r) => r.status !== 'PASS').length;
  const cleanupFailed = cleanup.filter((c) => !c.ok).length;
  lines.push(`${results.length - failed} of ${results.length} checks passed; ${cleanupFailed} cleanup step(s) failed.`);
  const exitCode = results.length === 0 || failed > 0 || cleanupFailed > 0 ? 1 : 0;
  return { exitCode, lines };
}

/** The `--list` output. */
export function listChecks() {
  return CHECKS.map((c, i) => `${String(i + 1).padStart(2, ' ')}. ${c.id}: ${c.title}`);
}
