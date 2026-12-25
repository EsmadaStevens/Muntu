# Design: pay-runs

Status: **draft, waiting for your approval.** The tasks come next.

This design implements the approved requirements (`requirements.md`, decisions D1 to D16). Requirement numbers appear in brackets, for example [R3.1].

Two requirement details change because of how D2 has to work, and I list them here so you can see them before approving:
- **No user grant on the frozen columns, and none on `advances_taken_in`** [R2.5.2]. The requirement already said a browser must not write a result. The finishing detail is that the *server*, not the user, also writes `advances_taken_in`, because the server reads the outstanding advances itself. So the user's insert and update grants on `pay_runs` cover only the draft inputs.
- **The public route is a route handler, not a page** [R9.4], because it must control the status code and headers exactly. See DD3.

## 1. Overview

```mermaid
flowchart LR
  U[Employer's browser] -->|"user's token, RLS"| D[(Data API + Postgres)]
  U -->|"preview: shared function + engine"| U
  U -->|"finalise: inputs, token, digest"| A[Server action finalisePayRun]
  A -->|"user's token: read worker, advances, final runs"| D
  A -->|"shared function + engine on the server"| A
  A -->|"service_role: finalise_pay_run()"| D
  W[Worker's phone] -->|"GET /payslip/token"| R[Route handler]
  R -->|"service_role: look up by SHA-256 hash"| D
```

- **Employer screens** read and write drafts, advances and share rows with the **user's own token**. Row level security decides who sees what.
- **The preview** runs the shared function `buildPayRun` in the browser. It is display only.
- **Finalising** goes through one server action. It proves the worker is the user's by reading it with the user's token, then runs `buildPayRun` again on the server, and writes the final row with server-only access, because the user has no grant on the frozen columns.
- **The public payslip route** hashes the token and reads one payslip with server-only access.

## 2. Layout of the repo (new and changed files)

```
migrations/
  20261221100000_add_employer_display_name.sql
  20261221100100_create_advances.sql
  20261221100200_create_pay_runs.sql
  20261221100300_create_payslip_shares.sql
  20261221100400_pay_run_guards_and_finalise.sql   triggers + finalise_pay_run()
src/
  lib/
    payRun.ts            shared pure function buildPayRun(), digest, stored shapes (browser + server)
    payRunInput.ts       form values -> validated inputs (reuses kwacha.ts, dates.ts)
    advances.ts          outstanding advances; advance form validation
    shareToken.ts        newToken(), hashToken(), isWellFormedToken(), share status
    whatsapp.ts          waLink(text), advanceMessage(), shareMessage()
    payslipData.ts       stored pay-run row -> PayslipData (the one shape both pages render)
    payslipCss.ts        the payslip's CSS as a string, for the standalone public page
    api.ts               + advances, payRuns, shares, household.updateName, auth.token
    copy.ts              + every new sentence
  server/                server-only code (never imported by a client component)
    finalise.ts          finalisePayRunCore(request, deps): the testable heart of the action
    payslipLookup.ts     lookupPayslip(token, deps): valid / unavailable / unreachable
    clients.ts           userClient(token), adminClient() (the only places that build them)
  app/
    pay-runs/actions.ts            'use server': thin wrapper over finalisePayRunCore
    payslip/[token]/route.ts       GET: the public payslip (tsx rendering through renderToStaticMarkup)
    pay-runs/new/page.tsx          pick worker and month, form, preview, finalise
    pay-runs/[id]/page.tsx         the signed-in payslip, print, share panel
    workers/[id]/advances/page.tsx the worker's advances
    workers/[id]/advances/new/page.tsx
  components/
    AdvanceForm.tsx, AdvanceList.tsx, WhatsAppButton.tsx
    PayRunForm.tsx, PayRunPreview.tsx, FinaliseDialog.tsx
    Payslip.tsx          presentational, hook-free, no context (used by both pages)
    SharePanel.tsx
    HouseholdName.tsx    edit on the dashboard; the set-up step gets one more field
  test/                  fakes for the new API parts, a fake data source for the server code
scripts/
  rls-lib.mjs, rls-check.mjs   extended
```

The public page is served as plain HTML from the route handler, so it needs no app shell, no client JavaScript bundle and no session.

## 3. Database

Five migration files, created by hand with 14-digit UTC timestamps after the two applied files. They only create objects or add a column [R4.3]. Money is whole ngwee. Every object is in `public`. Each table's file holds its table, indexes, grants, `enable row level security` and policies [R4.2].

### 3.1 `add_employer_display_name`

```sql
alter table public.employers
  add column display_name text
  constraint employers_display_name_check check (display_name is null or char_length(btrim(display_name)) between 1 and 60);

grant insert (display_name) on public.employers to authenticated;
grant update (display_name) on public.employers to authenticated;
```

The existing grants (`insert (employer_type)`, `update (employer_type)`) stay. `owner_id`, `is_demo` and `expires_at` stay ungranted [R1.5]. The household-records static test and `rls-lib.mjs` get `display_name` in the `employers` allowlist in the same commit.

### 3.2 `create_advances`

```sql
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
grant update (acknowledged_on) on public.advances to authenticated;   -- no delete (D11)
```

"Not after the day it is saved" cannot be a plain check (`now()` is not immutable). The guard trigger in 3.5 enforces it. The acknowledgement can be set **once**: the same trigger refuses a change when `acknowledged_on` was already set.

### 3.3 `create_pay_runs`

```sql
create table public.pay_runs (
  id                 uuid primary key default gen_random_uuid(),
  worker_id          uuid not null references public.workers(id) on delete cascade,
  month              date not null check (extract(day from month) = 1),
  status             text not null default 'draft' check (status in ('draft', 'final')),
  basic_ngwee        bigint not null check (basic_ngwee between 0 and 9007199254740991),
  other_pay          jsonb not null default '[]' check (jsonb_typeof(other_pay) = 'array' and jsonb_array_length(other_pay) <= 40),
  holidays_worked    jsonb not null default '[]' check (jsonb_typeof(holidays_worked) = 'array' and jsonb_array_length(holidays_worked) <= 40),
  other_deductions   jsonb not null default '[]' check (jsonb_typeof(other_deductions) = 'array' and jsonb_array_length(other_deductions) <= 40),
  advances_taken_in  jsonb not null default '[]' check (jsonb_typeof(advances_taken_in) = 'array' and jsonb_array_length(advances_taken_in) <= 40),
  payment_reference  text check (payment_reference is null or char_length(btrim(payment_reference)) between 1 and 40),
  result             jsonb,
  rules_used         jsonb,
  rule_ids_used      text[],
  employer_name      text check (employer_name is null or char_length(btrim(employer_name)) between 1 and 60),
  worker_name        text,
  worker_role        text,
  finalised_at       timestamptz,
  created_at         timestamptz not null default now(),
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

-- A user can read their pay runs, and can change or delete a DRAFT only. (The trigger in 3.5 also refuses a final row.)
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
```

- A user can never write `status`, `result`, `rules_used`, `rule_ids_used`, the three frozen names, `advances_taken_in` or `finalised_at`. The `status = 'draft'` checks in the policies are a second layer.
- The server-only role gets the table privileges it needs. Whether `service_role` already has them is checked in spike S1; if not, the migration grants them explicitly (`grant select, insert, update on public.pay_runs to service_role`). Static tests allow `service_role` and still refuse `anon`.
- The unique key `(worker_id, month)` is also the index on `worker_id`.

### 3.4 `create_payslip_shares`

```sql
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
-- A link can only be made for a FINAL pay run the user can see.
create policy payslip_shares_insert on public.payslip_shares for insert to authenticated
  with check (exists (select 1 from public.pay_runs p where p.id = pay_run_id and p.status = 'final'));
create policy payslip_shares_update on public.payslip_shares for update to authenticated
  using (exists (select 1 from public.pay_runs p where p.id = pay_run_id))
  with check (exists (select 1 from public.pay_runs p where p.id = pay_run_id));

grant select on public.payslip_shares to authenticated;
grant insert (pay_run_id, token_hash) on public.payslip_shares to authenticated;
grant update (revoked_at) on public.payslip_shares to authenticated;    -- no delete grant; expires_at is never user-chosen
```

There is no delete policy, because no one may delete a share (cascades still work). The public route's server-only role reads this table and `pay_runs`; spike S1 settles whether that needs explicit grants.

### 3.5 `pay_run_guards_and_finalise`

All functions are `security invoker`, `set search_path = ''`, every name schema-qualified [R3.6].

**`pay_runs_guard()`**, `before update or delete on public.pay_runs for each row`:

```sql
create function public.pay_runs_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'final' then
      raise exception 'pay_run_final' using errcode = 'P0001';
    end if;
    return new;
  end if;
  -- DELETE. A direct delete of a final row is refused. A delete that comes from a cascade (a worker,
  -- household or sign-in user being deleted) runs inside the foreign-key trigger, one level deeper.
  if old.status = 'final' and pg_trigger_depth() <= 1 then
    raise exception 'pay_run_final' using errcode = 'P0001';
  end if;
  return old;
end $$;
```

Why `pg_trigger_depth()`: a direct `delete from pay_runs` fires this trigger at depth 1. A cascade delete runs inside the referential-integrity trigger, so this trigger fires at depth 2 or more. A user cannot create triggers, so they cannot fake depth. The RLS script proves both directions on preview, including a cascade that removes a final row [R3.4]. If that proof fails, the fallback is an `is_cascade` check on whether the parent worker row still exists.

**`advances_guard()`**, `before insert or update on public.advances`: `date_given` and `acknowledged_on` may not be later than `current_date + 1` (a day of room, because Lusaka is two hours ahead of the database's UTC date); `acknowledged_on` may be set only when it is currently null.

**`payslip_shares_guard()`**: `before insert`: refuse when the pay run already has 5 shares that are not revoked and not expired (`'share_limit'`), counted under the caller's RLS; `before update`: `revoked_at` may go from null to a time only, never back, and nothing else may change.

**`finalise_pay_run(...)`**, executable by the server-only role and no other:

```sql
create function public.finalise_pay_run(
  p_worker_id uuid, p_month date, p_basic_ngwee bigint, p_other_pay jsonb, p_holidays_worked jsonb,
  p_other_deductions jsonb, p_payment_reference text, p_advances_taken_in jsonb,
  p_result jsonb, p_rules_used jsonb, p_rule_ids_used text[],
  p_employer_name text, p_worker_name text, p_worker_role text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.pay_runs (worker_id, month, status, basic_ngwee, other_pay, holidays_worked, other_deductions,
    payment_reference, advances_taken_in, result, rules_used, rule_ids_used, employer_name, worker_name, worker_role, finalised_at)
  values (p_worker_id, p_month, 'final', p_basic_ngwee, p_other_pay, p_holidays_worked, p_other_deductions,
    p_payment_reference, p_advances_taken_in, p_result, p_rules_used, p_rule_ids_used, p_employer_name, p_worker_name, p_worker_role, now())
  on conflict (worker_id, month) do update set
    status = 'final', basic_ngwee = excluded.basic_ngwee, other_pay = excluded.other_pay,
    holidays_worked = excluded.holidays_worked, other_deductions = excluded.other_deductions,
    payment_reference = excluded.payment_reference, advances_taken_in = excluded.advances_taken_in,
    result = excluded.result, rules_used = excluded.rules_used, rule_ids_used = excluded.rule_ids_used,
    employer_name = excluded.employer_name, worker_name = excluded.worker_name, worker_role = excluded.worker_role,
    finalised_at = excluded.finalised_at
  where public.pay_runs.status = 'draft'
  returning id into v_id;
  if v_id is null then raise exception 'already_final' using errcode = 'P0001'; end if;
  return v_id;
end $$;
revoke execute on function public.finalise_pay_run(...) from public, anon, authenticated;
grant execute on function public.finalise_pay_run(...) to service_role;
```

One statement creates the final row or turns the draft into the final row, so a failure leaves the draft as it was. Two finalises at once cannot both succeed: the second finds a final row and gets `already_final`.

## 4. App layer

### 4.1 `buildPayRun`: one function for the preview and the server

`src/lib/payRun.ts` is pure TypeScript (no React, no Node, no network). Both the browser and the server import it, so the figures cannot drift apart [R7.1].

```ts
export interface PayRunInputs {
  month: string;                         // 'YYYY-MM-01'
  basicNgwee: number;
  otherPay: { name: string; amountNgwee: number }[];
  holidaysWorked: { ruleId: string; hoursWorked?: string }[];
  otherDeductions: { label: string; amountNgwee: number }[];
  paymentReference: string | null;
}
export interface WorkerFacts { workerType: 'regular' | 'shortTerm'; startDate: string }
export interface OutstandingAdvance { id: string; outstandingNgwee: number }

export interface BuiltPayRun {
  result: PayResult;                     // the engine's answer, as returned
  rulesUsed: StatutoryRule[];            // copies of every rule in force for this month and scope (D6)
  ruleIdsUsed: string[];                 // = result.ruleIdsUsed
  advancesTakenIn: { id: string; outstanding: number }[];   // exactly what the engine was given
  digest: string;                        // hex SHA-256 of canonicalJson({ result, ruleIdsUsed })
}

buildPayRun(inputs, worker, advances, rules, requirements): Promise<Result<BuiltPayRun>>
```

- It checks the month against the worker's start month and "today" (passed in, no clock inside) [R6.10.3] and returns plain errors; it calls the engine's `calculatePay` with `employerType: 'household'`, the worker type, `otherPay`, `holidaysWorked`, `otherDeductions` and `advances` (the outstanding amounts, in input order), and `zmRequirements`.
- `rulesUsed` is every rule that is in force for the month and applies to this employer and worker type, **verified or not** (the engine's `selectRules` gives them). It is a superset of what the engine used. This is what lets the frozen recalculation reproduce `rateNotVerified` for an unverified rule (D6). If the engine's frozen mode cannot reproduce it, the first task finds out (S3) and I report before changing anything.
- `digest` uses `canonicalJson` (keys sorted, no spaces) and `crypto.subtle.digest('SHA-256')`, which exists in the browser and in Node 22.

`src/lib/advances.ts` has `outstandingAdvances(advances, finalRuns, month)`: for each advance given on or before the last day of the month, outstanding = amount minus the sum of `deducted` for that advance id over all final runs' `result.advances` [D1, R5.7]. It drops zero and never goes below zero. The server reads the final runs and passes them in; the browser does the same through the API.

### 4.2 The server action: `finalisePayRun`

`src/app/pay-runs/actions.ts` is `'use server'` and only calls `finalisePayRunCore(request, deps)` from `src/server/finalise.ts`. The core takes its dependencies as arguments, so tests give it a fake data source.

```ts
type FinaliseRequest = {
  accessToken: string;               // the user's short-lived JWT (see DD2)
  workerId: string; inputs: PayRunInputs; previewDigest: string;
};   // no result, no rule list, no advance list can be sent
type FinaliseOutcome =
  | { ok: true; payRunId: string; alreadyFinal: boolean }
  | { ok: false; kind: 'changed'; figures: BuiltPayRun; message: string }
  | { ok: false; kind: 'signedOut' | 'refused' | 'invalid' | 'failed'; message: string };
```

Steps [R6.10]:
1. **Shape check**: the token is a plausible JWT string, ids are UUIDs, amounts are safe whole numbers, lists are at most 40 items, the reference is 1 to 40 characters. Anything else is `invalid`.
2. **As the user**: `userClient(accessToken)` (a client with `webTokenProvider`). Read the worker (`id, name, role, worker_type, start_date`). No row means `refused`, whatever the reason (not theirs, not there, or the token is not valid; a 401 from the Data API is `signedOut`).
3. **As the user**: read the household's `display_name`; read this worker's advances given on or before the month's end; read this worker's final runs (`month, result`). If a final run for this worker and month already exists, return `{ ok: true, alreadyFinal: true }` and its id, without calculating.
4. `buildPayRun(...)` on the server with the bundled rules. Errors give `invalid`.
5. If `built.digest !== previewDigest` return `changed` with the server's figures. Nothing is stored.
6. **As the server-only role**: `adminClient().rpc('finalise_pay_run', {...})` with the worker id from step 2, the server's figures, the frozen names (display name, worker name, role) and `finalised_at` set in SQL. `already_final` from a race returns the existing payslip. Any other error is `failed`. The action returns plain sentences from `copy.ts`.

Nothing in the action's log output contains the token, a name or an amount. It logs only the kind of failure.

### 4.3 Clients (`src/server/clients.ts`)

```ts
userClient(accessToken)  = createClient(url, key, { webTokenProvider: () => accessToken })      // authenticated, RLS applies
adminClient()            = createClient(url, { awsCredentialsProvider: fromNodeProviderChain() }) // service_role, bypasses RLS
```

These two functions are the only places that build these clients. A static test fails if any other file in `src/` imports `awsCredentialsProvider` or `fromNodeProviderChain`, or if a file under `src/components` or `src/lib` imports `src/server`. `adminClient` needs the new runtime dependency `@aws-sdk/credential-providers` (DD10) and the deployed server's permission to connect as `service_role` (spike S1).

### 4.4 Browser API additions (`src/lib/api.ts`, `AppApi`)

```ts
advances:  { list(workerId): ApiResult<AdvanceRow[]>; create(input): ApiResult<AdvanceRow>; acknowledge(id, date): ApiResult<AdvanceRow> }
payRuns:   { get(workerId, month): ApiResult<PayRunRow | null>; getById(id): ApiResult<PayRunRow | null>;
             listFinalForWorker(workerId): ApiResult<{ month: string; result: PayResult }[]>;
             saveDraft(input): ApiResult<{ id: string }>; deleteDraft(id): ApiResult<null>;
             finalise(inputs, previewDigest): ApiResult<FinaliseSuccess | { changed: BuiltPayRun }> }
shares:    { list(payRunId): ApiResult<ShareRow[]>; create(payRunId, tokenHash): ApiResult<ShareRow>; revoke(id): ApiResult<null> }
household: { ..., updateName(name | null): ApiResult<Household> }
auth:      { ..., token(): ApiResult<string> }          // backend.auth.token(): a fresh JWT from the session
```

`payRuns.finalise` gets the JWT from `auth.token()` and calls the injected server action. `createAppApi` takes the action as an option, so component tests pass a fake. Error mapping follows household-records: no code or database text reaches the screen, and the trigger's `pay_run_final`, `already_final` and `share_limit` messages get their own sentences.

### 4.5 Shared pieces

- `shareToken.ts`: `newToken()` = 32 bytes from `crypto.getRandomValues`, base64url (43 characters); `hashToken(token)` = hex SHA-256; `isWellFormedToken` = `/^[A-Za-z0-9_-]{43}$/`; `shareStatus(share, now)` = `'active' | 'expired' | 'revoked'`.
- `whatsapp.ts`: `waLink(text)` = `https://wa.me/?text=` + `encodeURIComponent(text)`. No phone number is ever an input. `advanceMessage({ firstName, amountNgwee, dateGiven })` and `shareMessage({ firstName, month, link, expiresOn })` build the texts from `copy.ts` (below).
- `payslipData.ts`: maps a stored `pay_runs` row to `PayslipData` (frozen names, the stored result, rule copies, reference, `finalisedAt`). `Payslip.tsx` renders only `PayslipData`, with no hooks, no context and no router, so the public route can render it with `renderToStaticMarkup`.

### 4.6 Screens

- **Advances** (`/workers/<id>/advances`): list with date, amount, note, acknowledged status and outstanding; "Log an advance" form [R5]. After saving, the WhatsApp button; later, "Record that they confirmed" with a date.
- **Pay run** (`/pay-runs/new?worker=<id>&month=<YYYY-MM>`): worker and month pickers (month and year selects from the start month to the current month); the form with the hint "Change this if they worked part of the month."; the outstanding advances list (read-only, automatic); the preview; "Save draft"; "Finalise". If a final run exists for the pair, the page opens that payslip.
- **Finalise dialog**: plain words, "You cannot change this pay run afterwards.", a Confirm and a Cancel button. A `changed` answer shows the server's figures in the preview and the sentence "The figures changed since you looked. Please check them and confirm again."
- **Payslip** (`/pay-runs/<id>`): the shared `Payslip`, "Print or save as PDF", the share panel, the list of links with status and "Turn off this link".
- **Worker list**: each card gets "Advances" and "Run pay" links.
- **Dashboard and set-up**: the "Household name" field (optional, 60 characters) on the set-up step; `HouseholdName` on the dashboard shows the name or "Add a household name" [R14].

### 4.7 The payslip layout and print

`Payslip.tsx` order: title and month; employer display name or "Employer"; worker name and role; "Employer-signed record"; lines (basic, other pay, holidays, gross; contributions with employee and employer shares on separate lines; fixed fees by party; other deductions; advances; net pay; employer total cost); notes from flags; "Rates not verified" list; "Calculated using the rules dated ..." for each rule copy; payment reference; the closing statement [R8].

Where a stored figure is `null` the line says "Rate not verified" with the rule name, and a total that depends on it says "Not calculated". Both come from `copy.ts` functions with test samples, like the rest.

Print: `@media print` in `globals.css` hides the shell, navigation, buttons and share panel, sets black on white, `break-inside: avoid` on rows and tables, and shows the title and month first [R8.7]. The public page includes the same rules as an inline `<style>` from `payslipCss.ts`. A test reads the marked block in `globals.css` and requires it to equal `payslipCss`, so the two cannot differ. The page has a "Print or save as PDF" button with an inline `onclick="window.print()"`, and no other script.

### 4.8 The public route

`src/app/payslip/[token]/route.ts` exports `GET`, built by `makePayslipHandler(deps)`; the exported `GET` binds the real server-only data source and the real clock. `deps = { find(hash): Promise<ShareWithPayRun | null>, now(): Date }`.

```
GET /payslip/<token>
  malformed token            -> 404, the "not available" page, no database access
  hash = sha256(token)
  row = find(hash)           (one query: payslip_shares joined to its pay_runs row, by token_hash)
  no row                     -> 404, same page
  revoked_at is set          -> 404, same page
  expires_at <= now          -> 404, same page
  pay run status != final    -> 404, same page
  the data source throws     -> 503, "We could not open this payslip. Please try again later."
  otherwise                  -> 200, the payslip HTML
```

- The route reads exactly the row the token points to; it never reads a pay run by an id from the URL, a query string or a header [R9.5].
- Every response carries `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`, set in one helper that every branch uses [R9.7]. A test checks all five outcomes.
- The `find` query selects only what the payslip shows: the share's `expires_at` and `revoked_at`, and the pay run's `month, status, result, rules_used, rule_ids_used, employer_name, worker_name, worker_role, payment_reference, finalised_at`. It does not select ids, `worker_id` or anything about the household.
- Logging: `console.error('payslip: ' + kind)` for `malformed | not-found | revoked | expired | not-final | error`, nothing else. Neither the token nor its hash is logged.
- The HTML loads no script, font, image or other file from anywhere (R9.11, R11.2). The only script is the one inline `onclick`.

### 4.9 Wording

New text is in `copy.ts`, each function with a sample in the copy test. The advance WhatsApp message (R5.5):

> Hello `<first name>`. I gave you an advance of `K500.00` on `5 December 2026`. to be repaid from your next pay. Please reply YES if you received it and agree to this. (With an agreed monthly repayment: "to be repaid K__ a month from your pay".)

The share message (R9.2):

> Hello `<first name>`. Here is your payslip for `November 2026`: `<link>` The link works until `20 January 2027`. I can turn it off at any time.

The word scan (D14) moves to `BANNED` in `src/test/wording.ts` with new rules: `\bofficial(ly)?\b`, `\bproof\b`, and `\bverified\b` unless it is inside "rate not verified". Test sentences prove it catches "official payslip" and "This record is verified" and accepts "Rate not verified."

### 4.10 Design tokens [R11.4 to R11.8]

`globals.css` gets a token block on `:root`, and every rule uses `var(--...)` instead of a literal. The values come from your list. The names:

```
--color-primary #763A00   --color-on-primary #FFFFFF   --color-primary-hover #9A4D00
--color-page #FAF9F5      --color-card #FFFFFF         --color-panel #F4F4F0
--color-border #DAC2B3    --color-border-control (a darker border for form controls, see below)
--color-text #1B1C1A      --color-muted #544338        --color-link #216293
--color-positive #1B6B3A  --color-positive-bg #E6F4EC
--color-caution #A65300   --color-caution-bg #FFF3E0
--color-error #BA1A1A     --color-error-bg #FFDAD6
--radius-sm 8px  --radius-md 12px  --radius-lg 16px  --radius-xl 24px  --radius-pill 999px
--space-1 4px  --space-2 8px  --space-3 16px  --space-4 24px  --space-5 32px  --space-6 40px
--page-margin 24px
```

- I checked every text pair against 4.5:1: white on `#763A00` 8.84, white on `#9A4D00` 6.11, text on page, card and panel 15.5 or more, muted on page, card and panel 8.5 or more, link on page, card and panel 5.89 or more, positive on its background 5.77, caution on its background 4.96, error on its background 5.00. They all pass.
- **One value I add:** `#DAC2B3` against white is only 1.7:1, so it is fine for a card edge but too faint for the edge of an input or a select. `--color-border-control` is a darker brown-grey chosen to reach 3:1, and the test checks it. The card border keeps `#DAC2B3`.
- Existing selectors keep their names and their place in the page. Cards (`.card`, `.notice`, `.check`, `.summary`) get the card or panel background, a token radius and token padding; buttons get the primary colours, a pill or `--radius-sm` shape and the hover colour; the page gets `--color-page` and the page margin. No element is added or moved and no sentence changes.
- **Live-check states** get classes in `MinimumWageCheck.tsx`: `check-pass` (positive), `check-caution` (rate not verified, and the empty state stays plain), `check-error` (shortfall). The class is chosen from the engine's view, so `check-pass` exists only for `kind: 'pass'`. The positive tokens are used by `.check-pass` alone.
- `.money` sets `font-variant-numeric: tabular-nums`. The same property is set on `body`, so the existing screens get tabular figures without markup changes.
- The font stack, `min-height: 44px`, the focus outline and the no-motion rules stay as they are. `styles.test.ts` is extended, not loosened.

## 5. Tests

| What | How | Needs |
|---|---|---|
| Migration check (static) [R4.4] | Extends `migrations.test.ts`: the five new files; RLS on each table; no grant to `anon`; every foreign key has `on delete cascade`; no `using (true)`; no `security definer`; the guard trigger exists and is `before update or delete`; the frozen check exists; `finalise_pay_run` is revoked from `authenticated` and granted to `service_role` only; user grants on `pay_runs` omit every frozen column; column allowlists for the three tables and `employers` | nothing |
| Pure libraries | `payRun`, `advances`, `shareToken` (including a known SHA-256 test vector), `whatsapp` (link has no phone number, exact text), `payslipData`, `payRunInput`, canonical JSON, digest stability | nothing |
| **Engine integration and consistency** [R7.3, R12.2] | The real engine with fixture rules and with `zmRules`. For a set of inputs: the preview path and the server core (fake data source) give equal figures and digests; frozen recalculation equals the stored result for cases with an unverified rule, a missing rule, a carried-forward advance and a worked holiday; outstanding is derived correctly across two final runs | nothing |
| Server action core | Fake data source: refuses a bad token, a worker the user cannot see, a month outside the range; ignores nothing because it accepts nothing it should not (the request type has no result field, and a test sends extra fields and sees them dropped); a different digest gives `changed` and writes nothing; success calls `finalise_pay_run` once with the server's figures and the frozen names; an existing final run returns `alreadyFinal`; a race `already_final` returns the existing id; a source failure gives `failed` with no secret in the message or the log | nothing |
| **Share-token route** [R9, R12.4] | `makePayslipHandler` with a fake source and a fixed clock: valid (200, the payslip text); expired, revoked, wrong, malformed and a draft pay run (all the same 404 body); a token for payslip A never returns payslip B; the source throwing gives 503; every outcome has the three headers; the spy `console.error` never receives the token or its hash; no `<script src>`, `<link>` or `<img>` in the HTML | nothing |
| Server-only boundary | Static: only `src/server/clients.ts` builds the two special clients; nothing in `components` or `lib` imports `server`; `NEXT_PUBLIC_*` never names a secret | nothing |
| Components | Testing Library with the fake `AppApi`, a fixed clock and injected rules: advance form and list; WhatsApp link; pay-run form (pre-fill, hint, automatic advances, every preview state including "rate not verified"); finalise dialog and the `changed` answer; double tap; failure keeps input; payslip lines and wording; share panel (one-time display, five-link limit, revoke); household name; the wording sweep over every new state | nothing |
| Styles | `styles.test.ts` extended: `@media print` hides navigation and buttons; no transition or animation in it; the payslip block equals `payslipCss` | nothing |
| **RLS script, extended** [R12.7] | See 5.1 | preview deploy, AWS login, Docker or psql, your go-ahead |

### 5.1 RLS script additions

New checks in `scripts/rls-lib.mjs`'s `CHECKS` (the script's ordering rule still applies: A's work before the cascade checks):

- Structure by operator SQL: RLS on the three new tables; no `anon` or PUBLIC grant; exact columns for the three tables and for `employers` (with `display_name`).
- B cannot read, update, delete or insert under A's advances, pay runs or shares; a signed-out request is refused on all three.
- A can create an advance and set the acknowledgement once; a second change is refused; A cannot delete an advance.
- A can create, edit and delete a **draft**; A **cannot** set `status`, `result` or any frozen column (refused by grant).
- The server-only role freezes a pay run (operator SQL calls `finalise_pay_run` with fixed JSON); then, as A, update, delete and a status change of the final row are refused; the same update is refused **even as the operator**; a second `finalise_pay_run` for the same worker and month gives `already_final`.
- A creates a share for the final run (by hash), cannot create one for a draft, cannot create a sixth active one, and can revoke one once; B cannot revoke it.
- An expired demo household hides A's pay runs and shares.
- Cascades: deleting a worker removes its final pay run (the trigger allows the cascade); deleting the household and deleting the sign-in user do too (B's rows).
- The deployed route: with the token for A's final run, `GET <preview site>/payslip/<token>` returns 200 and contains the worker's name; a wrong token, a revoked token and an expired token (set by operator SQL) return the same 404 body; every answer has the three headers.

The script still refuses without `--confirm preview` and against production, deletes every row by its key and both test users, and prints their emails.

## 6. Build and configuration

- New runtime dependency: `@aws-sdk/credential-providers` (DD10). Nothing else.
- `next.config.ts` is unchanged. The server action and route handler read `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` from the deployed server's environment, as the keep-alive route already does.
- `vitest.config.mts` is unchanged (the new tests are under `src/` and `scripts/`).
- The adapter build must still pass. The route handler uses `react-dom/server`, which a route handler may use; the first build in the route's task checks it.

## 7. Delivery order and risks

1. Spec files; the pure libraries and the consistency tests with the real engine. **Spike S3** here: does the engine's frozen mode reproduce `rateNotVerified` when `rulesUsed` holds unverified rules?
2. Migrations and the static checks (nothing deployed). Then `display_name` in the app.
3. API additions, copy, advances, the pay-run form and preview, the server-action core, payslip, share panel, public route, styles, README (all offline).
4. **Spike S1 and S2, early, on preview** (needs your go-ahead for one extra preview deploy, DD12): can deployed server code connect as `service_role`, and does `auth.token()` return a JWT in the browser that the server's `webTokenProvider` client accepts? These two decide whether the design stands. A failure stops the work and I report with options.
5. With your go-ahead: the preview deploy; then, with your separate go-ahead, the extended RLS script. Fixes go in new migration files.
6. Production only with your explicit go-ahead. A push of `main` applies the migrations to production, so I will not push.

Risks:
- **Server-only access from hosted code (S1).** The docs say it works with the environment's role and may need `env edit --role-permissions-mode full` (a wider role, so I would ask first). If it cannot work, the finalise write and the public route have no safe path, and I stop and report.
- **`pg_trigger_depth()` for cascades.** The RLS script proves it. The fallback is stated in 3.5.
- **Frozen recalculation and unverified rules (S3).** If the engine cannot reproduce `rateNotVerified` from stored copies, I store the `rateNotVerified` list as part of the result (it already is) and compare the figures that the engine can reproduce. I will not change the engine without telling you.
- **Token in a server-action argument.** It is a 15-minute bearer token sent over HTTPS to our own server and never logged. DD2 explains the alternative.
- **The Basic plan has no rate limiting.** A 256-bit token cannot be guessed, but the route still does one database read per request. A flood of requests with well-formed tokens costs database time. I accept this for now and note it in the hand-off.

## 8. Design decisions to confirm

| # | Decision | Recommendation |
|---|---|---|
| DD1 | The user has **no** grant on any frozen column and on `advances_taken_in`. The final write is made by the server action with server-only access, after it has proved the worker is the user's by reading it with the user's token. | Keep. It is the only way the database itself can promise that a browser never writes a result. The cost is that the finalise path depends on S1. |
| DD2 | The browser sends its short-lived JWT (`backend.auth.token()`) as an argument of the server action, and the server acts as the user with `webTokenProvider`. | Keep. It needs no cookies and no change to the sign-in. The alternative is a cookie session (`sessionStore: 'cookie'`) read with `createServerAuth`, which changes how every page signs in. I would only switch if S2 fails. |
| DD3 | The public payslip is a **route handler** that returns HTML (`renderToStaticMarkup`), not a Next page. The payslip's CSS is a string shared with `globals.css` and checked equal by a test. | Keep. A page cannot set a 503 or exact headers; a handler can, and it is easy to test by calling `GET`. |
| DD4 | `rules_used` stores copies of **every rule in force for the month and scope**, not only the rules that were verified and used. | Keep. It lets the frozen recalculation reproduce "rate not verified" later. It stores a few extra small objects per pay run. |
| DD5 | The frozen-row trigger tells a cascade from a direct delete with `pg_trigger_depth()`. | Keep, and prove it on preview. |
| DD6 | The "at most 5 active links" rule and "revoke once" are database triggers, not only app checks. | Keep. The database is the part that cannot be bypassed. |
| DD7 | The household name can be edited on the dashboard, not only in set-up. | Keep. Set-up appears only once, so "editable" needs a second place. It is one small component. |
| DD8 | `advances.date_given` and `acknowledged_on` may be up to **tomorrow** by the database's date. | Keep. Lusaka is two hours ahead of UTC, so a local "today" is sometimes "tomorrow" in UTC. |
| DD9 | A finalise that finds an existing final run for the worker and month returns that payslip instead of an error. | Keep. A second tab or a double tap lands on the right page. |
| DD10 | New runtime dependency `@aws-sdk/credential-providers`, used only in `src/server/clients.ts`. | Keep. The SDK's own docs use it for `service_role`. |
| DD11 | New pages: `/workers/<id>/advances`, `/workers/<id>/advances/new`, `/pay-runs/new`, `/pay-runs/<id>`, and the public `/payslip/<token>`. | Keep. |
| DD12 | One **extra preview deploy early** (after the migrations and a tiny token-protected probe route are ready) to settle S1 and S2 before I build the server code on them. The probe route is deleted afterwards. | Keep. It costs one deploy and may save a redesign. It needs your go-ahead when the time comes. |
| DD13 | Test-user and RLS checks for the new tables are added to the **same** script, still preview-only. | Keep. |
