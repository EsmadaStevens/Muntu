# Hand-off: arrears-estimate
Written at Task 6 (2026-12-29). Nothing here is deployed or pushed yet.

## What is done
- **Wording (task 1):** the `copy.arrears` block and a scan (`arrearsProblems` in `src/test/wording.ts`). "Exposure", "penalty" and "assessment" are allowed only in the set phrases; "you owe", "owed", "official", "proof" and "verified" are banned inside the block; every other sentence in the app still bans the arrears words.
- **The estimate (task 2):** `src/lib/arrearsEstimate.ts`. Each month is worked out on its own: the engine's `estimateArrears` for NAPSA and NHIMA, `calculatePay` (its fixed-fee line) for Workers' Compensation, with the NAPSA guards pulled out of `buildPayRun` into `withholdRules` so the pay run and the estimate cannot disagree. Totals add the engine's whole-ngwee figures.
- **Inputs (task 3):** `src/lib/arrearsInput.ts`: the range (from no earlier than January 2024, to no later than last month, at most 60 months), pay periods built from the pay history, and the ticks.
- **Report (task 4):** `ArrearsReport.tsx`, hook-free, summary first, then a block per month. It uses the payslip's print rules.
- **Screen (task 5):** `ArrearsScreen.tsx`, `ArrearsForm.tsx`, the page `/workers/<id>/arrears` and the "Check past contributions" link on each worker card.
- **No table, no migration, no engine change, no server code, no RLS change.**
- **Tests:** 1,188 app tests and 592 engine tests pass offline.

## What is not verified
- **The employer's pay and ticks.** Both are what the employer typed. The page says so. Nothing is checked with NAPSA, NHIMA or the Workers' Compensation Fund.
- **The NAPSA ceilings for 2024 and from 2027** are not known; a guard withholds NAPSA above K29,816.00 gross in 2024 and above K37,236.00 from 2027, and the figure says "Rate not verified". The 2025 and 2026 ceilings (K1,708.20 and K1,861.80 a side) are NAPSA's own.
- **NHIMA** is worked as 1% of basic pay each side, from NHIMA's brochure. Its note "may move to gross from January 2027, unconfirmed" still applies to estimates for 2027 on.
- **Workers' Compensation** comes through `calculatePay` (an indirect use of the engine). If `estimateArrears` should include fixed fees, that is an engine change and needs your go-ahead.
- **Penalties and interest** are not calculated, by design.
- **Months before 2024-01** are not estimated: the NAPSA rules held here begin in January 2024.
- **Print** is not checked in a browser beyond the shared payslip rules. Open the page on preview and print it before relying on the layout.

## Before this goes live
1. Redeploy preview (a go-ahead is needed), open "Check past contributions" for a worker, change the range, tick some schemes and print it.
2. Push `main` (a go-ahead is needed). No migration is involved, so production's database is not touched.

## Follow-ups
- A penalty figure, only when a penalty rule has been read and verified (claims-and-safety).
- Saving an estimate, or sending it to the worker: not planned; it would need a table and RLS, so it needs a new spec.
- Include fixed fees in the engine's `estimateArrears`.
- Estimating from before January 2024, when the earlier NAPSA rates are found and verified.

### Short layout (added after review)

- "Already paid" is one compact table: a row per month, ticks for NAPSA, NHIMA and Workers' Compensation, and an "All" tick per row. "None were paid" and "Mark everything as paid" stay.
- Pay periods that arrive filled in show as one line ("K1,500.00 from April 2026 · Edit"). Added and edited periods stay open.
- Errors and the red "Please fix" box show only after the user changes something.
- The report shows the summary, then "Show month by month" (a closed `<details>`). Consecutive fully paid months merge into one line ("April–June 2026: all marked as paid"). Left-out gaps are grouped into month ranges per scheme.
- Print: the summary and one table (month, NAPSA, NHIMA, Workers' Compensation, month total) with a total row. The month by month detail does not print.
- Wording: "3 months marked as fully paid and 2 schemes in other months".
