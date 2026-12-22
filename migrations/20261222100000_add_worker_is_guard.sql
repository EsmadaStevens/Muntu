-- workers.is_guard: "Guard or watchperson", an optional tick box (off by default).
-- Employment Code section 75(4)(b) divides a guard's monthly basic pay by 240 hours for holiday pay, not 208.
-- The payroll engine cannot hold 240 yet, so for a worker marked as a guard the app does not work out holiday
-- pay and says "rate not verified". Row level security is unchanged: the new column is covered by the same
-- visible-parent policies, and the user gets insert and update on this one column only.

alter table public.workers add column is_guard boolean not null default false;

grant insert (is_guard) on public.workers to authenticated;
grant update (is_guard) on public.workers to authenticated;

-- add_worker_v2: the same as add_worker, plus the flag. It is a new function (not a second add_worker), so a call can
-- never be ambiguous. add_worker stays as it was and always makes a worker with the flag off.
create function public.add_worker_v2(
  p_name                  text,
  p_role                  text,
  p_worker_type           text,
  p_start_date            date,
  p_napsa_registered      boolean,
  p_is_guard              boolean,
  p_effective_month       date,
  p_basic_ngwee           bigint,
  p_transport_ngwee       bigint default 0,
  p_housing_ngwee         bigint default 0,
  p_meals_ngwee           bigint default 0,
  p_other_allowance_ngwee bigint default 0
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

  insert into public.workers (employer_id, name, role, worker_type, start_date, napsa_registered, is_guard)
  values (v_employer, p_name, p_role, p_worker_type, p_start_date, p_napsa_registered, p_is_guard)
  returning id into v_worker;

  insert into public.pay_changes
    (worker_id, effective_month, basic_ngwee, transport_ngwee, housing_ngwee, meals_ngwee, other_allowance_ngwee)
  values
    (v_worker, p_effective_month, p_basic_ngwee, p_transport_ngwee, p_housing_ngwee, p_meals_ngwee, p_other_allowance_ngwee);

  return v_worker;
end;
$$;

revoke execute on function public.add_worker_v2(text, text, text, date, boolean, boolean, date, bigint, bigint, bigint, bigint, bigint) from public, anon;
grant execute on function public.add_worker_v2(text, text, text, date, boolean, boolean, date, bigint, bigint, bigint, bigint, bigint) to authenticated;
