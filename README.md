# Muntu

Muntu ("person" in Bemba) helps households in Lusaka, Zambia employ workers legally and fairly.

Status: early scaffold. Sign-in only.

## Structure

- `src/app/`: Next.js 16 (App Router) app. Server code lives in route handlers and server actions.
- `amplify.jsonc`: Amplify Gen 3 app and backend settings (managed Postgres, email sign-in).
- `migrations/`: SQL migrations. Each table's migration also adds grants, row level security and policies.
- `packages/engine/`: payroll engine, pure TypeScript with no runtime dependencies.
- `scripts/keep-alive.mjs` and `.github/workflows/keep-alive.yml`: keep the backend from pausing.

This project uses the new Amplify (`aws amplifygen3`), not Amplify Gen 2.

## Develop

Needs Node.js 22.12 or later, the latest AWS CLI v2, and Docker or Finch for the local backend.

```bash
npm install
aws amplifygen3 local run   # starts the local backend and the dev server
npm test
```

## Keep-alive workflow

On the Basic plan, Amplify pauses a backend after 7 days without use. The workflow
`.github/workflows/keep-alive.yml` signs in as a test user, then calls a token-protected
route that deletes expired demo accounts. A failed run emails the repository owner.
It runs every day at 03:17 UTC (05:17 in Lusaka) and on demand. For now the check is a sign-in as a dedicated keep-alive user.
Once the household tables are on production it will also read from them. It uses no AWS credentials.
The cleanup step is off until you set the repository variable `CLEANUP_ENABLED` to `true`.

Repository **secrets** (Settings > Secrets and variables > Actions > Secrets):

| Secret | What it is |
|---|---|
| `KEEPALIVE_EMAIL` | Email of a dedicated test user on the deployed backend |
| `KEEPALIVE_PASSWORD` | That user's password |
| `CLEANUP_TOKEN` | Bearer token for `/api/internal/cleanup-demos`. Set the same value as the Amplify secret `CLEANUP_TOKEN` (`aws amplifygen3 var set CLEANUP_TOKEN --secret`) |

Repository **variables** (not secret):

| Variable | What it is |
|---|---|
| `AMPLIFY_BACKEND_URL` | The deployed backend URL |
| `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | The deployed backend's publishable key |
| `APP_URL` | The deployed site's URL, without a trailing slash |
| `CLEANUP_ENABLED` | Set to `true` to turn on the demo-cleanup step. Leave it unset until the cleanup route does real work |

## Licence

MIT. See `LICENSE`.
