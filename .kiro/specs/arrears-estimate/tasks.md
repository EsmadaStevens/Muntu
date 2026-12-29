# Tasks: arrears-estimate

Status: **approved** (2026-12-29). Six tasks. One commit each, tests first or with the code, and `npm run build`, then `npm run typecheck`, then `npm test` before every commit. Nothing is pushed or deployed without your go-ahead. If a task needs a table, a migration, an engine change or server code, I stop and ask first.

- [x] 1. Wording: the `arrears` text and its scan
  - Tests first: `arrearsProblems` catches "You owe K500.00", "Your NAPSA assessment", "Estimated arrears", "official estimate", "This is verified" and accepts the set phrases; the old scan still bans "arrears", "exposure", "penalty" and "assessment" in every other sentence; every function in `copy.arrears` has a sample.
  - Add `copy.arrears` (headings, field labels, errors that name the field, the headline, the gap note, the closing sentences, the scheme names, the link text) and the scan in `src/test/wording.ts`; update `copy.test.ts`.
  - Requirements: R5, R4.5.
  - Commit: "arrears-estimate: add the wording and its scan".

- [x] 2. The estimate (pure)
  - Tests first (real rules and small made-up rules): totals equal the engine; an unverified scheme is left out and listed by month and scheme while the month's other schemes count; the 2025 and 2026 NAPSA ceilings; a NAPSA guard month; Workers' Compensation by month from the engine; ticked schemes and the tick-all shortcut; a range of one month; pay periods that change mid-range; an error from the engine becomes an `error` month.
  - Pull the guard step out of `buildPayRun` into `withholdRules` (same behaviour; the existing pay-run tests must pass unchanged). Add `src/lib/arrearsEstimate.ts`.
  - Requirements: R3, R8.1, R8.2.
  - Commit: "arrears-estimate: work out the estimate month by month with the engine".

- [x] 3. Inputs and checks
  - Tests first: defaults (from = later of the start month and 2024-01, to = last month); a start before 2024-01; a from month before 2024-01 refused; to after last month, from after to, more than 60 months; the pay periods built from the pay history; a history that starts after the from month asks for an earlier period; amounts in kwacha (`1,300.50`) read to whole ngwee; every message names its field and several show together; a worker who started this month.
  - Add `src/lib/arrearsInput.ts`.
  - Requirements: R2.
  - Commit: "arrears-estimate: check the range, the pay periods and the paid months".

- [x] 4. The report and its print styles
  - Tests first: the report shows the summary first (headline, split by scheme and by employee and employer share, months included, months left out by month and scheme, scheme-months marked paid, the penalty sentence), then one block per month with the schemes' shares on separate lines, "Rate not verified" in the caution style, "Marked as paid", the totals, the rule dates and both closing sentences exactly; it uses no hook or context; the wording scan passes for every state; the `.estimate` print rules hide the form, buttons and navigation and keep blocks whole; `payslipCss.ts` still equals the marked block.
  - Add `ArrearsReport.tsx`, the `.estimate` rules in the marked block of `globals.css`, regenerate `payslipCss.ts`.
  - Requirements: R4, R6, R7.
  - Commit: "arrears-estimate: add the report and its print styles".

- [x] 5. The screen, the page and the worker-card link
  - Tests first (Testing Library, fake API, fixed clock): the link on each card with the worker's name in its label; the page reads the worker with the user's token; the form's defaults, errors together with focus on the first, the pay periods, the three ticks per month, "Tick all for this month", "None were paid" and "Mark everything as paid"; the estimate appears and changes as inputs change; the engine is not called while inputs are invalid; a worker not found; a worker who started this month; nothing is saved or sent (the fake API's other calls are never made); Print calls `window.print`.
  - Add `ArrearsForm.tsx`, `ArrearsScreen.tsx`, `src/app/workers/[id]/arrears/page.tsx`, and the link in `WorkerList.tsx`.
  - Requirements: R1, R2, R3.4, R7, R8.
  - Commit: "arrears-estimate: add the screen and the link on each worker".

- [x] 6. README, hand-off and final verification
  - A clean `npm ci`, then build, typecheck and tests; `git status` clean; no new file in `migrations/`, `packages/engine/` or `scripts/`.
  - Add an "Arrears estimate" section to `README.md` and `.kiro/specs/arrears-estimate/handoff.md` (what is done, what is not verified: the employer's pay and ticks, the 2024 and 2027 NAPSA ceilings, Workers' Compensation through `calculatePay`; no penalties).
  - Requirements: R9.
  - Commit: "arrears-estimate: README, hand-off notes and final verification".

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 Entry | 5 |
| R2 Inputs | 3, 5 |
| R3 The estimate | 2, 5 |
| R4 What is shown | 1, 4 |
| R5 Wording and safety | 1, 4 |
| R6 Print | 4 |
| R7 Accessibility and size | 4, 5 |
| R8 Tests | 2, 3, 4, 5 |
| R9 Delivery | 6 |
