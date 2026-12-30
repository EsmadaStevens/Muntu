-- Added 2026-12-30 on the owner's approval.
-- workers.lives_beyond_3km_no_transport: SI 49 of 2023, paragraph 6. A domestic worker who lives beyond a three kilometre radius
-- of the place of work is paid K200.00 a month for transport unless the employer provides transport. So the K200 is due only when
-- the worker lives more than 3 km away and the employer does not provide transport. The answer is yes, no or not sure.
-- Existing workers get 'unsure' (the app then shows a caution, and does not call the pay short).
-- Row level security is unchanged: the new column is covered by the same visible-parent policies, and the user gets insert and
-- update on this one column only.
alter table public.workers
  add column lives_beyond_3km_no_transport text not null default 'unsure'
  constraint workers_lives_beyond_3km_no_transport_check check (lives_beyond_3km_no_transport in ('yes', 'no', 'unsure'));
grant insert (lives_beyond_3km_no_transport) on public.workers to authenticated;
grant update (lives_beyond_3km_no_transport) on public.workers to authenticated;

-- add_worker_v3: the same as add_worker_v2, plus the answer (last, default 'unsure'). A new function, so a call is never ambiguous.
-- add_worker_v2 stays as it was and always makes a worker whose answer is 'unsure'.
create function public.add_worker_v3(
  p_name                          text,
  p_role                          text,
  p_worker_type                   text,
  p_start_date                    date,
  p_napsa_registered              boolean,
  p_is_guard                      boolean,
  p_effective_month               date,
  p_basic_ngwee                   bigint,
  p_transport_ngwee               bigint default 0,
  p_housing_ngwee                 bigint default 0,
  p_meals_ngwee                   bigint default 0,
  p_other_allowance_ngwee         bigint default 0,
  p_lives_beyond_3km_no_transport text default 'unsure'
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_employer uuid;
  v_worker   uuid;
begin
  select e.id into v_employer from public.employers e where e.owner_id = (select auth.uid());
  if v_employer is null then
    raise exception 'no_household' using errcode = 'P0001';
  end if;
  if p_effective_month < date_trunc('month', p_start_date)::date then
    raise exception 'pay_before_start' using errcode = 'P0001';
  end if;
  insert into public.workers (employer_id, name, role, worker_type, start_date, napsa_registered, is_guard, lives_beyond_3km_no_transport)
  values (v_employer, p_name, p_role, p_worker_type, p_start_date, p_napsa_registered, p_is_guard, p_lives_beyond_3km_no_transport)
  returning id into v_worker;
  insert into public.pay_changes
    (worker_id, effective_month, basic_ngwee, transport_ngwee, housing_ngwee, meals_ngwee, other_allowance_ngwee)
  values
    (v_worker, p_effective_month, p_basic_ngwee, p_transport_ngwee, p_housing_ngwee, p_meals_ngwee, p_other_allowance_ngwee);
  return v_worker;
end;
$$;
revoke execute on function public.add_worker_v3(text, text, text, date, boolean, boolean, date, bigint, bigint, bigint, bigint, bigint, text) from public, anon;
grant execute on function public.add_worker_v3(text, text, text, date, boolean, boolean, date, bigint, bigint, bigint, bigint, bigint, text) to authenticated;

