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
} from './sql';

// Static checks on the pay-runs migrations (pay-runs R1 to R4). No SQL is run here. The RLS script proves the same
// things on preview.

const all = loadMigrations();
const file = (suffix: string) => all.find((m) => m.name.endsWith(suffix));
const display = file('_add_employer_display_name.sql');
const advancesFile = file('_create_advances.sql');
const payRunsFile = file('_create_pay_runs.sql');
const sharesFile = file('_create_payslip_shares.sql');
const guardsFile = file('_pay_run_guards_and_finalise.sql');
const allSql = all.map((m) => m.sql).join('\n;\n');
const householdTables = file('_create_household_tables.sql')!;
const addWorker = file('_add_worker_function.sql')!;

const columnsOf = (sql: string, table: string) => parseTables(sql).find((t) => t.name === table)!.columns;
const grantColumns = (sql: string, table: string, priv: string) =>
  parseGrants(sql)
    .filter((g) => g.table === table)
    .flatMap((g) => g.privileges.filter((p) => p.privilege === priv).flatMap((p) => p.columns ?? []));
const tableLevel = (sql: string, table: string) =>
  parseGrants(sql)
    .filter((g) => g.table === table)
    .flatMap((g) => g.privileges.filter((p) => p.columns === null).map((p) => p.privilege))
    .sort();

describe('the five pay-runs migration files', () => {
  it('exist, in this order, after the two applied household-records files', () => {
    for (const [name, f] of Object.entries({ display, advancesFile, payRunsFile, sharesFile, guardsFile })) expect(f, name).toBeDefined();
    const order = [display!, advancesFile!, payRunsFile!, sharesFile!, guardsFile!].map((f) => f.name);
    expect(order).toEqual([...order].sort());
    for (const n of order) {
      expect(n > householdTables.name, n).toBe(true);
      expect(n > addWorker.name, n).toBe(true);
    }
  });

  it('together with the applied files pass every static check', () => {
    expect(checkSql(allSql)).toEqual([]);
    for (const m of all) expect(checkFunctions(m.sql), m.name).toEqual([]);
  });

  it('only create objects or add a column: nothing dropped, truncated, retyped or deleted', () => {
    for (const m of [display, advancesFile, payRunsFile, sharesFile, guardsFile]) {
      const text = normalize(m!.sql);
      expect(text, m!.name).not.toMatch(/\b(drop|truncate)\b/);
      expect(text, m!.name).not.toMatch(/alter column/);
      expect(text, m!.name).not.toMatch(/\bdelete from\b/);
      expect(text, m!.name).not.toMatch(/\bupdate public\./);
    }
  });

  it('use no security definer, and no grant to anon or public', () => {
    for (const m of [display, advancesFile, payRunsFile, sharesFile, guardsFile]) {
      const text = normalize(m!.sql);
      expect(text, m!.name).not.toContain('security definer');
      for (const g of parseGrants(m!.sql)) expect(g.roles.filter((r) => r === 'anon' || r === 'public'), `${m!.name} ${g.table}`).toEqual([]);
    }
  });
});

describe('employers.display_name (R1.5)', () => {
  const sql = display!.sql;
  const text = normalize(sql);
  it('only adds one nullable column with a 1 to 60 character check', () => {
    expect(statements(sql)[0]).toContain('alter table public.employers add column display_name text');
    expect(text).toContain('char_length(btrim(display_name)) between 1 and 60');
    expect(text).not.toMatch(/display_name text not null/);
  });
  it('grants insert and update on that column only', () => {
    expect(grantColumns(sql, 'employers', 'insert')).toEqual(['display_name']);
    expect(grantColumns(sql, 'employers', 'update')).toEqual(['display_name']);
    expect(tableLevel(sql, 'employers')).toEqual([]);
  });
  it('after it, employers insert and update reach employer_type and display_name, and never owner_id, is_demo or expires_at', () => {
    const both = householdTables.sql + '\n;\n' + sql;
    for (const priv of ['insert', 'update']) {
      expect(grantColumns(both, 'employers', priv).sort()).toEqual(['display_name', 'employer_type']);
    }
  });
});

describe('advances (R1.1, R2)', () => {
  const sql = advancesFile!.sql;
  const t = parseTables(sql)[0]!;
  it('has exactly the agreed columns', () => {
    expect(t.name).toBe('advances');
    expect(t.columns).toEqual(['id', 'worker_id', 'amount_ngwee', 'date_given', 'note', 'acknowledged_on', 'created_at']);
  });
  it('cascades from workers, has an index on worker_id, and checks the amount, date and note', () => {
    expect(t.body).toContain('worker_id uuid not null references public.workers(id) on delete cascade');
    expect(normalize(sql)).toContain('create index advances_worker_idx on public.advances (worker_id)');
    expect(t.body).toContain('amount_ngwee bigint not null check (amount_ngwee between 1 and 9007199254740991)');
    expect(t.body).toContain("date_given date not null check (date_given >= date '1990-01-01')");
    expect(t.body).toContain('char_length(note) <= 200');
    expect(t.body).toContain('acknowledged_on >= date_given');
  });
  it('RLS is on, and the visible-parent policies exist for select, insert and update only', () => {
    expect(statements(sql)).toContain('alter table public.advances enable row level security');
    const policies = parsePolicies(sql);
    expect(policies.map((p) => p.operation).sort()).toEqual(['insert', 'select', 'update']);
    const visible = 'exists (select 1 from public.workers w where w.id = worker_id)';
    expect(policies.find((p) => p.operation === 'select')!.using).toContain(visible);
    expect(policies.find((p) => p.operation === 'insert')!.withCheck).toContain(visible);
    expect(policies.find((p) => p.operation === 'update')!.using).toContain(visible);
    expect(policies.find((p) => p.operation === 'update')!.withCheck).toContain(visible);
    expect(new Set(policies.map((p) => p.roles))).toEqual(new Set(['authenticated']));
  });
  it('grants select, insert of four columns, update of acknowledged_on only, and no delete (D11)', () => {
    expect(tableLevel(sql, 'advances')).toEqual(['select']);
    expect(grantColumns(sql, 'advances', 'insert')).toEqual(['worker_id', 'amount_ngwee', 'date_given', 'note']);
    expect(grantColumns(sql, 'advances', 'update')).toEqual(['acknowledged_on']);
  });
});

describe('pay_runs (R1.2, R2.5.2, R3)', () => {
  const sql = payRunsFile!.sql;
  const t = parseTables(sql)[0]!;
  const FROZEN = ['status', 'result', 'rules_used', 'rule_ids_used', 'employer_name', 'worker_name', 'worker_role', 'finalised_at', 'advances_taken_in'];

  it('has exactly the agreed columns', () => {
    expect(t.name).toBe('pay_runs');
    expect(t.columns).toEqual([
      'id', 'worker_id', 'month', 'status', 'basic_ngwee', 'other_pay', 'holidays_worked', 'other_deductions', 'advances_taken_in',
      'payment_reference', 'result', 'rules_used', 'rule_ids_used', 'employer_name', 'worker_name', 'worker_role', 'finalised_at', 'created_at',
    ]);
  });
  it('cascades from workers; one pay run per worker and month; month is the first of a month; status is draft or final', () => {
    expect(t.body).toContain('worker_id uuid not null references public.workers(id) on delete cascade');
    expect(t.body).toContain('constraint pay_runs_worker_month_key unique (worker_id, month)');
    expect(t.body).toContain('check (extract(day from month) = 1)');
    expect(t.body).toContain("status text not null default 'draft' check (status in ('draft', 'final'))");
  });
  it('money, list, and reference checks', () => {
    expect(t.body).toContain('basic_ngwee bigint not null check (basic_ngwee between 0 and 9007199254740991)');
    for (const col of ['other_pay', 'holidays_worked', 'other_deductions', 'advances_taken_in']) {
      expect(t.body, col).toContain(`${col} jsonb not null default '[]'`);
      expect(t.body, col).toContain(`jsonb_typeof(${col}) = 'array' and jsonb_array_length(${col}) <= 40`);
    }
    expect(t.body).toContain('char_length(btrim(payment_reference)) between 1 and 40');
    expect(t.body).toContain('char_length(btrim(employer_name)) between 1 and 60');
  });
  it('the frozen check ties every frozen column to the status', () => {
    const body = t.body;
    expect(body).toContain('constraint pay_runs_frozen_check check (');
    const draft = /\(status = 'draft' and (.*?)\) or \(status = 'final' and (.*)\)\)$/.exec(body.slice(body.indexOf('pay_runs_frozen_check')));
    expect(draft, 'the check has a draft branch and a final branch').not.toBeNull();
    for (const col of ['result', 'rules_used', 'rule_ids_used', 'employer_name', 'worker_name', 'worker_role', 'finalised_at']) {
      expect(draft![1], `draft: ${col}`).toContain(`${col} is null`);
    }
    for (const col of ['result', 'rules_used', 'rule_ids_used', 'worker_name', 'worker_role', 'finalised_at']) {
      expect(draft![2], `final: ${col}`).toContain(`${col} is not null`);
    }
    expect(draft![2]).not.toContain('employer_name is not null'); // a household may have no display name
  });
  it('RLS is on; select, insert, update and delete policies are visible-parent, to authenticated, and limited to drafts for changes', () => {
    expect(statements(sql)).toContain('alter table public.pay_runs enable row level security');
    const policies = parsePolicies(sql);
    expect(policies.map((p) => p.operation).sort()).toEqual(['delete', 'insert', 'select', 'update']);
    const visible = 'exists (select 1 from public.workers w where w.id = worker_id)';
    for (const p of policies) {
      expect(`${p.using ?? ''} ${p.withCheck ?? ''}`, p.name).toContain(visible);
      expect(p.roles).toBe('authenticated');
    }
    for (const op of ['update', 'delete']) expect(policies.find((p) => p.operation === op)!.using, op).toContain("status = 'draft'");
    expect(policies.find((p) => p.operation === 'update')!.withCheck).toContain("status = 'draft'");
    expect(policies.find((p) => p.operation === 'insert')!.withCheck).toContain("status = 'draft'");
  });
  it('a user can insert and update only the input columns, and never a frozen column or advances_taken_in', () => {
    expect(grantColumns(sql, 'pay_runs', 'insert')).toEqual(['worker_id', 'month', 'basic_ngwee', 'other_pay', 'holidays_worked', 'other_deductions', 'payment_reference']);
    expect(grantColumns(sql, 'pay_runs', 'update')).toEqual(['basic_ngwee', 'other_pay', 'holidays_worked', 'other_deductions', 'payment_reference']);
    expect(tableLevel(sql, 'pay_runs')).toEqual(['delete', 'select']);
    for (const priv of ['insert', 'update']) {
      for (const col of FROZEN) expect(grantColumns(sql, 'pay_runs', priv), `${priv} ${col}`).not.toContain(col);
    }
    expect(grantColumns(sql, 'pay_runs', 'update')).not.toContain('worker_id');
    expect(grantColumns(sql, 'pay_runs', 'update')).not.toContain('month');
  });
});

describe('payslip_shares (R1.3, R2)', () => {
  const sql = sharesFile!.sql;
  const t = parseTables(sql)[0]!;
  it('has exactly the agreed columns, and no column for a token', () => {
    expect(t.name).toBe('payslip_shares');
    expect(t.columns).toEqual(['id', 'pay_run_id', 'token_hash', 'expires_at', 'revoked_at', 'created_at']);
    expect(t.columns.some((c) => c === 'token' || c.endsWith('_token'))).toBe(false);
  });
  it('cascades from pay_runs, indexes it, and holds only a 64-character lower-case hex hash, unique', () => {
    expect(t.body).toContain('pay_run_id uuid not null references public.pay_runs(id) on delete cascade');
    expect(normalize(sql)).toContain('create index payslip_shares_pay_run_idx on public.payslip_shares (pay_run_id)');
    expect(t.body).toContain("token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$')");
    expect(t.body).toContain('constraint payslip_shares_token_hash_key unique (token_hash)');
  });
  it('expires 30 days after it is made, by default, and the user cannot choose that', () => {
    expect(t.body).toContain("expires_at timestamptz not null default (now() + interval '30 days')");
    for (const priv of ['insert', 'update']) expect(grantColumns(sql, 'payslip_shares', priv)).not.toContain('expires_at');
  });
  it('RLS is on; a link can be made only for a final, visible pay run; select and update need the pay run to be visible', () => {
    expect(statements(sql)).toContain('alter table public.payslip_shares enable row level security');
    const policies = parsePolicies(sql);
    expect(policies.map((p) => p.operation).sort()).toEqual(['insert', 'select', 'update']);
    const visible = 'exists (select 1 from public.pay_runs p where p.id = pay_run_id)';
    expect(policies.find((p) => p.operation === 'select')!.using).toContain(visible);
    expect(policies.find((p) => p.operation === 'insert')!.withCheck).toContain("p.status = 'final'");
    expect(policies.find((p) => p.operation === 'update')!.using).toContain(visible);
    expect(policies.find((p) => p.operation === 'update')!.withCheck).toContain(visible);
  });
  it('grants select, insert of pay_run_id and token_hash, update of revoked_at, and no delete', () => {
    expect(tableLevel(sql, 'payslip_shares')).toEqual(['select']);
    expect(grantColumns(sql, 'payslip_shares', 'insert')).toEqual(['pay_run_id', 'token_hash']);
    expect(grantColumns(sql, 'payslip_shares', 'update')).toEqual(['revoked_at']);
  });
});

describe('the guards and finalise_pay_run (R3, DD5, DD6)', () => {
  const sql = guardsFile!.sql;
  const fns = parseFunctions(sql);
  const fn = (name: string) => fns.find((f) => f.name === `public.${name}`)!;
  const stmts = statements(sql);

  it('creates the four functions and three triggers, and nothing else', () => {
    expect(fns.map((f) => f.name).sort()).toEqual(['public.advances_guard', 'public.finalise_pay_run', 'public.pay_runs_guard', 'public.payslip_shares_guard']);
    expect(stmts.filter((s) => s.startsWith('create trigger'))).toHaveLength(3);
    expect(stmts.every((s) => /^(create function|create trigger|revoke execute|grant execute)/.test(s))).toBe(true);
  });
  it('every function is security invoker with an empty search_path and schema-qualified names', () => {
    expect(checkFunctions(sql)).toEqual([]);
    for (const f of fns) {
      expect(f.text, f.name).toContain('security invoker');
      expect(f.text, f.name).toContain("set search_path = ''");
    }
  });
  it('the frozen-row trigger runs before update or delete, for each row', () => {
    expect(stmts).toContain('create trigger pay_runs_guard_trg before update or delete on public.pay_runs for each row execute function public.pay_runs_guard()');
  });
  it('the frozen-row guard refuses any update of a final row, and a direct delete, but lets a cascade delete through', () => {
    const body = fn('pay_runs_guard').body;
    expect(body).toContain("if tg_op = 'update' then if old.status = 'final' then raise exception 'pay_run_final'");
    expect(body).toContain("old.status = 'final' and pg_trigger_depth() <= 1");
    expect(body).toContain("raise exception 'pay_run_final'");
    expect(body.indexOf('return new')).toBeGreaterThan(-1);
    expect(body).toContain('return old');
  });
  it('the advances guard allows a day of room, and only one acknowledgement', () => {
    expect(stmts).toContain('create trigger advances_guard_trg before insert or update on public.advances for each row execute function public.advances_guard()');
    const body = fn('advances_guard').body;
    expect(body).toContain('new.date_given > current_date + 1');
    expect(body).toContain('new.acknowledged_on > current_date + 1');
    expect(body).toContain('old.acknowledged_on is not null and new.acknowledged_on is distinct from old.acknowledged_on');
  });
  it('the share guard allows at most 5 active links, revoke once, and nothing else to change', () => {
    expect(stmts).toContain('create trigger payslip_shares_guard_trg before insert or update on public.payslip_shares for each row execute function public.payslip_shares_guard()');
    const body = fn('payslip_shares_guard').body;
    expect(body).toContain('s.revoked_at is null and s.expires_at > now()');
    expect(body).toContain('v_active >= 5');
    expect(body).toContain("raise exception 'share_limit'");
    expect(body).toContain('old.revoked_at is not null');
    for (const col of ['pay_run_id', 'token_hash', 'expires_at', 'created_at']) expect(body, col).toContain(`new.${col} is distinct from old.${col}`);
  });
  it('finalise_pay_run is revoked from public, anon and authenticated and granted to service_role only', () => {
    const revoke = stmts.find((s) => s.startsWith('revoke execute on function public.finalise_pay_run('))!;
    expect(revoke).toBeDefined();
    for (const role of ['public', 'anon', 'authenticated']) expect(revoke.slice(revoke.lastIndexOf(' from ')), role).toContain(role);
    const grants = stmts.filter((s) => s.startsWith('grant execute on function public.finalise_pay_run('));
    expect(grants).toHaveLength(1);
    expect(grants[0]!.slice(grants[0]!.lastIndexOf(' to ') + 4).trim()).toBe('service_role');
  });
  it('finalise_pay_run writes one statement that creates the final row or turns only a draft into it, and refuses a final one', () => {
    const body = fn('finalise_pay_run').body;
    expect(body).toContain('insert into public.pay_runs');
    expect(body).toContain("'final'");
    expect(body).toContain('on conflict (worker_id, month) do update set');
    expect(body).toContain("where public.pay_runs.status = 'draft'");
    expect(body).toContain('returning id into v_id');
    expect(body).toContain("raise exception 'already_final'");
    expect(body).toContain('now()');
  });
  it('finalise_pay_run takes the inputs, the server\'s figures and the frozen names', () => {
    const args = fn('finalise_pay_run').argsText;
    for (const p of [
      'p_worker_id uuid', 'p_month date', 'p_basic_ngwee bigint', 'p_other_pay jsonb', 'p_holidays_worked jsonb', 'p_other_deductions jsonb',
      'p_payment_reference text', 'p_advances_taken_in jsonb', 'p_result jsonb', 'p_rules_used jsonb', 'p_rule_ids_used text[]',
      'p_employer_name text', 'p_worker_name text', 'p_worker_role text',
    ]) expect(args, p).toContain(p);
  });
});

// The checkers must be able to fail. Each case is a deliberate mistake.
describe('the checkers catch mistakes in the new kinds of SQL', () => {
  const trigger = `
    create function public.g() returns trigger language plpgsql security invoker set search_path = '' as $$
    begin return new; end; $$;
  `;
  const serverOnly = `
    create function public.s(p int) returns int language plpgsql security invoker set search_path = '' as $$
    begin return p; end; $$;
    revoke execute on function public.s(int) from public, anon, authenticated;
    grant execute on function public.s(int) to service_role;
  `;
  it('accepts a trigger function with no grant, and a server-only function', () => {
    expect(checkFunctions(trigger)).toEqual([]);
    expect(checkFunctions(serverOnly)).toEqual([]);
  });
  it('flags a trigger function that is granted, and one that is security definer', () => {
    expect(checkFunctions(trigger + ' grant execute on function public.g() to authenticated;').join('|')).toMatch(/trigger function/);
    expect(checkFunctions(trigger.replace('security invoker', 'security definer')).join('|')).toMatch(/security definer/);
  });
  it('flags a server-only function that is still open to authenticated', () => {
    expect(checkFunctions(serverOnly.replace('from public, anon, authenticated', 'from public, anon')).join('|')).toMatch(/not revoked from public, anon and authenticated/);
  });
  it('flags a server-only function that is also granted to authenticated', () => {
    expect(checkFunctions(serverOnly + ' grant execute on function public.s(int) to authenticated;').join('|')).toMatch(/exactly one grant/);
  });
  it('flags a function granted to anon', () => {
    expect(checkFunctions(serverOnly.replace('to service_role', 'to anon')).join('|')).toMatch(/not only authenticated/);
  });
  it('flags an unqualified name after "from" in a trigger body, but not "do update set"', () => {
    expect(checkFunctions(trigger.replace('begin return new;', 'begin perform 1 from things; return new;')).join('|')).toMatch(/unqualified name "things"/);
    const upsert = trigger.replace('begin return new;', "begin insert into public.t (a) values (1) on conflict (a) do update set a = 2; return new;");
    expect(checkFunctions(upsert)).toEqual([]);
  });
  it('a table with a grant and no policy for that operation is flagged, and a policy with no grant is flagged', () => {
    const base = `
      create table public.t (id uuid primary key, w uuid not null references public.workers(id) on delete cascade);
      alter table public.t enable row level security;
      create policy t_select on public.t for select to authenticated using (exists (select 1 from public.workers x where x.id = w));
      grant select on public.t to authenticated;
    `;
    expect(checkSql(base)).toEqual([]);
    expect(checkSql(base + ' grant update (id) on public.t to authenticated;').join('|')).toMatch(/0 update policies, it needs exactly 1/);
    expect(
      checkSql(base + ' create policy t_delete on public.t for delete to authenticated using (exists (select 1 from public.workers x where x.id = w));').join('|'),
    ).toMatch(/1 delete policies, it needs exactly 0/);
  });
});

describe('workers.is_guard and add_worker_v2 (the guard or watchperson flag)', () => {
  const guardFile = file('_add_worker_is_guard.sql')!;
  const sql = guardFile?.sql ?? '';
  const text = normalize(sql);
  const stmts = statements(sql).map(normalize);

  it('exists and sorts after the pay-runs migrations', () => {
    expect(guardFile).toBeDefined();
    expect(guardFile.name > guardsFile!.name).toBe(true);
  });
  it('adds one column, not null, default false, and nothing is dropped, retyped or deleted', () => {
    expect(stmts).toContain('alter table public.workers add column is_guard boolean not null default false');
    expect(text).not.toMatch(/\b(drop|truncate)\b/);
    expect(text).not.toMatch(/alter column/);
    expect(text).not.toContain('security definer');
  });
  it('grants insert and update on that one column only, to authenticated, with no new policy', () => {
    expect(grantColumns(sql, 'workers', 'insert')).toEqual(['is_guard']);
    expect(grantColumns(sql, 'workers', 'update')).toEqual(['is_guard']);
    expect(tableLevel(sql, 'workers')).toEqual([]);
    expect(parsePolicies(sql)).toEqual([]);
    for (const g of parseGrants(sql)) expect(g.roles).toEqual(['authenticated']);
  });
  it('creates only add_worker_v2, invoker, with an empty search_path, open to authenticated only', () => {
    const fns = parseFunctions(sql);
    expect(fns.map((f) => f.name)).toEqual(['public.add_worker_v2']);
    expect(checkFunctions(sql)).toEqual([]);
    expect(text).toContain("set search_path = ''");
    expect(stmts.some((s) => s.startsWith('revoke execute on function public.add_worker_v2(') && s.endsWith('from public, anon'))).toBe(true);
    expect(stmts.filter((s) => s.startsWith('grant execute on function public.add_worker_v2(') && s.endsWith('to authenticated'))).toHaveLength(1);
  });
  it('takes the flag as a boolean, writes it to the new worker, and leaves add_worker as it was', () => {
    expect(text).toContain('p_is_guard boolean');
    expect(text).toMatch(/insert into public\.workers \(employer_id, name, role, worker_type, start_date, napsa_registered, is_guard\)/);
    expect(text).not.toMatch(/(create|replace) (or replace )?function public\.add_worker\(/);
    expect(all.find((m) => m.name.endsWith('_add_worker_function.sql'))!.sql).not.toContain('is_guard');
  });
});

describe('advance terms and cancelling (Employment Code s.68(1)(c))', () => {
  const termsFile = file('_advance_terms_and_cancel.sql')!;
  const sql = termsFile?.sql ?? '';
  const text = normalize(sql);
  const stmts = statements(sql).map(normalize);

  it('exists and sorts after every earlier migration', () => {
    expect(termsFile).toBeDefined();
    // Migrations added later (the transport answer) sort after it; every other one sorts before it.
    const later = ['_add_worker_lives_beyond_3km.sql', '_demo_households.sql'];
    for (const m of all.filter((x) => x !== termsFile && !later.some((s) => x.name.endsWith(s)))) expect(termsFile.name > m.name, m.name).toBe(true);
  });
  it('adds two columns and one check, and drops, retypes or deletes nothing', () => {
    expect(stmts).toContain('alter table public.advances add column repay_per_month_ngwee bigint');
    expect(stmts).toContain('alter table public.advances add column cancelled_at timestamptz');
    expect(stmts.some((s) => s.startsWith('alter table public.advances add constraint advances_repay_check check (repay_per_month_ngwee is null or (repay_per_month_ngwee >= 1 and repay_per_month_ngwee <= amount_ngwee))'))).toBe(true);
    expect(text).not.toMatch(/\b(drop|truncate)\b|alter column|delete from|\bupdate public\./);
    expect(text).not.toContain('security definer');
  });
  it('grants the user insert of the repayment and update of the repayment and the cancellation, and nothing else', () => {
    expect(grantColumns(sql, 'advances', 'insert')).toEqual(['repay_per_month_ngwee']);
    expect(grantColumns(sql, 'advances', 'update')).toEqual(['repay_per_month_ngwee', 'cancelled_at']);
    expect(tableLevel(sql, 'advances')).toEqual([]);
    expect(parsePolicies(sql)).toEqual([]);
    for (const g of parseGrants(sql)) expect(g.roles).toEqual(['authenticated']);
  });
  it('replaces only the advances guard, as security invoker with an empty search_path', () => {
    expect(stmts.filter((s) => s.startsWith('create or replace function'))).toHaveLength(1);
    expect(text).toContain('create or replace function public.advances_guard() returns trigger');
    expect(text).toContain("set search_path = ''");
    expect(checkFunctions(sql)).toEqual([]);
  });
  it('keeps the earlier rules: a day of room for dates, and one confirmation', () => {
    expect(text).toContain('new.date_given > current_date + 1');
    expect(text).toContain("raise exception 'advance_date_in_future'");
    expect(text).toContain("raise exception 'advance_ack_in_future'");
    expect(text).toContain("raise exception 'advance_ack_set'");
  });
  it('refuses a change of terms or a cancel when something was deducted, and a cancel when confirmed', () => {
    expect(text).toContain("raise exception 'advance_has_deductions'");
    expect(text).toContain("raise exception 'advance_confirmed'");
    expect(text).toContain("raise exception 'advance_cancelled'");
    // "Deducted" is read from final pay runs only, for this advance only.
    expect(text).toContain("p.status = 'final'");
    expect(text).toContain("a ->> 'id' = old.id::text");
    expect(text).toContain("coalesce((a ->> 'deducted')::bigint, 0) > 0");
    expect(text).toContain('p.worker_id = old.worker_id');
  });
  it('sets the cancel time itself, so the browser cannot pick it', () => {
    expect(text).toContain('new.cancelled_at := now()');
  });
  it('does not touch the trigger or the other guards', () => {
    expect(text).not.toContain('create trigger');
    expect(text).not.toContain('pay_runs_guard');
    expect(text).not.toContain('payslip_shares_guard');
  });
});

describe('workers.lives_beyond_3km_no_transport and add_worker_v3 (SI 49 paragraph 6)', () => {
  const transportFile = file('_add_worker_lives_beyond_3km.sql')!;
  const sql = transportFile?.sql ?? '';
  const text = normalize(sql);
  const stmts = statements(sql).map(normalize);
  it('exists and sorts after every other migration', () => {
    expect(transportFile).toBeDefined();
    for (const m of all.filter((x) => x !== transportFile && !x.name.endsWith('_demo_households.sql'))) expect(transportFile.name > m.name, m.name).toBe(true);
  });
  it('adds one column: text, not null, default unsure, only yes, no or unsure; nothing is dropped, retyped or deleted', () => {
    expect(stmts.some((s) => s.startsWith("alter table public.workers add column lives_beyond_3km_no_transport text not null default 'unsure'"))).toBe(true);
    expect(text).toContain("check (lives_beyond_3km_no_transport in ('yes', 'no', 'unsure'))");
    expect(text).not.toMatch(/\b(drop|truncate)\b/);
    expect(text).not.toMatch(/alter column/);
    expect(text).not.toContain('security definer');
  });
  it('grants insert and update on that one column only, to authenticated, with no new policy', () => {
    expect(grantColumns(sql, 'workers', 'insert')).toEqual(['lives_beyond_3km_no_transport']);
    expect(grantColumns(sql, 'workers', 'update')).toEqual(['lives_beyond_3km_no_transport']);
    expect(tableLevel(sql, 'workers')).toEqual([]);
    expect(parsePolicies(sql)).toEqual([]);
    for (const g of parseGrants(sql)) expect(g.roles).toEqual(['authenticated']);
  });
  it('creates only add_worker_v3, invoker, with an empty search_path, open to authenticated only', () => {
    expect(parseFunctions(sql).map((fn) => fn.name)).toEqual(['public.add_worker_v3']);
    expect(checkFunctions(sql)).toEqual([]);
    expect(text).toContain("set search_path = ''");
    expect(stmts.some((s) => s.startsWith('revoke execute on function public.add_worker_v3(') && s.endsWith('from public, anon'))).toBe(true);
    expect(stmts.filter((s) => s.startsWith('grant execute on function public.add_worker_v3(') && s.endsWith('to authenticated'))).toHaveLength(1);
  });
  it('takes the answer last with a default of unsure, writes it, and leaves add_worker and add_worker_v2 as they were', () => {
    expect(text).toContain("p_lives_beyond_3km_no_transport text default 'unsure'");
    expect(text).toMatch(/insert into public\.workers \(employer_id, name, role, worker_type, start_date, napsa_registered, is_guard, lives_beyond_3km_no_transport\)/);
    expect(text).not.toMatch(/function public\.add_worker(_v2)?\(/);
    for (const name of ['_add_worker_function.sql', '_add_worker_is_guard.sql']) expect(all.find((m) => m.name.endsWith(name))!.sql).not.toContain('lives_beyond_3km');
  });
});

describe('sample households (demo-household): service role only', () => {
  const demoFile = file('_demo_households.sql')!;
  const sql = demoFile?.sql ?? '';
  const text = normalize(sql);
  const stmts = statements(sql).map(normalize);
  it('exists, sorts last, and passes the general and function checks', () => {
    expect(demoFile).toBeDefined();
    for (const m of all.filter((x) => x !== demoFile)) expect(demoFile.name > m.name, m.name).toBe(true);
    expect(checkSql(sql)).toEqual([]);
    expect(checkFunctions(sql)).toEqual([]);
  });
  it('adds two tables with row level security, and no grant and no policy for any user', () => {
    expect(parseTables(sql).map((t) => t.name).sort()).toEqual(['demo_accounts', 'demo_slots']);
    expect(stmts).toContain('alter table public.demo_slots enable row level security');
    expect(stmts).toContain('alter table public.demo_accounts enable row level security');
    expect(parseGrants(sql)).toEqual([]);
    expect(parsePolicies(sql)).toEqual([]);
  });
  it('stores only a hash of the network address, never the address', () => {
    expect(parseTables(sql).find((t) => t.name === 'demo_slots')!.columns).toEqual(['id', 'ip_hash', 'created_at']);
    expect(text).toContain("check (ip_hash ~ '^[0-9a-f]{64}$')");
  });
  it('ties each sample sign-in user to its row, removed with the user', () => {
    expect(text).toContain('user_id text primary key references auth."user"(id) on delete cascade');
  });
  it('makes both functions callable by the server-only role alone', () => {
    expect(parseFunctions(sql).map((f) => f.name).sort()).toEqual(['public.claim_demo_slot', 'public.create_demo_household', 'public.payslip_shares_demo_cap']);
    for (const fn of ['claim_demo_slot(text)', 'create_demo_household(text, date)']) {
      expect(stmts).toContain(`revoke execute on function public.${fn} from public, anon, authenticated`);
      expect(stmts).toContain(`grant execute on function public.${fn} to service_role`);
    }
  });
  it('rate limits at 3 an hour per address and 200 a day in all, under a lock', () => {
    expect(text).toContain('lock table public.demo_slots in share row exclusive mode');
    expect(text).toContain("s.ip_hash = p_ip_hash and s.created_at > now() - interval '1 hour'");
    expect(text).toContain("s.created_at > now() - interval '24 hours'");
    expect(text).toContain('if v_mine >= 3 or v_all >= 200 then');
  });
  it('makes a sample household that expires in 24 hours, with made-up names and every date relative to today', () => {
    const body = parseFunctions(sql).find((f) => f.name === 'public.create_demo_household')!.body.toLowerCase();
    expect(body).toContain("now() + interval '24 hours'");
    expect(body).toContain("'sample household (made-up data)', true, v_expires");
    expect(body).toContain("'mwila sample'");
    expect(body).toContain("'chanda sample'");
    // No fixed date: everything comes from p_today.
    expect(body).not.toMatch(/'\d{4}-\d{2}-\d{2}'/);
    expect(body).toMatch(/date_trunc\('month', p_today\)/);
  });
  it('has one advance the worker confirmed and one not yet confirmed', () => {
    const body = normalize(parseFunctions(sql).find((f) => f.name === 'public.create_demo_household')!.body);
    expect(body).toContain('insert into public.advances (worker_id, amount_ngwee, date_given, note, acknowledged_on, repay_per_month_ngwee)');
    expect(body).toContain('insert into public.advances (worker_id, amount_ngwee, date_given, note, repay_per_month_ngwee)');
    expect(body).toContain('insert into public.demo_accounts (user_id, expires_at) values (p_owner_id, v_expires)');
  });
  it('caps a payslip link of a sample household at the household\'s end', () => {
    expect(stmts).toContain('create trigger payslip_shares_demo_cap before insert on public.payslip_shares for each row execute function public.payslip_shares_demo_cap()');
    expect(text).toContain('if v_expires is not null and new.expires_at > v_expires then');
  });
});
