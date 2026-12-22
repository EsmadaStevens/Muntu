// Static checks on migration SQL. They read the text of the files. They do not run any SQL, because the
// database is only available on preview. They catch the common mistakes before a deploy (R4.5, R1.6).

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));

export interface MigrationFile {
  name: string;
  sql: string;
}

export function loadMigrations(): MigrationFile[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readFileSync(MIGRATIONS_DIR + name, 'utf8') }));
}

/** Remove `-- line` and `/* block *\/` comments. */
export function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

/** Lower case, single spaces, no space just inside brackets. Good enough to match statements with regular expressions. */
export function normalize(sql: string): string {
  return stripComments(sql)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
}

/** Split on top-level semicolons. A dollar-quoted function body (`$$ ... $$`) is kept in one piece. */
export function statements(sql: string): string[] {
  const text = normalize(sql);
  const out: string[] = [];
  let current = '';
  let inDollar = false;
  for (let i = 0; i < text.length; i++) {
    if (text.startsWith('$$', i)) {
      inDollar = !inDollar;
      current += '$$';
      i++;
      continue;
    }
    if (text[i] === ';' && !inDollar) {
      if (current.trim()) out.push(current.trim());
      current = '';
    } else {
      current += text[i];
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/** Split `a, b(c, d), e` at the commas that are not inside brackets. */
export function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export interface ParsedTable {
  name: string;
  columns: string[];
  body: string;
}

const NOT_A_COLUMN = /^(constraint|primary key|unique|check|foreign key|exclude|like)\b/;

export function parseTables(sql: string): ParsedTable[] {
  const tables: ParsedTable[] = [];
  for (const s of statements(sql)) {
    const m = /^create table (?:if not exists )?public\.([a-z0-9_]+) \((.*)\)$/.exec(s);
    if (!m) continue;
    const body = m[2]!;
    const columns = splitTopLevel(body)
      .filter((part) => !NOT_A_COLUMN.test(part))
      .map((part) => part.split(' ')[0]!);
    tables.push({ name: m[1]!, columns, body });
  }
  return tables;
}

export interface ParsedGrant {
  privileges: { privilege: string; columns: string[] | null }[];
  table: string;
  roles: string[];
}

export function parseGrants(sql: string): ParsedGrant[] {
  const grants: ParsedGrant[] = [];
  for (const s of statements(sql)) {
    const m = /^grant (.+) on (?:table )?public\.([a-z0-9_]+) to (.+)$/.exec(s);
    if (!m) continue;
    const privileges = splitTopLevel(m[1]!).map((p) => {
      const pm = /^([a-z ]+?)(?: \((.*)\))?$/.exec(p)!;
      return { privilege: pm[1]!.trim(), columns: pm[2] ? pm[2].split(',').map((c) => c.trim()) : null };
    });
    grants.push({ privileges, table: m[2]!, roles: m[3]!.split(',').map((r) => r.trim()) });
  }
  return grants;
}

export interface ParsedPolicy {
  name: string;
  table: string;
  operation: string;
  roles: string;
  using: string | null;
  withCheck: string | null;
  text: string;
}

export function parsePolicies(sql: string): ParsedPolicy[] {
  const out: ParsedPolicy[] = [];
  for (const s of statements(sql)) {
    const m = /^create policy ([a-z0-9_]+) on public\.([a-z0-9_]+) for ([a-z]+) to ([a-z, ]+?)(?: using (.*?))?(?: with check (.*))?$/.exec(s);
    if (!m) continue;
    // `using (...)` greedy parsing can swallow the `with check`; split it out explicitly.
    const rest = s.slice(s.indexOf(' to ') + 4);
    const usingMatch = /\busing (\(.*?\))(?= with check |$)/.exec(rest);
    const checkMatch = /\bwith check (\(.*\))$/.exec(rest);
    out.push({
      name: m[1]!,
      table: m[2]!,
      operation: m[3]!,
      roles: m[4]!.trim(),
      using: usingMatch?.[1] ?? null,
      withCheck: checkMatch?.[1] ?? null,
      text: s,
    });
  }
  return out;
}

/** Words that must never be a column or appear in a table definition: personal data we do not collect (R1.6). */
export const FORBIDDEN_COLUMN_WORDS = [
  'phone',
  'mobile',
  'msisdn',
  'nrc',
  'national_id',
  'passport',
  'id_number',
  'id_document',
  'document',
  'photo',
  'bank',
  'account_number',
  'iban',
  'address',
];

/** Everything the migrations must satisfy. Returns a list of plain problems. An empty list means the SQL passes. */
export function checkSql(sql: string): string[] {
  const problems: string[] = [];
  const text = normalize(sql);
  const stmts = statements(sql);
  const tables = parseTables(sql);

  // RLS on every table, stated in the migration (R2.1).
  for (const t of tables) {
    if (!stmts.includes(`alter table public.${t.name} enable row level security`)) {
      problems.push(`table ${t.name} does not enable row level security`);
    }
  }

  // No access for anon or the public pseudo-role, in a grant or a policy (R2.2).
  for (const g of parseGrants(sql)) {
    if (g.roles.some((r) => r === 'anon' || r === 'public')) problems.push(`grant on ${g.table} names anon or public`);
    if (g.privileges.some((p) => p.privilege === 'all' || p.privilege === 'all privileges')) problems.push(`grant all on ${g.table}`);
  }
  // Foreign keys cascade (R3).
  for (const m of text.matchAll(/references ([a-z_."]+)\s*\(([^)]*)\)( on delete [a-z ]+?(?= |,|\)|$))?/g)) {
    if (!m[3] || !m[3].includes('on delete cascade')) problems.push(`foreign key to ${m[1]} has no on delete cascade`);
  }

  // No wide-open or privilege-escalating shortcuts (R2.4).
  if (/\busing\s*\(\s*true\s*\)/.test(text) || /with check\s*\(\s*true\s*\)/.test(text)) problems.push('a policy uses true');
  if (/security definer/.test(text)) problems.push('security definer is used');

  // Create-only migrations (R4.3).
  if (/\bdrop (table|column|schema|policy|function|index|constraint)\b/.test(text)) problems.push('a drop statement');
  if (/\btruncate\b/.test(text)) problems.push('truncate');
  if (/alter column [a-z_]+ (set data )?type\b/.test(text)) problems.push('a column type change');
  if (/\bdelete from\b/.test(text.replace(/on delete cascade/g, ''))) problems.push('delete from');

  // Every policy is one per operation, to authenticated, with a real test (R2.4).
  const policies = parsePolicies(sql);
  // A table needs exactly one policy for each operation that authenticated has a grant for, and none for an operation it has no grant for.
  const allGrants = parseGrants(sql);
  for (const t of tables) {
    for (const op of ['select', 'insert', 'update', 'delete']) {
      const granted = allGrants.some((g) => g.table === t.name && g.roles.includes('authenticated') && g.privileges.some((p) => p.privilege === op));
      const n = policies.filter((p) => p.table === t.name && p.operation === op).length;
      const wanted = granted ? 1 : 0;
      if (n !== wanted) problems.push(`table ${t.name} has ${n} ${op} policies, it needs exactly ${wanted}`);
    }
  }
  for (const p of policies) {
    if (p.roles !== 'authenticated') problems.push(`policy ${p.name} is not only to authenticated`);
    const body = `${p.using ?? ''} ${p.withCheck ?? ''}`;
    if (p.operation === 'insert' ? !p.withCheck : !p.using) problems.push(`policy ${p.name} has no ownership test`);
    // auth.uid() in a policy is wrapped as (select auth.uid()) so it runs once per statement.
    const bare = body.replace(/\(select auth\.uid\(\)\)/g, '');
    if (bare.includes('auth.uid()')) problems.push(`policy ${p.name} calls auth.uid() without (select ...)`);
  }

  // Personal data we do not collect (R1.6).
  for (const t of tables) {
    for (const col of t.columns) {
      if (FORBIDDEN_COLUMN_WORDS.some((w) => col.includes(w))) problems.push(`column ${t.name}.${col} looks like personal data we do not collect`);
    }
  }

  return problems;
}

export interface ParsedFunction {
  name: string; // public.<name>
  argsText: string;
  text: string;
  body: string;
}

export function parseFunctions(sql: string): ParsedFunction[] {
  const out: ParsedFunction[] = [];
  for (const s of statements(sql)) {
    const m = /^create (?:or replace )?function (public\.[a-z0-9_]+)\((.*?)\) returns /.exec(s);
    if (!m) continue;
    const first = s.indexOf('$$');
    const last = s.lastIndexOf('$$');
    out.push({ name: m[1]!, argsText: m[2]!, text: s, body: first >= 0 && last > first ? s.slice(first + 2, last) : '' });
  }
  return out;
}

/** Checks for every function a migration creates (R4.4). Returns a list of plain problems. */
export function checkFunctions(sql: string): string[] {
  const problems: string[] = [];
  const stmts = statements(sql);
  for (const fn of parseFunctions(sql)) {
    const label = fn.name;
    if (/security definer/.test(fn.text)) problems.push(`${label} is security definer`);
    if (!/\bsecurity invoker\b/.test(fn.text)) problems.push(`${label} does not say security invoker`);
    if (!/set search_path = ''/.test(fn.text)) problems.push(`${label} does not set an empty search_path`);

    // Every table or view the body reads or writes is schema-qualified. Variables start with v_.
    const body = fn.body.replace(/'[^']*'/g, "''");
    for (const m of body.matchAll(/\b(from|join|into|update)\s+([a-z_][a-z0-9_.]*)/g)) {
      const target = m[2]!;
      if (target.startsWith('v_') || target.includes('.') || target === 'set') continue;
      problems.push(`${label} uses an unqualified name "${target}" after ${m[1]}`);
    }

    // A trigger function is not called by a role, so it needs no execute grant.
    if (/\) returns trigger\b/.test(fn.text)) {
      if (stmts.some((s) => s.startsWith(`grant execute on function ${fn.name}(`))) problems.push(`${label} is a trigger function and should not be granted`);
    } else {
      const revokes = stmts.filter((s) => s.startsWith(`revoke execute on function ${fn.name}(`));
      const grants = stmts.filter((s) => s.startsWith(`grant execute on function ${fn.name}(`));
      const rolesOf = (s: string) => {
        const to = s.lastIndexOf(' to ');
        const from = s.lastIndexOf(' from ');
        const rest = to > from ? s.slice(to + 4) : s.slice(from + 6);
        return rest.split(',').map((r) => r.trim());
      };
      const grantedTo = grants.flatMap(rolesOf);
      const serverOnly = grantedTo.length === 1 && grantedTo[0] === 'service_role';
      // The server-only kind must be taken away from everyone a user can be.
      const need = serverOnly ? ['public', 'anon', 'authenticated'] : ['public', 'anon'];
      const revoked = revokes.some((s) => need.every((r) => rolesOf(s).includes(r)));
      if (!revoked) problems.push(serverOnly ? `${label} is not revoked from public, anon and authenticated` : `${label} is not revoked from public and anon`);
      if (grants.length !== 1) problems.push(`${label} needs exactly one grant execute, found ${grants.length}`);
      for (const g of grants) {
        const roles = rolesOf(g);
        if (roles.length !== 1 || (roles[0] !== 'authenticated' && roles[0] !== 'service_role')) {
          problems.push(`${label} is granted to ${roles.join(', ')}, not only authenticated`);
        }
      }
    }    if (/\bcommit\b/.test(body)) problems.push(`${label} commits inside its body`);
  }
  return problems;
}