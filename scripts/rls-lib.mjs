// Pure helpers for scripts/rls-check.mjs. Nothing here touches the network, the CLI or the clock,
// so every rule that keeps the script safe is tested offline (scripts/rls-lib.test.ts).

/** The exact columns each table must have. A column added by mistake fails the check. */
export const TABLE_COLUMNS = {
  employers: ['id', 'owner_id', 'employer_type', 'is_demo', 'expires_at', 'created_at', 'display_name'],
  workers: ['id', 'employer_id', 'name', 'role', 'worker_type', 'start_date', 'napsa_registered', 'created_at', 'is_guard'],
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
};

export const TABLES = Object.keys(TABLE_COLUMNS);

/** Every check, in the order it runs. `--list` prints this and does nothing else. */
export const CHECKS = [
  { id: 'rls-enabled', title: 'Row level security is on for employers, workers and pay_changes' },
  { id: 'no-anon-grants', title: 'No table or column grant to anon (or PUBLIC) on the three tables' },
  { id: 'columns-exact', title: 'Each table has exactly the allowed columns (no phone, NRC, ID, bank or address)' },
  { id: 'a-sees-own-rows', title: 'User A can create a household, a worker, a pay change, and a worker through add_worker, and read them' },
  { id: 'b-reads-nothing', title: "User B reads none of A's rows in all three tables" },
  { id: 'b-cannot-change', title: "User B cannot update or delete A's rows (no row changes, confirmed by operator SQL)" },
  { id: 'b-cannot-insert', title: "User B cannot insert a worker under A's employer, a pay change under A's worker, or an employer with A's owner_id" },
  { id: 'signed-out-refused', title: 'A signed-out request is refused on all three tables' },
  { id: 'a-cannot-set-protected', title: 'A cannot set is_demo or expires_at, and cannot create a second employer' },
  { id: 'expired-household-hidden', title: "An employer whose expires_at has passed hides itself and its children from its own owner" },
  { id: 'add-worker-atomic', title: 'add_worker creates the worker and first pay change together, and creates nothing when the pay is invalid or before the start month' },
  { id: 'cascades', title: 'Deleting a worker removes its pay changes, and deleting an employer removes its workers and pay changes' },
  { id: 'user-delete-cascade', title: "Deleting a sign-in user removes that user's employer, workers and pay changes" },
  { id: 'lint', title: 'db lint reports no error-level finding' },
];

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
