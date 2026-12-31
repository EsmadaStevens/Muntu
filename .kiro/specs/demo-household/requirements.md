# Requirements: demo-household
Status: **approved** (2026-12-30): rate limits as proposed; cleanup **daily**; production once it passes on preview (aim: push by 2027-01-08); share links allowed, expiring with the demo. Added by the owner: every sample date relative to today, clearly made-up worker names, and one advance **not yet confirmed** so the WhatsApp step shows. Nothing is built. Needs one migration and new server code; both are described in `design.md` and nothing is applied until you approve.

## What it is
A "Try a sample household" button on the sign-in page. One tap gives the visitor a fresh, private household of made-up data, signed in, so they can try the app without an account. It is deleted after 24 hours.

## Requirements
**R1. Fresh and isolated.**
1. Every tap makes a new sign-in user and a new household that belongs to that user only. No two visitors share a demo.
2. A demo user sees only their own demo, under the same row level security as everyone else. No other household can see a demo, and a demo can see no other household.
3. The demo user is signed in at once. The address and the password are **never shown, stored or logged; they are sent once to the visitor's own browser to sign in** (option 1, approved 2026-12-30). Safeguards (owner, 2026-12-30): POST only; the `Origin` must be this site; `Cache-Control: no-store`; nothing in the logs (no address, no password, no request body); a random password of at least 32 characters and an unguessable address; the browser signs in at once and keeps the details in memory only, never in storage; the app offers no way to change the email or the password.

**R2. The sample data** (made up, Zambian names, dated relative to today):
1. Two workers: a regular cook on K1,500.00 basic with K200.00 transport (transport answer "yes", NAPSA "yes"); a gardener on K1,100.00 basic, started about 14 months ago, NAPSA "no", transport answer "not sure".
2. Final pay runs for each worker for the last two months, worked out by the same server code as a real finalise, so the payslips are real Muntu payslips.
3. One advance for the cook (K300.00, K100.00 a month, confirmed by the worker), with its first repayment in the latest pay run.
4. An arrears example: the gardener's arrears page shows an estimate straight away, because the worker started 14 months ago and NAPSA is "no".
5. Nothing that is not built: no leave, final pay, business employer or AI.

**R3. 24 hours.**
1. The household has `is_demo = true` and `expires_at` = creation time + 24 hours (the columns and the check already exist). The user cannot change either (no grant, as today).
2. Every page shows a banner: "Sample household. Made-up data. Deleted at 14:05 on 31 December." (the real time, Lusaka time).
3. After `expires_at` the demo user can read nothing (the existing policies already hide it), and its share links stop working.
4. A cleanup removes expired demos and their sign-in users once a day (owner, 2026-12-30). The access rules already hide an ended demo.

**R4. Rate limited.**
1. At most 3 demos an hour from one network address, and at most 200 a day in all. Over the limit the button says: "Too many sample households were made just now. Please try again later." Nothing is created.
2. The network address is never stored. Only a salted hash is kept, for at most 7 days.

**R5. Honest.** The banner and the sample data say "sample" and "made-up". Payslips of a demo carry "Sample, made-up data" in the heading and on paper. The wording scan applies.

**R6. Safe by default.** If anything fails half-way, nothing is left behind: the user and the household are removed, and the visitor sees "We could not make a sample household. Please try again." If the server's settings are missing, the button is not shown.

## Not in scope
Turning a demo into a real account, more than one demo per visit, choosing the sample data, demo data on the law guide (it is public already).

## Decisions I need from you
1. **Rate limits:** 3 an hour per address and 200 a day in all. OK?
2. **Cleanup schedule:** hourly, from cron-job.org (same as the keep-alive, with `CLEANUP_TOKEN`). OK, or daily?
3. **Production:** offer the button on production as well as preview? I suggest yes, once preview has run for a week.
4. **Share links in a demo:** allowed (they expire with the demo), or hidden in a demo? I suggest allowed, as it is a built feature.
