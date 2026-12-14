# Requirements: household-records

Status: **approved**, with three changes (R5.2, R5.6 and R5.8, D12) and one clarification (R2.7). The design comes next, then the tasks.

## Introduction

This is the first feature that stores data. A signed-in household head can set up their household, add the workers they employ, record what each worker is paid, and see a live minimum-wage check while they do it. Everything is stored in the Amplify Postgres backend behind row level security (RLS), so each user can reach only their own household's rows.

The legal rates the app needs live in a Zambian rules file (`rules/zm.ts`) built from the engine's types. For now every value in it is marked `verified: false` and cites its source, so until a person verifies a rule the app says "rate not verified" instead of giving a verdict.

Steering rules this spec follows:
- **Each record belongs to one employer account. No query may return another account's data.** (claims-and-safety)
- **No NRC numbers, ID photos or bank details** are collected, and, by your scope, no phone numbers.
- `expires_at` is the access deadline for a demo household and is checked in every query. Cleanup is only eventual.
- Foreign keys on employer-owned tables use `ON DELETE CASCADE`.
- Schema changes are SQL migrations with grants, RLS and policies in the same file. Never disable RLS and never use `USING (true)` on private data.
- Money is whole ngwee. Code calculates every number. The app never decides legal status.
- Wording: plain English, kwacha amounts like `K1,300.00`, "calculated using the rules dated ...", never "guaranteed", "compliant" or "correct".
- Browser code gets only the publishable key. Production deploys and anything that deletes data need your explicit go-ahead.

## Glossary

- **Household / employer**: one row in `employers`. `employer_type` is `"household"` or `"business"`. Version 1 creates only households.
- **Worker**: one row in `workers`, owned by one employer.
- **Pay change**: one row in `pay_changes`. It says what a worker is paid from a given month. The pay in force for a month is the latest pay change on or before it.
- **Allowance**: pay on top of basic pay. The names are fixed: `transport`, `housing`, `meals`, `other`.
- **Preview**: the Amplify `preview` environment. It is the only place backend tests run.
- **Rate not verified**: the engine's honest answer when no verified rule applies. It gives no pass and no shortfall.

## Decisions I need from you

These are gaps in the scope or choices where I want your agreement. The requirements below assume my recommendation.

| # | Question | My recommendation |
|---|---|---|
| D1 | How many households can one signed-in user have? | **One.** `employers.owner_id` is unique. The app creates it on the first visit after sign-in (a trigger on the sign-in table is not possible). |
| D2 | How do `workers` and `pay_changes` enforce ownership? | **Visible-parent policies.** A worker is visible and writable only if its employer is visible, and a pay change only if its worker is visible. The employer's own policy holds the owner test and the demo deadline once, and the children inherit both. Your scope's "own employer's rows" is met, and an expired demo hides its children too. |
| D3 | Row keys. | `uuid default gen_random_uuid()`. Ids appear in page addresses, and a random id cannot be counted or guessed. |
| D4 | How are allowances stored? | **Fixed columns**, not JSON: `basic_ngwee`, `transport_ngwee`, `housing_ngwee`, `meals_ngwee`, `other_allowance_ngwee`, each a whole number of ngwee, zero or more, default 0. Each can carry a database check. A new allowance type needs a migration, which is acceptable. |
| D5 | How is "effective month" stored? | A `date` that must be the first day of a month, unique per worker. It converts directly to the engine's `Month`. |
| D6 | What is `napsa_registered`? | A nullable boolean: yes, no, or **not sure** (`null`). It records what the employer says. The app never states a legal status. |
| D7 | Is `role` a fixed list? | **Free text**, 1 to 60 characters. The form suggests the product's list (maid, housekeeper, gardener, guard, nanny, cook, driver) and offers "Other". |
| D8 | Which month does the minimum-wage check use? | The month in a field **"This pay applies from"**. It defaults to the current month and cannot be before the start-date month. That month is also the first pay change's effective month. |
| D9 | How does "Add a worker" stay atomic (a worker without its first pay change must never exist)? | One **database function** `add_worker(...)`, `security invoker` so RLS still applies, called with `backend.rpc`. It inserts the worker and the first pay change in one transaction. Two separate inserts would be the alternative, but a failure between them would leave a half-saved worker. |
| D10 | Edit, remove, and add-a-later-pay-change screens. | **Not in this spec.** The tables and RLS policies fully support update and delete, and the RLS test covers them. The screens come in the next spec. |
| D11 | The keep-alive workflow's daily schedule and its Data API read. | **Not in this spec.** Once this migration is on production, a small follow-up task turns on the schedule and reads `employers`. |
| D12 | Where do the rules come from? | I read the official sources and copy each figure, with its section and link, into `rules/zm.ts` and a checklist file `rules/zm.sources.md`. I **never guess**. A figure I cannot find in a primary source is left out and listed as "not found". Nothing is marked verified. A rule whose start or end date falls **mid-month** cannot be represented (engine rule D1). It is **not rounded**: it is left out of `rules/zm.ts` and listed in `rules/zm.sources.md` as "starts mid-month: needs a decision" (or "ends mid-month: needs a decision") until you decide. |
| D13 | A pay amount below the minimum, or "rate not verified". Should it block saving? | **Never.** The check informs. The employer decides. The app does not decide legal status. |
| D14 | Test tooling. | Vitest, Testing Library and jsdom as **dev dependencies** at the repo root. The RLS test is a separate script, `npm run test:rls`, not part of `npm test`, because it needs a deployed backend and creates users. |

## Requirements

### Requirement 1: Data model

**User story:** As a household head, I want my household, workers and pay history stored safely, so that I can come back to them later.

#### Acceptance criteria
1. THE `employers` table SHALL have: `id`, `owner_id`, `employer_type`, `is_demo`, `expires_at`, `created_at`.
   1. `owner_id` SHALL be `text not null default auth.uid()`, SHALL reference the sign-in table with `ON DELETE CASCADE`, and SHALL be unique (D1).
   2. `employer_type` SHALL be `"household"` or `"business"`, enforced by a database check.
   3. `is_demo` SHALL be `boolean not null default false`. `expires_at` SHALL be a nullable `timestamptz`.
   4. A database check SHALL require `expires_at` to be set when `is_demo` is true.
2. THE `workers` table SHALL have: `id`, `employer_id`, `name`, `role`, `worker_type`, `start_date`, `napsa_registered`, `created_at`.
   1. `employer_id` SHALL reference `employers(id)` with `ON DELETE CASCADE`, and SHALL be indexed.
   2. `name` SHALL be 1 to 100 characters after trimming. `role` SHALL be 1 to 60 characters after trimming (D7).
   3. `worker_type` SHALL be `"regular"` or `"shortTerm"`, enforced by a check.
   4. `start_date` SHALL be a real date not before `1990-01-01`, enforced by a check.
   5. `napsa_registered` SHALL be a nullable boolean (D6).
3. THE `pay_changes` table SHALL have: `id`, `worker_id`, `effective_month`, `basic_ngwee`, `transport_ngwee`, `housing_ngwee`, `meals_ngwee`, `other_allowance_ngwee`, `created_at` (D4).
   1. `worker_id` SHALL reference `workers(id)` with `ON DELETE CASCADE`, and SHALL be indexed.
   2. `effective_month` SHALL be a date that is the first day of a month, enforced by a check, and the pair (`worker_id`, `effective_month`) SHALL be unique (D5).
   3. Each money column SHALL be a `bigint not null` whole number of ngwee, at least 0 and at most 9007199254740991 (the largest safe integer), enforced by checks. The four allowance columns SHALL default to 0.
4. Keys SHALL be `uuid` with a random default (D3).
5. THE tables SHALL be in the `public` schema.
6. THE tables SHALL NOT have any column for a phone number, an NRC number, an identity document or photo, a bank detail, or an address. A test SHALL compare each table's columns with the exact lists above, so that adding any other column fails the test.

### Requirement 2: Row level security and grants

**User story:** As a household head, I want to be sure nobody else can see or change my household's records.

#### Acceptance criteria
1. RLS SHALL be enabled on all three tables, stated in the migration (not left to a default).
2. `anon` SHALL have no grant on any of the three tables. A signed-out request SHALL be refused.
3. `authenticated` SHALL have only the grants it needs: `select, insert, update, delete` on `workers` and `pay_changes`, and `select, insert, delete` on `employers` plus `update (employer_type)` only. Grants on the other employer columns SHALL NOT include `is_demo` or `expires_at` for `insert` or `update`.
4. EVERY policy SHALL be `to authenticated` with an ownership test. There SHALL be one policy per operation. The tables SHALL have no policy that uses `true`, and SHALL NOT use `SECURITY DEFINER`.
5. `employers` policies SHALL allow a user to read, insert, update and delete only the row whose `owner_id` is the signed-in user, and only while `expires_at` is null or in the future. Policies SHALL write `auth.uid()` as `(select auth.uid())`.
6. `workers` policies SHALL allow an operation only when the worker's employer is visible to the user under the `employers` policy. `pay_changes` policies SHALL allow an operation only when the pay change's worker is visible under the `workers` policy (D2). Insert and update policies SHALL also check the new row (`WITH CHECK`), so a row cannot be attached to, or moved to, another user's employer or worker.
7. WHEN a user tries to choose `owner_id`, `is_demo` or `expires_at` on an employer, THE database SHALL **refuse** the request (a column the user has no grant on). The owner is always the signed-in user, `is_demo` is false and `expires_at` is null for a row the user creates. Only server code that signs as the service role can create or extend a demo household.
8. WHEN a demo household's `expires_at` has passed, THE owner SHALL NOT be able to read or write that employer or any of its workers or pay changes, even before cleanup removes them.
9. THE migration SHALL pass the platform's lint with no `rls_disabled_in_public` finding and no other error-level finding.

### Requirement 3: Deletion and cascade

**User story:** As the operator, I want deleting a household or an account to remove everything under it, so that demo cleanup and account removal leave nothing behind.

#### Acceptance criteria
1. WHEN an employer is deleted, ALL of its workers and their pay changes SHALL be deleted with it.
2. WHEN a worker is deleted, ALL of its pay changes SHALL be deleted with it.
3. WHEN a sign-in user is deleted (for example by demo cleanup), THE user's employer, workers and pay changes SHALL be deleted with it, and the deletion SHALL NOT fail with a dependent-rows error.
4. THE RLS test SHALL prove the cascades (criteria 1 and 2) as a signed-in user, and criterion 3 as the operator.

### Requirement 4: Migrations

**User story:** As the developer, I want the schema applied the same way everywhere, so that preview and production match.

#### Acceptance criteria
1. THE schema SHALL be created only by SQL files in `migrations/`, named by the platform's timestamp convention, and SHALL NOT be changed by hand on any environment.
2. EACH migration SHALL contain the table, its indexes, its grants, `enable row level security` and its policies in the same file.
3. THE migrations SHALL create objects only. They SHALL NOT drop, truncate or retype anything.
4. THE `add_worker` function (D9) SHALL be `security invoker`, SHALL set `search_path` to an empty value with every name schema-qualified, SHALL be granted to `authenticated` only (and revoked from `public` and `anon`), and SHALL insert the worker and its first pay change in one transaction.
5. A static test SHALL read the migration files and fail if any table lacks `enable row level security`, if any grant names `anon`, if a foreign key to `employers` or `workers` lacks `on delete cascade`, if a policy uses `using (true)`, or if `security definer` appears.
6. THE migrations SHALL be deployed to **preview first**. They go to production only with your explicit go-ahead.

### Requirement 5: The Zambian rules file

**User story:** As the developer, I want one data file of statutory rules, with a source for every figure, so that a person can verify each one before the app relies on it.

#### Acceptance criteria
1. `rules/zm.ts` SHALL export a list of `StatutoryRule` values (typed with `@muntu/engine`) and the `RuleRequirement` list for a household's regular worker. It SHALL NOT be inside `packages/engine`, which holds no real rates.
2. AT DELIVERY every rule SHALL have `verified: false` and SHALL have no `verifiedAt` or `verifiedBy`. A person can later mark a rule verified by setting `verified: true` together with `verifiedAt` and `verifiedBy` (criterion 8).
3. EVERY rule SHALL have a `sourceUrl` that is an `https` address of an official or primary source. THE file `rules/zm.sources.md` SHALL list, for each rule: its id, the figure, the source link, the section or page, the date the figure was copied, and what a person must check before marking it verified.
4. THE rules SHALL cover what the household path needs, where a primary source can be found: the domestic-worker minimum wage, NAPSA, NHIMA, public holidays for the years the app supports, and holiday pay. A figure that is not found in a primary source SHALL be left out and listed in `rules/zm.sources.md` as "not found". No figure SHALL be guessed, estimated or taken from a secondary summary.
5. Minimum-wage component names SHALL be among `basic`, `transport`, `housing`, `meals`, `other`, so that the form's fields match the rule's components.
6. EVERY rule date in the file SHALL pass the engine's rules: `effectiveFrom` on the first day of a month and `effectiveTo` on the last day (engine D1). A rule whose source gives a start or end date in the middle of a month SHALL NOT be rounded and SHALL NOT be in `rules/zm.ts`. `rules/zm.sources.md` SHALL list it as "starts mid-month: needs a decision" or "ends mid-month: needs a decision", with the date the source gives, until you decide.
7. THE file SHALL pass the engine's `validateRules`.
8. A test SHALL fail when a rule with `verified: true` lacks `verifiedBy`, lacks `verifiedAt`, or lacks an `https` `sourceUrl`. A test SHALL also fail when a rule with `verified: false` has `verifiedAt` or `verifiedBy`, and when any rule lacks an `https` `sourceUrl`.
9. `maxDeduction` SHALL NOT be in the requirement list (approved engine note), and no `maxDeduction` rule SHALL be included until its legal limit is found and checked.
10. THE rules SHALL be bundled with the app in version 1. They are not stored in the database.

### Requirement 6: Next.js and engine integration

**User story:** As the developer, I want the app to use the engine's code in the browser, so that figures are calculated by one pure package.

#### Acceptance criteria
1. `next.config.ts` SHALL set `transpilePackages: ["@muntu/engine"]`, and SHALL keep the existing `env` block that exposes only `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY`.
2. THE app SHALL import the engine only through its public entry point.
3. `npm run build` SHALL pass, and the Amplify adapter build (`npx @aws-amplifygen3/adapter-nextjs`) SHALL pass.
4. BROWSER code SHALL NOT contain any service-role access, AWS key or secret.

### Requirement 7: Sign-in gate and household set-up

**User story:** As a new user, I want to be asked a single simple question once, so that my household is ready.

#### Acceptance criteria
1. WHEN a visitor is signed out, THE app SHALL show the existing sign-in screen on every page and SHALL NOT call the data API for records.
2. WHEN a signed-in user has no employer row, THE app SHALL show a short "Set up your household" step with one confirm button, and SHALL create a `household` employer for them. The step SHALL NOT offer `business` (D1, version 1 is household only).
3. WHEN the household already exists, THE step SHALL NOT appear.
4. WHEN the household is created twice at once (for example two tabs), THE second attempt SHALL NOT create a second row, and the user SHALL see their household as normal.
5. WHEN the user signs out, THE app SHALL clear everything it holds in memory about the household, workers and pay.
6. WHEN the household is a demo (`is_demo` is true), THE app SHALL show the label "Sample household".

### Requirement 8: Dashboard

**User story:** As a household head, I want a first page that tells me where I stand and what to do next.

#### Acceptance criteria
1. THE dashboard SHALL show: that the user is signed in (the email), the number of workers, a button "Add a worker" and a link to the worker list.
2. WHEN there are no workers, THE dashboard SHALL show a short plain prompt to add the first worker.
3. THE dashboard SHALL show a notice while any rule in force for this month is unverified: "Some legal rates in this app have not been checked by a person yet. Figures that depend on them say 'rate not verified'."
4. THE dashboard SHALL NOT show any wage, contribution, arrears or penalty figure, because none is calculated in this spec.
5. WHILE data loads, THE page SHALL show a short plain message. WHEN loading fails, THE page SHALL show a plain sentence and a "Try again" button, and SHALL NOT show a code.

### Requirement 9: Worker list

**User story:** As a household head, I want to see my workers at a glance.

#### Acceptance criteria
1. THE list SHALL show, for each worker: name, role, worker type in plain words, start date, and the pay in force this month (basic plus allowances, as `K1,300.00`, with the "applies from" month).
2. THE pay in force SHALL be the latest pay change on or before the current month. WHEN a worker's first pay change starts after the current month, THE list SHALL say "Pay starts <month>".
3. THE list SHALL show each worker's NAPSA answer as the employer's own words: "Employer says registered", "Employer says not registered" or "Not sure".
4. WHEN there are no workers, THE list SHALL show the same plain prompt as the dashboard.
5. THE list SHALL be ordered by name, and SHALL work with 0 to 50 workers without a layout break at 320 px width.
6. THE list SHALL load workers and pay changes with the user's token only. It SHALL NOT use any other account's data and SHALL NOT filter by employer in the browser as a substitute for RLS.

### Requirement 10: Add a worker

**User story:** As a household head, I want to add a worker in one short form, so that I can start recording their pay.

#### Acceptance criteria
1. THE form SHALL ask for: name; role (suggested list and "Other"); how long the job is (regular, or short-term); start date; "This pay applies from" (month, D8); basic pay; allowances (transport, housing, meals, other); and whether the worker is registered with NAPSA (yes, no, not sure).
2. THE form SHALL NOT ask for a phone number, NRC number, ID document, photo, bank detail or address.
3. Money fields SHALL accept kwacha text such as `1300`, `1,300` or `1300.50`, and convert it to whole ngwee **by reading the digits, without any floating-point number**. THE form SHALL reject more than two decimal places, negative values, letters, and a value above the largest safe integer, each with a plain message that names the field.
4. WHEN a field is invalid, THE form SHALL NOT submit, SHALL focus the first invalid field, and SHALL show every problem together, each beside its field.
5. Validation SHALL cover: a name of 1 to 100 characters; a role of 1 to 60; a start date that is a real date, not before 1990-01-01 (a start date in the future SHALL show a gentle note and SHALL be allowed); an "applies from" month that is not before the start-date month; and basic pay that is zero or more.
6. WHEN the form is valid and the user saves, THE app SHALL call `add_worker` once, passing whole ngwee, and SHALL create the worker and its first pay change together or not at all (D9).
7. WHILE saving, THE save button SHALL be disabled and SHALL say "Saving...", so a double tap cannot create two workers.
8. WHEN saving succeeds, THE app SHALL go to the worker list, where the new worker appears.
9. WHEN saving fails (offline, expired sign-in, refused by the database), THE form SHALL keep what the user typed and SHALL show a plain sentence. It SHALL NOT show a status code or database message.
10. A worker added with the "short-term" type SHALL show the note "This may need review." The app SHALL NOT say whether the worker is or is not a casual employee, contractor or exempt.
11. THE form SHALL NOT block saving because of the minimum-wage check (D13).

### Requirement 11: Live minimum-wage check

**User story:** As a household head, I want to see straight away whether the pay I entered meets the minimum, and to be told honestly when the app cannot say.

#### Acceptance criteria
1. WHILE the user types basic pay or allowances, THE form SHALL call the engine's `checkMinimumWage` and update the result at once, with no network call. The engine call SHALL use the "applies from" month and the household and worker type chosen in the form.
2. THE form SHALL pass every component the user filled in (`basic`, `transport`, `housing`, `meals`, `other`) to the engine, so that unlisted components count towards the total as the engine defines.
3. THE result SHALL be shown in one place under the pay fields, in four states:
   1. **Rate not verified, rule unverified** (a minimum-wage rule is in force for the month but not verified): "Rate not verified. We have a minimum wage for this month ('<rule name>'), but a person has not checked it yet, so we cannot say whether this pay is enough." It SHALL show no pass and no shortfall.
   2. **Rate not verified, rule missing** (no rule is in force for this month or worker type): "Rate not verified. The rules we hold have no minimum wage for this month or this kind of job, so we cannot say whether this pay is enough."
   3. **Pass** (verified rule): "Calculated using the rules dated <date>, this pay is at or above the minimum."
   4. **Shortfall** (verified rule): "Calculated using the rules dated <date>, this pay is K<amount> below the minimum." It SHALL list each component that is short and the total, each as `K1,300.00`.
4. THE check SHALL NEVER show a pass or a shortfall unless the engine returned one. Pass and shortfall are only possible when a verified rule applies.
5. WHILE the pay fields are empty or invalid, THE check SHALL show "Enter the pay to see the check." and SHALL NOT call the engine with an invalid value.
6. THE result area SHALL be announced politely to screen readers (`role="status"`) and SHALL NOT steal focus.
7. WHILE a rule is unverified, THE check SHALL never show a pass or a shortfall that depends on it. At delivery every rule is unverified, so with the real `rules/zm.ts` the check never shows a pass or a shortfall. The test SHALL take its expectation from each rule's `verified` flag, so that it keeps passing after a person verifies a rule.

### Requirement 12: Wording and safety

**User story:** As the product owner, I want every sentence to follow our claims rules, so that the app never overstates what it knows.

#### Acceptance criteria
1. Text SHALL be plain English in short sentences, and kwacha amounts SHALL be written `K1,300.00`.
2. THE app SHALL NOT say a figure is "guaranteed", "compliant", "legal", "approved" or "correct", and SHALL NOT say it files with, connects to or is approved by NAPSA, NHIMA, ZRA, the Workers' Compensation Fund or the Ministry of Labour.
3. THE NAPSA answer SHALL be shown as what the employer says, never as a fact.
4. A test SHALL scan the app's user-facing text for the banned words in criterion 2 and fail on a match.
5. THE app SHALL NOT send worker names, pay or any record to an AI service. No AI is used in this spec.

### Requirement 13: Mobile-first, accessible and light

**User story:** As someone using a low-cost phone on a limited data plan, I want pages that load fast and are easy to use.

#### Acceptance criteria
1. Pages SHALL work from 320 px wide upward with no horizontal scroll, single-column forms, and touch targets of at least 44 by 44 px.
2. THE app SHALL use the system font stack, no web fonts, no images beyond the manifest icons that already exist, and no animations or transitions.
3. EVERY input SHALL have a visible label above it. Errors SHALL be tied to their field with `aria-describedby`, and a short summary SHALL be announced when a submit fails.
4. Colour SHALL NOT be the only signal. Text contrast SHALL be at least 4.5:1.
5. Money fields SHALL use a numeric keyboard (`inputMode="decimal"`), and the date field SHALL use the platform date input.
6. THE app SHALL work with JavaScript on. A no-script fallback is not required.

### Requirement 14: Tests

**User story:** As the developer, I want automatic checks on the things that must not break: isolation, the rules file and the forms.

#### Acceptance criteria
1. **Migration check (static):** the checks in R4.5, and a check that the migration files contain exactly the columns in R1 (R1.6).
2. **Rules file tests:** the checks in R5.7 and R5.8, a check that every id is unique, that the component names are allowed (R5.5), that `rules/zm.sources.md` has an entry for every rule id, and that the requirement list refers to rules that exist.
3. **Component tests** (Vitest, Testing Library, jsdom), with the backend client mocked, covering:
   1. the household set-up step (appears only with no employer; creates one household; shows an error plainly);
   2. the add-worker form: every field, every validation message, focus on the first invalid field, kwacha parsing (`1300`, `1,300`, `1300.50`, `1300.555`, `-5`, `abc`, an overflow value), the future start date note, the short-term note, double-tap protection, success navigation, failure keeping the input, and that the call to `add_worker` carries whole ngwee integers;
   3. the live check in all four states, with rule sets that are unverified, missing, verified and passing, and verified and short, and that no pass or shortfall appears while the real `rules/zm.ts` is unverified;
   4. the worker list and dashboard: empty, loaded, error and retry, and the unverified-rates notice;
   5. wording: the banned-words scan (R12.4);
   6. a test that a form never renders any field for a phone number, NRC number, ID document or bank detail.
4. **RLS isolation check on preview** (`npm run test:rls`, a script, not part of `npm test`). It SHALL:
   1. sign up user A and user B on preview, and give A a household, workers and pay changes;
   2. prove that **B cannot read any of A's rows** (empty results) in all three tables;
   3. prove that **B cannot update or delete A's rows** (no row changes) and **cannot insert** a worker under A's employer, a pay change under A's worker, or an employer with A's `owner_id` (each refused);
   4. prove that **a signed-out request is refused** for all three tables;
   5. prove that A cannot set `is_demo` or `expires_at`, and cannot create a second employer;
   6. prove that **an employer whose `expires_at` has passed** (set through an operator SQL call on preview) hides itself and its children from its own owner;
   7. prove the cascades of R3, and that `add_worker` creates the worker and first pay change together and creates nothing when the pay change is invalid;
   8. check that RLS is on for all three tables, that no table has a grant to `anon`, and that the tables' columns are exactly the lists in R1;
   9. delete every test row by its key and delete both test users, and print their emails;
   10. refuse to run unless it is told the target is preview, and refuse to run against the production backend.
5. THE RLS check SHALL NOT run, and its test users SHALL NOT be created, until you give your go-ahead for that run.
6. `npm test` from the repo root SHALL run the engine tests and the app's tests, and SHALL pass without any network or AWS access. The type check and `npm run build` SHALL pass before each commit.

### Requirement 15: Delivery

**User story:** As the owner, I want the work delivered in safe steps, so that nothing reaches production by accident.

#### Acceptance criteria
1. THE work SHALL be one commit per task, with all tests passing before each commit. Nothing SHALL be pushed without your say-so.
2. THE migrations SHALL reach preview with `aws amplifygen3 deploy` (preview only), after your go-ahead for that deploy. They reach production only on your explicit go-ahead.
3. AFTER the preview deploy, I SHALL report: the backend status, the migration list, the RLS check results, and the names of the test users created and deleted.
4. THE README SHALL describe the new tables, `rules/zm.ts` and its source checklist, the `test:rls` script and what it needs.

## Out of scope

Pay runs, payslips, share links, arrears estimates, AI and law Q&A, edit and remove screens for workers and pay changes (D10), the keep-alive schedule (D11), demo creation and cleanup (the fields and deadline rule exist, the feature does not), business employers in the UI, leave balances, advances, offline caching, and the PWA service worker.
