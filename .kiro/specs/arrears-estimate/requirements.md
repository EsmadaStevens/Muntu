# Requirements: arrears-estimate

Status: **approved** with the decisions below (D1 to D7 as answered on 2026-12-29).

## Introduction

An employer can see an **estimate** of NAPSA, NHIMA and Workers' Compensation contributions that may not have been paid for one worker, month by month, from the rates the app holds. It is an **estimated exposure**, not an assessment. The payroll engine calculates it, and nothing is stored.

This spec uses what exists: the engine's `estimateArrears`, the rules in `rules/zm.ts`, the worker and pay history the app already loads, and the payslip's print styles. **It adds no table, no migration and no server code.** If a requirement below turns out to need one, I stop and ask first.

## Glossary

- **Estimated exposure**: the sum of the employee and employer shares for the months that have a figure and were not marked as paid. Never called "what you owe".
- **Scheme**: NAPSA, NHIMA, Workers' Compensation.
- **Gap**: a scheme in a month where its rate is missing or not verified. That scheme's cell shows "Rate not verified" and is left out of the totals. The month's other schemes still count.
- **Marked paid**: the employer says one scheme was already paid for one month. The app does not check it with anyone. A paid scheme is left out of that month's estimate.

## Decisions I need from you

| # | Decision | What I would do unless you say otherwise |
|---|---|---|
| D1 | **Decided as proposed.** The engine's `estimateArrears` covers only contributions (NAPSA and NHIMA). Workers' Compensation is a fixed fee. | Take the Workers' Compensation figure from the engine too, by running `calculatePay` for each month and reading its `fixedFees` line. No engine change. Months where that rule is not verified show "Rate not verified". |
| D2 | **Decided as proposed.** NAPSA has an earnings guard for months where its ceiling is not known (`zmRateGuards`). The engine's `estimateArrears` does not know about it. | Work out each month on its own (one `estimateArrears` call per month) with the guarded NAPSA rules left out, exactly as the pay run does. The totals add the engine's whole-ngwee figures. A test proves the sum equals one engine call over the same range when no guard applies. |
| D3 | "Already paid" ticks. | **Decided:** one tick per scheme per month (NAPSA, NHIMA, Workers' Compensation), plus a "tick all for this month" shortcut. A paid scheme is left out of that month's estimate. |
| D4 | **Decided as proposed.** Earliest month. | **January 2024**, because that is where NAPSA's rule starts. A worker who started earlier gets January 2024 as the default. The form says why earlier months are not estimated. |
| D5 | **Decided as proposed.** Pay for months before Muntu. | An editable list of pay periods ("from this month: basic pay and allowances"), pre-filled from the worker's pay history. If the history starts after the from month, the form asks for the earlier pay and does not estimate until it is given. |
| D6 | **Decided as proposed.** The wording scan today bans "penalty", "assessment", "arrears" and "exposure" everywhere. This feature needs some of them. | Allow them only in the `arrears` text block, in set phrases ("Estimated exposure", "NAPSA makes the final assessment.", the penalty sentence). Everywhere else they stay banned. In the arrears block "you owe", "owed", "official", "proof" and "verified" are banned. |
| D7 | **Agreed.** Length. | At most 60 months in one estimate. |

## Requirements

### Requirement 1: Entry
1. EACH worker card SHALL have a link **"Check past contributions"** to `/workers/<id>/arrears`. The link's accessible name SHALL include the worker's name.
2. THE page SHALL work only for a signed-in user, read the worker with the user's own token like the other pages, and show a plain sentence if the worker is not found.

### Requirement 2: Inputs
1. THE form SHALL ask for a **from month** and a **to month**, each as a month and a year.
2. THE from month SHALL default to the later of the worker's start month and **January 2024**. THE to month SHALL default to **last month** (the month before the current one). If the worker started this month, there is nothing to estimate and the page SAYS so.
3. THE from month SHALL NOT be earlier than January 2024 (D4) or after the to month. THE to month SHALL NOT be later than last month. THE range SHALL be at most 60 months (D7). Each problem SHALL be a plain sentence naming the field, and several problems SHALL show together.
4. THE form SHALL show the **pay for the period** as a list of pay periods (D5), pre-filled from the worker's pay history: each period has a "from month", **basic pay** and **other pay (allowances)**, written in kwacha as `K1,300.00`. THE employer SHALL be able to change an amount or a from month, and to add or remove a period. THE first period SHALL start on or before the from month.
5. THE form SHALL list every month in the range with three tick boxes, one for each scheme (NAPSA, NHIMA, Workers' Compensation), labelled "Already paid", and a **"Tick all for this month"** shortcut on each month. It SHALL also have **"None were paid"** (clears every tick, the default) and **"Mark everything as paid"**. THE page SHALL say these are the employer's own statements and are not checked.
6. NOTHING SHALL be saved. Leaving the page drops everything.

### Requirement 3: The estimate
1. EVERY figure SHALL come from the engine: contributions from `estimateArrears`, Workers' Compensation from `calculatePay` (D1). THE app SHALL only add the engine's whole-ngwee figures (D2) and format them. It SHALL NOT use floating-point money.
2. EACH month SHALL use the rules in force for that month and the worker's type, with the same NAPSA guards the pay run uses (D2). THE 2025 and 2026 NAPSA ceilings apply through the rules.
3. THE estimate SHALL use gross pay as the engine defines it for arrears: basic pay plus other pay. It SHALL NOT include holiday pay, advances or other deductions.
4. THE estimate SHALL run again when an input changes, and SHALL NOT call the engine while the inputs are empty or invalid (it says what is missing).
5. A scheme in a month where the engine returns `rateNotVerified` for it SHALL show "Rate not verified" and SHALL be left out of every total. A scheme ticked as paid for a month SHALL show "Marked as paid" and SHALL be left out of that month's estimate.

### Requirement 4: What is shown
1. A **summary at the top**, before the months: the headline **"Estimated exposure: K__"** (employee and employer shares together); the total **split by scheme** (NAPSA, NHIMA, Workers' Compensation) and **by employee share and employer share** (Workers' Compensation has an employer share only); **the number of months included** (months with at least one scheme in the total); the **months left out as "Rate not verified"**, listed by month and scheme ("March 2025: NAPSA") with the sentence "These are not in this total."; the number of scheme-months marked as paid; and the penalty sentence of 4.5.
2. THEN **one block per month**. Each block SHALL show NAPSA, NHIMA and Workers' Compensation, each with the employee share and the employer share on separate lines, as `K65.00`, or "Rate not verified", or "Marked as paid".
3. If every scheme in every month is ticked as paid, the headline SHALL be "Estimated exposure: K0.00" and the page SHALL say everything was marked as paid. If no month can be counted for another reason, the page SAYS that instead of showing K0.00 alone.
4. THE page SHALL show "Calculated using the rules dated ..." for each scheme, the from month, the to month and the worker's name.
5. THE page SHALL end with: **"NAPSA charges a late penalty on unpaid contributions. Muntu does not calculate penalties. NAPSA makes the final assessment."** and a second line: "This is an estimate from the figures you entered. It does not show what has been paid."

### Requirement 5: Wording and safety
1. ALL text SHALL be in `src/lib/copy.ts`, in plain English.
2. THE page SHALL say "estimated exposure", and SHALL NEVER say "you owe", "owed", "your NAPSA assessment", "official", "proof", "verified" (other than inside "rate not verified"), "correct", "compliant", "approved" or "guaranteed". It SHALL NOT say that Muntu files with, connects to, or is approved by NAPSA, NHIMA, ZRA, the Workers' Compensation Fund or the Ministry of Labour.
3. THE wording scan (D6) SHALL be extended: "arrears", "exposure", "penalty" and "assessment" stay banned in all other text, and are allowed in the `arrears` text block only in its set phrases. A test SHALL prove the scan catches "You owe K500.00", "Your NAPSA assessment" and "official estimate" and accepts the set phrases.
4. THE estimate SHALL NOT calculate, guess or show a penalty, interest or a date a penalty starts.

### Requirement 6: Print
1. THE page SHALL print with the payslip's print styles: no navigation, buttons or form controls; black on white; rows not split across pages; the title, worker and range first. A **"Print or save as PDF"** button SHALL call the browser's print dialog.
2. WHEN printed, THE input form SHALL be replaced by one line stating the from month, the to month and how many months were marked as paid.
3. THE print view SHALL be hook-free and use only the design tokens (the same checks as the payslip's).

### Requirement 7: Accessibility and size
1. THE rules of household-records R13 and pay-runs R11 SHALL apply: 320 px wide, single column (the table becomes one block per month on a narrow screen), 44 px targets, labels tied to fields, errors tied to their fields, contrast of at least 4.5:1, no colour-only signal, system fonts, no animation.
2. "Rate not verified" SHALL use the caution colours and the words; it SHALL never be green.

### Requirement 8: Tests
1. Totals SHALL equal the engine's: a test compares the screen's totals with one `estimateArrears` call and with the sum of the per-month calls.
2. Tests SHALL cover: a month with an unverified rate (left out, with the note), a worker who started before 2024-01 (default from month 2024-01, earlier refused), the 2025 and 2026 NAPSA ceilings (at most K1,708.20 and K1,861.80 each side), a NAPSA guard month, Workers' Compensation by month, ticked schemes and the tick-all shortcut, an empty range, pay entered for months before Muntu, and a pay history that starts after the from month.
3. THE wording sweep SHALL cover every screen state.
4. `npm test` SHALL need no network and no AWS access. No RLS check changes (nothing is stored).

### Requirement 9: Delivery
1. ONE commit per task, tests first or with the code, checks in the usual order (build, typecheck, tests). Nothing is pushed or deployed without your go-ahead.
2. README gets an "Arrears estimate" section. A hand-off file records what is not verified.

## Out of scope
Penalties and interest. Saving or sending an estimate. Estimating before January 2024. A "how much to pay now" figure or a payment plan. Filing or paying anything. The current month or later. Business employers. Pay typed one month at a time (use pay periods).

### Short layout (added after review)

- "Already paid" is one compact table: a row per month, ticks for NAPSA, NHIMA and Workers' Compensation, and an "All" tick per row. "None were paid" and "Mark everything as paid" stay.
- Pay periods that arrive filled in show as one line ("K1,500.00 from April 2026 · Edit"). Added and edited periods stay open.
- Errors and the red "Please fix" box show only after the user changes something.
- The report shows the summary, then "Show month by month" (a closed `<details>`). Consecutive fully paid months merge into one line ("April–June 2026: all marked as paid"). Left-out gaps are grouped into month ranges per scheme.
- Print: the summary and one table (month, NAPSA, NHIMA, Workers' Compensation, month total) with a total row. The month by month detail does not print.
- Wording: "3 months marked as fully paid and 2 schemes in other months".
