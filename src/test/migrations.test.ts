import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkFunctions,
  checkSql,
  loadMigrations,
  normalize,
  parseFunctions,
  parseGrants,
  parsePolicies,
  parseTables,
  statements,
  stripComments,
} from './sql';

// Static checks on the migration files (R4.5, R1.6, R14.1). No SQL is run here. The database is only available
// on preview, where the RLS script (Task 17) proves the policies for real.

const migrations = loadMigrations();
const tablesMigration = migrations.find((m) => m.name.endsWith('_create_household_tables.sql'));
const allSql = migrations.map((m) => m.sql).join('\n;\n');

describe('migration files', () => {
  it('exist, and the tables migration is there', () => {
    expect(tablesMigration, 'a *_create_household_tables.sql file').toBeDefined();
  });

  it('are named <14-digit UTC timestamp>_<description>.sql and sort in the order they were written', () => {
    for (const m of migrations) expect(m.name, m.name).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    const names = migrations.map((m) => m.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names.map((n) => n.slice(0, 14))).size).toBe(names.length); // no two share a timestamp
  });

  it('uses LF line endings only (a CRLF changes the checksum the platform recorded, and the next deploy is refused)', () => {
    for (const m of migrations) expect(m.sql.includes('\r'), m.name).toBe(false);
  });
  it('is covered by .gitattributes, so git checks every .sql file out with LF', () => {
    const attributes = readFileSync(join(__dirname, '..', '..', '.gitattributes'), 'utf8');
    expect(attributes).toMatch(/^\*\.sql\s+text\s+eol=lf$/m);
    expect(attributes).toMatch(/^migrations\/\*\.sql\s+text\s+eol=lf$/m);
  });
  it('starts with no byte order mark (a mark makes the first statement a syntax error)', () => {
    for (const m of migrations) expect(m.sql.charCodeAt(0), m.name).not.toBe(0xfeff);
  });
  it('each timestamp is a real date and time', () => {
    for (const m of migrations) {
      const t = m.name.slice(0, 14);
      const iso = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(8, 10)}:${t.slice(10, 12)}:${t.slice(12, 14)}Z`;
      expect(Number.isNaN(Date.parse(iso)), m.name).toBe(false);
    }
  });

  it('passes every static check (RLS on, no anon, cascades, no true policies, create only, one policy per operation)', () => {
    expect(checkSql(allSql)).toEqual([]);
  });

  it('every migration is create-only: nothing is dropped, truncated or retyped', () => {
    for (const m of migrations) {
      const text = normalize(m.sql);
      expect(text, m.name).not.toMatch(/\b(drop|truncate)\b/);
    }
  });
});

// The checker must be able to fail. Each case below is a deliberate mistake, and the check must name it.
describe('the static checker catches mistakes', () => {
  const good = `
    create table public.things (id uuid primary key, owner_id text not null default auth.uid() references auth."user"(id) on delete cascade);
    alter table public.things enable row level security;
    create policy things_select on public.things for select to authenticated using ((select auth.uid()) = owner_id);
    create policy things_insert on public.things for insert to authenticated with check ((select auth.uid()) = owner_id);
    create policy things_update on public.things for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
    create policy things_delete on public.things for delete to authenticated using ((select auth.uid()) = owner_id);
    grant select, insert, update, delete on public.things to authenticated;
  `;

  it('accepts the good sample', () => {
    expect(checkSql(good)).toEqual([]);
  });

  const bad: [string, string, RegExp][] = [
    ['RLS not enabled', good.replace('alter table public.things enable row level security;', ''), /does not enable row level security/],
    ['a grant to anon', good + ' grant select on public.things to anon;', /names anon or public/],
    ['a grant to public', good + ' grant select on public.things to public;', /names anon or public/],
    ['grant all', good + ' grant all on public.things to authenticated;', /grant all/],
    ['a foreign key with no cascade', good.replace(' on delete cascade', ''), /no on delete cascade/],
    ['a policy that is true', good.replace('using ((select auth.uid()) = owner_id);\n    create policy things_insert', 'using (true);\n    create policy things_insert'), /uses true/],
    ['security definer', good + ' create function public.f() returns int language sql security definer as $$ select 1 $$;', /security definer/],
    ['a drop', good + ' drop table public.things;', /drop/],
    ['a truncate', good + ' truncate public.things;', /truncate/],
    ['a column type change', good + ' alter table public.things alter column id type text;', /type change/],
    ['a missing delete policy', good.replace(/create policy things_delete[^;]*;/, ''), /0 delete policies/],
    ['two select policies', good + ' create policy things_select2 on public.things for select to authenticated using ((select auth.uid()) = owner_id);', /2 select policies/],
    ['a policy for everyone', good.replace('for select to authenticated', 'for select to public'), /not only to authenticated/],
    ['a policy to anon', good.replace('for select to authenticated', 'for select to anon'), /not only to authenticated/],
    ['auth.uid() without select', good.replace('((select auth.uid()) = owner_id);\n    create policy things_insert', '(auth.uid() = owner_id);\n    create policy things_insert'), /without \(select/],
    ['a phone column', good.replace('owner_id text', 'phone_number text, owner_id text'), /personal data/],
    ['an nrc column', good.replace('owner_id text', 'nrc text, owner_id text'), /personal data/],
    ['a bank column', good.replace('owner_id text', 'bank_account text, owner_id text'), /personal data/],
  ];

  it.each(bad)('%s', (_label, sql, expected) => {
    const problems = checkSql(sql);
    expect(problems.length, 'at least one problem').toBeGreaterThan(0);
    expect(problems.join(' | ')).toMatch(expected);
  });
});

// ---- The household tables (R1, R2, R3) ----

describe('the household tables migration', () => {
  const sql = tablesMigration?.sql ?? '';
  const tables = parseTables(sql);
  const grants = parseGrants(sql);
  const policies = parsePolicies(sql);
  const t = (name: string) => tables.find((x) => x.name === name)!;
  const text = normalize(sql);

  it('creates exactly employers, workers and pay_changes, all in public', () => {
    expect(tables.map((x) => x.name).sort()).toEqual(['employers', 'pay_changes', 'workers']);
  });

  it('employers has exactly the agreed columns, and nothing that holds personal data (R1.1, R1.6)', () => {
    expect(t('employers').columns).toEqual(['id', 'owner_id', 'employer_type', 'is_demo', 'expires_at', 'created_at']);
  });

  it('workers has exactly the agreed columns (R1.2, R1.6)', () => {
    expect(t('workers').columns).toEqual([
      'id', 'employer_id', 'name', 'role', 'worker_type', 'start_date', 'napsa_registered', 'created_at',
    ]);
  });

  it('pay_changes has exactly the agreed columns (R1.3, R1.6)', () => {
    expect(t('pay_changes').columns).toEqual([
      'id', 'worker_id', 'effective_month', 'basic_ngwee', 'transport_ngwee', 'housing_ngwee', 'meals_ngwee',
      'other_allowance_ngwee', 'created_at',
    ]);
  });

  it('keys are uuid with a random default (R1.4)', () => {
    for (const name of ['employers', 'workers', 'pay_changes']) {
      expect(t(name).body, name).toContain('id uuid primary key default gen_random_uuid()');
    }
  });

  it('employers: owner is text, defaults to the signed-in user, references the sign-in table with cascade, and is unique (R1.1.1, R3.3)', () => {
    const body = t('employers').body;
    expect(body).toContain('owner_id text not null default auth.uid() references auth."user"(id) on delete cascade');
    expect(body).toMatch(/unique \(owner_id\)/);
  });

  it('employers: type check, demo flag, deadline, and a demo needs a deadline (R1.1.2 to R1.1.4)', () => {
    const body = t('employers').body;
    expect(body).toContain("check (employer_type in ('household', 'business'))");
    expect(body).toContain('is_demo boolean not null default false');
    expect(body).toMatch(/expires_at timestamptz(,| )/);
    expect(body).not.toMatch(/expires_at timestamptz not null/);
    expect(body).toContain('check (not is_demo or expires_at is not null)');
  });

  it('workers: cascade to employers, an index on employer_id, and the length, type and date checks (R1.2)', () => {
    const body = t('workers').body;
    expect(body).toContain('employer_id uuid not null references public.employers(id) on delete cascade');
    expect(text).toContain('create index workers_employer_idx on public.workers (employer_id)');
    expect(body).toContain('char_length(btrim(name)) between 1 and 100');
    expect(body).toContain('char_length(btrim(role)) between 1 and 60');
    expect(body).toContain("check (worker_type in ('regular', 'shortterm'))"); // normalize() lowercases; the exact case is checked below
    expect(body).toContain("start_date date not null check (start_date >= date '1990-01-01')");
    expect(body).toMatch(/napsa_registered boolean(,| )/);
    expect(body).not.toMatch(/napsa_registered boolean not null/);
  });

  it("the values of worker_type and employer_type are written in exactly the case the app and the engine use", () => {
    const raw = stripComments(sql);
    expect(raw).toContain("worker_type in ('regular', 'shortTerm')");
    expect(raw).toContain("employer_type in ('household', 'business')");
  });

  it('pay_changes: cascade to workers, first-of-month check, unique per worker and month, money checks (R1.3)', () => {
    const body = t('pay_changes').body;
    expect(body).toContain('worker_id uuid not null references public.workers(id) on delete cascade');
    expect(body).toContain('check (extract(day from effective_month) = 1)');
    expect(body).toMatch(/unique \(worker_id, effective_month\)/);
    for (const col of ['basic_ngwee', 'transport_ngwee', 'housing_ngwee', 'meals_ngwee', 'other_allowance_ngwee']) {
      expect(body, col).toContain(`${col} bigint not null`);
      expect(body, col).toContain(`check (${col} between 0 and 9007199254740991)`);
    }
    for (const col of ['transport_ngwee', 'housing_ngwee', 'meals_ngwee', 'other_allowance_ngwee']) {
      expect(body, col).toContain(`${col} bigint not null default 0`);
    }
  });

  it('every table has one policy for each operation, all to authenticated (R2.4)', () => {
    for (const name of ['employers', 'workers', 'pay_changes']) {
      for (const op of ['select', 'insert', 'update', 'delete']) {
        expect(policies.filter((p) => p.table === name && p.operation === op), `${name} ${op}`).toHaveLength(1);
      }
    }
    expect(policies).toHaveLength(12);
    expect(new Set(policies.map((p) => p.roles))).toEqual(new Set(['authenticated']));
  });

  it('employers policies test the owner and the demo deadline (R2.5, R2.8)', () => {
    const owner = '(select auth.uid()) = owner_id';
    const alive = '(expires_at is null or expires_at > now())';
    for (const op of ['select', 'update', 'delete']) {
      const p = policies.find((x) => x.table === 'employers' && x.operation === op)!;
      expect(p.using, op).toContain(owner);
      expect(p.using, op).toContain(alive);
    }
    expect(policies.find((x) => x.table === 'employers' && x.operation === 'update')!.withCheck).toContain(owner);
    const insert = policies.find((x) => x.table === 'employers' && x.operation === 'insert')!;
    expect(insert.withCheck).toContain(owner);
    expect(insert.withCheck).toContain('not is_demo');
    expect(insert.withCheck).toContain('expires_at is null');
  });

  it('workers policies need the employer to be visible, and inserts and updates check the new row (R2.6)', () => {
    const visible = 'exists (select 1 from public.employers e where e.id = employer_id)';
    for (const op of ['select', 'update', 'delete']) {
      expect(policies.find((x) => x.table === 'workers' && x.operation === op)!.using, op).toContain(visible);
    }
    expect(policies.find((x) => x.table === 'workers' && x.operation === 'insert')!.withCheck).toContain(visible);
    expect(policies.find((x) => x.table === 'workers' && x.operation === 'update')!.withCheck).toContain(visible);
  });

  it('pay_changes policies need the worker to be visible, and inserts and updates check the new row (R2.6)', () => {
    const visible = 'exists (select 1 from public.workers w where w.id = worker_id)';
    for (const op of ['select', 'update', 'delete']) {
      expect(policies.find((x) => x.table === 'pay_changes' && x.operation === op)!.using, op).toContain(visible);
    }
    expect(policies.find((x) => x.table === 'pay_changes' && x.operation === 'insert')!.withCheck).toContain(visible);
    expect(policies.find((x) => x.table === 'pay_changes' && x.operation === 'update')!.withCheck).toContain(visible);
  });

  it('only authenticated has any grant, and anon has none (R2.2)', () => {
    expect(grants.length).toBeGreaterThan(0);
    for (const g of grants) expect(g.roles, g.table).toEqual(['authenticated']);
  });

  it('employers: select and delete on the table, but insert and update only on employer_type (R2.3, R2.7)', () => {
    const g = grants.filter((x) => x.table === 'employers');
    const tableLevel = g.flatMap((x) => x.privileges.filter((p) => p.columns === null).map((p) => p.privilege)).sort();
    expect(tableLevel).toEqual(['delete', 'select']);
    const columns = (priv: string) => g.flatMap((x) => x.privileges.filter((p) => p.privilege === priv).flatMap((p) => p.columns ?? []));
    expect(columns('insert')).toEqual(['employer_type']);
    expect(columns('update')).toEqual(['employer_type']);
  });

  it('no grant on employers can reach owner_id, is_demo or expires_at', () => {
    for (const g of grants.filter((x) => x.table === 'employers')) {
      for (const p of g.privileges) {
        for (const forbidden of ['owner_id', 'is_demo', 'expires_at']) expect(p.columns ?? [], `${p.privilege} ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  it('workers: select and delete on the table; insert names employer_id; update does not (R2.3)', () => {
    const g = grants.filter((x) => x.table === 'workers');
    const tableLevel = g.flatMap((x) => x.privileges.filter((p) => p.columns === null).map((p) => p.privilege)).sort();
    expect(tableLevel).toEqual(['delete', 'select']);
    const columns = (priv: string) => g.flatMap((x) => x.privileges.filter((p) => p.privilege === priv).flatMap((p) => p.columns ?? []));
    expect(columns('insert')).toEqual(['employer_id', 'name', 'role', 'worker_type', 'start_date', 'napsa_registered']);
    expect(columns('update')).toEqual(['name', 'role', 'worker_type', 'start_date', 'napsa_registered']);
    expect(columns('update')).not.toContain('employer_id');
  });

  it('pay_changes: select and delete on the table; insert names worker_id; update does not (R2.3)', () => {
    const g = grants.filter((x) => x.table === 'pay_changes');
    const tableLevel = g.flatMap((x) => x.privileges.filter((p) => p.columns === null).map((p) => p.privilege)).sort();
    expect(tableLevel).toEqual(['delete', 'select']);
    const columns = (priv: string) => g.flatMap((x) => x.privileges.filter((p) => p.privilege === priv).flatMap((p) => p.columns ?? []));
    expect(columns('insert')).toContain('worker_id');
    expect(columns('update')).not.toContain('worker_id');
    expect(columns('update')).toEqual(['effective_month', 'basic_ngwee', 'transport_ngwee', 'housing_ngwee', 'meals_ngwee', 'other_allowance_ngwee']);
  });

  it('every table-level grant leaves out insert and update, so each column is granted by name', () => {
    for (const g of grants) {
      for (const p of g.privileges.filter((x) => x.columns === null)) expect(['select', 'delete'], `${g.table} ${p.privilege}`).toContain(p.privilege);
    }
  });

  it('declares the statements it relies on, and nothing else (a quick count of statements)', () => {
    const kinds = statements(sql).map((s) => s.split(' ').slice(0, 2).join(' '));
    expect(kinds.filter((k) => k === 'create table')).toHaveLength(3);
    expect(kinds.filter((k) => k === 'create policy')).toHaveLength(12);
    expect(kinds.filter((k) => k === 'alter table')).toHaveLength(3);
    expect(kinds.filter((k) => k === 'create index')).toHaveLength(1);
    expect(kinds.every((k) => ['create table', 'create policy', 'alter table', 'create index', 'grant select,', 'grant insert', 'grant update'].includes(k))).toBe(true);
  });
});

// ---- The add_worker function (R4.4, R10.6, D9) ----

describe('the static function checker catches mistakes', () => {
  const good = `
    create function public.f(p_name text) returns uuid language plpgsql security invoker set search_path = '' as $$
    declare v_id uuid;
    begin
      select e.id into v_id from public.employers e where e.owner_id = (select auth.uid());
      insert into public.workers (name) values (p_name);
      return v_id;
    end;
    $$;
    revoke execute on function public.f(text) from public, anon;
    grant execute on function public.f(text) to authenticated;
  `;

  it('accepts the good sample', () => {
    expect(checkFunctions(good)).toEqual([]);
  });

  const bad: [string, string, RegExp][] = [
    ['security definer', good.replace('security invoker', 'security definer'), /security definer/],
    ['no security invoker', good.replace('security invoker ', ''), /does not say security invoker/],
    ['no empty search_path', good.replace("set search_path = ''", ''), /search_path/],
    ['an unqualified table', good.replace('from public.employers e', 'from employers e'), /unqualified name "employers"/],
    ['an unqualified insert', good.replace('insert into public.workers', 'insert into workers'), /unqualified name "workers"/],
    ['no revoke', good.replace(/revoke execute[^;]*;/, ''), /not revoked/],
    ['a revoke that forgets anon', good.replace('from public, anon', 'from public'), /not revoked/],
    ['no grant', good.replace(/grant execute[^;]*;/, ''), /exactly one grant/],
    ['a grant to anon too', good.replace('to authenticated;', 'to authenticated, anon;'), /not only authenticated/],
    ['a grant to public', good.replace('to authenticated;', 'to public;'), /not only authenticated/],
    ['a commit inside', good.replace('return v_id;', 'commit; return v_id;'), /commits/],
  ];

  it.each(bad)('%s', (_label, sql, expected) => {
    expect(checkFunctions(sql).join(' | ')).toMatch(expected);
  });
});

describe('the add_worker migration', () => {
  const file = migrations.find((m) => m.name.endsWith('_add_worker_function.sql'));
  const sql = file?.sql ?? '';
  const fns = parseFunctions(sql);
  const fn = fns.find((f) => f.name === 'public.add_worker');
  const text = normalize(sql);

  it('exists, sorts after the tables migration, and creates only add_worker', () => {
    expect(file, 'a *_add_worker_function.sql file').toBeDefined();
    expect(file!.name > tablesMigration!.name).toBe(true);
    expect(fns.map((f) => f.name)).toEqual(['public.add_worker']);
  });

  it('passes the function checks: invoker, empty search_path, qualified names, revoked from public and anon, granted to authenticated only', () => {
    expect(checkFunctions(sql)).toEqual([]);
  });

  it('passes the general checks together with the tables migration', () => {
    expect(checkSql(allSql)).toEqual([]);
  });

  it('takes the worker and the first pay, and returns the new worker id', () => {
    expect(fn).toBeDefined();
    for (const p of [
      'p_name text', 'p_role text', 'p_worker_type text', 'p_start_date date', 'p_napsa_registered boolean',
      'p_effective_month date', 'p_basic_ngwee bigint', 'p_transport_ngwee bigint default 0', 'p_housing_ngwee bigint default 0',
      'p_meals_ngwee bigint default 0', 'p_other_allowance_ngwee bigint default 0',
    ]) {
      expect(fn!.argsText, p).toContain(p);
    }
    expect(fn!.text).toContain('returns uuid');
  });

  it('takes no employer id: the caller can never name another household (DD3)', () => {
    expect(fn!.argsText).not.toMatch(/employer|owner|user/);
  });

  it('finds the caller\'s household through the signed-in user, and stops with a named error when there is none', () => {
    expect(fn!.body).toContain('e.owner_id = (select auth.uid())');
    expect(fn!.body).toContain("raise exception 'no_household'");
  });

  it('refuses pay that starts before the start month, with a named error', () => {
    expect(fn!.body).toContain("p_effective_month < date_trunc('month', p_start_date)::date");
    expect(fn!.body).toContain("raise exception 'pay_before_start'");
  });

  it('inserts the worker and then the first pay change, in the one function body (one transaction)', () => {
    const w = fn!.body.indexOf('insert into public.workers');
    const p = fn!.body.indexOf('insert into public.pay_changes');
    expect(w).toBeGreaterThan(-1);
    expect(p).toBeGreaterThan(w);
    expect(fn!.body).toContain('returning id into v_worker');
    expect(fn!.body).toContain('return v_worker');
  });

  it('passes every pay column through, so nothing the user typed is dropped', () => {
    for (const col of ['basic_ngwee', 'transport_ngwee', 'housing_ngwee', 'meals_ngwee', 'other_allowance_ngwee', 'effective_month']) {
      expect(fn!.body, col).toContain(col);
    }
  });

  it('is created by a statement that is part of a create-only migration', () => {
    expect(text).not.toMatch(/\b(drop|truncate)\b/);
    expect(statements(sql).every((s) => /^(create function|revoke execute|grant execute)/.test(s))).toBe(true);
  });
});