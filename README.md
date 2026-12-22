# Muntu

Muntu ("person" in Bemba) helps households in Lusaka, Zambia employ workers legally and fairly.

Status: sign-in, household set-up, and a worker list with an add-a-worker form. No pay runs or payslips yet.

## Structure

- `src/app/`: Next.js 16 (App Router) app. Server code lives in route handlers and server actions.
- `amplify.jsonc`: Amplify Gen 3 app and backend settings (managed Postgres, email sign-in).
- `migrations/`: SQL migrations. Each table's migration also adds grants, row level security and policies.
- `packages/engine/`: payroll engine, pure TypeScript with no runtime dependencies.
- `rules/`: the Zambian rules as data (`zm.ts`) and the checklist a person uses to verify them (`zm.sources.md`).
- `src/components/`, `src/lib/`: the household screens, and the plain logic behind them (money, dates, validation, the backend API, all user-facing words in `copy.ts`).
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

`rules/zm.ts` holds the rules the app uses (minimum wage, NHIMA, holiday pay, Workers' Compensation, public holidays) as data, typed from the engine. The app bundles it; nothing is stored in the database. **The minimum wage, NAPSA, NHIMA, holiday pay and Workers' Compensation are verified (by Esmada Zimba, 2026-12-21); the public holidays are not.** Above K37,000 gross a month the NAPSA rule is not used and the figure says "rate not verified", because its earnings ceiling is not confirmed. `rules/zm.sources.md` lists, for each rule, the figure, the source link, the section or page, the date it was copied, and what a person must check. It also lists what was **not found** (NAPSA), and what **starts mid-month and needs a decision**.

To verify a rule, a person:

1. Opens the source in `rules/zm.sources.md` and compares every figure and date with it.
2. Does what the "what to check" column says.
3. Sets `verified: true`, `verifiedAt` (the date, `YYYY-MM-DD`) and `verifiedBy` (their name) on that rule in `rules/zm.ts`. A test fails if a verified rule lacks any of these or an `https` source link, or if an unverified rule has them.

A rule that starts or ends in the middle of a month is not rounded. It stays out of `zm.ts` until someone decides.

### Tests

`npm test` runs the engine tests and the app tests. It needs no network and no AWS access. `npm run build` and `npm run typecheck` pass before each commit.

`npm run test:rls -- --confirm preview` is a separate script, not part of `npm test`. It checks on the **preview** environment that one user cannot see or change another user's rows. It needs the AWS CLI signed in (`aws login`), Docker (or Finch) running, or a psql 16+ named in `AWS_AMPLIFY_PSQL_BIN`, because its operator SQL and `db lint` run through psql, the preview environment deployed with the migrations, run from this repository folder (`npm run` does that), and a go-ahead, because it creates two test users and deletes them at the end. It refuses to run without `--confirm preview`, and it refuses to run against production. `npm run test:rls -- --list` prints the checks without running anything.

### Out of scope for now

Pay runs, payslips and share links, arrears estimates, AI and the law guide, edit and remove screens for workers and pay changes, demo household creation and cleanup, business employers in the screens, leave balances, advances, offline caching and the service worker.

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
