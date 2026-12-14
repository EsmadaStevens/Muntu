-- add_worker: add a worker and the worker's first pay change in one step.
--
-- A worker must never exist without a first pay change, and two separate inserts from the browser could leave a
-- half-saved worker if the second one failed. This function does both inserts in one transaction.
--
-- It is "security invoker": every insert still goes through row level security, the column grants and the table
-- checks, as the signed-in user. It takes no employer id. It finds the caller's own household through the signed-in
-- user, so a caller can never name someone else's household, and an expired demo household is not found at all.
--
-- A later "add a pay change" feature must enforce the same rule itself: pay may not start before the start month.

create function public.add_worker(
  p_name                  text,
  p_role                  text,
  p_worker_type           text,
  p_start_date            date,
  p_napsa_registered      boolean,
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

  insert into public.workers (employer_id, name, role, worker_type, start_date, napsa_registered)
  values (v_employer, p_name, p_role, p_worker_type, p_start_date, p_napsa_registered)
  returning id into v_worker;

  insert into public.pay_changes
    (worker_id, effective_month, basic_ngwee, transport_ngwee, housing_ngwee, meals_ngwee, other_allowance_ngwee)
  values
    (v_worker, p_effective_month, p_basic_ngwee, p_transport_ngwee, p_housing_ngwee, p_meals_ngwee, p_other_allowance_ngwee);

  return v_worker;
end;
$$;

revoke execute on function public.add_worker(text, text, text, date, boolean, date, bigint, bigint, bigint, bigint, bigint) from public, anon;
grant execute on function public.add_worker(text, text, text, date, boolean, date, bigint, bigint, bigint, bigint, bigint) to authenticated;
