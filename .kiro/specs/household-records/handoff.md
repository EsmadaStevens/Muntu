# Hand-off: household-records

Written at the end of Task 19. Nothing here has been pushed or put on production.

## What is done

- **Database:** `employers`, `workers`, `pay_changes` with row level security, column-level grants and cascades, and `add_worker` (one worker plus its first pay change, all or nothing). Two migration files, applied on **preview**.
- **Rules:** `rules/zm.ts` has 26 rules, every one `verified: false`. `rules/zm.sources.md` lists each with its source, and what was not found or is undecided.
- **App:** sign-in gate, one-time household set-up, dashboard, worker list, and "Add a worker" with a live minimum-wage check. All words are in `src/lib/copy.ts`.
- **Tests:** 512 app tests and 592 engine tests pass offline. Build, typecheck and the adapter build pass from a clean `npm ci`.
- **Preview:** deployment `oqmtl5l2pt` at https://preview-cmti--muntu.amplify.app. Backend READY, 2 migrations applied, `/health` 200.
- **RLS check on preview:** `npm run test:rls -- --confirm preview` passed 14 of 14 checks on its first run, with no fix needed. Both test users were deleted, and a follow-up query found no rows and no test users left.

## What is not verified

- **Every rule.** The app shows "rate not verified" wherever a figure depends on one. A person must check each rule against `rules/zm.sources.md` before setting `verified: true`, `verifiedAt` and `verifiedBy`.
- **SI 49 of 2023 (minimum wage K1,100):** the PDF is a scan. The amount and the 1 January 2024 start were read only through quoted text. Whether a later order replaced it is not confirmed. Someone who handles this is checking it.
- **Public holidays:** only the Schedule of the Public Holidays Act, for 2026 and 2027. Women's Day and days declared by statutory instrument are missing, and 25 October 2027 (Independence Day moved to Monday) waits on Bill N.A.B. 76 of 2026.
- **Holiday pay** starts 2020-01-01 and **Workers' Compensation** starts 2021-04-01. Both start months are the owner's choice, not dates in the sources.
- **NHIMA** comes from NHIMA's brochure, not from the law.
- **NAPSA** is not in the rules. It waits for the earnings ceiling and a start date. Its requirement is listed, so the app says "rate not verified" for it.
- **Not yet looked at on a phone.** The owner still has to open the preview pages on a phone.
- **Production** has none of this. `Last used` for the app was 2026-12-20 17:15 before the preview deploy.

## Production steps (when you decide)

1. Push `main`. A push to `main` deploys **production** and **applies both migrations to the production database**. A web rollback does not roll the database back.
2. Watch the deployment (`aws amplifygen3 deployment get -e production`), then `aws amplifygen3 migration list --env production` should show 2 applied.
3. Sign in on https://muntu.amplify.app, set up the household and add a worker. Delete that test data afterwards if you do not want it.
4. Do **not** run `test:rls` against production. It refuses to.
5. Check the cron-job.org keep-alive still answers `200` after the deployment.

## Fixed or learned while running on preview

- The RLS script needs Docker (or psql 16+) for its operator SQL. The first run pulls an image. This is now in the README.
- Run from outside the repository folder, the CLI looks for an app named after the folder. `npm run test:rls` runs from the repo, so it is fine.
- `deploy` printed "Security lint NOT run" because no psql image was ready. The RLS script's own `db lint` check passed.

## Follow-ups

- Edit and remove screens for workers and pay changes.
- "Add a pay change". It must enforce the "not before the start month" rule itself (for example with a trigger). Today only `add_worker` and the form do.
- Make the keep-alive read `employers` as well as sign in, so a database that cannot be read also raises an alert.
- Demo household creation and cleanup. The fields and the expiry rule exist; the feature does not.
- Law guide without AI, then pay runs and payslips.
- Decide the open rules items in `rules/zm.sources.md`, and give NAPSA its figures.
