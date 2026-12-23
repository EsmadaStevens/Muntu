# Tasks: pay-runs

Status: **draft, waiting for your approval.** Nothing is built yet.

How these run:
- **One commit per task**, with tests first or with the code. `npm run build`, then `npm run typecheck`, then `npm test` pass before every commit. I will not push.
- If a test or an edit fails in an unexpected way, I stop and report. Any design change is reported before I make it.
- **Task 6 stops and asks you** before the preview deploy, and before any `role-permissions-mode full` change. Task 16 needs two more go-ahead steps (the deploy, then the RLS script). Production needs its own go-ahead and is not in this list.
- I run the commands, so you do not need to.

- [x] 1. Design tokens and restyle
  - Tests first, in `src/app/styles.test.ts` (extend it, do not loosen it):
    - `:root` defines every token of design 4.10 with the exact values you gave: colours, radii (8, 12, 16, 24 px, pill), spacing (4, 8, 16, 24, 32, 40 px) and the 24 px page margin.
    - Every text and background pair the stylesheet uses is at least 4.5:1 (primary text on primary, on primary hover; text, muted and link on page, card and panel; positive, caution and error on their own backgrounds; error text on page and card). The control border against its background is at least 3:1. The decorative card border is excluded and named in the test.
    - Existing checks still pass: system fonts only, no `transition`, `animation`, `@keyframes` or `@font-face`, every control at least 44 px, visible focus, no horizontal scroll rule, and the four existing contrast checks (updated to the new variable names).
    - No external anything: no `@import`, no `url(` with `http`, no `cdn`, no `fonts.googleapis`, no icon font, and no `tailwind` in `package.json`, in `src/` or in any config file.
    - Tabular figures: `body` and `.money` set `font-variant-numeric: tabular-nums`.
    - **Positive green is used by one selector only** (`.check-pass`), and `--color-positive*` appears nowhere else in the stylesheet.
    - Component tests in `AddWorkerForm.test.tsx`: the live check's pass view has the class `check-pass`; "rate not verified" (unverified and missing) has `check-caution` and never `check-pass`; a shortfall has `check-error`; the empty view has none of the three. With the real `rules/zm.ts`, the class `check-pass` never appears.
  - Rewrite `globals.css` with the token block on `:root` and `var(--...)` everywhere. Restyle the existing screens with tokens only: page background and margin, cards (`.card`, `.notice`, `.check`, `.summary`, shell header), buttons (primary, secondary, disabled, hover), form controls, badges. Add `.money`, `.check-pass`, `.check-caution` and `.check-error`. Add the class names in `MinimumWageCheck.tsx`. No new copy, no new element, no layout change.
  - Check the wording sweep and every existing test still pass unchanged (except the style test's variable names).
  - Requirements: R11.1, R11.4 to R11.8.
  - Commit: "pay-runs: add design tokens and restyle the existing screens".

- [x] 2. Shared pure libraries, and the engine consistency tests
  - Tests first (all offline, real engine, fixture rules and `zmRules`):
    - `canonicalJson` (sorted keys, stable for the same value in any key order) and `digestOf` (known SHA-256 vector).
    - `buildPayRun`: month before the start month and after the current month refused; the stored shape; `rulesUsed` holds every rule in force for the month and scope, verified or not; `ruleIdsUsed` equals the engine's; `advancesTakenIn` equals what the engine got; a rule missing or unverified gives `null` figures and a `rateNotVerified` list; an advance too large to deduct carries forward; a worked holiday; a short-term worker; empty and invalid inputs return plain errors with no engine call.
    - **Spike S3:** the frozen recalculation of every stored result (stored inputs, stored rule copies, `recordedRuleIds`) equals the stored result, including with an unverified rule and a missing rule. If the engine cannot reproduce `rateNotVerified`, the test says exactly what differs, and I stop and report before changing anything.
    - `outstandingAdvances`: amount minus deductions across two final runs; an advance given after the month's end is left out; never negative; zero dropped; input order kept.
    - `shareToken`: 43 base64url characters, two tokens differ, the hash of a known token equals a known SHA-256, `isWellFormedToken` accepts and rejects the right strings, `shareStatus` for active, expired, revoked and the exact expiry instant.
    - `whatsapp`: `waLink` encodes the text, contains no phone number, and always starts `https://wa.me/?text=`; the advance and share messages match the wording of design 4.9 exactly and contain no pay figure in the share message.
    - `payRunInput` and the advance form validation: every rule of R5.3 and R6.3, all errors together, first invalid field first, whole-ngwee numbers, hours as exact decimal text, reference 1 to 40 characters.
  - Add `src/lib/payRun.ts`, `advances.ts`, `shareToken.ts`, `whatsapp.ts`, `payRunInput.ts`. These import no React, no Node module and no `src/server` code (a static test checks it). Message sentences are added to `copy.ts` now, with their samples in the copy test.
  - Requirements: R5.3, R5.5, R5.7, R6, R7, R9.1.
  - Commit: "pay-runs: add the shared pay-run, advance, token and WhatsApp libraries".

- [x] 3. Migrations and the static check
  - Tests first (extend `src/test/migrations.test.ts` and `sql.ts` as needed): the five new files exist with later timestamps than the two applied files; each new table has `enable row level security`; no grant to `anon`; every foreign key has `on delete cascade`; no `using (true)`; no `security definer`; every policy is `to authenticated`; the user grants on `pay_runs` list only `worker_id, month, basic_ngwee, other_pay, holidays_worked, other_deductions, payment_reference` for insert and the same without `worker_id` and `month` for update, and never a frozen column or `advances_taken_in`; `advances` update grant is `acknowledged_on` only and there is no delete grant; `payslip_shares` has no delete grant and no `expires_at` grant; the guard triggers and the frozen check exist; `finalise_pay_run` is revoked from `public`, `anon` and `authenticated` and granted to `service_role` only; every function sets `search_path` to empty; column allowlists equal the lists in R1 (and `employers` plus `display_name`); no `drop`, `truncate` or retype.
  - Add the five migration files of design section 3. Allow `service_role` grants in the static grant parser while still refusing `anon`.
  - Requirements: R1, R2, R3, R4.
  - Commit: "pay-runs: add advances, pay runs and payslip share tables with RLS and the frozen-row guard".

- [x] 4. Household display name in the app
  - Tests first: the set-up step has an optional "Household name" field (empty allowed, 61 characters refused with a message naming the field); `household.create` sends `{ employer_type, display_name }` and only those, with `display_name` omitted when empty; `household.updateName` updates only `display_name` (empty clears it); the dashboard shows the name, or "Add a household name", and lets the user change or clear it; an old payslip is not affected (no code path reads the live name for a payslip); `Household` carries `displayName`; the static migration test and `scripts/rls-lib.mjs` allowlists include `display_name` (the household-records tests that listed the `employers` columns are updated in the same commit).
  - Add `HouseholdName.tsx`, change `SetupHousehold.tsx`, `api.ts` (the household reads and writes), `copy.ts` and `rls-lib.mjs`.
  - Requirements: R1.5, R14.
  - Commit: "pay-runs: add the optional household display name".

- [x] 5. The probe route and script (code only, nothing deployed)
  - Tests first (offline): the probe route answers 404 without the right token (`PROBE_TOKEN`) and never reveals why; with it, it answers a small JSON saying whether (a) a user client built from a JWT in the `Authorization` header can read `employers` and (b) a server-only client can run a harmless count on `employers`, each as `ok` or a short reason without any secret, row or id; the route's source never logs a token or a JWT; the probe script `scripts/probe-preview.mjs` refuses without `--confirm preview`, uses the same guard helpers as `rls-check`, and builds no SQL.
  - Add `src/server/clients.ts` (`userClient`, `adminClient`) with the new runtime dependency `@aws-sdk/credential-providers`; add the temporary `src/app/api/internal/probe/route.ts` and `scripts/probe-preview.mjs`. The script signs up one test user, calls `auth.token()`, sends the JWT to the deployed probe route, prints the answers, and deletes the user. **Neither is run in this task.**
  - Requirements: design DD2, DD10, DD12, risk "Server-only access from hosted code".
  - Commit: "pay-runs: add the server clients and a temporary probe for preview".

- [x] 6. **STOP: early preview deploy, spikes S1 and S2 (needs your go-ahead)**
  - Before anything: I tell you exactly what will happen, and wait. The deploy applies **all** migrations in the repo to **preview**, which now includes the five new files from task 3. I show you those five files first.
  - With your go-ahead for the deploy: `aws amplifygen3 deploy` (preview only). Report the backend status, the migration list and the URL. If a migration fails, I stop and fix it with a **new** migration file after telling you.
  - With your go-ahead for the probe (it creates and deletes one test user on preview): run `node scripts/probe-preview.mjs --confirm preview`. Report **S1** (can the deployed server connect as the server-only role?) and **S2** (does `auth.token()` give a JWT that the server's `webTokenProvider` client accepts?).
  - **If S1 fails with a permission error,** I do not change anything. I show you the deployment's session policy and ask before running `aws amplifygen3 env edit --env preview --role-permissions-mode full`, say what it widens, and wait for your separate yes. If you say no, or it still fails, I stop and report with options.
  - **If S2 fails,** I stop and report. The fallback in DD2 (a cookie session) changes how every page signs in, so it needs your decision.
  - **Result (2026-12-22):** preview deployment x7kaepwpzc, 5 migrations applied, backend READY, /health 200. The probe passed both questions: **S2 ok** (the server accepts the user's token from auth.token() and acts as that user) and **S1 ok** (deployed server code acts as the server-only role with the default session policy; no ole-permissions-mode full change was needed). The probe's test user ls-check-0324bf8f49393591@example.com was created and deleted. The probe route and script are removed in this task's commit.
  - After the answers: remove the probe route and script in a follow-up commit ("pay-runs: remove the temporary probe"), and record the findings in the spec's hand-off notes.
  - Requirements: R13.2, design DD12.
  - Commit: "pay-runs: remove the temporary probe" (and, if the findings change anything in the spec, the spec edits, after your approval).

- [x] 6a. Guard or watchperson flag (added on your decision of 2026-12-22; app only, no engine change)
  - A new optional tick box "Guard or watchperson" on the worker, off by default. New column `workers.is_guard` (not null, default false) and a new function `add_worker_v2` (a new name, so a call is never ambiguous; `add_worker` stays and makes workers with the flag off). Row level security is unchanged: the same visible-parent policies cover the column, and the user gets insert and update on that one column.
  - For a guard with a holiday worked, `buildPayRun` leaves the holiday pay rule out (a new `withholdForGuardWithHolidays` guard in `zmRateGuards`), so holiday pay says "rate not verified" with the note "s.75(4)(b) uses 240 hours; not yet supported." (Employment Code s.75(4)(b): a guard's hourly rate is monthly basic divided by 240.) The engine is not changed; the engine change stays a later option.
  - Touches committed work: `api.ts` (`isGuard`, `p_is_guard`, `is_guard` in the select, the rpc name `add_worker_v2`), `addWorker.ts`, `AddWorkerForm`, `WorkerList`, `copy.ts`, `rules/zm.ts` and `zm.sources.md`, `scripts/rls-lib.mjs` (`is_guard` in the column list) and the tests that build a worker.
  - Requirements: R4 (worker record), R10.6, Employment Code s.75.
  - Commit: "pay-runs: add the guard or watchperson flag".

- [x] 7. API additions, fakes and error mapping
  - Tests first (`api.test.ts` extended, fake SDK client): `advances.list` sends the exact select and order; `advances.create` sends only `worker_id, amount_ngwee, date_given, note` with whole-ngwee numbers; `advances.acknowledge` updates only `acknowledged_on`; `payRuns.get`, `getById`, `listFinalForWorker` (exact selects); `saveDraft` inserts or updates only the input columns, never a frozen column or `status`; `deleteDraft`; `shares.list` (never selects `token_hash`), `create` sends only `pay_run_id` and `token_hash`, `revoke` updates only `revoked_at`; `payRuns.finalise` gets the JWT from `auth.token()` and calls the injected server action with exactly the allowed fields, and maps its outcomes; error mapping for `pay_run_final`, `already_final`, `share_limit` and the date guards into their own plain sentences; no code or database text ever reaches a message.
  - Update `api.ts`, `src/test/fakes.ts` and `copy.ts` (error sentences, with samples).
  - Requirements: R5.9, R6, R9.1, R9.3.
  - Commit: "pay-runs: add advances, pay runs and shares to the app API".

- [x] 8. Wording scan for the new feature
  - Tests first: the shared wording checks in `src/test/wording.ts` ban `official`, `proof`, and `verified` unless it is inside "rate not verified"; samples prove "official payslip" and "This record is verified" are caught and "Rate not verified." passes; the existing sweeps still pass; the arrears words and agency claims stay banned.
  - Update `wording.ts` and the copy and screen tests.
  - Requirements: R10, design 4.9.
  - Commit: "pay-runs: extend the wording scan to official, proof and verified".

- [x] 9. Advances: list, form and WhatsApp
  - Tests first (Testing Library, fake API, fixed clock): the advance list shows date, amount (`K500.00`), note, acknowledgement status and the outstanding amount from `outstandingAdvances`; the form (amount, date default today, note up to 200 characters) shows every message with the field named, all together, focus on the first; the future date is refused; saving shows "Saving..." and a double tap saves once; failure keeps the input; after saving, the WhatsApp button opens a link that starts `https://wa.me/?text=`, has no phone number, and carries the exact message; "Record that they confirmed" sets the date once and then reads "Employer says the worker confirmed receipt on <date>"; nothing says verified, approved or official; the page loads with the user's token and never filters by employer; worker list cards get "Advances" and "Run pay" links.
  - Add `AdvanceForm.tsx`, `AdvanceList.tsx`, `WhatsAppButton.tsx`, the two advance pages, and the links on `WorkerList.tsx`. Use the tokens from task 1.
  - Requirements: R5, R10.3.
  - Commit: "pay-runs: add advances with a WhatsApp confirmation message".

- [x] 10. The pay-run form and preview
  - Tests first: worker and month pickers (start month to current month only); pre-fill from the pay in force with the hint "Change this if they worked part of the month."; no pay in force says so and leaves the fields empty; holidays worked list only from `publicHoliday` rules in the month; other pay and other deductions lists; payment reference 1 to 40 characters, labelled as entered by the employer; **outstanding advances arrive automatically**, read-only, with each outstanding amount, and a deduction larger than the outstanding amount cannot be entered; the preview calls `buildPayRun` and shows gross, each contribution with employee and employer shares separately, fixed fees, holiday lines, other deductions and excess, advances deducted and carried forward, net pay, employer total cost and the rule dates; "Rate not verified" and "Not calculated" appear in place of a `null` figure, in the caution style, never a made-up figure; empty or invalid input says what is missing and does not call the engine; the preview never blocks Save draft or Finalise; Save draft (insert or update) and delete draft; the short-term note; an existing final run opens its payslip.
  - Add `PayRunForm.tsx`, `PayRunPreview.tsx`, `src/app/pay-runs/new/page.tsx`, with the copy functions and samples.
  - Requirements: R6.1 to R6.9, R6.13, R7.1.
  - Commit: "pay-runs: add the pay-run form with the engine preview".

- [x] 11. The finalise server action
  - Tests first (`src/server/finalise.test.ts`, fake data source and fake clients): no or malformed token is `invalid`/`signedOut`; a worker the user cannot see is `refused`; a month before the start month or after the current month is `invalid`; the worker, display name, advances and final runs come from the data source, never from the request (the request type has no such fields, and a test sends extra fields and sees them dropped); **consistency: for each of a set of inputs, the preview path and the action give identical figures and the same digest**; a different `previewDigest` returns `changed` with the server's figures and writes nothing; success calls `finalise_pay_run` exactly once with the server's result, rule copies, `ruleIdsUsed`, `advancesTakenIn` and the frozen names; an existing final run returns `alreadyFinal` without calculating; a race (`already_final`) returns the existing id; any source failure returns `failed` with a plain sentence and nothing stored as final; the log never contains the token, a name or an amount. The finalise dialog tests: plain words that it cannot be changed, Confirm and Cancel, disabled with "Saving..." while working, a double tap calls once, a `changed` answer shows the new figures and the sentence "The figures changed since you looked. Please check them and confirm again.", success goes to the payslip.
  - Add `src/server/finalise.ts`, `src/app/pay-runs/actions.ts`, `FinaliseDialog.tsx`, and connect `PayRunForm` and `api.payRuns.finalise`. A static test proves nothing under `src/components` or `src/lib` imports `src/server`.
  - Requirements: R6.10 to R6.12, R7, D2.
  - Commit: "pay-runs: finalise through a server action that reruns the engine".

- [x] 12. The payslip component and print styles
  - Tests first: `payslipData` maps a stored row (frozen employer, worker name and role, result, rule copies, reference, finalised date) and never reads live tables; `Payslip` renders every line (basic, other pay, each holiday with name, date, hours and amount, gross; each contribution with employee and employer shares on separate lines, the employer's labelled "Paid by the employer, not taken from your pay"; fixed fees by party; other deductions requested, taken and excess; advances outstanding, deducted and carried forward; net pay; employer total cost; flag notes); a `null` figure shows "Rate not verified" and the rule name in the caution style and a dependent total shows "Not calculated"; the "Rates not verified" list; "Calculated using the rules dated <date>" for each rule copy; the payment reference labelled "Payment reference (entered by the employer)"; "Employer-signed record"; the employer display name or "Employer"; the closing statement exactly as in R8.6; **no banned word anywhere** (the wording sweep over every payslip state); the component uses no hook, context or router (so the server can render it); a draft opens the pay-run form instead; the signed-in page `/pay-runs/<id>` reads through the user's token; "Print or save as PDF" calls `window.print`; print rules in `globals.css` hide the shell, navigation, buttons and share panel, use black on white, avoid page breaks inside rows, show the title and month first; `payslipCss.ts` equals the marked payslip block in `globals.css` (a test reads both); no transition or animation in the print rules.
  - Add `payslipData.ts`, `Payslip.tsx`, `payslipCss.ts`, `src/app/pay-runs/[id]/page.tsx`, the print block in `globals.css`, and copy with samples.
  - Requirements: R8, R11.2, R11.3.
  - Commit: "pay-runs: add the payslip page and print styles".

- [x] 13. Share links: panel and creation
  - Tests first: Share makes a token in the browser, stores only the SHA-256 hash (the insert body has no token), shows the link **once** with Copy and WhatsApp buttons (the WhatsApp link is text only with the exact message and no pay figure), and refuses a sixth active link with a plain sentence; the list shows made date, expiry and status (active, expired, revoked) from `shareStatus`; "Turn off this link" revokes once and the status changes; the token is not shown again after leaving the panel; the link contains no personal data; a draft pay run offers no Share.
  - Add `SharePanel.tsx` and connect it to the payslip page.
  - Requirements: R9.1 to R9.3, D8, D15.
  - Commit: "pay-runs: add payslip share links and the share panel".

- [x] 14. The public payslip route
  - Tests first (`makePayslipHandler` with a fake source and a fixed clock): a valid token gives 200 and the payslip text; an expired token, a revoked token, a wrong token, a malformed token and a draft pay run each give status 404 with **identical bodies**; a malformed token makes no source call; a token for payslip A never returns payslip B (two rows, two tokens); the source throwing gives 503 with the plain sentence; **every** outcome has `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`; a spy on `console.error` never receives the token or its hash; the HTML has no `<script src>`, `<link>`, `<img>` or external URL, and only the one inline print handler; the source reads only the listed columns and never a pay run by an id from the URL.
  - Add `src/server/payslipLookup.ts`, `src/app/payslip/[token]/route.ts` (rendering with `renderToStaticMarkup`), and confirm the adapter build accepts it.
  - Requirements: R9.4 to R9.11, R11.2, D9, D10.
  - Commit: "pay-runs: add the public payslip route".

- [ ] 15. RLS script extension (offline helpers)
  - Tests first (`scripts/rls-lib.test.ts`): the new checks are listed in order with ids; the new column allowlists (three tables plus `employers` with `display_name`) are exact; every new operator SQL builder uses fixed text and validated UUIDs only, has a `where` on every update and delete, and mentions only the allowed tables; the helper that builds the `finalise_pay_run` call takes fixed JSON; the route check helper builds the preview route URL only from the validated preview site address and a token made in the script; `summarize` still gives exit code 1 on any failure or cleanup failure.
  - Extend `rls-lib.mjs` and `rls-check.mjs` with the checks of design 5.1 (isolation, frozen trigger as the user and as the operator, draft edit and delete, share limit and revoke once, cascades through final rows, the deployed route cases). **Not run in this task.**
  - Requirements: R12.7.
  - Commit: "pay-runs: extend the RLS script to advances, pay runs and shares".

- [ ] 16. Preview deployment and checks (**needs your go-ahead; stops here**)
  - Before anything: I show you the exact commands and wait.
  - With your go-ahead: `aws amplifygen3 deploy` (preview only). Report the backend status, the migration list and the app URL.
  - With a second go-ahead, because it creates and deletes test users: `npm run test:rls -- --confirm preview`. Report every check and the emails of the test users created and deleted.
  - If a migration or a check fails: stop, report, fix with a **new** migration file (an applied file is never edited), then repeat the failing step with your go-ahead.
  - You then look at the pages on the preview URL on a phone, including a payslip, its print preview and a share link opened in another browser.
  - Requirements: R12.7, R13.2, R13.3.
  - Commit (only if code changed): "pay-runs: fixes found on preview".

- [ ] 17. README and final verification
  - Run the full set again from a clean state: `npm ci`, `npm test`, `npm run typecheck`, `npm run build`, the adapter build. Check `git status` is clean, `migrations/` holds only the applied files, every rule id in `rules/zm.sources.md` still matches `rules/zm.ts`, and no `probe` file is left.
  - Update `README.md`: the new tables and columns, the frozen-row trigger, `finalise_pay_run` and why only the server can call it, the pay-run flow, the payslip and print, the share link (made in the browser, only a hash stored, 30 days, revoke), the public route, the extended `test:rls`, the design tokens, and what is out of scope.
  - Write `handoff.md` in the spec folder: what is done, what remains unverified (every rule is still `verified: false`, so payslips say "rate not verified" where a figure depends on one), the production steps (a push applies the migrations), the role-permissions setting if one was changed, and follow-ups (edit and remove screens, deleting an advance, a worker edit, rate limiting on the public route, the keep-alive read, arrears, leave and final pay, the law guide).
  - Requirements: R12.8, R13.5, R13.6.
  - Commit: "pay-runs: final verification and hand-off notes".

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 Data model | 3, 4 |
| R2 RLS and grants | 3, 15, 16 |
| R3 Final pay run never changes | 3, 15, 16 |
| R4 Migrations | 3, 6, 16 |
| R5 Advances | 2, 7, 9 |
| R6 The pay-run flow | 2, 10, 11 |
| R7 Engine use and frozen result | 2, 11 |
| R8 The payslip page | 12 |
| R9 Share links and the public route | 2, 13, 14 |
| R10 Wording and safety | 8, 9, 12 |
| R11 Mobile, accessible, light, tokens | 1, 12 |
| R12 Tests | 1 to 16 |
| R13 Delivery | 6, 16, 17 |
| R14 Household display name | 4 |
