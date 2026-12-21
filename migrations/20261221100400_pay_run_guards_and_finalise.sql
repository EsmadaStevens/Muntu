-- Guards and the freezing function for pay runs, advances and payslip links.
-- Every function here is security invoker with an empty search_path and schema-qualified names.

-- 1. A final pay run never changes. An update of a final row is refused for every role. A direct delete of
--    a final row is refused. A delete that comes from a cascade (a worker, household or sign-in user being
--    deleted) runs inside the foreign-key trigger, one level deeper, so pg_trigger_depth() is 2 or more.
create function public.pay_runs_guard() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'final' then
      raise exception 'pay_run_final' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if old.status = 'final' and pg_trigger_depth() <= 1 then
    raise exception 'pay_run_final' using errcode = 'P0001';
  end if;
  return old;
end;
$$;

create trigger pay_runs_guard_trg before update or delete on public.pay_runs
  for each row execute function public.pay_runs_guard();

-- 2. Advances: a date may be at most a day ahead of the database's date (Lusaka is two hours ahead of UTC),
--    and the acknowledgement can be set once.
create function public.advances_guard() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.date_given > current_date + 1 then
    raise exception 'advance_date_in_future' using errcode = 'P0001';
  end if;
  if new.acknowledged_on is not null and new.acknowledged_on > current_date + 1 then
    raise exception 'advance_ack_in_future' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if old.acknowledged_on is not null and new.acknowledged_on is distinct from old.acknowledged_on then
      raise exception 'advance_ack_set' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger advances_guard_trg before insert or update on public.advances
  for each row execute function public.advances_guard();

-- 3. Payslip links: at most 5 active links for a pay run, and a link can be revoked once and nothing else changes.
create function public.payslip_shares_guard() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_active bigint;
begin
  if tg_op = 'INSERT' then
    select count(*) into v_active from public.payslip_shares s
      where s.pay_run_id = new.pay_run_id and s.revoked_at is null and s.expires_at > now();
    if v_active >= 5 then
      raise exception 'share_limit' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if old.revoked_at is not null then
    raise exception 'share_revoked' using errcode = 'P0001';
  end if;
  if new.pay_run_id is distinct from old.pay_run_id or new.token_hash is distinct from old.token_hash
     or new.expires_at is distinct from old.expires_at or new.created_at is distinct from old.created_at then
    raise exception 'share_immutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger payslip_shares_guard_trg before insert or update on public.payslip_shares
  for each row execute function public.payslip_shares_guard();

-- 4. Freezing a pay run. One statement creates the final row, or turns the draft into the final row, so a
--    failure leaves the draft as it was. A second call for the same worker and month finds a final row and
--    raises already_final. Only the server-only role may call it: a signed-in user cannot.
create function public.finalise_pay_run(
  p_worker_id uuid,
  p_month date,
  p_basic_ngwee bigint,
  p_other_pay jsonb,
  p_holidays_worked jsonb,
  p_other_deductions jsonb,
  p_payment_reference text,
  p_advances_taken_in jsonb,
  p_result jsonb,
  p_rules_used jsonb,
  p_rule_ids_used text[],
  p_employer_name text,
  p_worker_name text,
  p_worker_role text
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.pay_runs (
    worker_id, month, status, basic_ngwee, other_pay, holidays_worked, other_deductions, payment_reference,
    advances_taken_in, result, rules_used, rule_ids_used, employer_name, worker_name, worker_role, finalised_at
  ) values (
    p_worker_id, p_month, 'final', p_basic_ngwee, p_other_pay, p_holidays_worked, p_other_deductions, p_payment_reference,
    p_advances_taken_in, p_result, p_rules_used, p_rule_ids_used, p_employer_name, p_worker_name, p_worker_role, now()
  )
  on conflict (worker_id, month) do update set
    status = 'final',
    basic_ngwee = excluded.basic_ngwee,
    other_pay = excluded.other_pay,
    holidays_worked = excluded.holidays_worked,
    other_deductions = excluded.other_deductions,
    payment_reference = excluded.payment_reference,
    advances_taken_in = excluded.advances_taken_in,
    result = excluded.result,
    rules_used = excluded.rules_used,
    rule_ids_used = excluded.rule_ids_used,
    employer_name = excluded.employer_name,
    worker_name = excluded.worker_name,
    worker_role = excluded.worker_role,
    finalised_at = excluded.finalised_at
  where public.pay_runs.status = 'draft'
  returning id into v_id;

  if v_id is null then
    raise exception 'already_final' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

revoke execute on function public.finalise_pay_run(uuid, date, bigint, jsonb, jsonb, jsonb, text, jsonb, jsonb, jsonb, text[], text, text, text)
  from public, anon, authenticated;
grant execute on function public.finalise_pay_run(uuid, date, bigint, jsonb, jsonb, jsonb, text, jsonb, jsonb, jsonb, text[], text, text, text)
  to service_role;
