-- advances: money the employer gave a worker before pay day.
-- Three separate facts are kept apart: the money advanced (this row), the worker's acknowledgement
-- (acknowledged_on, the employer's own record) and the deduction (it lives in a final pay run's result).
-- A row is visible only if its worker is visible (the "visible parent" pattern). Money is whole ngwee.
-- The amount, date and note cannot be changed after the row is made. There is no delete.

create table public.advances (
  id              uuid primary key default gen_random_uuid(),
  worker_id       uuid not null references public.workers(id) on delete cascade,
  amount_ngwee    bigint not null check (amount_ngwee between 1 and 9007199254740991),
  date_given      date not null check (date_given >= date '1990-01-01'),
  note            text not null default '' check (char_length(note) <= 200),
  acknowledged_on date,
  created_at      timestamptz not null default now(),
  constraint advances_ack_after_given check (acknowledged_on is null or acknowledged_on >= date_given)
);

create index advances_worker_idx on public.advances (worker_id);

alter table public.advances enable row level security;

create policy advances_select on public.advances for select to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id));
create policy advances_insert on public.advances for insert to authenticated
  with check (exists (select 1 from public.workers w where w.id = worker_id));
create policy advances_update on public.advances for update to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id))
  with check (exists (select 1 from public.workers w where w.id = worker_id));

grant select on public.advances to authenticated;
grant insert (worker_id, amount_ngwee, date_given, note) on public.advances to authenticated;
grant update (acknowledged_on) on public.advances to authenticated;
