import { readFileSync } from 'node:fs';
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
    expect(TABLE_COLUMNS.workers).toHaveLength(9);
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
