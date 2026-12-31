# Hand-off: what is unfinished

Written 2026-12-31, when `main` was pushed with the final polish. Each feature also has its own notes in `.kiro/specs/<feature>/handoff.md`; this page lists what is still open across the app, and who it waits on.

## Waiting on the owner
- **Production secrets for the sample household.** `DEMO_IP_SALT` (16 characters or more) and `CLEANUP_TOKEN` on production, each with `aws amplifygen3 var set <NAME> --secret -e production` (the value at the hidden prompt), then a deploy. Without `DEMO_IP_SALT` the "Try a sample household" button is not shown.
- **The daily cleanup job.** cron-job.org, once a day: `POST https://muntu.amplify.app/api/internal/cleanup-demos` with `Authorization: Bearer <CLEANUP_TOKEN>`. Ended samples are hidden at once by the access rules; the job removes their rows. Preview has no job: `node scripts/demo-purge.mjs --confirm preview` empties it by hand.
- **The keep-alive check with its token.** `curl -H "Authorization: Bearer <KEEPALIVE_TOKEN>" https://muntu.amplify.app/api/internal/keep-alive` should answer 200.
- **Approvals in the law guide.** All 16 section summaries (13 from the Employment Code Act, 3 from SI 49) are drafts, so only the text of the law shows. NHIMA in How to register is a draft too (only "Check with NHIMA…" and its website show). Approve in `src/law/entries.ts` and `src/law/register.ts` (status, approvedBy, approvedAt).
- **An official copy of the Employment Code Act.** The one in `law/pdfs/` is a third-party copy. Swap it, run `node scripts/extract-law.mjs`, run the tests.
- **The Stitch mockup** was not received; the look follows the written briefs only.

## Known limits (by decision, or not built yet)
- **Guard or watchperson holiday pay** (s.75(4)(b), 240 hours) says "rate not verified"; the engine holds 208 hours only.
- **Recorded, not used:** the K5.29 hourly minimum (for short-term jobs), wages due on the last day of the month (SI 49 4(3)(a)), separation benefits and the no-double rule with gratuity (para 5), the rations and piece-work exclusions. See `rules/zm.sources.md`, "Recorded for later".
- **Rates to watch:** the NAPSA 2027 ceiling is not announced (a guard withholds NAPSA above K37,236.00 gross); NHIMA may move to gross pay in 2027 (unconfirmed); the public holiday list is not verified.
- **Not built:** offline use of `/law`; removing a worker or a pay change; editing a worker's name or start date; leave balances; final pay; business employers; turning a sample household into a real account.
- **The deploy's own database lint** did not run on this machine (it needs the local backend image or a psql 16+). `npm run test:rls` runs `db lint` on preview and passes.
- **`npm audit`** reports 4 high findings in the auth library chain (`better-auth` through `@aws-amplifygen3/auth-js`). They come with the platform SDK; update it when a fixed version is published.

## How to check the app
- `npm run build`, `npm run typecheck`, `npm test` (app and engine).
- `npm run test:rls -- --confirm preview` (needs `aws login`): 23 checks on preview, including the sample household.
- `$env:AWS_REGION='eu-north-1'; node scripts/demo-smoke.mjs --confirm preview`: the deployed sample-household route, its refusals and the rate limit; it removes what it made.
