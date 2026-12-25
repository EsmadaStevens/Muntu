-- Advance terms and cancelling (Employment Code section 68(1)(c): an advance is recovered "on the terms agreed").
--
-- repay_per_month_ngwee: the agreed monthly repayment. Empty means the whole advance, as far as pay allows. It can be
--   changed only while nothing has been deducted for this advance.
-- cancelled_at: the employer cancelled the advance (it was entered by mistake or not given). Allowed only while the worker has not
--   confirmed it and nothing has been deducted. It is set by the database, only once, and never undone. A cancelled advance
--   is never taken from pay.
-- "Nothing has been deducted" is read from the final pay runs: none has a line for this advance with an amount deducted above zero.
-- Row level security is unchanged: the same visible-parent policies cover both columns.
alter table public.advances add column repay_per_month_ngwee bigint;
alter table public.advances add constraint advances_repay_check
  check (repay_per_month_ngwee is null or (repay_per_month_ngwee >= 1 and repay_per_month_ngwee <= amount_ngwee));
alter table public.advances add column cancelled_at timestamptz;

grant insert (repay_per_month_ngwee) on public.advances to authenticated;
grant update (repay_per_month_ngwee, cancelled_at) on public.advances to authenticated;

create or replace function public.advances_guard() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_deducted boolean;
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
    -- A cancelled advance never changes again.
    if old.cancelled_at is not null then
      if new.cancelled_at is distinct from old.cancelled_at
         or new.repay_per_month_ngwee is distinct from old.repay_per_month_ngwee
         or new.acknowledged_on is distinct from old.acknowledged_on then
        raise exception 'advance_cancelled' using errcode = 'P0001';
      end if;
      return new;
    end if;
    -- Changing the terms or cancelling is allowed only while nothing has been deducted for this advance.
    if new.cancelled_at is not null or new.repay_per_month_ngwee is distinct from old.repay_per_month_ngwee then
      select exists (
        select 1
        from public.pay_runs p, jsonb_array_elements(coalesce(p.result -> 'advances', '[]'::jsonb)) a
        where p.worker_id = old.worker_id
          and p.status = 'final'
          and a ->> 'id' = old.id::text
          and coalesce((a ->> 'deducted')::bigint, 0) > 0
      ) into v_deducted;
      if v_deducted then
        raise exception 'advance_has_deductions' using errcode = 'P0001';
      end if;
    end if;
    if new.cancelled_at is not null then
      if old.acknowledged_on is not null or new.acknowledged_on is not null then
        raise exception 'advance_confirmed' using errcode = 'P0001';
      end if;
      new.cancelled_at := now();
    end if;
  end if;
  return new;
end;
$$;