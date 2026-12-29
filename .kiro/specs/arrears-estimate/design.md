# Design: arrears-estimate

Status: **approved** (decisions D1 to D7 answered 2026-12-29). It implements `requirements.md`. Requirement numbers appear in brackets, for example [R3.1].

## 1. Overview

```mermaid
flowchart LR
  P["/workers/id/arrears"] --> A["workers.list (user's token, RLS)"]
  A --> F["Form: range, pay periods, paid ticks"]
  F --> E["estimateForWorker (pure, in the browser)"]
  E --> N["engine: estimateArrears, one call per month"]
  E --> C["engine: calculatePay, one call per month, for the Workers' Compensation line"]
  E --> V["ArrearsView: months, totals, notes"]
  V --> R["ArrearsReport (hook-free): screen and print"]
```

- **No database change and no server code.** The page reads the worker with the user's token, exactly as the advances page does, and everything else runs in the browser. Nothing is stored or sent [R2.6].
- The estimate is a **pure function** (`src/lib/arrearsEstimate.ts`) with the engine, the rules, the guards and the clock passed in, so tests need no network.

## 2. Files

```
src/
  lib/
    arrearsEstimate.ts      estimateForWorker(): pure, uses the engine
    arrearsInput.ts         form values -> checked range, pay periods, paid months (+ defaults from the worker)
    payRun.ts               + withholdRules(): the guard logic buildPayRun already has, pulled out so both use it
    copy.ts                 + the `arrears` text block
  components/
    ArrearsScreen.tsx       loads the worker, holds the form, shows the report
    ArrearsForm.tsx         range, pay periods, paid ticks
    ArrearsReport.tsx       the result: hook-free, used on screen and for print
    WorkerList.tsx          + the "Check past contributions" link
  app/workers/[id]/arrears/page.tsx
  test/wording.ts           + the arrears scan (D6)
```

## 3. The estimate [R3]

```ts
interface PayPeriod { from: string /* YYYY-MM-01 */; basicNgwee: number; otherNgwee: number }

estimateForWorker({
  worker: { workerType, startDate },
  from: string, to: string,                 // YYYY-MM-01, 2024-01-01 .. last month
  periods: PayPeriod[],                     // sorted, the first starts on or before `from`
  paid: ReadonlySet<string>,                // "YYYY-MM|napsa", "YYYY-MM|nhima", "YYYY-MM|wcfcb": schemes the employer ticked
  rules, requirements, guards,
}): ArrearsView
```

For each month from `from` to `to`:

1. **Pay.** The latest period that starts on or before the month gives `basic` and `other`. Gross is `basic + other` (arrears gross: no holiday pay, advances or deductions) [R3.3].
2. **Rules.** `withholdRules(rules, guards, month, gross)` leaves out any rule a guard withholds for that month and gross (the NAPSA guards for 2024 above K29,816.00 and from 2027 above K37,236.00). This is the same function `buildPayRun` now calls, so the pay run and the estimate cannot disagree [D2].
3. **Contributions.** One call to the engine's `estimateArrears(history, rules, month, month, scope, { requirements })` with the history built from the periods (`otherNgwee` becomes one `otherPay` item). It returns each contribution's employee and employer share, or `null` where a rate is missing or not verified, and the rule ids used.
4. **Workers' Compensation.** One call to `calculatePay` for the same month, basic and other pay, reading only its `fixedFees` line (employer share) and any `rateNotVerified` of kind `fixedFee` [D1]. The engine's other results from that call are ignored.
5. **Each scheme's cell** (NAPSA, NHIMA, Workers' Compensation) has a status [D3]:
   - `paid`: the employer ticked that scheme for that month. It is **not** in any total.
   - `gap`: that scheme's employee or employer figure is `null` (rate missing or not verified). It is not in any total. The month's other schemes still count.
   - `estimated`: it has figures. The contribution shares are the engine's per-scheme `employee.amount` and `employer.amount` from `estimateArrears`; the Workers' Compensation share is the engine's fee line.
   - `error`: the engine returned errors for the month. Every cell of that month says so in plain words and is left out.

**Totals** add the `estimated` cells' figures (whole ngwee, checked safe integers), by scheme and by party. The headline is employee plus employer. A test proves that, when no guard applies and no month has a gap, the total equals one `estimateArrears` call over the whole range plus the engine's Workers' Compensation fees [R8.1].

`ArrearsView` carries: the months (each scheme's status and its employee and employer share or `null`), the summary (the headline, the totals by scheme and by party, the months included, the list of months-and-schemes left out for a gap, the count of scheme-months marked paid), the rule dates used by scheme, and the notice text keys. **No penalty, no interest** [R5.4].

### The earliest month and pay before Muntu [R2, D4, D5]

`arrearsInput.ts` clamps the from month to 2024-01 and the to month to last month, checks the range (at most 60 months), and checks that the first pay period starts on or before the from month. The default periods come from the worker's `pay_changes`: each change becomes a period (basic, and the sum of the four allowances as other pay). If the first change starts after the from month, the form shows one extra empty period starting at the from month and asks for it; the estimate does not run until it is filled in.

## 4. Screens [R1, R2, R4, R6]

- **`/workers/<id>/arrears`** (`AuthGate` + `ArrearsScreen`). It loads the worker with `workers.list`, as the advances page does, and shows "not found" in plain words if it is missing. If the worker started this month it says there is nothing to estimate yet.
- **`ArrearsForm`**: from and to month (month and year selects, as the pay run form has), the pay periods (each: from month, basic pay, other pay, a remove button; an "Add a pay period" button), and a list of months, each with three "Already paid" ticks (NAPSA, NHIMA, Workers' Compensation) and a "Tick all for this month" button, plus "None were paid" and "Mark everything as paid". Errors show together with the field named, and focus goes to the first.
- **`ArrearsReport`** (hook-free, props only): title, worker and range; then the **summary** (the headline "Estimated exposure: K__", the split by scheme and by employee and employer share, the months included, the months left out as "Rate not verified" by month and scheme, the number of scheme-months marked as paid, and the penalty sentence); then one block per month (a `<section>` with a `<dl>`: NAPSA, NHIMA, Workers' Compensation, each with employee and employer on their own lines); then "Calculated using the rules dated ..." per scheme and the last sentence. One block per month, not a wide table, so it needs no sideways scrolling at 320 px; on paper it flows over pages and a block is not split.
- **Print**: `.estimate` joins `.payslip` in the print rules in the marked block of `globals.css` (and so in `payslipCss.ts`, with the same equality test). The form, the buttons and the navigation are hidden. A `.print-only` line replaces the form with the from month, the to month and the number of months marked as paid.
- **`WorkerList`**: each card gets a "Check past contributions" link with an `aria-label` that names the worker.

## 5. Wording [R5, D6]

All text is in `copy.arrears`. The scan in `src/test/wording.ts` gains:

- `ARREARS_ALLOWED`: the exact set phrases that may contain the words "exposure", "penalty" and "assessment": "Estimated exposure: K__", "NAPSA charges a late penalty on unpaid contributions. Muntu does not calculate penalties. NAPSA makes the final assessment.", "It is not an assessment ..." is not used (the closing line is worded without the word).
- `arrearsProblems(text)`: strips the set phrases, then reports "you owe", "owed", "official", "proof", "verified" (outside "rate not verified"), "correct", "compliant", "approved", "guaranteed", and any remaining "arrears", "exposure", "penalty", "assessment", "fine".
- The existing copy and screen scans keep banning those four words everywhere else. `copy.test.ts` runs `arrearsProblems` on every sentence under `copy.arrears` and the old scan on all the rest. Tests prove the scan catches "You owe K500.00", "Your NAPSA assessment", "Estimated arrears" and "official estimate" and accepts the set phrases.

## 6. What changes in committed code

- `src/lib/payRun.ts`: the guard step inside `buildPayRun` moves into an exported `withholdRules` (same behaviour, same tests, now also used by the estimate).
- `src/lib/copy.ts`, `src/test/wording.ts`, `src/lib/copy.test.ts`: the new block and scan.
- `src/components/WorkerList.tsx` and its test: one more link per card.
- `src/app/globals.css` (inside the marked block) and `src/lib/payslipCss.ts`: the `.estimate` print rules.
- Nothing in `migrations/`, `packages/engine/`, `rules/zm.ts` or `scripts/`.

## 7. Tests [R8]

| What | How |
|---|---|
| Totals equal the engine's | Real rules, a range with no guard and no gap: screen totals = one `estimateArrears` call + the engine's fee lines = sum of the per-month figures |
| Unverified scheme | A rule set with an unverified NHIMA or Workers' Compensation rule: that scheme shows "Rate not verified", is out of the total, and the summary lists it by month and scheme; the other schemes still count |
| Start before 2024-01 | Worker started 2022: default from month 2024-01; 2023-12 refused with the reason |
| 2025 and 2026 ceilings | Pay of K40,000: NAPSA K1,708.20 each side in 2025 and K1,861.80 in 2026 |
| Guard months | 2024 above K29,816.00 gross: the NAPSA figure is "Rate not verified", the same as the pay run |
| Workers' Compensation | K10.00 a month from the engine, employer share only |
| Ticks | A ticked scheme shows as marked paid and is not in the total while the month's other schemes are; "tick all for this month", "none" and "all" |
| Empty range / worker started this month | The plain sentence; the engine is not called |
| Pay before Muntu / history starts late | An extra period is asked for; nothing is estimated until it is entered |
| Wording | The scan over every state of the screen and the report |
| Print | The report is hook-free; the styles test checks the `.estimate` rules and that `payslipCss.ts` equals the block |

## 8. Risks

- **Workers' Compensation through `calculatePay`** is an indirect use of the engine for a number `estimateArrears` does not give. It stays exact and in the engine, but if you would rather have `estimateArrears` include fixed fees, that is an engine change and I will ask first.
- **Employer-entered pay** is not checked against anything. The report says the figures come from what was entered.
- **The employer's own "already paid" ticks** are not checked; the page says so.

### Short layout (added after review)

- "Already paid" is one compact table: a row per month, ticks for NAPSA, NHIMA and Workers' Compensation, and an "All" tick per row. "None were paid" and "Mark everything as paid" stay.
- Pay periods that arrive filled in show as one line ("K1,500.00 from April 2026 · Edit"). Added and edited periods stay open.
- Errors and the red "Please fix" box show only after the user changes something.
- The report shows the summary, then "Show month by month" (a closed `<details>`). Consecutive fully paid months merge into one line ("April–June 2026: all marked as paid"). Left-out gaps are grouped into month ranges per scheme.
- Print: the summary and one table (month, NAPSA, NHIMA, Workers' Compensation, month total) with a total row. The month by month detail does not print.
- Wording: "3 months marked as fully paid and 2 schemes in other months".
