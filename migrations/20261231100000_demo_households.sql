-- Sample ("demo") households (demo-household spec). Everything here is for the server-only role (service_role):
-- a signed-in user and anon get no grant, no policy and no execute on any of it.
--
-- demo_slots:    one row per sample household made, with a salted hash of the caller's network address (never the
--                address). Used for the rate limit (3 an hour per address, 200 a day in all). The server removes rows
--                older than 7 days.
-- demo_accounts: the sign-in users that were made for a sample household, with the time they expire. The daily cleanup
--                deletes only users listed here, so a real user can never be removed by it. Deleting the user removes the
--                household and everything under it (owner_id cascades), and this row.
-- A payslip link made in a sample household never outlives the household (trigger below).
create table public.demo_slots (
  id         uuid primary key default gen_random_uuid(),
  ip_hash    text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index demo_slots_created_idx on public.demo_slots (created_at);
create index demo_slots_hash_idx on public.demo_slots (ip_hash, created_at);
alter table public.demo_slots enable row level security;

create table public.demo_accounts (
  user_id    text primary key references auth."user"(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index demo_accounts_expires_idx on public.demo_accounts (expires_at);
alter table public.demo_accounts enable row level security;

-- claim_demo_slot: counts and records in one statement, under a lock, so two taps at once cannot both pass.
create function public.claim_demo_slot(p_ip_hash text) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_mine integer;
  v_all  integer;
begin
  lock table public.demo_slots in share row exclusive mode;
  select count(*) into v_mine from public.demo_slots s where s.ip_hash = p_ip_hash and s.created_at > now() - interval '1 hour';
  select count(*) into v_all from public.demo_slots s where s.created_at > now() - interval '24 hours';
  if v_mine >= 3 or v_all >= 200 then
    return false;
  end if;
  insert into public.demo_slots (ip_hash) values (p_ip_hash);
  return true;
end;
$$;
revoke execute on function public.claim_demo_slot(text) from public, anon, authenticated;
grant execute on function public.claim_demo_slot(text) to service_role;

-- create_demo_household: the only way to make a household with is_demo and expires_at. Every date is relative to
-- p_today (Lusaka). The worker names say they are samples. Returns what the server needs to build the past pay runs.
create function public.create_demo_household(p_owner_id text, p_today date) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_month    date := date_trunc('month', p_today)::date;
  v_expires  timestamptz := now() + interval '24 hours';
  v_employer uuid;
  v_cook     uuid;
  v_gardener uuid;
  v_cook_start     date := (date_trunc('month', p_today) - interval '8 months')::date + 4;
  v_gardener_start date := (date_trunc('month', p_today) - interval '14 months')::date + 9;
  v_adv_confirmed  uuid;
  v_adv_open       uuid;
  v_adv_date       date := (date_trunc('month', p_today) - interval '1 month')::date + 1;
begin
  insert into public.employers (owner_id, employer_type, display_name, is_demo, expires_at)
  values (p_owner_id, 'household', 'Sample household (made-up data)', true, v_expires)
  returning id into v_employer;

  insert into public.workers (employer_id, name, role, worker_type, start_date, napsa_registered, is_guard, lives_beyond_3km_no_transport)
  values (v_employer, 'Mwila Sample', 'Cook', 'regular', v_cook_start, true, false, 'yes')
  returning id into v_cook;
  insert into public.pay_changes (worker_id, effective_month, basic_ngwee, transport_ngwee)
  values (v_cook, date_trunc('month', v_cook_start)::date, 150000, 20000);

  insert into public.workers (employer_id, name, role, worker_type, start_date, napsa_registered, is_guard, lives_beyond_3km_no_transport)
  values (v_employer, 'Chanda Sample', 'Gardener', 'regular', v_gardener_start, false, false, 'unsure')
  returning id into v_gardener;
  insert into public.pay_changes (worker_id, effective_month, basic_ngwee)
  values (v_gardener, date_trunc('month', v_gardener_start)::date, 110000);

  -- One advance the worker has confirmed (repaid from last month's pay run), and one not yet confirmed (the WhatsApp step).
  insert into public.advances (worker_id, amount_ngwee, date_given, note, acknowledged_on, repay_per_month_ngwee)
  values (v_cook, 30000, v_adv_date, 'School fees (sample)', v_adv_date, 10000)
  returning id into v_adv_confirmed;
  insert into public.advances (worker_id, amount_ngwee, date_given, note, repay_per_month_ngwee)
  values (v_gardener, 20000, p_today, 'Bus fare (sample)', 10000)
  returning id into v_adv_open;

  insert into public.demo_accounts (user_id, expires_at) values (p_owner_id, v_expires);

  return jsonb_build_object(
    'employerId', v_employer,
    'expiresAt', v_expires,
    'months', jsonb_build_array((v_month - interval '2 months')::date, (v_month - interval '1 month')::date),
    'workers', jsonb_build_array(
      jsonb_build_object('id', v_cook, 'name', 'Mwila Sample', 'role', 'Cook', 'startDate', v_cook_start, 'basicNgwee', 150000, 'transportNgwee', 20000),
      jsonb_build_object('id', v_gardener, 'name', 'Chanda Sample', 'role', 'Gardener', 'startDate', v_gardener_start, 'basicNgwee', 110000, 'transportNgwee', 0)
    ),
    'advances', jsonb_build_array(
      jsonb_build_object('id', v_adv_confirmed, 'workerId', v_cook, 'amountNgwee', 30000, 'dateGiven', v_adv_date, 'repayPerMonthNgwee', 10000),
      jsonb_build_object('id', v_adv_open, 'workerId', v_gardener, 'amountNgwee', 20000, 'dateGiven', p_today, 'repayPerMonthNgwee', 10000)
    )
  );
end;
$$;
revoke execute on function public.create_demo_household(text, date) from public, anon, authenticated;
grant execute on function public.create_demo_household(text, date) to service_role;

-- A payslip link in a sample household expires no later than the household.
create function public.payslip_shares_demo_cap() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_expires timestamptz;
begin
  select e.expires_at into v_expires
  from public.pay_runs p
  join public.workers w on w.id = p.worker_id
  join public.employers e on e.id = w.employer_id
  where p.id = new.pay_run_id and e.is_demo;
  if v_expires is not null and new.expires_at > v_expires then
    new.expires_at := v_expires;
  end if;
  return new;
end;
$$;
create trigger payslip_shares_demo_cap before insert on public.payslip_shares
  for each row execute function public.payslip_shares_demo_cap();
