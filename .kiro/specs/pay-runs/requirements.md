# Requirements: pay-runs

Status: **approved**, with two changes (D2: finalising runs the engine on the server; D13: an optional household display name) and two confirmations (D12: employer shares and total cost stay on the worker's copy; part months: pre-fill and edit with a hint). The design comes next, then the tasks.

## Introduction

A household head can record advances paid to a worker, work out a month's pay with the payroll engine, freeze that month as a **final pay run**, and give the worker a plain **payslip**. The payslip can be printed, saved as a PDF from the browser, or shared through a link that expires and can be revoked.

This feature adds three tables (`advances`, `pay_runs`, `payslip_shares`) behind row level security, one database trigger that makes a final pay run permanent, a pay-run flow, a payslip page, and a public payslip route that opens one payslip from a random token.

It builds on `household-records` (households, workers, pay changes, `rules/zm.ts`, the add-worker form and the wording tests). The engine (`@muntu/engine`) calculates every figure. This feature only collects the inputs, calls the engine, stores the answer and shows it.

Steering rules this spec follows:
- **Code calculates every number.** The payroll engine produces wages, contributions, holiday pay, advance deductions and net pay. No screen, route or AI computes or rounds a kwacha amount itself. (claims-and-safety)
- **A payslip is never proof.** It is an **"employer-signed record"**. A payment reference is a **"payment reference"**, never "proof of payment". The app never says a figure is "official", "verified" (except the exact phrase "rate not verified"), "guaranteed", "compliant" or "correct", and never says it files with, connects to or is approved by NAPSA, NHIMA, ZRA, the Workers' Compensation Fund or the Ministry of Labour. Say "calculated using the rules dated ...".
- **Advances are three separate things:** the money advanced, the worker's acknowledgement that they received it, and the deduction from wages. Acknowledging receipt is not agreement to any deduction. If an advance cannot be deducted in full, the balance carries forward and the app never deducts more than the engine allows.
- **Payslip links:** cryptographically random token, **only a hash of the token is stored**, no personal information in the URL, expiry and revocation enforced on the server, one token opens one payslip only, and the employer can revoke it.
- **Each record belongs to one employer account.** No query may return another account's data. Foreign keys on employer-owned tables use `ON DELETE CASCADE`.
- Schema changes are SQL migrations with grants, RLS and policies in the same file. Never disable RLS, never use `USING (true)` on private data, no `SECURITY DEFINER` on these tables or policies.
- No NRC numbers, ID photos, bank details or **phone numbers**. The WhatsApp links contain text only.
- Money is whole ngwee. Plain English, short sentences, `K1,300.00`.
- Browser code gets only the publishable key. A preview deploy, the RLS script and any production step each need your separate go-ahead. I will not push.

## Glossary

- **Advance**: money the employer gave a worker before pay day. One row in `advances`.
- **Acknowledgement**: the date the employer records that the worker confirmed receiving an advance. It is the employer's record, not a fact the app checked.
- **Outstanding advance**: the amount of an advance not yet deducted in a final pay run (the advance amount minus what final pay runs deducted).
- **Pay run**: one worker's pay for one month. One row in `pay_runs`, either **draft** (editable) or **final** (frozen).
- **Frozen result**: the engine's complete answer stored with a final pay run, with the rules it used.
- **Payslip**: the page that shows a final pay run's frozen result.
- **Share link**: a link to one payslip, made from a random token. One row in `payslip_shares` stores the token's SHA-256 hash.
- **Rate not verified**: the engine's honest answer when a rule is missing or not yet checked by a person. The figure is empty, never guessed.
- **Rules file**: `rules/zm.ts`, bundled with the app. Every rule is `verified: false` today, so most totals will say "rate not verified" until a person verifies the rules.

## Decisions I need from you

The requirements below assume my recommendation.

| # | Question | My recommendation |
|---|---|---|
| D1 | How is the outstanding amount of an advance known? | **Derive it.** Outstanding = advance amount minus the `deducted` amounts for that advance in all **final** pay runs' frozen results. No stored balance column that could drift. The advance's amount and date cannot be changed once logged. The alternative is a fourth table of deductions. It is queryable, but it adds a table that must always match the frozen result. |
| D2 | Where does the engine run, and who is trusted? | **Approved with a change.** The browser runs the engine for the **preview**, which is display only. **Finalising goes through a server action** that takes only the employer's inputs, reads the worker and the outstanding advances from the database itself (as the signed-in user, so RLS applies), **reruns the engine on the server** with the bundled rules, and stores **the server's result**. The server never accepts a result from the browser. The database still stores what the signed-in employer's own request produced, so this remains an **employer-signed record**. The consistency test (preview and server give the same figures for the same inputs) stays, and a second test proves the browser's own figures cannot change what is stored. The public payslip route only reads and displays stored data. It never recalculates. |
| D3 | Are drafts stored? | **Yes.** A draft row can be saved and edited. There is **one pay-run row per worker per month** (`unique (worker_id, month)`), so "one final pay run per worker per month" holds by construction and a second tab cannot make a second one. A draft can be deleted. A final cannot. |
| D4 | What does "a trigger blocks any change to a final pay run" include? | **Update and direct delete of a final row are refused, for every database role, including the operator and the service role.** A final row can never go back to draft. The only way it disappears is when its worker, household or sign-in user is deleted (the cascade, which the rest of the app already relies on for account removal and demo cleanup). I will prove the cascade still works in the RLS script. There is no "delete a final payslip" button. Deleting a worker is a later feature. |
| D5 | Variable lists (holidays worked, other pay, other deductions): columns or JSON? | **`jsonb` arrays** on `pay_runs`, with database checks for type and length (at most 40 items). The household-records choice of fixed columns fits fixed allowance names. These lists have any number of items. The app validates every item and the engine validates again. |
| D6 | What is frozen on finalising? | The **inputs** (basic, other pay, holidays worked, other deductions, advance amounts taken in), the engine's **full result**, `rule_ids_used`, and a **copy of each rule object used** (id, name, kind, figures, effective dates, `verified`, `sourceUrl`). The copy is needed because the rules file will change, and the engine's frozen recalculation needs the exact rules. A rule that was unverified when the payslip was frozen still says "rate not verified" on it later, even after a person verifies the rule. A frozen result is never recalculated for display. |
| D7 | Which months can a pay run be for? | **From the worker's start month up to the current month.** Not a future month. Part months are **not prorated** by the engine, so the form pre-fills basic pay and allowances from the pay in force and the employer can change them for that month. What was used is shown on the payslip. |
| D8 | Where is the share token made? | **In the browser** (`crypto.getRandomValues`, 32 bytes, base64url). The browser stores only the SHA-256 hash, through the normal RLS insert. The token itself never reaches a database or a server log until someone opens the link. It is shown **once**. To send it again, the employer makes a new link. Expiry (30 days) is set by the database default and checked again by the route. |
| D9 | How does the public route read another user's payslip? | A **server route** (`/payslip/<token>`) hashes the token and reads with a **`service_role` client** (server only, the `awsCredentialsProvider` pattern in tech.md). No `SECURITY DEFINER` function. The route is the only code that uses that access, and it reads exactly the payslip row its token row points to. I must confirm on preview that the hosting server can connect as `service_role`. If it cannot, I stop and report before designing around it. |
| D10 | What does the public route say when a link is wrong, expired or revoked? | **The same plain page and the same status (404) for all three**, so a visitor cannot tell a wrong guess from a revoked link. The employer's own screen shows the real state (active, expired, revoked). The page is `no-store`, `noindex` and sends `Referrer-Policy: no-referrer`. |
| D11 | Can an advance be edited or deleted? | **No screens in this spec.** After logging, only the acknowledgement date can be set (once), by column grant. Amount, date and note are fixed, because final pay runs depend on them. Deleting or correcting an advance comes in a later spec with its own rules. |
| D12 | Does the shared payslip show the employer's share of contributions? | **Approved: yes.** Employer shares are separate lines labelled "Paid by the employer, not taken from your pay", and the employer's total cost is also shown on the worker's copy. |
| D13 | The employer's name on the payslip. | **Approved with a change.** `employers` gets an optional **`display_name`** (employer-entered, for example "Zimba household", 1 to 60 characters, or empty). It is asked for in the set-up step and can be edited afterwards on the dashboard. The payslip shows it, **frozen on the pay run** (with the worker's name and role) when the pay run is finalised, so a later edit never changes an old payslip. With no display name, the payslip says "Employer" and nothing else. |
| D14 | The banned-words scan and the phrase "rate not verified". | The scan bans **"official", "proof", and "verified" except inside the exact phrase "rate not verified"**, plus the words banned already. Test sentences prove the scan still catches "This record is verified" and "official payslip". |
| D15 | How many share links can one payslip have? | **At most 5 active (not expired, not revoked) at a time.** A sixth needs one revoked first. It limits clutter and abuse. |
| D16 | The RLS script. | **Extended** to the three new tables (isolation, the frozen trigger, cascade through the trigger, share-token rows), and it also calls the deployed `/payslip/<token>` route on preview with a valid, a wrong, a revoked and an expired token. It stays preview-only and needs its own go-ahead to run. |

## Requirements

### Requirement 1: Data model

**User story:** As a household head, I want advances, pay runs and payslip links stored safely, so that I can come back to them and nothing changes behind my back.

#### Acceptance criteria
1. THE `advances` table SHALL have: `id`, `worker_id`, `amount_ngwee`, `date_given`, `note`, `acknowledged_on`, `created_at`.
   1. `worker_id` SHALL reference `workers(id)` with `ON DELETE CASCADE`, and SHALL be indexed.
   2. `amount_ngwee` SHALL be a `bigint not null`, at least 1 and at most 9007199254740991.
   3. `date_given` SHALL be a real date not before 1990-01-01 and not after the day it is saved.
   4. `note` SHALL be text of 0 to 200 characters (default empty).
   5. `acknowledged_on` SHALL be a nullable date. WHEN set, it SHALL NOT be before `date_given` and SHALL NOT be after the day it is saved.
2. THE `pay_runs` table SHALL have: `id`, `worker_id`, `month`, `status`, `basic_ngwee`, `other_pay`, `holidays_worked`, `other_deductions`, `payment_reference`, `advances_taken_in`, `result`, `rules_used`, `rule_ids_used`, `employer_name`, `worker_name`, `worker_role`, `finalised_at`, `created_at`.
   1. `worker_id` SHALL reference `workers(id)` with `ON DELETE CASCADE`, and SHALL be indexed through the unique key in criterion 2.3.
   2. `month` SHALL be a date that is the first day of a month. `status` SHALL be `'draft'` or `'final'`, default `'draft'`.
   3. The pair (`worker_id`, `month`) SHALL be unique, so there is one pay run, draft or final, per worker per month (D3).
   4. `basic_ngwee` SHALL be a `bigint not null`, 0 to 9007199254740991.
   5. `other_pay`, `holidays_worked`, `other_deductions` and `advances_taken_in` SHALL be `jsonb` arrays, default `[]`, each at most 40 items (D5). `payment_reference` SHALL be nullable text of 1 to 40 characters.
   6. `result`, `rules_used`, `rule_ids_used`, `worker_name`, `worker_role` and `finalised_at` SHALL be null while the status is `draft`, and SHALL all be set when it is `final`, enforced by a check. `employer_name` SHALL be nullable (the employer may have no display name) and SHALL be null while the status is `draft`. These columns freeze what the payslip shows (D13).
3. THE `payslip_shares` table SHALL have: `id`, `pay_run_id`, `token_hash`, `expires_at`, `revoked_at`, `created_at`.
   1. `pay_run_id` SHALL reference `pay_runs(id)` with `ON DELETE CASCADE`, and SHALL be indexed.
   2. `token_hash` SHALL be 64 lowercase hex characters (a SHA-256 hash), enforced by a check, and SHALL be unique and indexed. The token itself SHALL NOT be stored anywhere.
   3. `expires_at` SHALL default to 30 days after creation. `revoked_at` SHALL be null until the employer revokes the link.
   4. A share SHALL be allowed only for a pay run whose status is `final`, enforced by the database.
4. Keys SHALL be `uuid` with a random default. THE tables SHALL be in the `public` schema.
5. THE `employers` table SHALL get one new nullable column, `display_name`: text of 1 to 60 characters after trimming, or null. A user SHALL be able to insert and update it (`insert (employer_type, display_name)` and `update (employer_type, display_name)`); the grants on `owner_id`, `is_demo` and `expires_at` stay as they are. The migration SHALL only add the column. The household-records column allowlists (its static migration test and `scripts/rls-lib.mjs`) SHALL be updated for it in the same commit.
6. THE tables SHALL NOT have any column for a phone number, an NRC number, an identity document or photo, a bank detail or an address. A test SHALL compare each table's columns with the exact lists above (and the `employers` list plus `display_name`), so that adding any other column fails the test.

### Requirement 2: Row level security and grants

**User story:** As a household head, I want to be sure nobody else can see or change my advances, pay runs or payslip links.

#### Acceptance criteria
1. RLS SHALL be enabled on all three tables, stated in the migration.
2. `anon` SHALL have no grant on any of the three tables. A signed-out request SHALL be refused.
3. EVERY policy SHALL be `to authenticated`, with one policy per operation. No policy SHALL use `true`, and no table, policy or function in this feature SHALL use `SECURITY DEFINER`. Policies SHALL write `auth.uid()` as `(select auth.uid())` where it appears.
4. THE policies SHALL follow the **visible parent** pattern of household-records: an `advances` or `pay_runs` row is visible and writable only if its worker is visible, and a `payslip_shares` row only if its pay run is visible. Insert and update policies SHALL also check the new row (`WITH CHECK`).
5. THE grants for `authenticated` SHALL be only what the app needs:
   1. `advances`: `select`; `insert (worker_id, amount_ngwee, date_given, note)`; `update (acknowledged_on)`. No delete (D11).
   2. `pay_runs`: `select`; `insert (worker_id, month, basic_ngwee, other_pay, holidays_worked, other_deductions, payment_reference)`; `update` on those input columns (not `worker_id` or `month`) only; `delete`. **A signed-in user SHALL have no grant on `advances_taken_in` (the server reads the outstanding advances itself), and none on `status`, `result`, `rules_used`, `rule_ids_used`, `employer_name`, `worker_name`, `worker_role` or `finalised_at`**, so a browser can never write a result or make a pay run final. Only the finalise server action writes them, through server-only access, and only after it has proved with the user's own token that the worker is theirs (R6.10). The database function that freezes a pay run SHALL be executable by that server-only role and by no other. `delete (the trigger refuses it for a final row).
   3. `payslip_shares`: `select`; `insert (pay_run_id, token_hash)`; `update (revoked_at)`; no delete. `expires_at` SHALL NOT be chosen by the user.
6. WHEN a demo household's `expires_at` has passed, THE owner SHALL NOT be able to read or write any advance, pay run or share under it, because the parents are no longer visible.
7. THE migration SHALL pass the platform's lint with no error-level finding.

### Requirement 3: A final pay run never changes

**User story:** As a household head, and as a worker, I want a finalised payslip to stay exactly as it was, so that it can be trusted as the employer's record of that month.

#### Acceptance criteria
1. A database trigger on `pay_runs` SHALL refuse any `UPDATE` of a row whose current status is `final`, whatever column is changed and whoever asks, including the operator and the service role (D4). The refusal SHALL use a message the app turns into a plain sentence.
2. THE trigger SHALL refuse any direct `DELETE` of a row whose status is `final`.
3. THE trigger SHALL refuse an update that sets status back from `final` to `draft` (covered by criterion 1), and SHALL refuse an insert that creates a row already `final` without the frozen columns set (covered by the check in R1.2.6).
4. WHEN a worker, a household or a sign-in user is deleted, THE final pay runs under it SHALL be deleted with it, and the deletion SHALL NOT fail because of the trigger (D4). A draft SHALL be deletable directly.
5. A change to a payslip share (revoking it) SHALL be allowed, because it does not change the pay run.
6. THE trigger SHALL be a plain `security invoker` function with `search_path` set to an empty value and every name schema-qualified.

### Requirement 4: Migrations

**User story:** As the developer, I want the schema applied the same way everywhere.

#### Acceptance criteria
1. THE schema SHALL be created only by new SQL files in `migrations/`, named by the platform's timestamp convention, after the two applied household-records files. Applied files SHALL NOT be edited.
2. EACH table's migration SHALL contain the table, indexes, grants, `enable row level security` and policies in the same file. The trigger and any functions SHALL be in their own file.
3. THE migrations SHALL create objects only. They SHALL NOT drop, truncate or retype anything.
4. A static test SHALL read the migration files and fail on: a table without `enable row level security`, a grant to `anon`, a foreign key without `on delete cascade`, a policy using `using (true)`, `security definer`, a missing frozen trigger, or a column outside the allowlists in R1.
5. THE migrations SHALL reach **preview first**. They reach production only with your explicit go-ahead. A push to `main` applies them to production, so I will not push until you say.

### Requirement 5: Advances

**User story:** As a household head, I want to log an advance, ask the worker to confirm they received it, and have the rest come off their pay in the right month.

#### Acceptance criteria
1. A page for one worker SHALL list their advances: date given, amount (`K500.00`), note, the acknowledgement status, and how much is still outstanding.
2. THE "Log an advance" form SHALL ask for the worker (when started from the list), amount, date given (default today) and an optional note of at most 200 characters. It SHALL NOT ask for a phone number or any bank or mobile-money detail.
3. Amounts SHALL be read with the existing exact kwacha parser. THE form SHALL reject zero, negatives, letters, more than two decimals and values above the largest safe integer, each with a plain message that names the field. A date in the future or before 1990-01-01 SHALL be rejected. All problems SHALL show together, with focus on the first.
4. WHEN the advance is saved, THE app SHALL show a **"Send the worker a WhatsApp message to confirm"** button. It SHALL open a `https://wa.me/?text=<message>` link, with the message URL-encoded. THE link SHALL contain **no phone number**, and no phone number SHALL be stored. THE employer chooses the chat in WhatsApp.
5. THE pre-filled message SHALL be plain English, short, and SHALL contain: the worker's first name, the amount, the date, and the request to reply "YES" if they received it. It SHALL state the terms (the agreed monthly repayment, or "to be repaid from your next pay") and ask for a YES to receipt and to those terms; it SHALL NOT say that a reply agrees to no deduction. (Changed 2026-12-26.) It SHALL contain no link to the app and no other personal data.
6. THE employer SHALL be able to record the acknowledgement date once, after the worker replies. WHILE it is set, THE app SHALL show **"Employer says the worker confirmed receipt and agreed to the terms on <date>."** (Changed 2026-12-26.) It SHALL never say the advance is "verified", "confirmed by the worker" as a fact, or "approved".
7. THE outstanding amount of an advance SHALL be its amount minus what final pay runs deducted for it (D1). It SHALL never be negative. The three facts (advanced, acknowledged, deducted) SHALL be shown separately.
8. WHILE saving, THE save button SHALL be disabled and say "Saving...", so a double tap cannot log two advances. WHEN saving fails, THE form SHALL keep what was typed and show a plain sentence without a code.
9. THE advances page SHALL load with the user's own token only and SHALL NOT filter by employer in the browser as a substitute for RLS.

### Requirement 6: The pay-run flow

**User story:** As a household head, I want to pick a worker and month, check the figures, and freeze them, so that I have a payslip I can give the worker.

#### Acceptance criteria
1. THE flow SHALL start from a worker and a month. The month SHALL be a month and year pair from the worker's start month to the current month (D7). A worker with a final pay run for that month SHALL open that payslip instead of a new draft.
2. THE form SHALL pre-fill **basic pay** and the **allowances** from the pay in force for that month, using the existing `payInForce` helper, and let the employer change them for the month. Beside those fields it SHALL show the hint **"Change this if they worked part of the month."** The engine does not prorate, so the figures entered are the figures used. WHEN no pay is in force for the month, THE form SHALL say so and leave the fields empty.
3. THE form SHALL ask for: holidays worked this month (a list from the `publicHoliday` rules whose date falls in the month, each with an optional hours worked, default the standard day), other pay (name and amount), other deductions (label and amount), and an optional **payment reference** of 1 to 40 characters. The reference SHALL be labelled "Payment reference" and SHALL be described as entered by the employer.
4. **Outstanding advances SHALL come in automatically**: every advance of this worker given on or before the last day of the month with an amount outstanding, shown as a list with each outstanding amount. The employer SHALL NOT have to select them. The employer SHALL NOT be able to add a deduction larger than the outstanding amount.
5. THE app SHALL **preview** the engine's figures as the form is filled: gross, each contribution with the employee and employer shares separately, fixed fees, holiday pay lines, other deductions taken and any excess, advances deducted and carried forward, net pay, employer total cost, and the rule dates used. Every money figure SHALL come from `calculatePay` and SHALL be written `K1,300.00`.
6. WHEN the engine returns `rateNotVerified` for a figure, THE preview SHALL show "Rate not verified" in place of that figure (and "Not calculated" for a total that depends on it), with the rule name. It SHALL never show a made-up or zero figure in its place, and SHALL never say a total is "correct".
7. WHILE inputs are empty or invalid, THE preview SHALL say what is missing and SHALL NOT call the engine with an invalid value. WHEN the engine returns errors, THE app SHALL show them as plain sentences, all together.
8. THE preview SHALL NOT block saving a draft or finalising, whatever it shows (D13 of household-records still applies: the check informs, the employer decides).
9. THE employer SHALL be able to **save a draft** at any point after the inputs are valid. A draft SHALL be editable and deletable.
10. **Finalise** SHALL ask the employer to confirm in plain words that the pay run **cannot be changed afterwards**. WHEN confirmed, THE browser SHALL call a **server action** with the employer's inputs (worker, month, basic pay, other pay, holidays worked, other deductions, payment reference), the signed-in user's short-lived token, and a **digest** of the figures the employer was shown (D2). THE server action SHALL:
    1. act as the signed-in user, so row level security applies, and refuse when the worker is not visible to that user;
    2. read the worker (name, role, type, start date), the household's display name, the outstanding advances and the earlier final pay runs **from the database**, and use none of those values from the browser;
    3. check every input again with the same validation as the form, and refuse a month before the worker's start month or after the current month;
    4. run the engine with the bundled rules, and build the stored result and the copies of the rules used (D6);
    5. compare the digest of its own figures with the browser's digest. IF they differ, it SHALL store nothing and return its own figures with the plain sentence "The figures changed since you looked. Please check them and confirm again.";
    6. otherwise store the inputs, the **server's** result, `rule_ids_used`, the rule copies, the frozen names and `finalised_at`, and set the status to `final`, all in **one database call**, made with server-only access (the user has no grant on those columns, R2.5.2) and with the worker id that step 1 proved belongs to the user.
    The action SHALL NOT accept a result, a rule list or a list of advances from the browser. IF anything fails, NOTHING SHALL be stored as final.
11. A second finalise for the same worker and month (a double tap, or a second tab) SHALL be refused by the database, and the user SHALL see their existing payslip.
12. WHILE finalising, THE button SHALL be disabled and say "Saving...". WHEN it succeeds, THE app SHALL go to the payslip page.
13. A worker of type `shortTerm` SHALL show "This may need review." and the engine SHALL be asked as usual, which returns "rate not verified" where no rule applies to that worker type. THE app SHALL NOT say whether the worker is or is not a casual employee, contractor or exempt.

### Requirement 7: Engine use and the frozen result

**User story:** As the developer, I want every stored figure to be reproducible from what was stored, so that a payslip can be checked later.

#### Acceptance criteria
1. THE app SHALL call the engine only through its public entry point, with `employerType: 'household'`, the worker's type, and `zmRequirements` as the requirements. THE browser preview and the server action SHALL call **one shared function** (inputs, worker, advances, rules in; the figures, the rule copies and the digest out), so they cannot drift apart. THE stored result is the server's.
2. THE stored result SHALL be the engine's `PayResult` as returned, including `rateNotVerified`, `ruleIdsUsed`, the advance lines (`deducted`, `carriedForward`) and the flags (`netPayFloorReached`, `deductionCapExceeded`, `deductionLimitNotVerified`, `employeeFeeSkippedZeroPay`).
3. FOR EVERY stored final pay run, calling the engine in frozen mode with the stored inputs, the stored rule copies and `recordedRuleIds` SHALL return a result equal to the stored one. A test SHALL prove this over a set of inputs, including one with a rule that is unverified, one with a missing rule, one with an advance carried forward, and one with a holiday worked.
4. THE app SHALL never recalculate a final pay run for display. The payslip SHALL show the stored result.
5. THE stored `rule_ids_used` SHALL equal the engine's `ruleIdsUsed`, and every id in it SHALL be present in the stored rule copies.

### Requirement 8: The payslip page

**User story:** As a household head, I want a plain payslip I can show or print for the worker.

#### Acceptance criteria
1. A signed-in page `/pay-runs/<id>` SHALL show a final pay run as a payslip, read through RLS with the user's token. The same payslip component SHALL be used for the public page (R9).
2. THE payslip SHALL show: the title "Payslip" and the month; the employer's display name as it was when the pay run was finalised (or "Employer" when there was none); the worker's name and role as they were then (all three read from the stored pay-run row, never from the live tables); the label **"Employer-signed record"**; and every line of the stored result:
   1. basic pay, each other-pay item, each holiday worked (name, date, hours, amount) and **gross pay**;
   2. each contribution, with the **employee share** (taken from pay) and the **employer share** ("Paid by the employer, not taken from your pay") on separate lines, and each fixed fee by party;
   3. each other deduction with the amount requested, taken and any excess not taken;
   4. each advance with the amount outstanding, deducted this month and carried forward;
   5. **net pay**, and the employer's total cost;
   6. any flag, as a plain note (for example "Deductions were limited so that pay did not go below zero").
3. WHERE a figure is `null` in the stored result, THE payslip SHALL show **"Rate not verified"** (and the rule's name) in its place, and "Not calculated" for a total that depends on it. It SHALL list under a heading "Rates not verified" each rule that was missing or unverified when the payslip was frozen.
4. THE payslip SHALL list the **rule dates used**: "Calculated using the rules dated <date>" for each rule in `rules_used`, with the rule's name.
5. THE payslip SHALL show the **payment reference** when there is one, labelled "Payment reference (entered by the employer)".
6. THE payslip SHALL end with: "This is a record signed by the employer. It does not show that any payment was made or that the worker is registered with NAPSA or any other body. Contributions shown are amounts calculated, not amounts paid." It SHALL NOT use "official", "verified" (other than inside "rate not verified"), "proof", "compliant", "approved", "guaranteed" or "correct" anywhere (D14).
7. THE page SHALL have a **print stylesheet**: no navigation, buttons or share controls when printed, black text on white, tables not split across pages, and a visible title and month on the first page. A **"Print or save as PDF"** button SHALL call the browser's print dialog. THE app SHALL NOT use a PDF library.
8. THE page SHALL work from 320 px wide, with the lines in a single column, and SHALL meet the accessibility rules of household-records R13 (labels, headings, contrast of at least 4.5:1, no colour-only signals).
9. A draft pay run SHALL NOT show as a payslip. The page for a draft SHALL send the employer back to the pay-run form.

### Requirement 9: Share links and the public route

**User story:** As a household head, I want to send a worker a link to their payslip that stops working after a while, and to turn it off if I sent it by mistake.

#### Acceptance criteria
1. On a final payslip, a **"Share"** button SHALL make a new link: it creates 32 random bytes in the browser, encodes them as base64url (43 characters), computes the SHA-256 hash in the browser, and inserts only the hash (D8). It SHALL refuse when 5 links are already active (D15).
2. THE link SHALL be `<site address>/payslip/<token>`. It SHALL contain no worker name, no pay run id, no email and no other personal data. THE screen SHALL show the link **once**, with a copy button and a **WhatsApp** button that opens `https://wa.me/?text=<message>` (text only, no phone number). THE message SHALL say that the link opens a payslip, when it expires, and that the sender can turn it off. It SHALL not contain the worker's pay.
3. THE employer's payslip page SHALL list the links made for it: date made, expiry, and status (**active**, **expired** or **revoked**), with a **"Turn off this link"** button for an active one. THE token is not shown again (only its hash is stored). WHEN revoked, THE database SHALL set `revoked_at`, and the link SHALL stop working at once.
4. A server route `GET /payslip/<token>` SHALL: reject a token that is not 43 base64url characters without any database access; compute the SHA-256 hash of the token; read the matching `payslip_shares` row and its pay run with the server-only `service_role` access (D9); and SHALL show the payslip only if the row exists, `revoked_at` is null, `expires_at` is in the future, and the pay run is `final`.
5. ONE token SHALL open that one payslip only. THE route SHALL NOT read any pay run by an id taken from the URL, a query string or a header. A test SHALL prove a token for payslip A never returns payslip B.
6. FOR a token that is wrong, malformed, expired or revoked, THE route SHALL answer **the same page and status 404** (D10): "This link is not available. Ask the person who sent it for a new one." It SHALL NOT say which of the four it was.
7. EVERY answer from the route SHALL send `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`. THE route SHALL NOT log the token, its hash, the worker's name or any figure. It MAY log the kind of failure (`malformed`, `not-found`, `expired`, `revoked`, `error`) and nothing else.
8. THE public page SHALL be the same payslip component as R8, without any employer controls, and with the print stylesheet.
9. WHEN the database or the server access fails, THE route SHALL answer a plain "We could not open this payslip. Please try again later." with status 503, and the same headers.
10. THE route SHALL be tested with a fake data source (R12) and SHALL NOT need the network for `npm test`.
11. THE token SHALL NOT appear in any request the app makes after the page opens (no analytics, no external fonts or scripts on that page), and the page SHALL load nothing from another site.

### Requirement 10: Wording and safety

**User story:** As the product owner, I want every sentence to follow the claims rules.

#### Acceptance criteria
1. ALL user-facing text SHALL be in `src/lib/copy.ts`, in plain English, with kwacha as `K1,300.00`.
2. THE wording scan SHALL cover every screen state of this feature (pay-run form in every state, preview with and without "rate not verified", payslip, public page, wrong-link page, share panel, advance form and list). It SHALL fail on the banned claims of household-records and on "official", "proof" and "verified" outside the phrase "rate not verified" (D14).
3. THE app SHALL show a **WhatsApp or share message only after the employer taps the button**. It SHALL NOT open WhatsApp by itself.
4. THE pay-run and payslip screens SHALL NOT use the words "arrears", "penalty", "owe" or "exposure". No arrears figure is calculated in this spec.
5. THE app SHALL NOT send any worker name, pay or record to an AI service. No AI is used.

### Requirement 11: Mobile-first, accessible and light

**User story:** As someone using a low-cost phone on a limited data plan, I want these pages to load fast and be easy to use.

#### Acceptance criteria
1. THE rules of household-records R13 SHALL apply to every new screen: 320 px, single column, 44 px targets, system fonts, no animation, visible labels, errors tied to their fields, contrast of at least 4.5:1, numeric keyboards for money.
2. THE payslip page SHALL load no script beyond the app's own, no web font and no image.
3. THE stylesheet test SHALL be extended to the print stylesheet: no `transition` or `animation`, and a rule that hides navigation and buttons in `@media print`.
4. THE stylesheet SHALL define **design tokens as CSS custom properties** on `:root`, used by every existing screen and every new one (a visual reference from a mockup; nothing is loaded from outside): colours (primary `#763A00` with white text, primary hover `#9A4D00`, page `#FAF9F5`, card `#FFFFFF`, soft panel `#F4F4F0`, border `#DAC2B3`, text `#1B1C1A`, muted text `#544338`, link and info `#216293`, positive `#1B6B3A` on `#E6F4EC`, caution `#A65300` on `#FFF3E0`, error `#BA1A1A` on `#FFDAD6`), radii (8, 12, 16, 24 px and pill), spacing (4, 8, 16, 24, 32, 40 px) and a 24 px page margin.
5. THE app SHALL keep the system font stack, SHALL show money in tabular figures, and SHALL NOT use a CDN, a web font, an icon font or Tailwind. A test SHALL fail on any of them.
6. EVERY text and background pair the stylesheet uses SHALL have a contrast ratio of at least 4.5:1, and the border of a form control SHALL have at least 3:1 against its background, checked by test. The decorative card border may be lighter.
7. **Positive green SHALL appear only when a verified rule passes** (the live minimum-wage check's pass state). "Rate not verified" SHALL use the caution colours and never green, and a shortfall or an error SHALL use the error colours. Colour SHALL NOT be the only signal: each state keeps its own words. A test SHALL prove that the positive colours are used by one selector only, and that a view that is not a pass never gets that selector's class.
8. THE restyle of the existing screens SHALL use the tokens only (cards, buttons, spacing). It SHALL add no copy and change no layout.

### Requirement 12: Tests

**User story:** As the developer, I want automatic checks on what must not break: the frozen record, the share link and isolation.

#### Acceptance criteria
1. **Migration check (static):** the checks of R4.4.
2. **Engine integration, and the consistency test:** with the real engine and a set of fixture rules, the shared pay-run function SHALL produce the stored shape. **For each of a set of inputs, the browser preview and the server action (run with a fake data source) SHALL give identical figures and the same digest.** A tampered request SHALL not change what is stored: a browser that sends a different digest gets the "figures changed" answer and nothing is stored, and no field in the action's input can carry a result, a rule list or an advance list. The server action SHALL refuse a call with no valid token, a worker the user cannot see, and a month outside R6.10.3. The frozen recalculation of R7.3 SHALL return equal results; a pay run with a rule missing or unverified SHALL store `null` figures and a `rateNotVerified` list; an advance larger than the room for deductions SHALL carry forward; the outstanding amount SHALL be derived as in R5.7 across two final pay runs.
3. **The frozen trigger:** the SQL SHALL be checked statically (R4.4) and **run on preview** by the RLS script (R12.7): update, delete and status change of a final row are refused, a draft can be edited and deleted, and the cascade from a worker, a household and a sign-in user still removes final rows.
4. **Share token route, with a fake data source**, one test each: a valid token shows the payslip; an expired token, a revoked token, a wrong token and a malformed token each give the same 404 page; a token for payslip A never shows payslip B; a draft pay run is never shown; a failing data source gives the 503 page; every answer has the three headers; nothing logged contains the token.
5. **Share token creation:** the token is 43 base64url characters, the stored value is the SHA-256 hash (a known test vector), two tokens differ, and the token is never sent in the insert.
6. **Components (Testing Library, a fake `AppApi`, a fixed clock, injected rules):** the advance form (every message, WhatsApp link has no phone number and the right text, double tap); the pay-run form (pre-fill from pay in force, outstanding advances arrive automatically, every preview state including "rate not verified", finalise confirm, double tap, failure keeps input, existing payslip opens); the payslip (every line, "rate not verified", rule dates, payment reference, "Employer-signed record", no banned word); the share panel (create, one-time display, five-link limit, revoke); print stylesheet rules.
7. **RLS script extension (`npm run test:rls`, preview only):** for the three new tables: user B cannot read, update, delete or insert under user A; a signed-out request is refused; `anon` has no grant; the columns match the lists; the frozen trigger behaves as in criterion 3; the three expiry-and-revocation states work on `payslip_shares`; an expired demo household hides its pay runs; and the deployed `/payslip/<token>` route answers 200 for a valid token and the same 404 for a wrong, revoked and expired one, with the three headers. The script SHALL delete every row it makes by its key and both test users, and print their emails. It SHALL refuse to run without `--confirm preview` and against production.
8. `npm test` from the repo root SHALL pass with no network or AWS access. The type check, `npm run build` and the adapter build SHALL pass before each commit.

### Requirement 13: Delivery

**User story:** As the owner, I want the work delivered in safe steps, so that nothing reaches production by accident.

#### Acceptance criteria
1. THE work SHALL be one commit per task, with tests first and all tests passing before each commit. I will not push. I will tell you when a push is useful.
2. THE migrations SHALL reach preview with `aws amplifygen3 deploy` (preview only) **after your go-ahead for that deploy**. THE RLS script SHALL run **after your separate go-ahead**, because it creates and deletes test users.
3. I SHALL show you the migration files before the deploy, and report afterwards: the backend status, the migration list, each RLS check, and the test users created and deleted.
4. A failed migration SHALL be fixed with a **new** file. An applied file is never edited.
5. THE README SHALL describe the new tables, the trigger, the pay-run flow, the share link and how it is revoked, the extended `test:rls`, and what is out of scope.
6. Production steps (the push applies the migrations) SHALL be written in a hand-off note and wait for your go-ahead.

### Requirement 14: Household display name

**User story:** As a household head, I want my household's name on the payslips I give out.

#### Acceptance criteria
1. THE set-up step SHALL ask for an optional **"Household name"** (for example "Zimba household") of 1 to 60 characters. Leaving it empty SHALL be allowed and SHALL NOT block set-up. A name longer than 60 characters SHALL show a plain message naming the field.
2. THE dashboard SHALL show the name (or an "Add a household name" link when there is none) and let the user change or clear it. THE change SHALL go through the normal RLS update and SHALL NOT change any existing payslip (D13).
3. THE name SHALL be sent to the browser only as part of the user's own household row. It SHALL appear on a payslip only through the frozen `employer_name` column.
4. THE copy SHALL not describe the name as official, verified or registered. It is what the employer typed.

## Out of scope

Arrears estimates, leave balances, final pay and certificate of service, the law guide, demo household creation and cleanup, offline saving and caching of payslips, Nyanja and Bemba translations, editing or deleting advances, deleting a final pay run, editing or deleting a worker, an employer profile beyond the display name, any payment through mobile money or a bank, sending messages automatically, an AI feature of any kind, and the keep-alive change.
