# Hand-off: pay-runs
Written at Task 17 (2026-12-26).

## What is done
- **Data:** `employers.display_name`, `workers.is_guard`, `advances`, `pay_runs`, `payslip_shares`, the guards (frozen pay run, advances, share links), `finalise_pay_run()`, `add_worker_v2`, and the advance terms and cancelling migration. Nine migrations in all (two from household-records). The README ("Pay runs") lists every column, grant and rule.
- **App:** advances (with an agreed monthly repayment and cancelling), the pay-run form with the live engine preview and the minimum-wage check, finalising through a server action, the payslip page and its print layout, share links, and the public `/payslip/<token>` route with a strict policy.
- **Rules:** `rules/zm.ts` has the minimum wage, NAPSA (a rule per year and party), NHIMA, holiday pay, Workers' Compensation and the deduction limit verified by Esmada Zimba. Public holidays are not verified. `rules/zm.sources.md` is the checklist.
- **Tests:** 1,077 app tests and 592 engine tests pass offline.
- **Preview:** deployment from the last preview deploy at https://preview-cmti--muntu.amplify.app, 9 of 9 migrations applied, `npm run test:rls -- --confirm preview` passed 22 of 22 on it. Preview does **not** yet have the last three commits (the finalise buttons, the one-line rates note, the no-cap deduction rule); redeploy it.
- **Production:** `main` was pushed at `e9776c7` on 2026-12-26. The production deployment, its migration list, the `service_role` privilege query, `/health` and the keep-alive have **not** been checked yet (the AWS session had expired). Later commits are not pushed.

## What is not verified
- **Public holidays** (every one is `verified: false`). A payslip for a month where one was worked shows "Rate not verified" for it.
- **Rules still open:** the 2024 and 2027 NAPSA earnings ceilings (a gross-pay guard applies instead), the hourly minimum wage for short-term workers, holidays declared by statutory instrument (for example Women's Day), and Bill N.A.B. 76 of 2026 (25 October 2027). See `rules/zm.sources.md`.
- **The "no statutory cap" deduction rule** is held as the largest amount the engine can hold, because the engine's `maxDeduction` rule needs an amount. A clean "no cap" needs an engine change, which was not made.
- **Guard or watchperson holiday pay** says "rate not verified" (s.75(4)(b) uses 240 hours). The engine change is left for later.
- **`finalise_pay_run` through the deployed server action** was proved by privilege checks and by the browser test on preview, not by an automated check (it needs a signed-in browser).
- **Print:** checked in headless Chrome only (one A4 page for a heavy sample at 10pt: two pages is accepted). Not checked in other browsers.

## Production steps
1. A push to `main` deploys production and applies the migrations in order. A web rollback does not roll the database back.
2. `aws amplifygen3 migration list --env production` should show all 9 applied.
3. Run the privilege query on production (the preview answer: `service_role` has SELECT, INSERT and UPDATE on `pay_runs`, SELECT on `payslip_shares` and `workers`, and EXECUTE on `finalise_pay_run`; `authenticated` cannot execute it; `anon` has nothing).
4. Check `https://muntu.amplify.app` answers 200, and call the keep-alive route with its token.
5. Do **not** run `test:rls` against production. It refuses to.
6. Before the first real payslip link is shared, open one in a private window and confirm the headers (no-store, noindex, no-referrer and the policy).

## Follow-ups
- Edit and remove screens (a worker, a pay change), deleting an advance (today only cancelling), and a worker edit screen with the guard flag.
- Rate limiting on the public route.
- The keep-alive read.
- Arrears estimates, leave and final pay, the law guide.
- Plan a migration to drop the old `add_worker` once production uses `add_worker_v2` (and move `rls-check.mjs` off it).
- An engine change for a clean "no cap" and for the guard's 240-hour divisor.