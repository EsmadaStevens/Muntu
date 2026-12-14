-- Household records: employers, workers and pay changes.
--
-- Every table has row level security, one policy for each operation, and grants only to signed-in users.
-- The only people who can see a household's rows are the household's own owner. A worker is visible only if its
-- employer is, and a pay change only if its worker is, so the owner test and the demo deadline live in one place
-- (the employers policies) and the other tables inherit them.
--
-- This migration only creates things. No personal details beyond a worker's name and role are stored: no phone
-- number, NRC number, identity document, bank detail or address.

-- employers: one household per signed-in user
create table public.employers (
  id            uuid primary key default gen_random_uuid(),
  owner_id      text not null default auth.uid() references auth."user"(id) on delete cascade,
  employer_type text not null default 'household' check (employer_type in ('household', 'business')),
  is_demo       boolean not null default false,
  expires_at    timestamptz,
  created_at    timestamptz not null default now(),
  constraint employers_owner_key unique (owner_id),
  constraint employers_demo_has_deadline check (not is_demo or expires_at is not null)
);

alter table public.employers enable row level security;

create policy employers_select on public.employers for select to authenticated
  using ((select auth.uid()) = owner_id and (expires_at is null or expires_at > now()));
create policy employers_insert on public.employers for insert to authenticated
  with check ((select auth.uid()) = owner_id and not is_demo and expires_at is null);
create policy employers_update on public.employers for update to authenticated
  using ((select auth.uid()) = owner_id and (expires_at is null or expires_at > now()))
  with check ((select auth.uid()) = owner_id and (expires_at is null or expires_at > now()));
create policy employers_delete on public.employers for delete to authenticated
  using ((select auth.uid()) = owner_id and (expires_at is null or expires_at > now()));

-- A user cannot choose owner_id, is_demo or expires_at: there is no grant on those columns.
grant select, delete on public.employers to authenticated;
grant insert (employer_type) on public.employers to authenticated;
grant update (employer_type) on public.employers to authenticated;

-- workers
create table public.workers (
  id               uuid primary key default gen_random_uuid(),
  employer_id      uuid not null references public.employers(id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 100),
  role             text not null check (char_length(btrim(role)) between 1 and 60),
  worker_type      text not null check (worker_type in ('regular', 'shortTerm')),
  start_date       date not null check (start_date >= date '1990-01-01'),
  napsa_registered boolean,
  created_at       timestamptz not null default now()
);

create index workers_employer_idx on public.workers (employer_id);

alter table public.workers enable row level security;

create policy workers_select on public.workers for select to authenticated
  using (exists (select 1 from public.employers e where e.id = employer_id));
create policy workers_insert on public.workers for insert to authenticated
  with check (exists (select 1 from public.employers e where e.id = employer_id));
create policy workers_update on public.workers for update to authenticated
  using (exists (select 1 from public.employers e where e.id = employer_id))
  with check (exists (select 1 from public.employers e where e.id = employer_id));
create policy workers_delete on public.workers for delete to authenticated
  using (exists (select 1 from public.employers e where e.id = employer_id));

-- employer_id can be set when a worker is added, never changed afterwards.
grant select, delete on public.workers to authenticated;
grant insert (employer_id, name, role, worker_type, start_date, napsa_registered) on public.workers to authenticated;
grant update (name, role, worker_type, start_date, napsa_registered) on public.workers to authenticated;

-- pay_changes: what a worker is paid from a given month, in whole ngwee
create table public.pay_changes (
  id                    uuid primary key default gen_random_uuid(),
  worker_id             uuid not null references public.workers(id) on delete cascade,
  effective_month       date not null check (extract(day from effective_month) = 1),
  basic_ngwee           bigint not null check (basic_ngwee between 0 and 9007199254740991),
  transport_ngwee       bigint not null default 0 check (transport_ngwee between 0 and 9007199254740991),
  housing_ngwee         bigint not null default 0 check (housing_ngwee between 0 and 9007199254740991),
  meals_ngwee           bigint not null default 0 check (meals_ngwee between 0 and 9007199254740991),
  other_allowance_ngwee bigint not null default 0 check (other_allowance_ngwee between 0 and 9007199254740991),
  created_at            timestamptz not null default now(),
  constraint pay_changes_worker_month_key unique (worker_id, effective_month)
);

alter table public.pay_changes enable row level security;

create policy pay_changes_select on public.pay_changes for select to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_changes_insert on public.pay_changes for insert to authenticated
  with check (exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_changes_update on public.pay_changes for update to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id))
  with check (exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_changes_delete on public.pay_changes for delete to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id));

-- worker_id can be set when a pay change is added, never changed afterwards.
grant select, delete on public.pay_changes to authenticated;
grant insert (worker_id, effective_month, basic_ngwee, transport_ngwee, housing_ngwee, meals_ngwee, other_allowance_ngwee)
  on public.pay_changes to authenticated;
grant update (effective_month, basic_ngwee, transport_ngwee, housing_ngwee, meals_ngwee, other_allowance_ngwee)
  on public.pay_changes to authenticated;
