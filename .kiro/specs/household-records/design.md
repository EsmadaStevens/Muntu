# Design: household-records

Status: **approved**, including DD2 (refuse, not ignore).

This design implements the approved requirements (`requirements.md`, decisions D1 to D14). Requirement numbers appear in brackets, for example [R2.5].

## 1. Overview

A signed-in user's browser talks straight to the Amplify Data API with the user's own token. **Row level security is the only thing that decides who sees which row.** The app never filters by employer in the browser as a substitute [R9.6]. The pay-engine runs in the browser to give the live minimum-wage check [R11]. The legal rules are a static file bundled with the app [R5.10].

```mermaid
flowchart LR
  U[User on a phone] --> P[Next.js pages, client components]
  P --> A[AppApi: auth, household, workers]
  A -->|"user's token, publishable key"| D[(Data API + Postgres with RLS)]
  P --> C[checkMinimumWage from @muntu/engine]
  R[rules/zm.ts bundled] --> C
  O[Operator: rls-check script] -->|"two test users, CLI admin SQL"| D
```

Everything the pages show about records comes from `AppApi`. Components never call the SDK directly. That keeps the SDK in one place and lets component tests use a plain fake [R14.3].

## 2. Layout of the repo

```
migrations/
  <ts1>_create_household_tables.sql     employers, workers, pay_changes, grants, RLS, policies
  <ts2>_add_worker_function.sql         public.add_worker(...)
rules/
  zm.ts                                  rules and requirements (typed from @muntu/engine)
  zm.sources.md                          source checklist for a person to verify
src/
  app/
    layout.tsx                           existing; wraps children in <Providers>
    page.tsx                             dashboard
    workers/page.tsx                     worker list
    workers/new/page.tsx                 add a worker
    globals.css                          mobile-first, system fonts
  components/
    Providers.tsx                        AppApiProvider, RulesProvider, ClockProvider
    AuthGate.tsx                         signed out / set-up / ready / error
    SignInForm.tsx                       moved out of app/sign-in-form.tsx
    SetupHousehold.tsx
    AppShell.tsx                         header, nav, sign out, "Sample household" label
    Dashboard.tsx
    WorkerList.tsx
    AddWorkerForm.tsx
    MinimumWageCheck.tsx
    Field.tsx, KwachaField.tsx, ErrorSummary.tsx, LoadState.tsx, UnverifiedRatesNotice.tsx
  lib/
    backend.ts                           existing browser client (publishable key only)
    api.ts                               AppApi interface, result types, createAppApi(backend)
    copy.ts                              every user-facing sentence
    kwacha.ts                            parseKwacha, formatKwacha (no floats, no Intl)
    dates.ts                             month names, formatDate, formatMonth (no Intl)
    clock.ts                             the only place the app reads the date
    pay.ts                               payInForce(), month helpers
    addWorker.ts                         validateAddWorker(), AddWorkerValues, payload builder
    minimumWageCheck.ts                  pure view model for the live check
  test/
    setup.ts, fakes.ts, render.tsx       test helpers
scripts/
  rls-check.mjs                          preview isolation check (npm run test:rls)
vitest.config.ts                         jsdom, aliases, include list
next.config.ts                           + transpilePackages
tsconfig.json                            + "rules" in include, "@rules/*" path
```

Pages are client components behind `AuthGate`. The session lives in the browser (token mode, `localStorage`), so the server cannot see the sign-in and cannot render records. That matches the requirement that nothing private is cached or rendered on the server.

## 3. Database

Two migration files, created by hand with 14-digit UTC timestamps (Docker is not available, so migrations are first applied on preview). They only create objects [R4.3]. Money columns hold whole ngwee. Every table is in `public`.

### 3.1 `<ts1>_create_household_tables.sql`

```sql
-- employers: one household per signed-in user (D1)
create table public.employers (
  id            uuid primary key default gen_random_uuid(),
  owner_id      text not null default auth.uid() references auth."user"(id) on delete cascade,
  employer_type text not null default 'household' check (employer_type in ('household', 'business')),
  is_demo       boolean not null default false,
  expires_at    timestamptz,
  created_at    timestamptz not null default now(),
  constraint employers_owner_key unique (owner_id),
  constraint employers_demo_has_deadline check (not is_demo or expires_at is not null)
);

alter table public.employers enable row level security;

create policy employers_select on public.employers for select to authenticated
  using ((select auth.uid()) = owner_id and (expires_at is null or expires_at > now()));
create policy employers_insert on public.employers for insert to authenticated
  with check ((select auth.uid()) = owner_id and not is_demo and expires_at is null);
create policy employers_update on public.employers for update to authenticated
  using ((select auth.uid()) = owner_id and (expires_at is null or expires_at > now()))
  with check ((select auth.uid()) = owner_id and (expires_at is null or expires_at > now()));
create policy employers_delete on public.employers for delete to authenticated
  using ((select auth.uid()) = owner_id and (expires_at is null or expires_at > now()));

grant select, delete on public.employers to authenticated;
grant insert (employer_type) on public.employers to authenticated;   -- no owner_id, is_demo or expires_at
grant update (employer_type) on public.employers to authenticated;

-- workers
create table public.workers (
  id               uuid primary key default gen_random_uuid(),
  employer_id      uuid not null references public.employers(id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 100),
  role             text not null check (char_length(btrim(role)) between 1 and 60),
  worker_type      text not null check (worker_type in ('regular', 'shortTerm')),
  start_date       date not null check (start_date >= date '1990-01-01'),
  napsa_registered boolean,                       -- null means "not sure" (D6)
  created_at       timestamptz not null default now()
);
create index workers_employer_idx on public.workers (employer_id);

alter table public.workers enable row level security;

-- A worker is visible only if its employer is visible. The employers policy holds the owner test
-- and the demo deadline once, and workers inherit both (D2).
create policy workers_select on public.workers for select to authenticated
  using (exists (select 1 from public.employers e where e.id = employer_id));
create policy workers_insert on public.workers for insert to authenticated
  with check (exists (select 1 from public.employers e where e.id = employer_id));
create policy workers_update on public.workers for update to authenticated
  using (exists (select 1 from public.employers e where e.id = employer_id))
  with check (exists (select 1 from public.employers e where e.id = employer_id));
create policy workers_delete on public.workers for delete to authenticated
  using (exists (select 1 from public.employers e where e.id = employer_id));

grant select, delete on public.workers to authenticated;
grant insert (employer_id, name, role, worker_type, start_date, napsa_registered) on public.workers to authenticated;
grant update (name, role, worker_type, start_date, napsa_registered) on public.workers to authenticated;  -- not employer_id

-- pay_changes
create table public.pay_changes (
  id                    uuid primary key default gen_random_uuid(),
  worker_id             uuid not null references public.workers(id) on delete cascade,
  effective_month       date not null check (extract(day from effective_month) = 1),
  basic_ngwee           bigint not null check (basic_ngwee between 0 and 9007199254740991),
  transport_ngwee       bigint not null default 0 check (transport_ngwee between 0 and 9007199254740991),
  housing_ngwee         bigint not null default 0 check (housing_ngwee between 0 and 9007199254740991),
  meals_ngwee           bigint not null default 0 check (meals_ngwee between 0 and 9007199254740991),
  other_allowance_ngwee bigint not null default 0 check (other_allowance_ngwee between 0 and 9007199254740991),
  created_at            timestamptz not null default now(),
  constraint pay_changes_worker_month_key unique (worker_id, effective_month)   -- also indexes worker_id
);

alter table public.pay_changes enable row level security;

create policy pay_changes_select on public.pay_changes for select to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_changes_insert on public.pay_changes for insert to authenticated
  with check (exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_changes_update on public.pay_changes for update to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id))
  with check (exists (select 1 from public.workers w where w.id = worker_id));
create policy pay_changes_delete on public.pay_changes for delete to authenticated
  using (exists (select 1 from public.workers w where w.id = worker_id));

grant select, delete on public.pay_changes to authenticated;
grant insert (worker_id, effective_month, basic_ngwee, transport_ngwee, housing_ngwee, meals_ngwee, other_allowance_ngwee)
  on public.pay_changes to authenticated;
grant update (effective_month, basic_ngwee, transport_ngwee, housing_ngwee, meals_ngwee, other_allowance_ngwee)
  on public.pay_changes to authenticated;
```

Notes:
- **Why the child policies work.** A policy expression runs as the signed-in user, so the `employers` subquery is itself filtered by the `employers` policy. A worker whose employer is not visible (another user's, or an expired demo) is therefore not visible, and an insert or update cannot point at it [R2.6, R2.8].
- **Column grants refuse, they do not ignore.** A user who tries to send `owner_id`, `is_demo` or `expires_at` gets a permission error. The requirement text was clarified to "refuse" [R2.7]. The policy checks (`not is_demo`, `expires_at is null`) are a second layer.
- **Server code for demo households** (a later feature) signs as the service role, which bypasses RLS and these grants.
- **Cascades** come from the three `on delete cascade` clauses. Deleting the sign-in user deletes the employer, which deletes everything under it [R3].
- **No other columns exist.** In particular nothing for phone, NRC, ID document, bank detail or address [R1.6].

### 3.2 `<ts2>_add_worker_function.sql` (D9)

```sql
create function public.add_worker(
  p_name text, p_role text, p_worker_type text, p_start_date date, p_napsa_registered boolean,
  p_effective_month date,
  p_basic_ngwee bigint,
  p_transport_ngwee bigint default 0, p_housing_ngwee bigint default 0,
  p_meals_ngwee bigint default 0, p_other_allowance_ngwee bigint default 0
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_employer uuid;
  v_worker   uuid;
begin
  -- The caller's own household, found through RLS. The caller never names an employer.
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
```

- It is `security invoker`, so every insert still goes through RLS, column grants and the table checks [R4.4]. A failure anywhere rolls back both inserts, so a worker never exists without its first pay change [R10.6].
- It takes no employer id. A caller cannot name someone else's household, and an expired demo household finds no row.
- The "pay not before the start month" rule is enforced here and in the form. A future "add a pay change" feature must enforce the same rule itself (a trigger can do it then). That is noted in the README.

## 4. App layer

### 4.1 `AppApi` (the only door to the backend)

```ts
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: 'network' | 'signedOut' | 'refused' | 'failed'; message: string };  // message is plain English from copy.ts

export interface AppApi {
  auth: {
    getSession(): Promise<ApiResult<{ email: string } | null>>;
    signIn(email: string, password: string): Promise<ApiResult<{ email: string }>>;
    signUp(email: string, password: string): Promise<ApiResult<{ email: string }>>;
    signOut(): Promise<void>;
  };
  household: {
    get(): Promise<ApiResult<Household | null>>;      // null when the user has none yet
    create(): Promise<ApiResult<Household>>;          // inserts { employer_type: 'household' }, nothing else
  };
  workers: {
    list(): Promise<ApiResult<WorkerWithPay[]>>;      // one query: workers with their pay_changes embedded
    add(payload: AddWorkerPayload): Promise<ApiResult<{ id: string }>>;   // rpc add_worker
  };
}
```

- `createAppApi(backend)` is the real implementation over `@aws-amplifygen3/backend-client-js`. A fake `AppApi` is used in component tests.
- `household.create()` handles a double create (two tabs): a `409` from the unique key triggers a re-read, and if the household now exists it is returned as success [R7.4].
- Error mapping, in one function: status `0` is `network` ("We cannot reach the server. Check your connection and try again."); `401` or `403` with an expired session is `signedOut` ("Your sign-in has run out. Please sign in again."); a `409` or a database refusal is `refused` ("We could not save that. Please check it and try again."); the function's `no_household` and `pay_before_start` messages get their own plain sentences; everything else is `failed`. **No code, status or database text ever reaches the screen** [R10.9].
- The list query is `workers?select=id,name,role,worker_type,start_date,napsa_registered,pay_changes(effective_month,basic_ngwee,transport_ngwee,housing_ngwee,meals_ngwee,other_allowance_ngwee)&order=name`. Bigints come back as JSON numbers, which are safe because the checks cap them at the largest safe integer.

### 4.2 Gate and session [R7]

`AuthGate` is a small state machine:

```
checking -> signedOut            (show <SignInForm>; no record calls are made)  [R7.1]
checking -> loadingHousehold -> noHousehold -> (confirm) -> ready
                                   |             household already exists: ready  [R7.3]
                                   '-> error (plain sentence + Try again)
ready -> signedOut                (sign out: the provider unmounts, all held data is dropped)  [R7.5]
```

- `ready` provides `{ email, household, signOut }` through a context. Workers are loaded by the page that needs them and kept only in that page's state, so signing out leaves nothing behind.
- The `Sample household` label shows in the shell when `household.is_demo` [R7.6].

### 4.3 Money: `kwacha.ts` [R10.3]

`parseKwacha(text)` reads digits and converts with `bigint`, never `Number` arithmetic on the text:

1. Trim spaces. Allow one optional leading `K` and thousands commas, only in the right places (`1,300`, not `1,30,0`).
2. The shape is `digits` or `digits.d` or `digits.dd`. Anything else gives a reason: `empty`, `letters`, `negative`, `tooManyDecimals`, `badCommas`, `tooLarge`.
3. `ngwee = integerPart × 100 + fractionPart` as a `bigint`. Above the largest safe integer gives `tooLarge`. Otherwise it returns a `number` made by `Number(bigint)`, which is exact below that limit.

`formatKwacha(ngwee)` writes `K1,300.00` by string work on the digits, with no `Intl` and no division by 100. The tests include a property test: for any safe whole ngwee, `parseKwacha(formatKwacha(n))` returns `n`.

### 4.4 The add-worker form [R10]

- `validateAddWorker(values, today)` is pure. It returns every error at once, keyed by field, plus the first invalid field (for focus), plus notes (a future start date, short-term). The rules are those of R10.5.
- Month and year for "This pay applies from" are two `<select>` elements, because `<input type="month">` is missing on desktop Firefox. They default to the current month and list the start-date year onward [D8]. The start date is a platform `<input type="date">` [R13.5].
- Role: a `<select>` of the suggested roles plus "Other", which reveals a text input [D7].
- NAPSA: three radio buttons (Yes, No, Not sure), default "Not sure". The stored value is `true`, `false` or `null`. The screen says "Employer says…" only on the list [R9.3].
- Submit builds `AddWorkerPayload` with snake_case parameter names for the function and whole-ngwee `number`s, and calls `api.workers.add` once. A `saving` flag disables the button and changes its text [R10.7]. On success the page calls the router to `/workers`. On failure the form keeps its state and shows the message above the button [R10.9].
- Nothing in the form can ask for a phone number, NRC number, ID document, bank detail or address, and the tests assert that [R14.3.6].

### 4.5 The live check [R11]

`minimumWageCheck.ts` is a pure function so the logic is tested without React:

```ts
describeMinimumWageCheck({ rules, month, workerType, components }): CheckView
// components: the parsed ngwee for each filled field, or null when basic pay is empty or invalid
type CheckView =
  | { kind: 'empty' }                                                      // "Enter the pay to see the check."
  | { kind: 'notVerified'; reason: 'unverified' | 'missing'; ruleName: string }
  | { kind: 'pass'; rulesDated: IsoDate }
  | { kind: 'shortfall'; rulesDated: IsoDate; components: {name, minimum, paid, shortfall}[]; total: {minimum, paid, shortfall} };
```

- It calls the engine's `checkMinimumWage({ components }, rules, month, { employerType: 'household', workerType })`. The engine returns `rateNotVerified` unless a verified rule applies, so a pass or shortfall can only appear for a verified rule [R11.4]. The function never builds a verdict itself.
- `rulesDated` comes from the engine's returned `ruleId`, looked up in the same rules list (`effectiveFrom`).
- `MinimumWageCheck` renders the view in a `role="status"` region with `aria-live="polite"`. It re-renders on every keystroke, with no network call and no focus change [R11.1, R11.6]. The check never changes whether Save is enabled [D13].

### 4.6 Lists, dashboard, rates notice [R8, R9]

- `payInForce(payChanges, month)` returns the latest pay change on or before the first day of the current month, or `null` with "Pay starts <month>" if all start later [R9.2]. Dates are compared as `YYYY-MM-DD` strings, as the engine does.
- `UnverifiedRatesNotice` shows when `rules/zm.ts` has any rule in force this month that is not verified (a pure check over the bundled list) [R8.3]. With an empty rules list it still shows, because nothing is verified.
- `LoadState` shows "Loading..." then either the content or a plain error with "Try again" [R8.5].
- The list shows each worker as a card (not a table) so it fits 320 px wide.

### 4.7 Words and the clock

- All user-facing text lives in `lib/copy.ts`, as plain functions and constants. Components import from it, so the banned-word test can scan one file plus the rendered text of each screen state [R12.4].
- `lib/clock.ts` is the only code that calls `new Date()`. A `ClockProvider` supplies it, so tests use a fixed day. Dates and months are formatted with a small table of English month names, with no `Intl` [R12.1].

## 5. Rules file [R5]

`rules/zm.ts`:

```ts
import type { RuleRequirement, StatutoryRule } from '@muntu/engine';
export const zmRules: StatutoryRule[] = [ /* each rule: verified: false, https sourceUrl, month-aligned dates */ ];
export const zmRequirements: RuleRequirement[] = [ /* household regular worker; no maxDeduction */ ];
```

- It imports only types from the engine, so it adds nothing to the bundle. It is validated by `validateRules` in a test.
- **How it is filled in** (a task of its own): search for the official or primary sources for the domestic-worker minimum wage, NAPSA, NHIMA, public holidays and holiday pay; fetch each; copy each figure with its section; record every one in `rules/zm.sources.md`; and **never guess**. A figure that is not found is listed as "not found" and left out. A rule whose start or end date is mid-month is left out of `zm.ts` and listed as "starts mid-month: needs a decision" (or "ends mid-month: needs a decision") [R5.6]. Nothing is marked verified.
- `rules/zm.sources.md` has one table: rule id, figure, source link, section or page, date copied, and what a person must check before setting `verified: true` with `verifiedAt` and `verifiedBy`.
- Rule component names are limited to `basic`, `transport`, `housing`, `meals`, `other`, the same names the form uses [R5.5].
- If a needed rule is left out, the engine's honest answer is `rateNotVerified` with reason `missing`, and the form says so [R11.3.2].

## 6. Build and configuration

- `next.config.ts`: add `transpilePackages: ['@muntu/engine']`; keep the `env` block unchanged [R6.1].
- `package.json` (root): add the dependency `"@muntu/engine": "*"` (resolved to the workspace). Dev dependencies, tests only [D14]: `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/dom` and `fast-check`. No runtime dependency is added.
- `tsconfig.json`: add `"rules/**/*.ts"` to `include` and the path `"@rules/*": ["./rules/*"]`. `vitest.config.ts` repeats the two aliases.
- Root `test` script becomes `vitest run && npm test --workspaces --if-present`, so one command runs the app tests and the engine tests with no network [R14.6]. New scripts: `test:rls` (runs `scripts/rls-check.mjs`), and `typecheck` (`tsc --noEmit`).
- The adapter build (`npx @aws-amplifygen3/adapter-nextjs`) and `next build` must still pass before each commit [R6.3].

## 7. Tests [R14]

| What | How | Needs |
|---|---|---|
| Migration check (static) [R4.5, R1.6] | Reads `migrations/*.sql`: RLS on every table, no grant to `anon`, `on delete cascade` on each foreign key, no `using (true)`, no `security definer`, no `drop` or `truncate`; the column list of each table equals the allowlist; column grants omit `is_demo`, `expires_at`, `owner_id` | nothing |
| Rules file [R5.7, R5.8] | `validateRules`; each rule has an `https` `sourceUrl`; a verified rule has `verifiedBy`, `verifiedAt` and `https` `sourceUrl`; an unverified rule has neither; unique ids; allowed component names; `zm.sources.md` mentions every id; requirements refer to existing rules | nothing |
| `kwacha`, `dates`, `pay`, `addWorker` validation, `minimumWageCheck` | Unit tests, plus one property test for kwacha round trips | nothing |
| Components [R14.3] | Testing Library with a fake `AppApi`, a fixed clock and injected rules: set-up step, add-worker form (every field and message, focus, kwacha cases, notes, double tap, success, failure keeps input, payload is whole ngwee), live check in four states and the real rules file, list and dashboard states, banned-words scan, no forbidden fields | nothing |
| `createAppApi` | A small fake SDK client: checks the exact query and `rpc` arguments and the error mapping | nothing |
| RLS isolation [R14.4] | `scripts/rls-check.mjs` against preview | AWS credentials, the CLI, your go-ahead |

### 7.1 The RLS script

`npm run test:rls -- --confirm preview` (the flag is required). It never reads or writes production:

1. Looks up the backend URL and publishable key for `preview` and for `production` with `aws amplifygen3 backend info`. It stops if the two URLs are the same or if `--confirm preview` is missing [R14.4.10].
2. Signs up user A and user B with random passwords held only in memory, and signs each in with its own SDK client. A creates a household, a worker and a pay change (directly, and one worker through `add_worker`).
3. Runs the checks of R14.4.2 to R14.4.8 and prints PASS or FAIL for each. B's reads return `[]`; B's updates and deletes return no rows and leave A's rows unchanged (confirmed with operator SQL); B's inserts under A's ids are refused; a signed-out client is refused; A's attempts to set `is_demo` or `expires_at` are refused; a second employer is refused.
4. Operator SQL (`aws amplifygen3 db query --env preview`, with arguments passed as an array, never through a shell string) sets `expires_at` in the past on A's household, checks A now sees nothing, then clears it. It also reads `pg_class` for RLS flags, `information_schema` for grants and exact columns, and counts rows to prove the cascades. It also runs `db lint --level error`.
5. Proves atomicity: `add_worker` with a bad pay value creates no worker, and `pay_before_start` creates nothing.
6. In a `finally`: deletes each test row by its key, then deletes both users with `aws amplifygen3 backend user delete --env preview --email <email> --yes`, and prints the emails. Exit code is 1 if any check failed or any cleanup failed.

## 8. Delivery order and risks

1. Spec files, then the migrations and the static migration check (nothing deployed).
2. Rules file research and `zm.sources.md`.
3. App code and component tests (all offline).
4. With your go-ahead: `aws amplifygen3 deploy` to preview, then the RLS script (with your separate go-ahead for creating test users), then your look at the pages on the preview URL.
5. Production only with your explicit go-ahead. A push of `main` applies the migrations to production automatically, so I will not push until you say.

Risks and how they are handled:
- **No Docker, so no local database.** The migrations are first tested on preview. The static check catches the common mistakes before that. If a migration fails on preview it is fixed with a **new** file (a failed file that never applied can be edited, an applied one never).
- **Policies that read another RLS table.** A wrong subquery would show as an empty list, not an error. The RLS script covers every direction (own rows visible, other user's rows hidden, expired demo hidden), so a mistake in either direction fails the script.
- **Rules from the web.** If a source cannot be reached or a figure is unclear, it is left out and listed. Nothing is guessed. A person verifies later.
- **Backend pause on the Basic plan.** The backend may pause if nothing uses it for 7 days. See the separate note about keep-alive.

## 9. Design decisions to confirm

| # | Decision | Recommendation |
|---|---|---|
| DD1 | Two migration files: tables with policies, then the `add_worker` function. | Keep. |
| DD2 | The user cannot choose `owner_id`, `is_demo` or `expires_at`: the database **refuses** (a permission error) instead of silently ignoring. I clarified R2.7 to say "refuse". | Keep. A refusal shows a client bug at once. A silent ignore would hide it. |
| DD3 | `add_worker` takes no employer id and finds the caller's household itself. | Keep. It removes a way to name someone else's household. |
| DD4 | "This pay applies from" is two selects (month, year), not `<input type="month">`. | Keep. It works in every browser. |
| DD5 | All user-facing text is in `lib/copy.ts`. | Keep. One place to read, review and scan. |
| DD6 | Components talk to an `AppApi` interface, supplied by a provider. | Keep. Tests use a plain fake, and the SDK is used in one file. |
| DD7 | The "pay not before the start month" rule is enforced in `add_worker` and the form only. | Keep for now. A later "add a pay change" feature adds a trigger. |
| DD8 | The root `npm test` runs app tests and engine tests. `test:rls` stays separate. | Keep. |
| DD9 | The RLS script uses the CLI for operator SQL and user deletion. It needs AWS credentials, so it is not for CI. | Keep. |
| DD10 | Dates and months are formatted with a small English table, not `Intl`. | Keep. It is deterministic in tests and light. |
| DD11 | The app's tests live next to the code under `src/` and `rules/`. The root Vitest config includes only those folders, so it never runs the engine's tests twice. | Keep. |
