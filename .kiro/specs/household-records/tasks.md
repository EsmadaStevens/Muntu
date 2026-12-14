# Tasks: household-records

Status: **approved**. Tasks are ticked as they are committed.

## Rules for every task

- **One commit per task**, with a clear message. The spec files (`requirements.md`, `design.md`, `tasks.md`) are committed with Task 1.
- **Tests come first or with the code.** Each task lists its tests. Write them before or together with the code they cover.
- **Before each commit** run, from the repo root: `npm test` (app tests and engine tests), `npm run typecheck`, and `npm run build`. All must pass. If an edit or a test fails unexpectedly, stop and report. Do not work around it.
- **Stop and ask** before: deploying to preview (Task 18), running the RLS script (it creates test users), and anything that touches production. I never push. A push of `main` applies migrations to production, so you decide when.
- Report any change from the approved design before making it.
- No secrets in the repo. Browser code uses only the publishable key.
- Rules in `rules/zm.ts` are copied from primary sources and never guessed. Nothing is marked verified.
- Work stays inside the repo root app (`src/`, `rules/`, `migrations/`, `scripts/`, config files) and `.kiro/specs/household-records`. The engine package is not changed.

## Tasks

- [x] 1. Spec files and app test tooling
  - Commit `requirements.md`, `design.md` and `tasks.md`.
  - **Already in place** from the keep-alive route commit: `vitest` as a root dev dependency, a root `vitest.config.ts` (node environment, alias `@`, includes `src/**` and `rules/**` tests), and the root scripts `test` and `typecheck`. This task extends them.
  - Add dev dependencies at the repo root: `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/dom`, `fast-check`.
  - Extend `vitest.config.ts` (jsdom for component tests, alias `@rules`), add `src/test/setup.ts`, and the `tsconfig.json` changes (`rules/**/*.ts` in `include`, path `@rules/*`).
  - Tests: one smoke test that renders a trivial component with Testing Library, and one that imports from `@rules/...` once it exists (added in Task 5). The root `npm test` must still run the engine's 592 tests and not run them twice.
  - Requirements: R14.6, D14.
  - Commit: "household-records: add spec files and app test tooling".

- [x] 2. Engine in the app: `transpilePackages`
  - Add `transpilePackages: ['@muntu/engine']` to `next.config.ts` (keep the `env` block unchanged), and the dependency `"@muntu/engine": "*"` to the root `package.json`.
  - Tests first: a test that imports `checkMinimumWage` from `@muntu/engine` in the app test environment and checks that with no rules it returns `rateNotVerified` (never a pass).
  - Verify that `npm run build` and the adapter build (`npx @aws-amplifygen3/adapter-nextjs`) still pass.
  - Requirements: R6.1 to R6.4.
  - Commit: "household-records: transpile the engine package in Next.js".

- [ ] 3. Migration: tables, grants, RLS and policies
  - Write the static migration test first (`src/test/migrations.test.ts`): reads `migrations/*.sql` and checks RLS is enabled on every table; no grant to `anon`; every foreign key has `on delete cascade`; no `using (true)`; no `security definer`; no `drop`, `truncate` or type change; every policy is `to authenticated`; the column lists equal the allowlists of R1; `is_demo`, `expires_at` and `owner_id` are in no grant of `employers`; `employer_id` and `worker_id` are in no `update` grant; file names match the 14-digit timestamp pattern and sort in order.
  - Add `migrations/<timestamp>_create_household_tables.sql` exactly as in design section 3.1. Use a timestamp later than today's date.
  - Nothing is deployed in this task.
  - Requirements: R1, R2, R3, R4.1 to R4.3, R4.5, R14.1.
  - Commit: "household-records: add household tables with RLS".

- [ ] 4. Migration: the `add_worker` function
  - Extend the static migration test first: the function is `security invoker`, sets an empty `search_path`, has every name schema-qualified, is revoked from `public` and `anon`, is granted to `authenticated` only, takes no employer id, and inserts the worker and the pay change in one function body.
  - Add `migrations/<later timestamp>_add_worker_function.sql` as in design section 3.2.
  - Requirements: R4.4, R10.6, D9.
  - Commit: "household-records: add the add_worker function".

- [ ] 5. The Zambian rules file and its source checklist
  - Write the rules-file test first (`rules/zm.test.ts`): the list passes the engine's `validateRules`; every rule has an `https` `sourceUrl`; a rule with `verified: true` has `verifiedBy`, `verifiedAt` and an `https` `sourceUrl`; a rule with `verified: false` has neither `verifiedAt` nor `verifiedBy`; ids are unique; minimum-wage component names are among `basic`, `transport`, `housing`, `meals`, `other`; no rule has a mid-month start or end; no `maxDeduction` rule is in the requirement list; `zm.sources.md` mentions every rule id; every requirement names a rule that exists. At delivery it also asserts that no rule is verified.
  - Research the official and primary sources for: the domestic-worker minimum wage, NAPSA, NHIMA, public holidays for the years the app supports, and holiday pay. Fetch each source. Copy every figure with its section into `rules/zm.sources.md`: rule id, figure, link, section or page, date copied, and what a person must check.
  - Build `rules/zm.ts` (typed from `@muntu/engine`) with only the rules whose figures and month-aligned dates were found. A figure not found is left out and listed "not found". A rule starting or ending mid-month is left out and listed "starts mid-month: needs a decision" or "ends mid-month: needs a decision". Nothing is guessed or rounded, and nothing is marked verified.
  - **I will report the findings** (which rules were found, which were not, which are mid-month) at the end of this task so you can decide.
  - Requirements: R5, R14.2, D12.
  - Commit: "household-records: add the Zambian rules file and its source checklist".

- [ ] 6. Kwacha parsing and formatting
  - Tests first (`src/lib/kwacha.test.ts`): `1300`, `1,300`, `1300.50`, `K1,300`, ` 1300 `, `0`, `0.05`, `1300.5` (50 ngwee), valid; `1300.555`, `-5`, `abc`, `1,30,0`, empty, `1.2.3`, a value above the largest safe integer, each rejected with its reason; `formatKwacha` gives `K1,300.00`, `K0.05`, `K0.00`, large values; a fast-check property: `parseKwacha(formatKwacha(n))` returns `n` for every safe whole ngwee. A test that the source uses no `parseFloat`, no `Number(text)` on user text and no `Intl`.
  - Add `src/lib/kwacha.ts` as in design 4.3.
  - Requirements: R10.3, R12.1, D4.
  - Commit: "household-records: add exact kwacha parsing and formatting".

- [ ] 7. Dates, the clock and pay in force
  - Tests first: `formatMonth`, `formatDate` ("1 January 2027"), month names, month and year from a `YYYY-MM-DD`; `payInForce(payChanges, month)` returns the latest pay change on or before the month, `null` with "starts later" when all start later, handles several changes, unsorted input, and the same month; `clock` returns the injected date in tests.
  - Add `src/lib/dates.ts`, `src/lib/clock.ts` (the only place that reads the date) and `src/lib/pay.ts`.
  - Requirements: R9.2, R12.1.
  - Commit: "household-records: add date helpers, the clock and pay in force".

- [ ] 8. All user-facing words in one place
  - Tests first: every string in `src/lib/copy.ts` is plain text; none contains a banned word (`guaranteed`, `compliant`, `legal`, `approved`, `correct`), a status code, or "NAPSA files/connects/approved"; amounts in the copy use `K1,300.00` style; the arrears-style wording is not present.
  - Add `src/lib/copy.ts` with the sentences for the gate, set-up, dashboard, list, form fields and messages, the four live-check states, the unverified-rates notice, the errors, and the short-term note.
  - Requirements: R7 to R12 (wording), R12.2, R12.4.
  - Commit: "household-records: add the copy file and its wording tests".

- [ ] 9. The app API
  - Tests first (`src/lib/api.test.ts`) with a small fake SDK client: `household.get` (none, one), `household.create` sends only `{ employer_type: 'household' }`, a `409` triggers a re-read and returns the existing household as success; `workers.list` sends the exact select and order; `workers.add` calls `rpc('add_worker', ...)` once with snake_case parameter names and whole-ngwee numbers; error mapping for network (status 0), signed out (`401` and `403`), refused (`409`), the function's `no_household` and `pay_before_start`, and anything else; no error ever carries a code or database text in its message.
  - Add `src/lib/api.ts` (`AppApi`, result types, `createAppApi(backend)`).
  - Requirements: R7.4, R9.6, R10.6, R10.9, D9.
  - Commit: "household-records: add the app API over the backend client".

- [ ] 10. Add-worker validation and payload
  - Tests first (`src/lib/addWorker.test.ts`): every rule of R10.5, one case each (name length 0, 1, 100, 101; role; start date invalid, before 1990, future with a note; "applies from" before the start month; basic empty, negative, fraction; allowances optional; role "Other" needs text); all errors are returned together with the first invalid field in form order; the short-term note; the payload has whole-ngwee numbers and snake_case names; NAPSA `yes`, `no`, `unsure` map to `true`, `false`, `null`.
  - Add `src/lib/addWorker.ts`.
  - Requirements: R10.1 to R10.5, R10.10.
  - Commit: "household-records: add worker form validation".

- [ ] 11. The live minimum-wage check (logic)
  - Tests first (`src/lib/minimumWageCheck.test.ts`): `empty` for empty or invalid pay and no engine call; `notVerified` with reason `unverified` and the rule name; `notVerified` with reason `missing` for no rule, another month, a short-term worker; `pass` with the rules' date; `shortfall` with each short component and the total; allowances count towards the total as the engine defines; with the **real `rules/zm.ts`** the view is never `pass` or `shortfall` for any rule that is unverified (the expectation is read from the `verified` flag).
  - Add `src/lib/minimumWageCheck.ts`. It only calls the engine and reads its answer. It builds no verdict itself.
  - Requirements: R11.1 to R11.5, R11.7.
  - Commit: "household-records: add the live minimum-wage check logic".

- [ ] 12. Shared interface pieces and styles
  - Tests first (Testing Library): `Field` has a visible label, ties its error with `aria-describedby`, and marks the input invalid; `KwachaField` uses `inputMode="decimal"`; `ErrorSummary` lists every error, announces itself, and links each item to its field; `LoadState` shows loading, error with "Try again", and content; `UnverifiedRatesNotice` shows while a rule in force is unverified and for an empty list; `AppShell` shows the nav, the sign-out button and the "Sample household" label only for a demo.
  - Add `Providers.tsx` (AppApi, rules, clock), `Field`, `KwachaField`, `ErrorSummary`, `LoadState`, `UnverifiedRatesNotice`, `AppShell`, and mobile-first `globals.css`: system fonts, single column, 44 px touch targets, visible focus, no animation or transition, contrast at least 4.5:1.
  - A static test reads `globals.css` and fails on `transition`, `animation`, `@font-face`, a touch target under 44 px, and a font stack that is not the system stack.
  - Requirements: R8.5, R13.
  - Commit: "household-records: add shared interface pieces and mobile-first styles".

- [ ] 13. Sign-in gate and household set-up
  - Tests first: signed out shows the sign-in form and makes no record call; signed in with no household shows "Set up your household" once, creates one `household` employer, and never offers `business`; with a household the step does not appear; a failed create shows a plain sentence and retry; two creates at once end with one household; sign-out drops everything held in memory; the `Sample household` label appears for a demo.
  - Move the existing sign-in form into `SignInForm.tsx` (keep its messages, now from `copy.ts`), and add `AuthGate.tsx` and `SetupHousehold.tsx`. Wrap `layout.tsx` in `Providers`.
  - Requirements: R7.
  - Commit: "household-records: add the sign-in gate and household set-up".

- [ ] 14. Dashboard and worker list
  - Tests first: the dashboard shows the email, the worker count, "Add a worker", the list link, the first-worker prompt when empty, the unverified-rates notice, and **no wage, contribution, arrears or penalty figure**; the list shows name, role, plain worker type, start date, the pay in force as `K1,300.00` with its month, "Pay starts <month>" when later, the employer's own NAPSA words, orders by name, shows the empty prompt; loading, error and "Try again" for both pages; 50 workers render.
  - Add `Dashboard.tsx`, `WorkerList.tsx`, `src/app/page.tsx` and `src/app/workers/page.tsx`.
  - Requirements: R8, R9.
  - Commit: "household-records: add the dashboard and worker list".

- [ ] 15. Add a worker (form, live check and page)
  - Tests first: every field present and labelled; no field for a phone, NRC, ID, bank or address; each validation message beside its field, all together, focus on the first invalid one; kwacha cases (`1300`, `1,300`, `1300.50`, `1300.555`, `-5`, `abc`, overflow); the future-start-date note; the short-term note ("This may need review."); the four live-check states while typing, with rule sets injected; with the real rules file, no pass or shortfall appears; the check never disables Save; saving disables the button and shows "Saving..."; a double tap calls `add` once; success goes to `/workers`; failure keeps the typed values and shows a plain sentence; the payload carries whole-ngwee integers.
  - Add `AddWorkerForm.tsx`, `MinimumWageCheck.tsx` and `src/app/workers/new/page.tsx`.
  - Requirements: R10, R11, R13.3, R14.3.
  - Commit: "household-records: add the add-a-worker form with the live check".

- [ ] 16. Wording, accessibility and documentation sweep
  - Tests first: render every screen in every state (signed out, set-up, dashboard empty and full, list, form idle, form with errors, each live-check state, failure) and scan all rendered text for the banned words and for status codes; scan the rendered forms for the forbidden fields; check every input has a label and every error is tied to its field.
  - Update `README.md`: the three tables and what each column means, `add_worker`, `rules/zm.ts` and `rules/zm.sources.md` and how a person verifies a rule, the `test:rls` script and what it needs, the rule that a later "add a pay change" feature must enforce the start-month check, and what is out of scope.
  - Requirements: R12, R13, R15.4.
  - Commit: "household-records: wording, accessibility and documentation sweep".

- [ ] 17. The RLS isolation script (not run yet)
  - Tests first (offline): the script's pure helpers: it refuses without `--confirm preview`, refuses when the preview and production backend URLs are the same, builds operator SQL only from fixed text and validated ids (no string from users or the network goes into SQL), prints the list of checks with `--list`, and sets a non-zero exit code when any check or any cleanup fails (tested with fake check results).
  - Add `scripts/rls-check.mjs` and the root script `test:rls` as in design 7.1 and R14.4. It is not part of `npm test`.
  - Requirements: R14.4, D14.
  - Commit: "household-records: add the RLS isolation script".

- [ ] 18. Preview deployment and checks (**needs your go-ahead; stops here**)
  - Before anything: I show you the migration files and the exact commands, and wait for your go-ahead.
  - With your go-ahead: `aws amplifygen3 deploy` (preview only). Report the backend status, the migration list and the app URL.
  - With a second go-ahead, because it creates and deletes test users on preview: run `npm run test:rls -- --confirm preview`. Report every check and the emails of the test users created and deleted.
  - If a migration or check fails: stop, report, and fix with a **new** migration file (an applied file is never edited). Then repeat the failing step with your go-ahead.
  - You then look at the pages on the preview URL on a phone.
  - Requirements: R14.4, R14.5, R15.2, R15.3.
  - Commit (only if code changed): "household-records: fixes found on preview".

- [ ] 19. Final verification
  - Run the full set again from a clean state: `npm test`, `npm run typecheck`, `npm run build`, the adapter build. Check `git status` is clean, `migrations/` holds only the two applied files, and `rules/zm.sources.md` matches `rules/zm.ts`.
  - Write the hand-off: what is done, what remains unverified, what the production steps are (the push applies the migrations), and the follow-ups (edit and remove screens, add a pay change, the keep-alive read of `employers`, demo creation and cleanup).
  - Requirements: R14.6, R15.
  - Commit: "household-records: final verification and hand-off notes".

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 Data model | 3 |
| R2 RLS and grants | 3, 4, 17, 18 |
| R3 Deletion and cascade | 3, 17, 18 |
| R4 Migrations | 3, 4, 18 |
| R5 Rules file | 5 |
| R6 Next and engine | 1, 2 |
| R7 Gate and set-up | 9, 13 |
| R8 Dashboard | 12, 14 |
| R9 Worker list | 7, 9, 14 |
| R10 Add a worker | 6, 9, 10, 15 |
| R11 Live check | 11, 15 |
| R12 Wording | 8, 16 |
| R13 Mobile, accessible, light | 12, 15, 16 |
| R14 Tests | 1 to 18 |
| R15 Delivery | 16, 18, 19 |
