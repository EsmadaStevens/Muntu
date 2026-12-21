-- payslip_shares: a link to one payslip. Only the SHA-256 hash of the random token is stored (never the token).
-- A link expires 30 days after it is made (set here, not by the user) and can be revoked.
-- A row is visible only if its pay run is visible. A link can only be made for a FINAL pay run.
-- There is no delete grant: a link is turned off by setting revoked_at, once.

create table public.payslip_shares (
  id          uuid primary key default gen_random_uuid(),
  pay_run_id  uuid not null references public.pay_runs(id) on delete cascade,
  token_hash  text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz not null default (now() + interval '30 days'),
  revoked_at  timestamptz,
  created_at  timestamptz not null default now(),
  constraint payslip_shares_token_hash_key unique (token_hash)
);

create index payslip_shares_pay_run_idx on public.payslip_shares (pay_run_id);

alter table public.payslip_shares enable row level security;

create policy payslip_shares_select on public.payslip_shares for select to authenticated
  using (exists (select 1 from public.pay_runs p where p.id = pay_run_id));
create policy payslip_shares_insert on public.payslip_shares for insert to authenticated
  with check (exists (select 1 from public.pay_runs p where p.id = pay_run_id and p.status = 'final'));
create policy payslip_shares_update on public.payslip_shares for update to authenticated
  using (exists (select 1 from public.pay_runs p where p.id = pay_run_id))
  with check (exists (select 1 from public.pay_runs p where p.id = pay_run_id));

grant select on public.payslip_shares to authenticated;
grant insert (pay_run_id, token_hash) on public.payslip_shares to authenticated;
grant update (revoked_at) on public.payslip_shares to authenticated;
