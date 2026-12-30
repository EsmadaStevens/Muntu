# Tasks: demo-household
Status: **draft, waiting for approval**. One commit each; `npm run build`, `npm run typecheck`, `npm test` before every commit. Nothing is pushed or deployed without your go-ahead.

- [ ] 1. Probe on preview: create a sign-in user from the server, start a session for it, delete it. Report before going on. No commit unless a small probe script is kept.
- [ ] 2. Migration and its static tests: `demo_slots`, `claim_demo_slot`, `create_demo_household`; service role only. Extend `npm run test:rls` (R1, R3, R4, RLS impact).
- [ ] 3. `src/server/demo.ts`: rate limit, user, household, pay runs through the finalise path, sign in, full rollback on failure. Tests with fakes for every step and every failure (R1, R2, R4, R6).
- [ ] 4. Screens: the button and messages on the sign-in page, the banner with the deletion time, "Sample, made-up data" on demo payslips, and the public payslip refusing an expired demo. Wording scan (R3, R5).
- [ ] 5. Cleanup route made real, with its tests (only demo users under the reserved domain are deleted), and the hourly cron-job.org setup in the README (R3.4).
- [ ] 6. README, hand-off, preview deploy and `test:rls` after your go-ahead.
