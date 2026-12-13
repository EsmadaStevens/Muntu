# Tasks: payroll-engine

Package: `packages/engine`. Status: **approved**. Tasks are ticked as they are committed.

## Rules for every task

- **One commit per task**, with a clear message. The spec files (`requirements.md`, `design.md`, `tasks.md`) are committed with Task 1.
- **Tests come first or with the code.** Each task lists its tests. Write them before or together with the code they cover, and see them fail first where that is practical.
- **Before each commit:** run `npm test` from the repo root and `npm run typecheck -w @muntu/engine`. Both must pass. If an edit or a test fails unexpectedly, stop and report. Do not work around it.
- Fixture rules only, with made-up rates. No real rates anywhere.
- No runtime dependencies. No clock, no `Date`, no `Math.random`, no I/O in `src/` (outside `*.test.ts` and `fixtures/`).
- Report any change from the approved design before making it.
- Do not touch anything outside `packages/engine` and `.kiro/specs/payroll-engine`, except the lockfile if a dev dependency changes.

## Tasks

- [x] 1. Spec files, shared types and errors
  - Commit `requirements.md`, `design.md` and `tasks.md`.
  - Add `src/types.ts` with every public type from design section 3 (`Money`, `Decimal`, `IsoDate`, `Month`, `EmployerType`, `WorkerType`, `Party`, `CalculationBasis`, `RuleKind`, `StatutoryRule`, `RuleRequirement`, `PayInput`, `CalcOptions`, `PayResult`, `Share`, `RateNotVerified`).
  - Add `src/errors.ts` with `EngineError`, `ErrorCode` (all codes from design 5.1), `Result<T>`, and helpers `ok()` and `fail()`.
  - Tests (`types.test.ts`, `errors.test.ts`): type-level checks with `expectTypeOf` (a rule needs `appliesTo`; `Money` cannot be assigned from a plain `number`), and runtime checks for the helpers.
  - Requirements: R1, R2.7, R2.8.
  - Commit: "payroll-engine: add spec files, public types and error model".

- [x] 2. Exact decimals and the one rounding function
  - Add `src/decimal.ts`: `parseDecimal(s)` returns `{ units: bigint, scale: bigint }`, accepts `/^\d+(\.\d{1,6})?$/`, rejects everything else (`1e-3`, `+1`, `.5`, `0.1234567`, empty).
  - Add `src/rounding.ts`: `roundHalfUp(numerator, denominator)` as in design 4.3, with its rule in a doc comment.
  - Tests first: round numbers; exact halves round up (`1/2`, `3/2`, `5/2`); just below half rounds down; zero numerator; large values beyond `2^53`; denominator 0 is a programmer error and throws a clear error; decimal parse and reject table.
  - Requirements: R3.1, R3.2, R3.4.
  - Commit: "payroll-engine: add exact decimals and roundHalfUp".

- [x] 3. Money helpers
  - Add `src/money.ts`: `ngwee(n)`, `isMoney(x)`, `toMoney(bigint)` with the `moneyOverflow` check, `sumMoney(...)` using `bigint`.
  - Tests first: accepts `0` and safe integers; rejects negatives in input checks, fractions, `NaN`, `Infinity`, `Number.MAX_SAFE_INTEGER + 1`; overflow returns an error and never a wrong number; sums are exact.
  - Requirements: R2.1, R2.4, R3.4, D10.
  - Commit: "payroll-engine: add Money helpers".

- [x] 4. Dates and months
  - Add `src/dates.ts`: `isIsoDate`, `isFirstOfMonth`, `isLastOfMonth`, `firstDay(month)`, `lastDay(month)`, `monthOf(date)`, `nextMonth`, `compareMonths`, `monthsBetween(from, to)`, `isInForce(rule, month)` per D1. No `Date` object.
  - Tests first: leap years (2024, 2100, 2000); 30 and 31 day months; invalid dates (`2027-02-30`, `2027-13-01`, `2027-1-1`); month ranges across a year end; `isInForce` at the first day, the last day, the day before `effectiveFrom`, with `effectiveTo` inclusive and absent.
  - Requirements: R2.5, R4.2, D1.
  - Commit: "payroll-engine: add date helpers and the in-force test".

- [x] 5. Rule validation
  - Add `src/validate/rules.ts`: `validateRules(rules)`, collecting every error, as in design 3.2 and 5.1.
  - Tests first, one test per error code: duplicate ID; `effectiveTo` before `effectiveFrom`; dates not on month boundaries for each kind, including `publicHoliday`; missing field for each kind (table-driven); `rate` below 0 and above 1; `multiplier` negative; `verified` with no `verifiedAt` or `verifiedBy`; empty `sourceUrl`; empty `appliesTo`; `publicHoliday` with a missing, invalid or out-of-range `date`; `maxDeduction` with neither `rate` nor `fixedAmount`; overlapping versions with the same kind, name and party (rejected) versus adjacent versions (accepted); several errors reported together; messages are plain English and name the value.
  - Requirements: R2.3, R2.6, R2.7, D1, D6, D12.
  - Commit: "payroll-engine: validate rules lists".

- [x] 6. Fixture rules and requirements
  - Add `src/fixtures/fixtureRules.ts` (not exported from `index.ts`) and `fixtureRequirements`, with made-up rates and clearly labelled fixtures:
    - `Fixture contribution`: employee 5% and employer 10% of basic, ceiling K2,000.00, plus an older version that ends mid-history.
    - A contribution on gross with different rates, for basis tests.
    - A fixed fee per party.
    - `minimumWage` with `basic` and `transport` components.
    - `holidayPay`: 48 hours a week, multiplier 2.
    - Several `publicHoliday` rules with dates in different months.
    - `maxDeduction`: 40% of gross (kept out of `fixtureRequirements`, per the approved note).
    - One unverified rule.
  - Tests first (`fixtures.test.ts`): the fixture list passes `validateRules`; the employee and employer rates differ; no fixture has a real-looking source URL (all use `https://example.invalid/...`).
  - Requirements: R14.1, R14.2.
  - Commit: "payroll-engine: add fixture rules for tests".

- [x] 7. Input validation
  - Add `src/validate/input.ts`: validators for `PayInput` (basic, other pay, other deductions, advances, holidays worked with `hoursWorked` decimal up to 2 places and at most 24), month, `PayChange[]` history and the minimum-wage pay breakdown.
  - Tests first: negative basic; negative other pay; negative advance amount or balance; negative other deduction; fractional ngwee; invalid month (0, 13, fraction); bad hours; empty IDs; duplicate advance IDs; several errors in one call; no partial result returned with errors.
  - Requirements: R2.1, R2.2, R2.4, R2.5, R2.7, R2.8, R9.1.
  - Commit: "payroll-engine: validate pay inputs".

- [x] 8. Rule selection and `rateNotVerified`
  - Add `src/select.ts`: `selectRules(rules, month, employerType, workerType, requirements?)` as in design 5.2.
  - Tests first: only rules in force for the month; `appliesTo` filter for employer type and worker category; unverified in-force rules are reported and not returned in `rules`; a required rule with no version in force is `missing`; a required rule with only an unverified version is `unverified`; an unrequired unverified rule is still reported (DD5); a rule outside its dates is never returned; rule ending mid-history; `business` employer type selects its own rules; requirements for other categories are ignored; result lists `ruleIds`.
  - Requirements: R4, R5.1 to R5.3, R5.5, R5.6, R2.9.
  - Commit: "payroll-engine: add rule selection and rateNotVerified detection".

- [x] 9. Contributions and fixed fees
  - Add `src/contributions.ts` as in design 5.3.
  - Tests first, with worked examples and the arithmetic in comments: 5% and 10% of K1,000.00 gives K50.00 and K100.00; a ceiling hit; basis `gross` including other pay and holiday pay; employee and employer never swapped (different rates); zero pay gives zero shares; one party unverified gives `null` for that party only; exact half-ngwee rounds up; fixed fee per party ignores pay; lines grouped by name.
  - Requirements: R7, R3.2, R3.3.
  - Commit: "payroll-engine: calculate contributions and fixed fees".

- [x] 10. Holiday pay
  - Add `src/holiday.ts` as in design 5.4 and section 9, note 2.
  - Tests first: the worked example (basic K2,600.00, 48 hours a week, multiplier 2, 8 hours worked gives K200.00); a fractional-hours case; a case where rounding an hourly rate first would give a different answer, with the engine matching the single-expression result; default hours from `standardDayHours`; a holiday in a month with no `holidayPay` rule adds nothing and reports `missing`; unverified `holidayPay` reports `unverified`; an unverified `publicHoliday` adds nothing and is reported; an unknown rule ID, a `date` in another month and a rule not in force are input errors; no holiday worked needs no `holidayPay` rule; two holidays in one month; the hourly rate does not appear in the result.
  - Requirements: R8, R3.2, D5, D6.
  - Commit: "payroll-engine: calculate holiday pay".

- [x] 11. Deductions: cap, room, other deductions and advances
  - Add `src/deductions.ts` as in design 5.5 and section 9, note 1.
  - Tests first: order (statutory, other deductions, advances); cap from `rate × basis`; cap limited by `fixedAmount`; cap from `fixedAmount` alone; other deductions that alone exceed the cap set `deductionCapExceeded`, deduct up to the cap, return the excess and deduct no advance; an advance larger than the room deducts the room and carries the rest; the net-pay floor sets `netPayFloorReached`; no `maxDeduction` rule and not required sets `deductionLimitNotVerified` and limits only by the floor; unverified optional `maxDeduction` is reported, not used, and sets the flag; `maxDeduction` required but missing deducts nothing, returns other deductions in full and carries every advance forward (R9.11); `null` net pay deducts nothing; statutory items above gross returns `statutoryExceedsGross`; `deducted + excess = requested` and `deducted + carriedForward = outstanding` in every case; zero room.
  - Requirements: R9, R5.4.
  - Commit: "payroll-engine: allocate deductions and advances".

- [x] 12. `calculatePay`
  - Add `src/calculatePay.ts` as in design 5.6, wiring Tasks 7 to 11.
  - Tests first: a full worked example with every line and the arithmetic in comments (gross, shares, fixed fees, holiday pay, other deduction, advance, net pay, employer cost); `net + statutory + other deducted + advances deducted = gross`; zero pay; missing required contribution rule gives `null` net pay and a `rateNotVerified` entry naming the rule; employer rule missing gives `null` employer cost only; holiday in a month with no holiday-pay rule; mid-history rule change picks the right version for each month; `ruleIdsUsed` sorted, unique and complete; `minimumWage` rules never used; input not mutated; same input gives identical output; result is plain JSON (`JSON.parse(JSON.stringify(r))` equals `r`); `business` employer type with no `payeBands` applied.
  - Requirements: R10, R2.9, R5.4, R3.5.
  - Commit: "payroll-engine: add calculatePay".

- [x] 13. Frozen recalculation
  - Extend `calculatePay` with `options.recordedRuleIds` as in design 5.6.
  - Tests first: recalculating with recorded IDs after later versions are added gives identical figures; a recorded ID missing from the list returns `recordedRuleMissing`; a recorded rule not in force for the month returns `recordedRuleNotInForce`; rules not recorded are never used even when newer; plain calculation of the same month on the changed list does differ when a newer version is in force (so the test can fail).
  - Requirements: R11.
  - Commit: "payroll-engine: add frozen payslip recalculation".

- [ ] 14. `checkMinimumWage`
  - Add `src/minimumWage.ts` as in design 5.7.
  - Tests first: pass; shortfall in one component only; shortfall in the total only; shortfall in both; a component the rule does not list counts towards the total only; a listed component missing from the pay counts as 0; total minimum from `fixedAmount` and from the sum of components; no rule in force and unverified rule give `rateNotVerified` with no verdict; rule ID recorded; exact boundary (pay equal to the minimum passes).
  - Requirements: R6.
  - Commit: "payroll-engine: add checkMinimumWage".

- [ ] 15. `estimateArrears`
  - Add `src/arrears.ts` as in design 5.8, reusing `select.ts` and `contributions.ts`.
  - Tests first: "K1,000 from March 2023" expanded across months; pay change mid-history; rule ending mid-history; a month with no verified rule gives `null`, marks totals `incomplete` and names the rule; employee and employer totals separate and a combined total; `from` before the first change, `to` before `from` and a range over 600 months are errors; unsorted and duplicate history; fixed notice and `penaltiesCalculated: false`; no holiday pay, advances or deductions included; result field named `estimatedExposure`.
  - Requirements: R12.
  - Commit: "payroll-engine: add estimateArrears".

- [ ] 16. Property tests, part 1
  - Add `src/properties/payAccounting.test.ts` with fast-check arbitraries for valid pay inputs against the fixture rules.
  - Properties: (1) net pay plus all employee deductions taken equals gross, including holiday pay; (2) no negative money anywhere in a pay result or arrears result; (7) rounding is consistent to the ngwee, compared with an independent `bigint` oracle in the test, including exact half cases.
  - Run each property with at least 200 cases and a fixed seed recorded on failure.
  - Requirements: R14.5.1, R14.5.2, R14.5.7, R3.
  - Commit: "payroll-engine: property tests for accounting and rounding".

- [ ] 17. Property tests, part 2
  - Add `src/properties/rulesAndAdvances.test.ts`.
  - Properties: (3) the engine never uses a rule outside its dates, using generated lists of sequential rule versions; (4) employee and employer shares are never swapped, using generated distinct rates per party; (5) an advance is never deducted twice across consecutive pay runs and carried-forward balances add up, simulating several runs; (6) a saved result recalculated after the rules list changes keeps its figures when given its recorded rule IDs.
  - Generators build valid rule lists only (month-aligned dates, no overlaps).
  - Requirements: R14.5.3 to R14.5.6.
  - Commit: "payroll-engine: property tests for rules, shares, advances and frozen results".

- [ ] 18. Public API, purity guard and README
  - Finalise `src/index.ts` exports (types, `selectRules`, `checkMinimumWage`, `calculatePay`, `estimateArrears`, `roundHalfUp`, `validateRules`, `ngwee`). Fixtures are not exported.
  - Tests first: an export test that checks the exact public names; a purity test that scans `src/` (excluding tests and fixtures) for `Date`, `Math.random`, `process`, `fetch`, `require(`, `node:` imports and any import outside the package; a test that `package.json` has no `dependencies`.
  - Write `packages/engine/README.md`: purpose; the meaning of `ruleIdsUsed` (every rule that decided part of the result, including a decision to charge nothing, and what it does not list) and the frozen-recalculation guarantee for complete results; the rounding rule; the in-force rule; money and decimals; error model; each decision D1 to D14 and the approved notes as approved; the statement that a finalised payslip stores its figures and is not recalculated; no wording claiming a figure is guaranteed, compliant or correct.
  - Cross-check the R14.4 edge-case list against the test files and add any missing case.
  - **Mutation check** (added at your request): break the code one way at a time and confirm the tests fail each time, then restore it. The five breaks are: (1) rounding (change `roundHalfUp` to round halves down); (2) the ceiling (ignore `ceiling` in the contribution base); (3) the party split (swap the employee and employer shares); (4) the deduction cap (ignore the `maxDeduction` cap); (5) the in-force test (make `isInForce` ignore `effectiveTo`). Record the failing test names for each in the task's commit message, and leave the code unchanged afterwards (`git diff` empty for `src/` before the commit). Add a script `npm run mutation-check -w @muntu/engine` only if it can be done without a new dependency; otherwise do it by hand.
  - Final verification: root `npm test`, the engine type check, and the root `npm run build` still pass.
  - Requirements: R13, R14.4, R14.6.
  - Commit: "payroll-engine: finalise public API, purity guard and README".

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 | 1 |
| R2 | 1, 3, 4, 5, 7 |
| R3 | 2, 3, 9, 10, 16 |
| R4 | 4, 8 |
| R5 | 8, 11, 12 |
| R6 | 14 |
| R7 | 9 |
| R8 | 10 |
| R9 | 7, 11 |
| R10 | 12 |
| R11 | 13 |
| R12 | 15 |
| R13 | 18 |
| R14 | 6, 16, 17, 18 |
