# Muntu

Muntu ("person" in Bemba) helps households in Lusaka, Zambia employ workers legally and fairly.

Status: early scaffold. Sign-in only.

## Structure

- `src/app/`: Next.js 16 (App Router) app. Server code lives in route handlers and server actions.
- `amplify.jsonc`: Amplify Gen 3 app and backend settings (managed Postgres, email sign-in).
- `migrations/`: SQL migrations. Each table's migration also adds grants, row level security and policies.
- `packages/engine/`: payroll engine, pure TypeScript with no runtime dependencies.
- `src/app/api/internal/keep-alive/`: the keep-alive route that cron-job.org calls every day. `scripts/keep-alive.mjs` and `.github/workflows/keep-alive.yml` do the same check from GitHub (manual only for now).

This project uses the new Amplify (`aws amplifygen3`), not Amplify Gen 2.

## Develop

Needs Node.js 22.12 or later, the latest AWS CLI v2, and Docker or Finch for the local backend.

```bash
npm install
aws amplifygen3 local run   # starts the local backend and the dev server
npm test
```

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
