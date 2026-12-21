-- pay_runs: one worker's pay for one month, a draft or a final record.
-- One row per worker and month (unique), so there can be one final pay run per worker per month.
-- A draft holds the employer's inputs. A final row also holds the engine's full result, copies of the
-- rules used, and the names as they were, all frozen. A signed-in user has NO grant on any frozen
-- column, on status, or on advances_taken_in: only the server action that reruns the engine writes
-- them, through finalise_pay_run (see the guards and finalise migration). The trigger there makes a
-- final row permanent.

create table public.pay_runs (
  id                uuid primary key default gen_random_uuid(),
  worker_id         uuid not null references public.workers(id) on delete cascade,
  month             date not null check (extract(day from month) = 1),
  status            text not null default 'draft' check (status in ('draft', 'final')),
  basic_ngwee       bigint not null check (basic_ngwee between 0 and 9007199254740991),
  other_pay         jsonb not null default '[]' check (jsonb_typeof(other_pay) = 'array' and jsonb_array_length(other_pay) <= 40),
  holidays_worked   jsonb not null default '[]' check (jsonb_typeof(holidays_worked) = 'array' and jsonb_array_length(holidays_worked) <= 40),
  other_deductions  jsonb not null default '[]' check (jsonb_typeof(other_deductions) = 'array' and jsonb_array_length(other_deductions) <= 40),
  advances_taken_in jsonb not null default '[]' check (jsonb_typeof(advances_taken_in) = 'array' and jsonb_array_length(advances_taken_in) <= 40),
  payment_reference text check (payment_reference is null or char_length(btrim(payment_reference)) between 1 and 40),
  result            jsonb,
  rules_used        jsonb,
  rule_ids_used     text[],
  employer_name     text check (employer_name is null or char_length(btrim(employer_name)) between 1 and 60),
  worker_name       text,
  worker_role       text,
  finalised_at      timestamptz,
  created_at        timestamptz not null default now(),
  constraint pay_runs_worker_month_key unique (worker_id, month),
  constraint pay_runs_frozen_check check (
    (status = 'draft' and result is null and rules_used is null and rule_ids_used is null
      and employer_name is null and worker_name is null and worker_role is null and finalised_at is null)
    or
    (status = 'final' and result is not null and rules_used is not null and rule_ids_used is not null
      and worker_name is not null and worker_role is not null and finalised_at is not null)
  )
);

alter table public.pay_runs enable row level security;

-- Visible parent: a pay run is visible only if its worker is. A user can change or delete a DRAFT only.
create policy pay_runs_select on public.pay_runs for select to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_runs_insert on public.pay_runs for insert to authenticated
  with check (status = 'draft' and exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_runs_update on public.pay_runs for update to authenticated
  using (status = 'draft' and exists (select 1 from public.workers w where w.id = worker_id))
  with check (status = 'draft' and exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_runs_delete on public.pay_runs for delete to authenticated
  using (status = 'draft' and exists (select 1 from public.workers w where w.id = worker_id));

grant select, delete on public.pay_runs to authenticated;
grant insert (worker_id, month, basic_ngwee, other_pay, holidays_worked, other_deductions, payment_reference)
  on public.pay_runs to authenticated;
grant update (basic_ngwee, other_pay, holidays_worked, other_deductions, payment_reference)
  on public.pay_runs to authenticated;
