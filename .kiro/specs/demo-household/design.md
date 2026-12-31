# Design: demo-household
Status: **approved** (2026-12-30), with these changes from the build:
- **Signing in (option 1):** `POST /api/demo` (a route handler, so the Origin, the method and the headers are checked in one place) answers once with the address and password; the browser signs in with the existing sign-in and drops them. The task 1 probe showed a server cannot hand a session to the browser.
- **demo_accounts:** a second server-only table lists the sign-in users made for a sample, with their end time. The cleanup deletes only users listed there (not by email domain), so a real user can never be removed and a changed email changes nothing.
- **Cleanup daily**, not hourly.
- **Payslips** say "Sample household (made-up data)" through the household's name, which every payslip already carries (screen, print and the public page); the worker names end in "Sample".
- **Links:** a trigger caps a link of a sample household at the household's end, and the public route also refuses a link once its sample household has ended.

## Flow
1. The sign-in page shows "Try a sample household" (only when the server says the feature is configured).
2. The button calls a **server action** `createDemo()` (Next.js, server only, in `src/server/demo.ts`). The browser sends nothing but the request.
3. `createDemo()`:
   1. **Rate limit**: hashes the caller's address (`x-forwarded-for`, first value) with `DEMO_IP_SALT` (an Amplify secret) and calls `public.claim_demo_slot(p_ip_hash)`, which counts and records in one statement and refuses over the limit. Refused: return the "too many" message, create nothing.
   2. **User**: creates a sign-in user with a random address under a reserved domain (`demo-<random>@demo.muntu.invalid`) and a random 32-byte password, through the auth API. Nothing is logged.
   3. **Household and data**: `adminClient()` calls `public.create_demo_household(p_owner_id, p_today)` once. It inserts the employer (`is_demo = true`, `expires_at = now() + interval '24 hours'`), the two workers, their pay changes and the advance, in one transaction, and returns the ids.
   4. **Pay runs**: for each worker and each of the last two months, the server builds the pay run with `buildPayRun` and finalises it through the existing `finalise_pay_run()` path (service role), exactly as a real finalise does. The latest cook run takes the advance's first K100.00. The confirmation of the advance is set in the same function as the advance.
   5. **Sign in**: signs the new user in on the server and sets the session cookie the same way the sign-in form does, then redirects to `/`.
   6. **On any failure** after step 2: deletes the user (the household cascades), records nothing else, and returns the plain failure message.
4. Task 1 is a probe: the backend's auth admin API (create user, delete user, start a session from the server) is confirmed on preview before anything else is built. If the server cannot start a session for the user, I stop and report, and the fallback is a one-time sign-in link handled by the same server action.

## Database (one migration, `2027..._demo_households.sql`)
- **`public.demo_slots`** (`id`, `ip_hash text not null`, `created_at timestamptz not null default now()`). Row level security on, **no policy and no grant** to `authenticated` or `anon`: only `service_role` reaches it.
- **`public.claim_demo_slot(p_ip_hash text) returns boolean`**: `security invoker`, empty `search_path`, execute for `service_role` only. Locks the table briefly (`lock table ... in share row exclusive mode`) so two taps cannot both pass, counts rows for the hash in the last hour and all rows in the last 24 hours, inserts one row and returns true only under both limits.
- **`public.create_demo_household(p_owner_id text, p_today date) returns jsonb`**: execute for `service_role` only. The only way to set `is_demo` and `expires_at`. It refuses an owner who already has a household (the unique key does this too).
- **Nothing changes for `authenticated`**: no new grant, no new policy, and the existing policies stay as they are.

## Cleanup
The stub route `POST /api/internal/cleanup-demos` (bearer `CLEANUP_TOKEN`, already fail-closed) becomes real:
1. With `adminClient()`, select employers where `is_demo and expires_at < now()`, at most 500 a call.
2. For each: delete the employer (workers, pay changes, advances, pay runs and share links cascade), then delete its sign-in user. A user is deleted only if its address is under the reserved demo domain and its household was a demo, so a real user can never be removed by this route.
3. Delete `demo_slots` rows older than 7 days.
4. Return counts only: `{ deleted: n, slotsRemoved: m }`.
cron-job.org calls it hourly. Between expiry and cleanup the rows exist but nobody can read them.

## RLS impact
- **No change to existing policies.** The employers policies already hide a household after `expires_at`, and every child table (workers, pay changes, advances, pay runs, share links) is visible only through a visible parent, so an expired demo disappears for its own user at once.
- **The public payslip route** reads with the service role, so it does not see `expires_at`. It gains one check: a share link of a demo household whose `expires_at` has passed is "expired". (A share link's own expiry is also capped at the demo's.)
- **New objects are service-role only**: `demo_slots` has no grant; both functions are revoked from `public`, `anon` and `authenticated`.
- **`npm run test:rls` gains:** a signed-in user and `anon` cannot call either function, cannot read or write `demo_slots`, and cannot set `is_demo` or `expires_at`; a demo user sees only their own demo; B sees nothing of it; after its `expires_at` (set in the past by the operator in the test) the demo user reads nothing and its share link is refused; the cleanup removes it and its user and leaves a real household alone.

## Screens
- Sign-in page: the button and its failure and "too many" messages.
- `AppShell`: the existing "Sample household" badge becomes the banner with the deletion time (Lusaka time, `Africa/Lusaka`).
- Payslip (screen, print and public page): "Sample, made-up data" when the household is a demo.

## Secrets
`DEMO_IP_SALT` (new), `CLEANUP_TOKEN` (exists). Never printed.

## Alternatives considered
- **One shared demo household:** rejected; visitors would see each other's changes.
- **Seeding in the browser:** rejected; the browser cannot set `is_demo` and should not be trusted to.
- **Rate limit by active demos only (no table):** simpler, but one address could take all 200. Kept as the fallback if you want no new table.
