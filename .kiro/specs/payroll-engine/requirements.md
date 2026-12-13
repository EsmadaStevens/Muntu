# Requirements: payroll-engine

Package: `packages/engine` (`@muntu/engine`). Status: **approved**, with changes to D1, D6, D7 and D8. Design comes next, then tasks.

## Introduction

The payroll engine is a pure TypeScript package that calculates every figure Muntu shows for household employment in Lusaka: minimum-wage checks, monthly pay, contributions, holiday pay, advance deductions and an estimate of unpaid contributions (arrears). It has no AWS or network dependencies, no clock and no I/O, and it runs in a browser on its own.

Steering rules this spec follows:
- Money is integer ngwee (K1.00 = 100). No floating-point numbers for money. One documented rounding function.
- Statutory rules are data, not code. A month with no verified rule returns `rateNotVerified`. The engine never guesses.
- A result records the IDs of every rule it used. A finalised payslip stores its figures and is never recalculated.
- Tests use fixture rules with made-up rates. Real Zambian rates are out of scope.
- Code calculates every number. The engine never decides legal status.

## Glossary

- **Ngwee / Money**: a whole number of ngwee. K1,300.00 is `130000`.
- **Month**: a calendar month, `{ year, month }` with `month` 1 to 12. Passed in, never read from a clock.
- **Rule**: one `StatutoryRule` record. Rules are versioned: each version has its own `id`. `name` is the stable key shared by all versions of the same rule.
- **In force**: a rule is in force for a month under the definition in D1.
- **Verified**: `verified` is true and `verifiedAt` and `verifiedBy` are present.
- **Worker category**: the `WorkerType`, `"regular"` or `"shortTerm"`.
- **Frozen recalculation**: recalculating a saved result from the rule IDs it recorded (Requirement 11).

## Decisions I need from you

Each item is a place where your scope leaves a gap or two parts conflict. The requirements below assume my recommendation. Tell me which to change.

| # | Question | My recommendation |
|---|---|---|
| D1 | What does "in force for a month" mean when a rule starts or ends mid-month? | A rule is in force for a month if it is in force on the **first day** of that month. `effectiveTo` is inclusive. The engine does not prorate. A rule whose `effectiveFrom` is not the first day of a month, or whose `effectiveTo` is not the last day of a month, is rejected as invalid data. **This applies to every kind of rule, `publicHoliday` included (approved).** |
| D2 | How does the engine know a rule is *required* (so a missing one is flagged)? | Pass a data list `ruleRequirements`: for each employer type and worker category, the `name` (and `party`) of every rule that must be in force. It is data, not code, and the fixtures include one. Without it the engine could not tell "no contribution applies" from "the rule is missing". |
| D3 | What does a result show when a needed rule is missing or unverified? | The affected figure is `null` with the rule name listed under `rateNotVerified`. A total that depends on a `null` figure is also `null` (net pay when an employee share is unknown, employer total cost when an employer figure is unknown). Figures that do not depend on it are still calculated. A partly calculated net pay is never shown. Holiday pay is the exception you specified: it adds nothing and flags `rateNotVerified`. |
| D4 | How are rates stored, so money maths stays exact? | Rates are exact decimals (a decimal string such as `"0.05"` or a scaled integer), never binary floats. Each money figure is rounded **once**, **half up to the nearest ngwee**, per line item. Totals are sums of already-rounded lines. The design step picks the representation. |
| D5 | Holiday pay: your rule validation says rates must be 0 to 1, but a holiday multiplier is usually above 1. Where do "hours" and the multiplier live? | Add two optional fields to `StatutoryRule`: `multiplier` (an exact decimal, 0 or more) and `hoursPerWeek` (a whole number above 0). `rate` stays 0 to 1. Formula: `hourlyRate = monthlyBasic × 12 ÷ (52 × hoursPerWeek)`, and `holidayPay = round(hourlyRate × hoursWorked × multiplier)`, rounded once at the end. The input gives `hoursWorked` for each worked holiday, or the rule gives a default `standardDayHours`. The rule's data decides whether `multiplier` is the extra on top of monthly pay or the full day rate. The engine does not make that legal call. |
| D6 | How is a public holiday represented? | A `publicHoliday` rule has an explicit `date` field (ISO `YYYY-MM-DD`) for the holiday, and `name` is the holiday name (approved). Its `effectiveFrom` and `effectiveTo` describe the validity of that rule version, as for every other rule, and follow D1. The `date` must lie between `effectiveFrom` and `effectiveTo`. A holiday counts in a month when its rule is in force for the month (D1) and its `date` falls in that month. |
| D7 | `maxDeduction`: what is the limit based on, and in what order are deductions taken? | The cap is the rule's `rate` times its `calculationBasis` (`basic` or `gross`), limited by its `fixedAmount` when both are present, or just `fixedAmount` when there is no `rate`. **It caps all non-statutory deductions combined (approved).** Order: statutory employee shares and employee fixed fees first (never reduced and never counted against the cap), then other deductions, then advances. Net pay never goes below zero. |
| D8 | What are "other deductions"? | Labelled amounts the caller passes (for example an agreed deduction). They count against the `maxDeduction` cap before advances do. **If they alone exceed the cap, the engine does not reject (approved).** It deducts up to the cap, flags `deductionCapExceeded`, and returns the excess for each item. Advances then get nothing. The engine does not carry other deductions forward. The caller decides what to do with the excess. |
| D9 | `payeBands` is in your `kind` list, but PAYE for businesses is out of scope. | The type and `bands` field exist so rule data can be stored. The engine **ignores** `payeBands` rules in v1. |
| D10 | `Money` as `number` or `bigint`? | A safe-integer `number`, branded. Results must be plain JSON, so they can be saved with a payslip. A value above `Number.MAX_SAFE_INTEGER` is rejected. |
| D11 | Throw on bad input, or return errors? | Return errors as values: `{ ok: false, errors: [...] }`, with every error found, each with a code, the field path and a plain-English message. The engine never throws for bad data. |
| D12 | Two rules with the same name, party and category overlap in time. | Reject as invalid rule data (`ambiguousRules`). The engine never picks one. |
| D13 | Arrears wording. | The result field is `estimatedExposure`, never "owed". The result carries the fixed notice `"NAPSA makes the final assessment."`. A month before the first pay change in the history is an input error. |
| D14 | Fixed fees when gross pay is zero (added after approval). | Employer-party fees still apply. Employee-party fees are skipped and flagged `employeeFeeSkippedZeroPay`. See R7.7. |

## Requirements

### Requirement 1: Data types

**User story:** As a developer, I want precise types for money, months and rules, so that the rest of the app cannot pass an unsafe value.

#### Acceptance criteria
1. THE engine SHALL export a `Money` type that is a whole number of ngwee.
2. THE engine SHALL export `EmployerType` (`"household" | "business"`) and `WorkerType` (`"regular" | "shortTerm"`).
3. THE engine SHALL export a `Month` type, `{ year, month }`, and dates SHALL be ISO `YYYY-MM-DD` strings.
4. THE engine SHALL export a `StatutoryRule` type with: `id`, `name`, `kind` (`"contribution" | "minimumWage" | "fixedFee" | "payeBands" | "publicHoliday" | "holidayPay" | "maxDeduction"`), `party` (`"employee" | "employer"`), `rate`, `fixedAmount`, `ceiling`, `bands`, `components`, `calculationBasis` (`"basic" | "gross"`), `appliesTo` (employer types and worker categories), `effectiveFrom`, `effectiveTo`, `sourceUrl`, `verified`, `verifiedAt` and `verifiedBy`.
5. THE `StatutoryRule` type SHALL also have the optional fields `multiplier`, `hoursPerWeek` and `standardDayHours` (D5), and `date`, the holiday's ISO date, which a `publicHoliday` rule SHALL have (D6).
6. `components` SHALL hold, for a `minimumWage` rule, a list of named monthly minimums (for example `basic`, `transport`).
7. `effectiveTo`, `rate`, `fixedAmount`, `ceiling`, `bands` and `components` SHALL be optional, and which are required SHALL depend on `kind` (Requirement 2).
8. All result types SHALL be plain JSON data: no functions, no `undefined` members, no `Date` objects.

### Requirement 2: Input validation

**User story:** As an employer, I want mistakes in the numbers I enter to be caught with a clear message, so that I never get a wrong payslip from bad input.

#### Acceptance criteria
1. WHEN any pay amount is negative, THE engine SHALL reject the input.
2. WHEN any advance amount or outstanding balance is negative, THE engine SHALL reject the input.
3. WHEN any rule `rate` is below 0 or above 1, THE engine SHALL reject the rules list. (`multiplier` is not a rate and is checked separately: 0 or more.)
4. WHEN any money value is not a whole number or is not a safe integer, THE engine SHALL reject it.
5. WHEN a month is not a valid year and month, THE engine SHALL reject it.
6. WHEN a rule is inconsistent, THE engine SHALL reject the rules list. This covers: duplicate `id`; `effectiveTo` before `effectiveFrom`; an empty `sourceUrl`; `verified` true with no `verifiedAt` or `verifiedBy`; a missing field its `kind` needs; an empty `appliesTo`; `effectiveFrom` or `effectiveTo` not aligned to month boundaries, for every kind including `publicHoliday` (D1); a `publicHoliday` rule with a missing or invalid `date`, or a `date` outside its own `effectiveFrom` and `effectiveTo` (D6); a `maxDeduction` rule with neither `rate` nor `fixedAmount`; overlapping rules with the same `name`, `party` and category (D12).
7. WHEN input is invalid, THE engine SHALL return every error found, each with a code, the path of the field and a plain-English message that names the value and what is wrong (D11).
8. THE engine SHALL NOT throw for invalid data, and SHALL NOT return a partial calculation alongside errors.
9. WHEN `employerType` is `"business"`, THE engine SHALL still validate and select rules, and SHALL NOT apply any `payeBands` rule (D9).

### Requirement 3: Arithmetic and rounding

**User story:** As an employer, I want every figure to be exact to the ngwee and to add up, so that my payslips are consistent.

#### Acceptance criteria
1. THE engine SHALL use **one** exported rounding function, with its rule documented in the code and the README: round half up to the nearest ngwee (D4).
2. THE engine SHALL apply that function to every money figure derived from a rate, a multiplier or a division, and SHALL NOT round anywhere else.
3. THE engine SHALL round each line item once, and SHALL sum totals from already-rounded lines.
4. THE engine SHALL NOT use floating-point arithmetic for any money result. Rates SHALL be exact decimals (D4).
5. FOR the same input and rules, THE engine SHALL return identical output.

### Requirement 4: Rule selection

**User story:** As a developer, I want the engine to choose the rules in force for a pay month, so that a payslip uses the right figures for that month.

#### Acceptance criteria
1. WHEN given a rules list, a month, an employer type and a worker category, THE `selectRules` function SHALL return the rules in force for that month whose `appliesTo` includes both the employer type and the worker category.
2. A rule of any kind SHALL be in force for a month if `effectiveFrom` is on or before the first day of the month and `effectiveTo` is absent or on or after that day (D1). A holiday SHALL count in a month only when its `publicHoliday` rule is in force for that month and its `date` falls inside that month (D6).
3. THE engine SHALL NOT use a rule outside its dates for any calculation.
4. THE engine SHALL select only verified rules for calculation. A rule that is in force but not verified SHALL be reported as `rateNotVerified` (Requirement 5) and never used.
5. THE result of selection SHALL list the IDs of the rules it returned.

### Requirement 5: Missing and unverified rules

**User story:** As an employer, I want the app to say plainly when it has no verified rate for a month, so that I am never shown a guessed figure.

#### Acceptance criteria
1. THE engine SHALL accept `ruleRequirements`, a data list of the rule `name` and `party` required for each employer type and worker category (D2).
2. WHEN a required rule has no version in force for the month, THE result SHALL include `rateNotVerified` with that rule's name, its party and the reason `"missing"`.
3. WHEN a required rule's version in force is not verified, THE result SHALL include `rateNotVerified` with that rule's name, its party and the reason `"unverified"`.
4. THE engine SHALL set every figure that depends on such a rule to `null`, and every total that depends on a `null` figure to `null` (D3).
5. THE engine SHALL NOT substitute zero, a previous month's rule or any default rate.
6. A result with no problems SHALL have an empty `rateNotVerified` list.

### Requirement 6: Minimum wage check

**User story:** As an employer, I want to see exactly how far a wage is below the minimum, so that I know the exact shortfall.

#### Acceptance criteria
1. WHEN given a pay breakdown (named components), the rules and a month, THE `checkMinimumWage` function SHALL compare each component and the total with the minimum in the `minimumWage` rule in force.
2. THE total minimum SHALL be the rule's `fixedAmount` when present, and otherwise the sum of its component minimums.
3. WHEN every component and the total meet the minimum, THE function SHALL return `pass`.
4. WHEN any comparison falls short, THE function SHALL return the shortfall in ngwee for each short component and for the total.
5. A pay component that the rule does not list SHALL count towards the total only. A listed component missing from the pay SHALL be treated as 0.
6. WHEN there is no verified `minimumWage` rule in force, THE function SHALL return `rateNotVerified` with the rule name and no pass or fail verdict.
7. THE function SHALL record the ID of the rule it used.
8. THE function SHALL compare monthly amounts only. Part-month proration is out of scope.

### Requirement 7: Contributions and fixed fees

**User story:** As an employer, I want each contribution split between me and my worker, so that I know what to pay and what to deduct.

#### Acceptance criteria
1. FOR each `contribution` rule in force and verified, THE engine SHALL calculate the base as the worker's basic pay or gross pay, as the rule's `calculationBasis` says. Gross pay includes holiday pay.
2. WHEN the rule has a `ceiling`, THE engine SHALL use the lower of the base and the ceiling.
3. THE contribution SHALL be the base multiplied by the rule's `rate`, rounded once (Requirement 3).
4. THE engine SHALL report each contribution by `name`, with an employee share from the employee-party rule and an employer share from the employer-party rule. The two SHALL never be swapped.
5. WHEN only one party's rule is verified, THE engine SHALL calculate that share and set the other to `null` with `rateNotVerified`.
6. FOR each `fixedFee` rule in force and verified, THE engine SHALL apply its `fixedAmount` to the party named in the rule, and SHALL NOT scale it by pay.
7. WHEN gross pay is zero (D14, approved):
   1. THE engine SHALL return a zero contribution for every verified contribution rule in force.
   2. Employer-party fixed fees SHALL still apply, because the worker is still employed and they do not affect net pay.
   3. Employee-party fixed fees SHALL NOT be charged. THE result SHALL set `flags.employeeFeeSkippedZeroPay` to true when a verified employee-party fee that is in force was skipped, and false otherwise.
   4. An employee-party fixed fee that is missing or unverified SHALL still be listed in `rateNotVerified`, but at zero gross pay it SHALL NOT make the employee statutory total or net pay `null`, because the fee is not charged in that month.

### Requirement 8: Holiday pay

**User story:** As an employer, I want pay for public holidays that my worker worked, so that I pay what the rules say.

#### Acceptance criteria
1. THE engine SHALL take public holidays only from `publicHoliday` rules and their `date` field (D6), never from code.
2. THE input SHALL name which holidays in the month were worked, by rule `id`, with the hours worked for each, or a default from the `holidayPay` rule's `standardDayHours`.
3. WHEN a worked holiday is a `publicHoliday` rule that is in force for the month but not verified, THE engine SHALL add no pay for it and SHALL report it as `rateNotVerified`. WHEN the ID is not in the rules list, or its `date` is not in the month, or its rule is not in force for the month, THE engine SHALL return an input error.
4. THE hourly rate SHALL be the monthly basic pay times 12, divided by 52 times the `hoursPerWeek` of the `holidayPay` rule (D5). The fixture rule SHALL use 48 hours a week.
5. THE holiday pay for a holiday SHALL be hourly rate, times hours worked, times the rule's `multiplier`, rounded once.
6. WHEN the `holidayPay` rule is missing or unverified, THE engine SHALL add nothing to gross pay and SHALL report `rateNotVerified`.
7. WHEN no holiday was worked, THE engine SHALL add nothing and SHALL NOT require a `holidayPay` rule.
8. THE result SHALL list holiday pay as separate lines per holiday, and SHALL include the `holidayPay` and `publicHoliday` rule IDs in the rules used.

### Requirement 9: Advances and other deductions

**User story:** As an employer, I want an advance repaid only as far as the rules and my worker's pay allow, so that nobody is left with nothing.

#### Acceptance criteria
1. THE input SHALL include each outstanding advance with its `id` and outstanding balance, and each other deduction with a label and an amount.
2. THE engine SHALL take deductions in this order (D7, D8): statutory employee items first (employee shares and employee fixed fees), then other deductions in the order the input lists them, then advances in the order the input lists them.
3. STATUTORY employee items SHALL NOT be reduced and SHALL NOT count against the `maxDeduction` cap.
4. THE **cap** on non-statutory deductions SHALL be the `maxDeduction` rule in force, if any: its `rate` times the base given by `calculationBasis`, limited by its `fixedAmount` when both are present, or its `fixedAmount` alone when it has no `rate`. THE cap SHALL apply to other deductions and advances combined.
5. THE room for non-statutory deductions SHALL be the lower of what remains of the cap and net pay after statutory items. WHEN there is no `maxDeduction` rule in force and none is required, only the second limit applies.
6. EACH other deduction SHALL be deducted up to the remaining room. THE result SHALL show, for each, the amount deducted and the excess not deducted. Deducted plus excess SHALL equal the amount given.
7. WHEN other deductions alone exceed the cap, THE engine SHALL NOT reject the input. It SHALL deduct up to the cap, SHALL set `deductionCapExceeded`, SHALL return the excess, and SHALL deduct no advance.
8. WHEN other deductions or advances are limited by net pay and not by the cap, THE engine SHALL set `netPayFloorReached`.
9. EACH advance SHALL be deducted up to the lower of its outstanding balance and the room left after other deductions and earlier advances. FOR each advance, THE result SHALL show the amount deducted and the balance carried forward. Deducted plus carried forward SHALL equal the outstanding balance.
10. WHEN an advance is larger than the room, THE engine SHALL deduct what the room allows and carry the rest forward.
11. WHEN a `maxDeduction` rule is required but missing or unverified, or net pay after statutory items is `null` (Requirement 5), THE engine SHALL deduct no other deduction and no advance, SHALL return every other deduction in full as excess, and SHALL carry every advance balance forward in full.
12. THE engine SHALL NOT deduct an advance or other deduction that is not in the input. The caller decides which to include.
13. WHEN statutory employee items alone exceed gross pay, THE engine SHALL return an input error, because net pay cannot be negative and statutory items are not reduced.
14. THE engine SHALL treat the result's carried-forward balances as the next pay run's outstanding balances, so that an advance is never deducted twice.

### Requirement 10: Monthly pay calculation

**User story:** As an employer, I want one calculation of what my worker is paid and what it costs me, so that I can pay and plan.

#### Acceptance criteria
1. WHEN given a pay input, the rules, the month and `ruleRequirements`, THE `calculatePay` function SHALL return gross pay, the contribution lines, fixed fees, holiday pay lines, other deductions, advance deductions, net pay, employer total cost and the list of rule IDs used.
2. Gross pay SHALL be basic pay plus other pay components plus holiday pay.
3. Net pay SHALL be gross pay minus every employee deduction actually taken: the employee shares, employee fixed fees, other deductions deducted and advance deductions. Net plus all employee deductions taken SHALL equal gross. An excess returned under Requirement 9 is not a deduction taken.
4. Employer total cost SHALL be gross pay plus employer shares plus employer fixed fees. Advance repayments do not change it.
5. WHEN pay is zero, THE function SHALL return zero for every figure that depends on pay. Employer-party fixed fees do not depend on pay and still apply (R7.7), so employer total cost at zero pay equals the employer fixed fees.
6. THE result SHALL contain no negative money value.
7. THE result SHALL list, once each and sorted, the ID of every rule that decided part of the result, including a decision to charge nothing (for example an employee fixed fee skipped at zero gross pay, R7.7). A rule that changed nothing, an unverified rule, a `payeBands` rule and a `minimumWage` rule are not listed.
8. THE result SHALL record the month, the employer type and the worker category it was calculated for.
9. THE function SHALL be pure: no clock, no I/O, no changes to its input.

### Requirement 11: Frozen payslips

**User story:** As an employer, I want a saved payslip never to change when the rules change later, so that the figures my worker received stay the same.

#### Acceptance criteria
1. THE `calculatePay` function SHALL accept an optional list of recorded rule IDs.
2. WHEN recorded rule IDs are given, THE engine SHALL use exactly those rules and SHALL NOT use any other rule in the list.
3. WHEN recorded rule IDs are given and the rules list has since gained new versions, THE engine SHALL return the same figures as the original calculation.
4. WHEN a recorded ID is missing from the rules list, or the rule is not in force for the month, THE engine SHALL return an error. It SHALL NOT recalculate with a different rule.
5. THE README SHALL state that a finalised payslip stores its figures and is not recalculated. Frozen recalculation is a check and not the storage mechanism.

### Requirement 12: Arrears estimate

**User story:** As an employer who never registered a worker, I want an estimate of the contributions I may have missed, so that I can plan to put it right.

#### Acceptance criteria
1. WHEN given a pay history, the rules, `fromMonth`, `toMonth` and the employer type and worker category, THE `estimateArrears` function SHALL return a result for each month in the range.
2. THE history SHALL be a list of pay changes, each with a first month and a basic pay (and optional other components), for example "K1,000 from March 2023". THE engine SHALL expand them to months, using the latest change on or before each month.
3. WHEN `fromMonth` is before the first pay change, THE engine SHALL reject the input. WHEN `toMonth` is before `fromMonth`, THE engine SHALL reject it.
4. FOR each month, THE result SHALL show the pay used, the employee share, the employer share, the rule IDs used and any `rateNotVerified`. Shares come from contribution rules only (Requirement 7).
5. WHEN a month has no verified rule for a party, THE figure for that party SHALL be `null`, and THE totals SHALL include only months with a figure and SHALL be marked `incomplete`.
6. A rule ending partway through the history SHALL apply only to the months it is in force for. Later months SHALL use the rule then in force, or be flagged.
7. THE result SHALL show employee total and employer total separately, and a combined total.
8. THE result SHALL name its figures `estimatedExposure` and SHALL include the notice `"NAPSA makes the final assessment."` (D13).
9. THE engine SHALL NOT calculate any penalty or interest. Penalties may apply, and the result SHALL say `penaltiesCalculated: false`.
10. THE engine SHALL NOT include holiday pay, advances or other deductions in arrears.

### Requirement 13: Package properties

**User story:** As the developer, I want the engine to stay pure and portable, so that the frontend and server run identical code.

#### Acceptance criteria
1. THE package SHALL have no runtime dependencies. Vitest and fast-check SHALL be development dependencies only.
2. THE package SHALL NOT import any AWS or Node-only module, SHALL NOT read the clock or random numbers, and SHALL run in a browser.
3. THE package SHALL export its public API from `src/index.ts`: types, `selectRules`, `checkMinimumWage`, `calculatePay`, `estimateArrears`, the rounding function and the validation function.
4. THE package SHALL NOT produce any wording for the UI beyond the fixed notice in Requirement 12 and the `rateNotVerified` reasons.
5. THE package SHALL NOT claim any figure is guaranteed, compliant or correct.
6. THE README of the package SHALL document the rounding rule, the in-force rule and each decision D1 to D14 as it was approved.

### Requirement 14: Tests

**User story:** As the developer, I want worked examples and properties that prove the engine, so that I can trust it before real rates exist.

#### Acceptance criteria
1. THE tests SHALL use fixture rules with made-up rates in a fixture file. Real rates SHALL NOT appear in the package.
2. THE fixtures SHALL give the employee and the employer different rates, so that swapped shares are detected.
3. THE tests SHALL include worked examples with round numbers that can be checked by hand, with the arithmetic written in a comment.
4. THE tests SHALL cover these edge cases: a ceiling hit, zero pay, a month with no rule, a rule ending mid-history, a pay change mid-history, an advance larger than the allowed deduction, a holiday in a month with no holiday-pay rule, other deductions that alone exceed the `maxDeduction` cap (`deductionCapExceeded`, excess returned, no advance deducted), a holiday rule whose `date` is in another month, a rule with mid-month dates (rejected), and zero gross pay with fixed fees (employer fee applied, employee fee skipped and flagged).
5. THE tests SHALL include these fast-check properties:
   1. net pay plus all employee deductions equals gross pay, including holiday pay;
   2. no money value in any result is negative;
   3. the engine never uses a rule outside its dates;
   4. employee and employer shares are never swapped;
   5. an advance is never deducted twice across consecutive pay runs, and carried-forward balances add up;
   6. a saved result recalculated after the rules list changes keeps its figures when given its recorded rule IDs;
   7. rounding is consistent to the ngwee.
6. ALL tests SHALL pass before each commit, and the package SHALL type-check.

## Out of scope

Real Zambian rates; PAYE bands (types only, D9); business employer calculations beyond rule selection; penalties and interest; leave accrual; final pay; part-month proration; money formatting (`K1,300.00`); UI; AWS; persistence.

## Worked example (fixture, made-up rates)

Rules: employee contribution 5%, employer contribution 10%, both on basic, ceiling K2,000.00.
Basic K1,000.00 (`100000`). Employee share `100000 × 0.05 = 5000` (K50.00). Employer share `100000 × 0.10 = 10000` (K100.00). Gross `100000`. Net `100000 − 5000 = 95000` (K950.00). Employer cost `100000 + 10000 = 110000` (K1,100.00).

Holiday pay (fixture): basic K2,600.00 (`260000`), 48 hours a week, multiplier 2, 8 hours worked.
Hourly rate `260000 × 12 ÷ (52 × 48) = 1250` (K12.50). Holiday pay `1250 × 8 × 2 = 20000` (K200.00).
