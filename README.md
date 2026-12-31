# Muntu

Muntu ("person" in Bemba) helps households in Lusaka, Zambia employ workers legally and fairly.

Status: sign-in, household set-up, workers, advances, pay runs, payslips (printable, with expiring share links), a public payslip page, and an estimate of past contributions that may not have been paid. Preview is deployed; production gets it when `main` is pushed.

## Structure

- `src/app/`: Next.js 16 (App Router) app. Server code lives in route handlers and server actions.
- `amplify.jsonc`: Amplify Gen 3 app and backend settings (managed Postgres, email sign-in).
- `migrations/`: SQL migrations. Each table's migration also adds grants, row level security and policies.
- `packages/engine/`: payroll engine, pure TypeScript with no runtime dependencies.
- `rules/`: the Zambian rules as data (`zm.ts`) and the checklist a person uses to verify them (`zm.sources.md`).
- `src/components/`, `src/lib/`: the household screens, and the plain logic behind them (money, dates, validation, the backend API, all user-facing words in `copy.ts`).
- `src/server/`: server-only code: the clients (`clients.ts`), the finalise action's core (`finalise.ts`), and the public payslip route's logic (`payslipHandler.tsx`, `payslipLookup.ts`, `payslipSource.ts`, `staticHtml.ts`). Nothing under `src/components` or `src/lib` may import it (a test checks).
- `src/app/api/internal/keep-alive/`: the keep-alive route that cron-job.org calls every day. `scripts/keep-alive.mjs` and `.github/workflows/keep-alive.yml` do the same check from GitHub (manual only for now).

This project uses the new Amplify (`aws amplifygen3`), not Amplify Gen 2.

## Develop

Needs Node.js 22.12 or later, the latest AWS CLI v2, and Docker or Finch for the local backend.

```bash
npm install
aws amplifygen3 local run   # starts the local backend and the dev server
npm test
```

## Household records

A signed-in user keeps one household, adds workers, and records each worker's pay. The screens are the dashboard (`/`), the worker list (`/workers`) and "Add a worker" (`/workers/new`). They show a live minimum-wage check that says "rate not verified" until a person has checked the rule it depends on.

### The tables

Created by the files in `migrations/`. Money is whole ngwee (1 kwacha = 100 ngwee). There is no column for a phone number, NRC number, identity document, bank detail or address, and a test fails if one is added.

**`employers`**: one household per signed-in user.

| Column | Meaning |
|---|---|
| `id` | Random key. |
| `owner_id` | The signed-in user. The database sets it; a user cannot choose it. |
| `employer_type` | `household` (or `business`, not offered in the app yet). |
| `is_demo`, `expires_at` | For a later demo feature. A user cannot set them. After `expires_at` the owner can no longer read the row or anything under it. |
| `created_at` | When the row was made. |

**`workers`**

| Column | Meaning |
|---|---|
| `id`, `employer_id` | Key, and the household it belongs to (deleted with it). |
| `name` | 1 to 100 characters. |
| `role` | 1 to 60 characters. The form suggests maid, housekeeper, gardener, guard, nanny, cook, driver, and "Other". |
| `worker_type` | `regular` or `shortTerm`. |
| `start_date` | A real date, not before 1990-01-01. |
| `napsa_registered` | What the employer says: `true`, `false`, or empty for "not sure". It is never checked with NAPSA. |
| `created_at` | When the row was made. |

**`pay_changes`**: one row per change in pay, "from this month on".

| Column | Meaning |
|---|---|
| `id`, `worker_id` | Key, and the worker it belongs to (deleted with it). |
| `effective_month` | The first day of the month the pay applies from. One row per worker and month. |
| `basic_ngwee` | Basic pay for a month. |
| `transport_ngwee`, `housing_ngwee`, `meals_ngwee`, `other_allowance_ngwee` | Allowances. They default to 0. |
| `created_at` | When the row was made. |

Row level security is on for all three tables, and only signed-in users have any access. A worker is visible only if its household is, and a pay change only if its worker is. The browser asks for records with the user's own token and never filters by household itself.

### `add_worker`

`public.add_worker(...)` creates a worker and its first pay change in one step, so a worker never exists without its first pay. It runs as the caller (`security invoker`), takes no household id (it finds the caller's own), and is open to signed-in users only. The app calls it through `workers.add` in `src/lib/api.ts`.

It refuses a pay that starts before the start-date month (`pay_before_start`). **A later "add a pay change" feature must enforce the same rule itself**, for example with a trigger. Today only `add_worker` and the form enforce it.

### The Zambian rules

`rules/zm.ts` holds the rules the app uses (minimum wage, NHIMA, holiday pay, Workers' Compensation, public holidays) as data, typed from the engine. The app bundles it; nothing is stored in the database. **The minimum wage, NAPSA, NHIMA, holiday pay and Workers' Compensation are verified (by Esmada Zimba, 2026-12-21); the public holidays are not.** NAPSA has one rule per year and party, with the earnings ceiling for 2025 and 2026; where a year's ceiling is not known (2024, and 2027 on) the NAPSA figure says "rate not verified" above a gross pay set in `zmRateGuards`. `rules/zm.sources.md` lists, for each rule, the figure, the source link, the section or page, the date it was copied, and what a person must check. It also lists what was **not found** (NAPSA), and what **starts mid-month and needs a decision**.

To verify a rule, a person:

1. Opens the source in `rules/zm.sources.md` and compares every figure and date with it.
2. Does what the "what to check" column says.
3. Sets `verified: true`, `verifiedAt` (the date, `YYYY-MM-DD`) and `verifiedBy` (their name) on that rule in `rules/zm.ts`. A test fails if a verified rule lacks any of these or an `https` source link, or if an unverified rule has them.

A rule that starts or ends in the middle of a month is not rounded. It stays out of `zm.ts` until someone decides.

### Tests

`npm test` runs the engine tests and the app tests. It needs no network and no AWS access. `npm run build` and `npm run typecheck` pass before each commit.

`npm run test:rls -- --confirm preview` is a separate script, not part of `npm test`. It checks on the **preview** environment that one user cannot see or change another user's rows. It needs the AWS CLI signed in (`aws login`), Docker (or Finch) running, or a psql 16+ named in `AWS_AMPLIFY_PSQL_BIN`, because its operator SQL and `db lint` run through psql, the preview environment deployed with the migrations, run from this repository folder (`npm run` does that), and a go-ahead, because it creates two test users and deletes them at the end. It refuses to run without `--confirm preview`, and it refuses to run against production. `npm run test:rls -- --list` prints the checks without running anything.

### Out of scope for now

Arrears estimates, AI and the law guide, edit and remove screens for workers and pay changes, demo household creation and cleanup, business employers in the screens, leave balances, final pay, offline caching and the service worker. (Pay runs, payslips, share links and advances are in the next section.)

## Pay runs

A signed-in user logs advances, works out a month's pay for a worker, freezes it as a payslip, prints it, and can share it by a link that expires. Screens: advances (`/workers/<id>/advances`), the pay-run form (`/pay-runs/new`), the payslip (`/pay-runs/<id>`), and the public payslip (`/payslip/<token>`).

### Tables, columns and the frozen row

Created by the migrations from `20261221100000` on. Money is whole ngwee. Row level security is on for each, with the visible-parent pattern.

| Table | What it holds | What a user can write |
|---|---|---|
| `employers.display_name` | The household's name, shown on payslips (optional, 60 characters). | insert and update |
| `workers.is_guard` | True when the role is "Guard or watchperson" (chosen from the role list; there is no tick box). Holiday pay for a guard uses 240 hours (s.75(4)(b)), which the engine cannot hold, so it says "rate not verified". | insert and update (through `add_worker_v2`) |
| `advances` | Money given before pay day: amount, date, note, `acknowledged_on` (the employer's record that the worker confirmed), `repay_per_month_ngwee` (the agreed monthly repayment; empty means the whole advance), `cancelled_at`. | insert (amount, date, note, repayment); update the confirmation (once), the repayment and the cancel time. No delete. |
| `pay_runs` | One row per worker and month: a draft (the inputs) or final (the inputs, the stored result, copies of the rules used, `rule_ids_used`, the frozen household, worker name and role). | a draft's input columns only. Never `status`, the result, the rules, the frozen names or `advances_taken_in`. |
| `payslip_shares` | A link: only the SHA-256 hash of the token, an expiry (30 days) and `revoked_at`. | insert (pay run and hash, for a final run only); update `revoked_at` once. |

- **A final pay run never changes.** A trigger refuses any update of a final row, and a direct delete of one, for every role including the operator. A delete that comes from a cascade (a worker, household or sign-in user being deleted) is allowed; the trigger tells the two apart with `pg_trigger_depth()`.
- **Only the server can finalise.** `finalise_pay_run()` is executable by `service_role` only. It creates the final row, or turns the draft into it, in one statement, and a second call for the same worker and month raises `already_final`.
- **Advances.** A date may be at most a day ahead. The confirmation is set once. The repayment and cancelling are allowed only while nothing has been deducted (read from the final pay runs), and a confirmed advance cannot be cancelled. A cancelled advance is never taken from pay. Employment Code s.68(1)(c): an advance is recovered "on the terms agreed"; the Code sets no cap on total deductions (s.68, s.69), recorded as a verified "no statutory cap" rule.
- **Links.** At most 5 active links per pay run. A link is revoked once and never undone.

### The pay-run flow

1. **Preview, in the browser.** `buildPayRun` (`src/lib/payRun.ts`) is one pure function used by the browser and the server. It calls the engine, holds each advance to its agreed monthly repayment (the engine is given the smaller of the repayment and what is owed, then the real figures are put back on that advance's line), withholds rules that are not confirmed (the NAPSA guards and the guard-holiday rule), and returns the result, the rule copies and a digest.
2. **Finalise, on the server.** The server action `finalisePayRun` (`src/app/pay-runs/actions.ts`, core in `src/server/finalise.ts`) takes only the inputs, the user's token and the digest. It reads the worker, the household name, the advances and the earlier final runs **as the user** (row level security applies), reruns `buildPayRun`, and if its digest differs it stores nothing and returns its own figures ("The figures changed since you looked."). Otherwise it calls `finalise_pay_run` with server-only access. The browser can never send a result, a rule list or an advance list.
3. **The payslip** shows the stored result, never a recalculation: the frozen names, every line, `Rate not verified` / `Not calculated` where a figure could not be worked out, "Taken from pay in total" (contributions, other deductions and advances; net pay is gross minus it), one line about the rates in force, and the closing statement. The full list of rules used stays in the stored data and on the employer's pay-run screen. It prints on one A4 page where it fits, with signature lines on paper only.

### Sharing

"Share" makes 32 random bytes in the browser, stores only their SHA-256 hash, and shows the link **once** (copy, or WhatsApp with the text only: no phone number is kept). The link is `<site>/payslip/<token>`: 43 characters, no name or id. It works for 30 days, can be turned off, and shows the payslip only.

### The public route

`GET /payslip/<token>` is a route handler, not a page, so it controls the status and the headers. A malformed token is refused without a database read. Otherwise it hashes the token, reads that one row with server-only access, and shows the payslip only if the link is not revoked, not expired, and the pay run is final. A wrong, expired, revoked, malformed or draft link all get the same 404 page. A database failure, or a stored row that cannot be shown, gives a 503. Every answer sends `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` and a strict `Content-Security-Policy` (nothing allowed but the page's own style and its print button, by hash). The page loads no script file, font, image or address. Next does not allow `react-dom/server` in a route handler, so `src/server/staticHtml.ts` renders the hook-free `Payslip` (a test checks it gives the same markup as `react-dom/server`, and that every piece of text is escaped).

### Design tokens

`src/app/globals.css` has the colours, radii and spacing as custom properties on `:root`; every screen uses them. The payslip's styles sit between `payslip:start` and `payslip:end` and are copied to `src/lib/payslipCss.ts` for the public page (a test requires the two to match).

### `test:rls`, extended

`npm run test:rls -- --confirm preview` now has 22 checks: the original 14 plus advances, drafts, finalise being server-only, the frozen row as the user and as the operator, advance terms and cancelling, share limits and revoking, and the deployed route (status, headers and the policy, with identical 404 pages). The route check uses `RLS_PREVIEW_SITE` or the default preview site and refuses anything that is not an `https` amplify.app address with "preview" in its name.

## Arrears estimate

"Check past contributions" on each worker card (`/workers/<id>/arrears`) shows an **estimate** of NAPSA, NHIMA and Workers' Compensation contributions that may not have been paid. It is an *estimated exposure*, never "what you owe" and never an assessment. It adds **no table, migration or server code**: it reads the worker as the other pages do, and everything else runs in the browser. Nothing is saved or sent.

- **Inputs.** From and to month (from no earlier than January 2024, where the NAPSA rates held here begin; to no later than last month; at most 60 months), the pay for the period as editable pay periods (pre-filled from the pay history; if the history starts after the first month the form asks for the earlier pay), and three "Already paid" ticks per month (NAPSA, NHIMA, Workers' Compensation) with "Tick all for this month", "None were paid" and "Mark everything as paid". The ticks are the employer's own statements and are not checked.
- **Figures.** `src/lib/arrearsEstimate.ts` works each month out on its own: the engine's `estimateArrears` for NAPSA and NHIMA, the engine's `calculatePay` (its fixed-fee line) for Workers' Compensation, with the same NAPSA guards the pay run uses (`withholdRules` in `src/lib/payRun.ts`). It only adds the engine's whole-ngwee figures. Gross pay is basic plus other pay, so holiday pay, advances and other deductions are not included.
- **Left out of the total.** A scheme ticked as paid, a scheme in a month where its rate is missing or not verified (shown as "Rate not verified" and listed by month and scheme), and a month the engine could not work out. The month's other schemes still count.
- **What it shows.** A summary first (the headline "Estimated exposure: K__", the split by scheme and by employee and employer share, the months included, the months left out, and the penalty sentence), then one block per month, the dates of the rules used, and "This is an estimate from the figures you entered. It does not show what has been paid."
- **Penalties.** Not calculated: "NAPSA charges a late penalty on unpaid contributions. Muntu does not calculate penalties. NAPSA makes the final assessment."
- **Wording.** The words "exposure", "penalty" and "assessment" are allowed only inside the `copy.arrears` block, in its set phrases (`arrearsProblems` in `src/test/wording.ts`); everywhere else they stay banned, and "you owe", "owed", "official", "proof" and "verified" are banned inside it.
- **Print.** The report has the payslip's `payslip` class plus `estimate`, so the payslip's print rules apply (they sit in the marked block of `globals.css` and are copied to `payslipCss.ts`). The form and buttons are hidden on paper and one line states the range and how many scheme-months were marked as paid.

## Transport answer and Edit worker

- **Transport (SI 49 paragraph 6).** `workers.lives_beyond_3km_no_transport` is yes, no or not sure (default not sure; existing workers are "not sure"). The K200.00 transport allowance is required only for "yes". The minimum-wage rule in `rules/zm.ts` is basic of at least K1,100.00 only (paragraph 4(1)); the old K1,300.00 total no longer applies. For "yes", `describeMinimumWageCheck` adds a K200.00 transport minimum to that rule for the call: basic of at least K1,100.00 and transport of at least K200.00 passes; no transport but a total of at least K1,300.00 is a caution ("Show the K200 transport allowance separately on the payslip."); otherwise a transport shortfall. For "not sure" a caution says when K200.00 is due. The engine is unchanged.
- **Database.** Migration `20261230180000_add_worker_lives_beyond_3km.sql` adds the column (with a check), grants insert and update on that one column, and adds `add_worker_v3`. RLS is unchanged; `npm run test:rls` covers the new column and function.
- **Edit worker.** `/workers/<id>/edit` (an Edit button on the worker card) changes the role, the job type, the NAPSA answer and the transport answer in one update (`workers.update` in `src/lib/api.ts`). `is_guard` is not a field: it is set from the role in the same update (true only for "Guard or watchperson"). The name, the start date and the pay are not changed there; the screen says changing the job type affects pay runs and estimates from now on, and payslips already made keep what they say.
## Law guide

`/law` is a public, read-only guide (no sign-in, no table, no server call after the page loads). It shows the **text of the law** word for word, and Muntu's own summary only when the owner has approved it. It adds no migration and no AI.

- **Sources.** `law/pdfs/` holds the two PDFs; `law/sources/*.txt` holds their text. The SHA-256 and source address of each file are in `rules/zm.sources.md`. The Employment Code Act copy is a **third-party copy**; if an official copy replaces it, swap the PDF, run `node scripts/extract-law.mjs`, and run the tests. SI 49 of 2023 is a scan with no text layer, so its text is OCR and is marked "OCR, to be checked by Esmada".
- **Entries.** `src/law/entries.ts` has one entry for each section: act, section, heading, exact text, source link and summary. `src/law/entries.test.ts` checks that every entry's text is in the source text (line breaks and a hyphen at a line end are ignored, nothing else).
- **Approving a summary.** Every summary starts as `status: 'draft'` and is not shown. To approve one, set `status: 'approved'`, `approvedBy: 'Esmada Zimba'` and `approvedAt: 'YYYY-MM-DD'` on that entry in `src/law/entries.ts`. The app shows a summary only when all three are set (`shownSummary` in `src/lib/law.ts`); a test fails a draft that has an approver.
- **How to register.** `src/law/register.ts` and `/law/register`: NAPSA and NHIMA, with the employer's steps, the worker's steps, the typical time and the portal links. The steps and times are placeholders marked draft and follow the same approval rule; until then the page says "Not yet available." and shows only the portal links. The worker card links to it when NAPSA registration is "no" or "not sure".
- **Links from the app.** Holiday pay on the pay run goes to s.75, advances to s.68, and the arrears page to the NAPSA note (`LawLink`).
- **Wording.** The sentence "This is the text of the law. Muntu's summary is not legal advice." is on every law page. Muntu's own words (summaries, headings, questions) pass the wording scan; the quoted law does not.
- **Not built yet.** Offline use (on the later polish list), the SI 49 entries (after the OCR is checked), and the real How to register steps.
## Sample household (demo)

"Try a sample household" on the sign-in page (home page only) makes a private household of made-up data for one visitor, signed in, for 24 hours.

- **Flow.** The button posts to `POST /api/demo` (`src/server/demo.ts`). It checks the method (POST only) and that the `Origin` is this site, checks the rate limit (`claim_demo_slot`: 3 an hour per network address, 200 a day in all; only a salted hash of the address is kept, for 7 days), makes a sign-in user with an unguessable address under `demo.muntu.invalid` and a 43-character random password (auth admin API), makes the household (`create_demo_household`, server-only), and finalises two past months for each worker with the same builder and the same server-only write as a real finalise. It answers once with the address and the password, with `Cache-Control: no-store`; the browser signs in at once and keeps them only in local variables. Nothing is logged but the kind of a failure. If any step fails, the user is deleted, which removes everything else.
- **Sample data.** "Mwila Sample" (cook, K1,500.00 basic and K200.00 transport, transport answer yes, NAPSA yes, started 8 months ago, an advance of K300.00 at K100.00 a month that the worker confirmed and that last month's pay run repaid), "Chanda Sample" (gardener, K1,100.00, NAPSA no, transport not sure, started 14 months ago so the arrears page has an estimate, an advance of K200.00 given today and not yet confirmed so the WhatsApp step shows). Every date is relative to today. The household is named "Sample household (made-up data)", which every payslip shows.
- **The end.** `expires_at` is 24 hours after creation; after it the household is hidden by the existing access rules, and its payslip links stop (a trigger caps a link at the household's end; the public route also checks). The banner says when it is deleted, in Lusaka time.
- **Cleanup, once a day.** `POST /api/internal/cleanup-demos` with `Authorization: Bearer <CLEANUP_TOKEN>` deletes the sign-in users listed in `demo_accounts` whose time has passed (never one that owns a real household), which removes their households, and removes rate-limit rows older than 7 days. It answers with counts only. Set it up on cron-job.org: once a day, method POST, that address on the site, the header above.
- **Settings.** `DEMO_IP_SALT` (a secret of at least 16 characters; without it the button is not shown and the route answers 503) and `CLEANUP_TOKEN` (a secret; without it the cleanup answers 503). Set each with `aws amplifygen3 var set <NAME> --secret -e <env>`.
- **Database.** Migration `20261231100000_demo_households.sql`: `demo_slots` and `demo_accounts` (row level security on, no grant and no policy for any user), `claim_demo_slot` and `create_demo_household` (server-only role), and the link cap trigger. `npm run test:rls` covers it (`demo-households`).
- **Changing the email or the password.** The app has no screen or call for either. The backend itself (checked on preview with `scripts/demo-probe.mjs`, 2026-12-31) refuses an email change, and allows a password change only with the current password, which only the visitor's browser held, briefly. The cleanup goes by `demo_accounts`, so a changed password changes nothing about the deletion.
- **Checks on preview.** `scripts/demo-smoke.mjs --confirm preview` (with `AWS_REGION=eu-north-1`) checks the deployed route: GET refused, a missing or foreign Origin refused, three samples made and checked as their users see them, the fourth refused by the rate limit; then it deletes what it made and the rate-limit rows of the last 15 minutes.
## Keep-alive

On the Basic plan, Amplify pauses a backend after 7 days without use. A daily check keeps it in use, and it tells us when the backend is paused or sign-in is broken.

The check is a route in this app, **`GET /api/internal/keep-alive`**, called every day by an outside scheduler, **cron-job.org**. (GitHub Actions is not used for this while the GitHub account cannot run it. See the last part of this section.)

### What the route does

| Request | Answer |
|---|---|
| `KEEPALIVE_TOKEN` is not set | `503` `{ "error": "Not configured" }`. Nobody can call the route. |
| No token, or a wrong token | `401` `{ "error": "Unauthorized" }`. The token is compared in constant time. |
| Right token, but the keep-alive user or the backend address is not set | `503` |
| Right token, sign-in works and the session is valid | `200` `{ "ok": true }` |
| Right token, sign-in fails, the session check fails, or it takes over 15 seconds (this includes a paused backend) | `500` `{ "ok": false }` |

It returns no user data and no reason for a failure. It logs only the kind of failure (`sign-in`, `session`, `timeout` or `exception`) and a status number, never an email, a password or a token. Responses are never cached.

### One-time setup

1. **Create the keep-alive user.** Sign up on `https://muntu.amplify.app` with an address that is only for this (it needs no household and no data). Keep its password.
2. **Make a token.** In PowerShell, this puts a new random token on the clipboard without showing it:

   ```powershell
   $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
   Set-Clipboard (($b | ForEach-Object { $_.ToString('x2') }) -join '')
   ```

3. **Store three secrets on production.** Run each command from the repository folder and type or paste the value at the hidden prompt. Never put a value on the command line:

   ```bash
   aws amplifygen3 var set KEEPALIVE_TOKEN --secret -e production
   aws amplifygen3 var set KEEPALIVE_EMAIL --secret -e production
   aws amplifygen3 var set KEEPALIVE_PASSWORD --secret -e production
   ```

   Secrets take effect on the **next production deployment**. A push to `main` is one.
4. **Check the route** after that deployment. With the token still on the clipboard (or copied again from where you saved it):

   ```powershell
   $token = Get-Clipboard
   Invoke-WebRequest https://muntu.amplify.app/api/internal/keep-alive -Headers @{ Authorization = "Bearer $token" } -UseBasicParsing | Select-Object StatusCode, Content
   ```

   You should see `200` and `{"ok":true}`. Without the header you should see `401`.
5. **Create the job on cron-job.org** (free account):
   - **URL:** `https://muntu.amplify.app/api/internal/keep-alive`
   - **Request method:** `GET`
   - **Schedule:** once a day, for example at 05:17, with the time zone set to Africa/Lusaka.
   - **Request headers** (in the job's advanced settings): name `Authorization`, value `Bearer ` followed by the token.
   - **Notifications:** turn on the email alert for a failed run. A run counts as failed when the answer is not a `2xx` status, so `401`, `500` and `503` all raise it. The service gives each run 30 seconds.
   - Run the job once from the dashboard and check the execution history shows `200`.

The labels in the cron-job.org screens may differ slightly from the words above.

### What an alert means

- **`500`:** sign-in failed. The backend may be paused (run `aws amplifygen3 backend resume --app muntu`), or the keep-alive user or its password changed.
- **`503`:** a secret is missing. Set it and deploy again.
- **`401`:** the token in the job does not match `KEEPALIVE_TOKEN`.
- **No run at all:** the job is switched off, or cron-job.org is down.

To **change the token**, set `KEEPALIVE_TOKEN` again with `var set`, deploy, and change the header in the job.

### The GitHub workflow (for later)

`.github/workflows/keep-alive.yml` does the same sign-in check from GitHub Actions. It is **manual only** (`workflow_dispatch`) while the GitHub account cannot run Actions. When GitHub works again you can run it on a schedule by adding the `schedule` lines shown in the file. It needs these repository secrets: `KEEPALIVE_EMAIL`, `KEEPALIVE_PASSWORD` (and `CLEANUP_TOKEN` if the cleanup step is on), and these repository variables: `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`, `APP_URL`, and `CLEANUP_ENABLED` (set to `true` only when the demo cleanup route does real work). It uses no AWS credentials.
## Licence

MIT. See `LICENSE`.

### Short layout (added after review)

- "Already paid" is one compact table: a row per month, ticks for NAPSA, NHIMA and Workers' Compensation, and an "All" tick per row. "None were paid" and "Mark everything as paid" stay.
- Pay periods that arrive filled in show as one line ("K1,500.00 from April 2026 · Edit"). Added and edited periods stay open.
- Errors and the red "Please fix" box show only after the user changes something.
- The report shows the summary, then "Show month by month" (a closed `<details>`). Consecutive fully paid months merge into one line ("April–June 2026: all marked as paid"). Left-out gaps are grouped into month ranges per scheme.
- Print: the summary and one table (month, NAPSA, NHIMA, Workers' Compensation, month total) with a total row. The month by month detail does not print.
- Wording: "3 months marked as fully paid and 2 schemes in other months".
