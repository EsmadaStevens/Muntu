import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error The helpers are plain JavaScript (.mjs); the scripts folder is not type-checked.
import * as lib from './rls-lib.mjs';

const { parseArgs, assertCanRun, assertUuid, testEmail, operatorSql, summarize, listChecks, CHECKS, TABLE_COLUMNS, isUuid, isTestEmail } = lib;

const PREVIEW = 'https://preview-cmti--muntu.backend.amplify.app';
const PRODUCTION = 'https://muntu.backend.amplify.app';
const UUID = '123e4567-e89b-42d3-a456-426614174000';
const run = (argv: string[], previewUrl = PREVIEW, productionUrl = PRODUCTION) =>
  assertCanRun({ args: parseArgs(argv), previewUrl, productionUrl });

describe('parseArgs', () => {
  it('reads --confirm in both forms, --list and --help', () => {
    expect(parseArgs(['--confirm', 'preview'])).toMatchObject({ confirm: 'preview', list: false });
    expect(parseArgs(['--confirm=preview'])).toMatchObject({ confirm: 'preview' });
    expect(parseArgs(['--list'])).toMatchObject({ list: true, confirm: null });
    expect(parseArgs(['--help']).help).toBe(true);
  });
  it('collects what it does not know', () => {
    expect(parseArgs(['--env', 'production']).unknown).toEqual(['--env', 'production']);
  });
  it('a --confirm with no value is empty, not preview', () => {
    expect(parseArgs(['--confirm']).confirm).toBe('');
  });
});

describe('assertConfirmed (the first thing the script does)', () => {
  it('passes only for --confirm preview', () => {
    expect(() => lib.assertConfirmed(parseArgs(['--confirm', 'preview']))).not.toThrow();
    for (const argv of [[], ['--confirm'], ['--confirm', 'prod'], ['--confirm', 'preview', '--x'], ['--list']]) {
      expect(() => lib.assertConfirmed(parseArgs(argv)), argv.join(' ')).toThrow();
    }
  });
});

describe('the preview-only guard', () => {
  it('runs with --confirm preview and two different https addresses', () => {
    expect(() => run(['--confirm', 'preview'])).not.toThrow();
  });
  it('refuses without --confirm preview', () => {
    expect(() => run([])).toThrow(/--confirm preview/);
    expect(() => run(['--confirm', ''])).toThrow(/--confirm preview/);
    expect(() => run(['--confirm', 'production'])).toThrow(/--confirm preview/);
    expect(() => run(['--confirm', 'Preview'])).toThrow(/--confirm preview/);
    expect(() => run(['preview'])).toThrow();
  });
  it('refuses when the preview and production addresses are the same', () => {
    expect(() => run(['--confirm', 'preview'], PRODUCTION, PRODUCTION)).toThrow(/same/);
    expect(() => run(['--confirm', 'preview'], 'https://X.example/', 'https://x.example')).toThrow(/same/);
  });
  it('refuses when an address is missing, empty, not https, or not a URL', () => {
    expect(() => run(['--confirm', 'preview'], '', PRODUCTION)).toThrow(/preview backend address/);
    expect(() => run(['--confirm', 'preview'], PREVIEW, '')).toThrow(/production backend address/);
    expect(() => run(['--confirm', 'preview'], 'http://localhost:3000', PRODUCTION)).toThrow(/preview backend address/);
    expect(() => run(['--confirm', 'preview'], 'nonsense', PRODUCTION)).toThrow();
    expect(() => run(['--confirm', 'preview'], null as unknown as string, PRODUCTION)).toThrow();
  });
  it('refuses an unknown option, so --env production cannot slip in', () => {
    expect(() => run(['--confirm', 'preview', '--env', 'production'])).toThrow(/Unknown option/);
  });
});

describe('values that may go into SQL', () => {
  it('accepts a UUID and nothing else', () => {
    expect(isUuid(UUID)).toBe(true);
    for (const bad of ['', 'x', `${UUID}'; drop table public.workers; --`, UUID.toUpperCase(), ` ${UUID}`, `${UUID} `, 123, null, undefined, '1 or 1=1']) {
      expect(isUuid(bad), String(bad)).toBe(false);
      expect(() => assertUuid(bad)).toThrow(/UUID/);
    }
  });
  it('accepts only this script\u2019s test emails', () => {
    expect(isTestEmail('rls-check-0123456789abcdef@example.com')).toBe(true);
    for (const bad of ["rls-check-0123456789abcdef@example.com'; --", 'a@b.org', 'rls-check-XYZ@example.com', '', 'rls-check-0123456789abcdef@example.com\n', "x' or '1'='1"]) {
      expect(isTestEmail(bad), bad).toBe(false);
    }
    expect(testEmail('0123456789abcdef')).toBe('rls-check-0123456789abcdef@example.com');
    expect(() => testEmail('not hex!')).toThrow();
  });
});

describe('operator SQL', () => {
  const ALL = [
    operatorSql.rlsFlags(),
    operatorSql.anonGrants(),
    operatorSql.columns(),
    operatorSql.userIdByEmail('rls-check-0123456789abcdef@example.com'),
    operatorSql.employerExpiry(UUID, 'past'),
    operatorSql.employerExpiry(UUID, 'clear'),
    operatorSql.counts(UUID),
    operatorSql.snapshot(UUID),
    operatorSql.employerById(UUID),
    operatorSql.deleteEmployer(UUID),
    operatorSql.deleteWorker(UUID),
  ];

  it('builds every statement from fixed text and checked values', () => {
    for (const sql of ALL) expect(sql, sql).toMatch(/^(select|update|delete)\b/);
  });
  it('refuses a value that is not a UUID or a test email, in every builder that takes one', () => {
    const evil = `${UUID}' or '1'='1`;
    for (const build of [
      () => operatorSql.employerExpiry(evil, 'past'),
      () => operatorSql.counts(evil),
      () => operatorSql.snapshot(evil),
      () => operatorSql.employerById(evil),
      () => operatorSql.deleteEmployer(evil),
      () => operatorSql.deleteWorker(evil),
      () => operatorSql.userIdByEmail("a@b.org' or '1'='1"),
    ]) {
      expect(build).toThrow();
    }
  });
  it('refuses an unknown expiry mode', () => {
    expect(() => operatorSql.employerExpiry(UUID, 'future')).toThrow(/past|clear/);
    expect(() => operatorSql.employerExpiry(UUID, "past'; --")).toThrow();
  });
  it('every update and delete is limited to one row by its key', () => {
    for (const sql of ALL.filter((s) => /^(update|delete)/.test(s))) expect(sql, sql).toMatch(/ where id = '[0-9a-f-]{36}'$/);
  });
  it('has no unscoped delete or update, no drop, no truncate, no alter, no insert', () => {
    for (const sql of ALL) {
      expect(sql, sql).not.toMatch(/\b(drop|truncate|alter|insert|grant|revoke)\b/i);
      if (/^(update|delete)/.test(sql)) expect(sql).toMatch(/\bwhere\b/);
    }
  });
  it('touches only the three household tables and auth."user" (read only)', () => {
    for (const sql of ALL) {
      const mentioned = [...sql.matchAll(/\b(?:from|update|join|into)\s+([a-z_."]+)/gi)].map((m) => m[1]!.toLowerCase());
      for (const t of mentioned) expect(['public.employers', 'public.workers', 'public.pay_changes', 'pg_class', 'information_schema.role_table_grants', 'information_schema.column_privileges', 'information_schema.columns', 'auth."user"'], `${t} in ${sql}`).toContain(t);
    }
    expect(operatorSql.userIdByEmail('rls-check-0123456789abcdef@example.com')).toMatch(/^select /);
  });
  it('the column list matches the requirement exactly', () => {
    expect(TABLE_COLUMNS.employers).toEqual(['id', 'owner_id', 'employer_type', 'is_demo', 'expires_at', 'created_at', 'display_name']);
    expect(TABLE_COLUMNS.workers).toHaveLength(10);
    expect(TABLE_COLUMNS.pay_changes).toHaveLength(9);
    for (const cols of Object.values(TABLE_COLUMNS) as string[][]) expect(cols.join(' ')).not.toMatch(/phone|nrc|passport|photo|bank|address/);
  });
});

describe('--list', () => {
  it('lists every check by number and id, and runs nothing', () => {
    const lines = listChecks();
    expect(lines).toHaveLength(CHECKS.length);
    expect(lines[0]).toMatch(/^ ?1\. rls-enabled: /);
    expect(new Set(CHECKS.map((c: { id: string }) => c.id)).size).toBe(CHECKS.length);
  });
  it('covers every group of R14.4', () => {
    const ids = CHECKS.map((c: { id: string }) => c.id).join(' ');
    for (const needle of ['rls-enabled', 'no-anon', 'columns', 'b-reads', 'b-cannot-change', 'b-cannot-insert', 'signed-out', 'protected', 'expired', 'cascade', 'atomic', 'user-delete', 'lint']) {
      expect(ids, needle).toContain(needle);
    }
  });
});

describe('summarize and the exit code', () => {
  const pass = { id: 'a', status: 'PASS' as const };
  const fail = { id: 'b', status: 'FAIL' as const, detail: 'B saw a row' };
  const cleaned = { what: 'user A', ok: true };
  const notCleaned = { what: 'user B', ok: false, detail: 'refused' };

  it('is 0 when every check passed and every cleanup worked', () => {
    expect(summarize([pass, pass], [cleaned]).exitCode).toBe(0);
  });
  it('is 1 when any check failed', () => {
    expect(summarize([pass, fail], [cleaned]).exitCode).toBe(1);
  });
  it('is 1 when any cleanup failed, even if every check passed', () => {
    expect(summarize([pass, pass], [cleaned, notCleaned]).exitCode).toBe(1);
  });
  it('is 1 when nothing ran', () => {
    expect(summarize([], []).exitCode).toBe(1);
  });
  it('is 1 for a status that is not PASS', () => {
    expect(summarize([{ id: 'x', status: 'SKIPPED' as never }], []).exitCode).toBe(1);
  });
  it('prints each result, each cleanup and the test emails', () => {
    const { lines } = summarize([pass, fail], [cleaned, notCleaned], ['rls-check-0123456789abcdef@example.com']);
    expect(lines).toContain('PASS a');
    expect(lines).toContain('FAIL b: B saw a row');
    expect(lines).toContain('CLEANED user A');
    expect(lines).toContain('CLEANUP FAILED user B: refused');
    expect(lines.join('\n')).toContain('Test users: rls-check-0123456789abcdef@example.com');
    expect(lines[lines.length - 1]).toBe('1 of 2 checks passed; 1 cleanup step(s) failed.');
  });
});

describe('the script itself', () => {
  const text = readFileSync(join(__dirname, 'rls-check.mjs'), 'utf8');
  const code = text.replace(/\/\/.*$/gm, '');

  it('is not part of npm test and is wired as test:rls', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
    expect(pkg.scripts['test:rls']).toBe('node scripts/rls-check.mjs');
    expect(pkg.scripts.test).not.toMatch(/rls/);
  });
  it('checks the guard before anything else and never names the production environment in a command', () => {
    expect(code.indexOf('assertCanRun')).toBeGreaterThan(-1);
    expect(code.indexOf('assertCanRun')).toBeLessThan(code.indexOf('signUp'));
    // Production appears only where its address is looked up to prove it differs from preview.
    for (const line of code.split('\n').filter((l) => /production/i.test(l))) {
      expect(line, line).toMatch(/lookupBackend|productionUrl|production backend/i);
    }
  });
  it('runs the CLI with an argument list, never through a shell string', () => {
    expect(code).toMatch(/execFile\(/);
    expect(code).not.toMatch(/(^|[^.\w])exec\(|execSync\(|spawnSync\([^)]*shell\s*:\s*true|shell\s*:\s*true/);
  });
  it('puts no SQL together by hand: statements come from operatorSql', () => {
    expect(code).not.toMatch(/`\s*(select|update|delete|insert)\b/i);
    expect(code).not.toMatch(/['"]\s*(select|update|delete|insert)\b[^'"]*['"]\s*\+/i);
  });
  it('cleans up in a finally block and sets the exit code from summarize', () => {
    expect(code).toMatch(/finally\s*\{/);
    expect(code).toMatch(/summarize\(/);
    expect(code).toMatch(/process\.exitCode\s*=/);
  });
  it('never prints a password, a token or the publishable key', () => {
    expect(code).not.toMatch(/console\.\w+\([^)]*(password|publishableKey|token)/i);
  });
});

// ---- Pay runs, advances, shares and the deployed route (pay-runs R12.7). None of this runs here: only the helpers are tested. ----

describe('the new tables', () => {
  it('lists the exact columns, in table order, with nothing personal', () => {
    expect(TABLE_COLUMNS.advances).toEqual(['id', 'worker_id', 'amount_ngwee', 'date_given', 'note', 'acknowledged_on', 'created_at', 'repay_per_month_ngwee', 'cancelled_at']);
    expect(TABLE_COLUMNS.payslip_shares).toEqual(['id', 'pay_run_id', 'token_hash', 'expires_at', 'revoked_at', 'created_at']);
    expect(TABLE_COLUMNS.pay_runs).toHaveLength(18);
    expect(TABLE_COLUMNS.pay_runs.slice(0, 5)).toEqual(['id', 'worker_id', 'month', 'status', 'basic_ngwee']);
    expect(lib.TABLES).toEqual(['employers', 'workers', 'pay_changes', 'advances', 'pay_runs', 'payslip_shares']);
  });
  it('the three structure statements cover every table', () => {
    for (const sql of [operatorSql.rlsFlags(), operatorSql.anonGrants(), operatorSql.columns()]) {
      for (const t of ['advances', 'pay_runs', 'payslip_shares']) expect(sql).toContain(`'${t}'`);
    }
  });
  it('matches the migrations column for column', () => {
    const dir = join(__dirname, '..', 'migrations');
    for (const [file, table] of [['create_advances', 'advances'], ['create_pay_runs', 'pay_runs'], ['create_payslip_shares', 'payslip_shares']] as const) {
      const name = readdirSync(dir).find((n) => n.endsWith(`_${file}.sql`))!;
      const body = /create table public\.\w+ \(([\s\S]*?)\n\);/.exec(readFileSync(join(dir, name), 'utf8'))![1]!;
      const cols = body.split('\n').map((l) => l.trim()).filter((l) => /^[a-z_]+\s+(uuid|bigint|date|text|jsonb|timestamptz)/.test(l)).map((l) => l.split(/\s+/)[0]);
      // Columns added later by `alter table ... add column` come after the table's own.
      for (const m of readdirSync(dir).filter((n) => n > name).map((n) => readFileSync(join(dir, n), 'utf8'))) {
        for (const added of m.matchAll(new RegExp(`alter table public\\.${table} add column (\\w+)`, 'g'))) cols.push(added[1]!);
      }
      expect(TABLE_COLUMNS[table], table).toEqual(cols);
    }
  });
});

describe('the new checks', () => {
  const ids = CHECKS.map((c: { id: string }) => c.id);
  it('are listed in order, ahead of the cascades, with their own ids', () => {
    const wanted = ['advances-rls', 'pay-run-drafts', 'finalise-server-only', 'frozen-as-user', 'frozen-as-operator', 'advance-terms-and-cancel', 'share-limit-and-revoke', 'public-route'];
    for (const id of wanted) expect(ids, id).toContain(id);
    expect(wanted.map((id) => ids.indexOf(id))).toEqual([...wanted.map((id) => ids.indexOf(id))].sort((a, b) => a - b));
    expect(ids.indexOf('public-route')).toBeLessThan(ids.indexOf('cascades'));
    expect(ids.indexOf('demo-households')).toBe(ids.indexOf('cascades') - 1);
    expect(ids.indexOf('add-worker-atomic')).toBeLessThan(ids.indexOf('advances-rls'));
    expect(ids[ids.length - 1]).toBe('lint');
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('pay-run operator SQL', () => {
  const HASH = 'a'.repeat(64);
  const build = {
    counts: payRunSql_counts(),
    ids: lib.payRunSql.ids(UUID),
    remaining: lib.payRunSql.remaining([UUID], [UUID]),
    snapshot: lib.payRunSql.runSnapshot(UUID),
    finalise: lib.payRunSql.finalise(UUID, '2026-06-01'),
    frozenUpdate: lib.payRunSql.frozenUpdate(UUID),
    frozenDelete: lib.payRunSql.frozenDelete(UUID),
    shareActive: lib.payRunSql.insertShare(UUID, HASH, 'active'),
    shareExpired: lib.payRunSql.insertShare(UUID, HASH, 'expired'),
    shareRevoked: lib.payRunSql.insertShare(UUID, HASH, 'revoked'),
  };
  function payRunSql_counts() {
    return lib.payRunSql.counts(UUID);
  }
  const all = Object.values(build) as string[];

  it('is fixed text with checked values only', () => {
    for (const sql of all) expect(sql, sql).toMatch(/^(select|update|delete|insert into)\b/);
    const evil = `${UUID}' or '1'='1`;
    for (const fn of [
      () => lib.payRunSql.counts(evil), () => lib.payRunSql.ids(evil), () => lib.payRunSql.remaining([evil], []), () => lib.payRunSql.remaining([], [evil]),
      () => lib.payRunSql.runSnapshot(evil), () => lib.payRunSql.finalise(evil, '2026-06-01'), () => lib.payRunSql.frozenUpdate(evil),
      () => lib.payRunSql.frozenDelete(evil), () => lib.payRunSql.insertShare(evil, HASH, 'active'),
    ]) expect(fn).toThrow();
  });
  it('refuses a bad month, a bad hash and an unknown share mode', () => {
    for (const month of ['2026-06-02', '2026-6-01', "2026-06-01'; --", '']) expect(() => lib.payRunSql.finalise(UUID, month), month).toThrow();
    for (const hash of ['abc', 'A'.repeat(64), `${'a'.repeat(63)}'`, 'a'.repeat(65)]) expect(() => lib.payRunSql.insertShare(UUID, hash, 'active'), hash).toThrow();
    expect(() => lib.payRunSql.insertShare(UUID, HASH, 'forever')).toThrow(/active|expired|revoked/);
  });
  it('has a where on every update and delete, limited to one row by its key', () => {
    for (const sql of all.filter((s) => /^(update|delete)/.test(s))) expect(sql, sql).toMatch(/ where id = '[0-9a-f-]{36}'$/);
  });
  it('the two statements meant to fail are the only ones that change or delete a pay run', () => {
    expect(build.frozenUpdate).toBe(`update public.pay_runs set basic_ngwee = 1 where id = '${UUID}'`);
    expect(build.frozenDelete).toBe(`delete from public.pay_runs where id = '${UUID}'`);
    for (const sql of all.filter((s) => !/^(update|delete)/.test(s))) expect(sql, sql).not.toMatch(/\b(update|delete|drop|truncate|alter|grant|revoke)\b/i);
  });
  it('mentions only the new tables and the workers table', () => {
    for (const sql of all) {
      const mentioned = [...sql.matchAll(/\b(?:from|update|join|into)\s+([a-z_."]+)/gi)].map((m) => m[1]!.toLowerCase());
      for (const t of mentioned) expect(['public.workers', 'public.pay_runs', 'public.advances', 'public.payslip_shares', 'public.finalise_pay_run'], `${t} in ${sql}`).toContain(t);
    }
  });
  it('the finalise call takes fixed JSON and only the worker id and month vary', () => {
    expect(build.finalise).toBe(
      `select public.finalise_pay_run('${UUID}', '2026-06-01', 130000, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, null, '[]'::jsonb, '{"month":{"year":2026,"month":6},"employerType":"household","workerType":"regular","basic":130000,"otherPay":[],"holidayPay":[],"gross":130000,"contributions":[],"fixedFees":[],"otherDeductions":[],"advances":[],"deductionCap":null,"flags":{"deductionCapExceeded":false,"netPayFloorReached":false,"deductionLimitNotVerified":false,"employeeFeeSkippedZeroPay":false},"employeeStatutoryTotal":0,"netPay":130000,"employerShareTotal":0,"employerTotalCost":130000,"rateNotVerified":[],"ruleIdsUsed":[]}'::jsonb, '[]'::jsonb, array[]::text[], 'RLS check household', 'RLS check worker', 'Cook') as id`,
    );
  });
  it('a share row is inserted for one pay run with a known hash, and an expired or revoked one is never active', () => {
    expect(build.shareActive).toContain("now() + interval '30 days', null)");
    expect(build.shareExpired).toContain("now() - interval '1 hour', null)");
    expect(build.shareRevoked).toContain("now() + interval '30 days', now())");
    expect(build.shareActive).toBe(`insert into public.payslip_shares (pay_run_id, token_hash, expires_at, revoked_at) values ('${UUID}', '${HASH}', now() + interval '30 days', null)`);
  });
  it('remaining uses a placeholder id when a list is empty, so the SQL stays valid', () => {
    expect(lib.payRunSql.remaining([], [])).toContain("'00000000-0000-0000-0000-000000000000'");
  });
});

describe('tokens and the route address', () => {
  const bytes = new Uint8Array(32).fill(7);
  it('makes a 43-character base64url token from 32 bytes, and hashes it to 64 hex digits', () => {
    const token = lib.tokenFromBytes(bytes);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(lib.isToken(token)).toBe(true);
    expect(lib.hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(lib.hashToken(token)).toBe(lib.hashToken(lib.tokenFromBytes(bytes)));
  });
  it('refuses the wrong number of bytes and a token that is not well formed', () => {
    expect(() => lib.tokenFromBytes(new Uint8Array(31))).toThrow();
    for (const bad of ['', 'abc', 'a'.repeat(44), `${'a'.repeat(42)}/`, null]) {
      expect(lib.isToken(bad), String(bad)).toBe(false);
      expect(() => lib.hashToken(bad), String(bad)).toThrow();
    }
  });
  it('builds the route address only from the preview site and a made token', () => {
    const token = lib.tokenFromBytes(bytes);
    expect(lib.routeUrl(lib.DEFAULT_PREVIEW_SITE, token)).toBe(`https://preview-cmti--muntu.amplify.app/payslip/${token}`);
    expect(() => lib.routeUrl(lib.DEFAULT_PREVIEW_SITE, '../etc/passwd')).toThrow();
  });
  it('accepts only an https amplify.app address with "preview" in its name', () => {
    expect(lib.previewSiteUrl('https://preview-cmti--muntu.amplify.app/')).toBe('https://preview-cmti--muntu.amplify.app');
    for (const bad of [
      'http://preview-cmti--muntu.amplify.app', 'https://muntu.amplify.app', 'https://main.d1abc.amplify.app', 'https://preview.example.com',
      'https://preview-cmti--muntu.amplify.app.evil.com', 'https://user:pw@preview-cmti--muntu.amplify.app', 'https://preview-cmti--muntu.amplify.app/x',
      'https://preview-cmti--muntu.amplify.app/?a=1', 'nonsense', '', null, undefined,
    ]) expect(() => lib.previewSiteUrl(bad), String(bad)).toThrow();
  });
  it('names the headers every route answer must carry', () => {
    expect(lib.ROUTE_HEADERS).toEqual({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' });
  });
});

describe('the script, extended', () => {
  const code = readFileSync(join(__dirname, 'rls-check.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
  it('has a check block for every new check id', () => {
    for (const id of ['advances-rls', 'pay-run-drafts', 'finalise-server-only', 'frozen-as-user', 'frozen-as-operator', 'advance-terms-and-cancel', 'share-limit-and-revoke', 'public-route']) {
      expect(code, id).toContain(`check('${id}'`);
    }
  });
  it('uses the route address helper, never a hand-made address', () => {
    expect(code).toMatch(/routeUrl\(site, token\)/);
    expect(code).not.toMatch(/fetch\(\s*[`'"]https?:/);
  });
  it('reads the preview site from one environment variable, and only the helper decides whether it is allowed', () => {
    expect(code.match(/process\.env\.RLS_PREVIEW_SITE/g)).toHaveLength(1);
  });
  it('tries both ways to break a final pay run as the operator and expects them to fail', () => {
    expect(code).toMatch(/mustFail\(\(\) => operator\(payRunSql\.frozenUpdate/);
    expect(code).toMatch(/mustFail\(\(\) => operator\(payRunSql\.frozenDelete/);
  });
  it('does not run on import and is still wired as test:rls only', () => {
    expect(code).toMatch(/main\(\)\.catch/);
  });
});
describe('the Content-Security-Policy check', () => {
  const H = 'a'.repeat(43);
  const GOOD = `default-src 'none'; style-src 'sha256-${H}='; script-src 'unsafe-hashes' 'sha256-${H}='; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
  it('accepts a strict policy', () => {
    expect(lib.cspProblems(GOOD)).toEqual([]);
  });
  it('flags a missing policy and each way of loosening it', () => {
    expect(lib.cspProblems(null).length).toBe(1);
    expect(lib.cspProblems('')).toHaveLength(1);
    for (const bad of [
      GOOD.replace("default-src 'none'", "default-src 'self'"),
      GOOD.replace("script-src 'unsafe-hashes'", "script-src 'unsafe-inline' 'unsafe-hashes'"),
      GOOD.replace('style-src', "style-src 'unsafe-inline'"),
      GOOD.replace("script-src", "script-src https://cdn.example.com"),
      GOOD.replace("style-src 'sha256-" + H + "='", "style-src *"),
      GOOD.replace("frame-ancestors 'none'", "frame-ancestors *"),
      GOOD.replace("base-uri 'none'; ", ''),
      `default-src 'none'; style-src 'sha256-${H}='; base-uri 'none'; frame-ancestors 'none'`,
    ]) expect(lib.cspProblems(bad).length, bad).toBeGreaterThan(0);
  });
  it('the route check requires it on every answer', () => {
    const code = readFileSync(join(__dirname, 'rls-check.mjs'), 'utf8');
    expect(code).toMatch(/cspProblems\(a\.headers\.get\('content-security-policy'\)\)/);
  });
});
describe('the advance-terms operator SQL', () => {
  it('makes a final pay run that took a stated amount of one advance, from fixed text and checked values', () => {
    const sql = lib.payRunSql.finaliseWithAdvance(UUID, '2026-07-01', UUID, 10000);
    expect(sql).toMatch(/^select public\.finalise_pay_run\('/);
    expect(sql).toContain(`"advances":[{"id":"${UUID}","outstanding":10000,"deducted":10000,"carriedForward":0}]`);
    expect(() => lib.payRunSql.finaliseWithAdvance(UUID, '2026-07-01', `${UUID}'`, 1)).toThrow();
    for (const bad of [0, -1, 1.5, Number.NaN, '5' as never]) expect(() => lib.payRunSql.finaliseWithAdvance(UUID, '2026-07-01', UUID, bad)).toThrow();
    expect(() => lib.payRunSql.finaliseWithAdvance(UUID, '2026-07-02', UUID, 1)).toThrow();
  });
  it('the new check is wired in the script', () => {
    const code = readFileSync(join(__dirname, 'rls-check.mjs'), 'utf8');
    expect(code).toContain("check('advance-terms-and-cancel'");
  });
});
