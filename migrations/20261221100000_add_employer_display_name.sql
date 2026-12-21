-- employers.display_name: the household's name as the employer typed it (for example "Zimba household").
-- Optional. It is shown on a payslip only through the copy frozen on the pay run (pay-runs R14).
-- This migration only adds a column and two column grants. The grants on owner_id, is_demo and
-- expires_at stay absent, so a user still cannot choose them.

alter table public.employers
  add column display_name text
  constraint employers_display_name_check check (display_name is null or char_length(btrim(display_name)) between 1 and 60);

grant insert (display_name) on public.employers to authenticated;
grant update (display_name) on public.employers to authenticated;
