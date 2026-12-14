# @muntu/engine

The Muntu payroll engine. Pure TypeScript with **no runtime dependencies**: no AWS, no network, no clock, no randomness and no I/O. The same code runs on the server and in a browser.

It works out, for a household that employs a worker in Lusaka:

- a minimum-wage check (`checkMinimumWage`);
- one month's pay (`calculatePay`): gross pay, contributions split between employee and employer, fixed fees, holiday pay, other deductions, advances, net pay, the employer's total cost, and the rules used;
- an estimate of contributions that may not have been paid (`estimateArrears`);
- which rules are in force for a month (`selectRules`).

The engine makes no claim about the legal status of any figure. It calculates with the rules it is given. Every result carries the ids of the rules it used, so the app can say "calculated using the rules dated ...".

Rates in the tests are made up. Real statutory rules are data in a separate list, added only after a person has verified them.

## Use

```ts
import { calculatePay, ngwee } from '@muntu/engine';

const result = calculatePay(
  { employerType: 'household', workerType: 'regular', basic: ngwee(100000) }, // K1,000.00
  rules,                    // the versioned rules list
  { year: 2027, month: 6 }, // the pay month, always passed in
  { requirements },         // the rules that must be in force
);
if (result.ok) console.log(result.value.netPay); // a whole number of ngwee, or null
else console.log(result.errors);
```

The package exports TypeScript source. A Next.js app that imports it needs `transpilePackages: ['@muntu/engine']` in `next.config.ts`.

| Export | What it does |
|---|---|
| `calculatePay(input, rules, month, options)` | One month's pay. `options.requirements` lists the rules that must exist. `options.recordedRuleIds` recalculates from recorded rules (see below). |
| `checkMinimumWage(pay, rules, month, scope)` | Compares each pay component and the total with the minimum. Returns `pass`, `shortfall`, or `rateNotVerified`. |
| `estimateArrears(history, rules, fromMonth, toMonth, scope, options)` | Month-by-month contributions from a pay history. |
| `selectRules(rules, month, employerType, workerType, requirements?)` | The verified rules in force, and what is missing or unverified. |
| `validateRules(rules)` | Checks a rules list from outside the engine. |
| `roundHalfUp(numerator, denominator)` | The one rounding function. |
| `ngwee(n)` | Makes a `Money` from a number you know is valid (for tests and fixtures). |
| `ARREARS_NOTICE` | The sentence every arrears estimate carries. |

## Money and rounding

- **Money is a whole number of ngwee** (K1.00 = 100), held as a safe-integer `number` so results stay plain JSON. Internally every calculation uses `bigint`. No floating-point number is ever used for money.
- **Rates, multipliers and hours are exact decimal strings** such as `"0.05"` or `"7.5"`, with at most 6 decimal places (2 for hours).
- **There is one rounding function, `roundHalfUp`.** It rounds `numerator ÷ denominator` to the nearest whole ngwee, and a value exactly halfway rounds **up**. It is applied once to each money figure that comes from a rate, a multiplier or a division: each contribution share, the deduction cap, and each holiday-pay line. Totals are exact sums of rounded lines and are not rounded again.
- **Holiday pay is one exact expression, rounded once:** `round(basic × 12 × hours × multiplier ÷ (52 × hoursPerWeek))`. The hourly rate is never rounded, stored or returned.

## Rules are data

A rule (`StatutoryRule`) has an `id` (one per version), a `name` (shared by all versions), a `kind`, dates, a `sourceUrl`, and a `verified` flag with `verifiedAt` and `verifiedBy`. The list is **append-only**: end a rule with `effectiveTo` and add a new version with a new `id`.

- **In force.** A rule is in force for a month if it is in force on the **first day of the month**. `effectiveFrom` must be the first day of a month and `effectiveTo` the last day of a month, for every kind of rule. The engine does not prorate part months.
- **Verified only.** Only verified rules are ever used for a figure.
- **Never a guess.** If a rule that a figure needs is missing or unverified, the figure is `null` and the rule is named in `rateNotVerified`. Any total that depends on a `null` figure is also `null`.

## Results and errors

- Every public function returns `{ ok: true, value }` or `{ ok: false, errors }`. Bad input is never thrown. All errors are returned together, each with a `code`, the `path` of the field and a plain-English `message`.
- Results are plain JSON. Absent figures are `null`.
- Money is never negative in a result.

### `ruleIdsUsed`

`ruleIdsUsed` lists, sorted and once each, **every rule that decided part of the result, including a decision to charge nothing.** For example, an employee fixed fee that was skipped because gross pay was zero is listed. It does not list a rule that changed nothing (a `holidayPay` rule when no worked holiday could be paid, or a holiday that was not worked), an unverified rule (reported in `rateNotVerified` instead), a `payeBands` rule (ignored in v1), or a `minimumWage` rule (the pay calculation does not use it).

### Frozen payslips

**A finalised payslip stores its figures and is not recalculated.** Recalculating with `options.recordedRuleIds` is a check, not the storage mechanism. It uses exactly the recorded rules and no others, so rules added to the list later never change the answer. If a recorded rule is missing from the list, or is no longer in force for that month, it returns an error and does not fall back to another rule.

For a complete result (one with no `rateNotVerified`), recalculating from `ruleIdsUsed` returns the **whole** result again: figures, flags and `rateNotVerified`. A result that has `rateNotVerified` is outside that guarantee, because unverified rules are not recorded.

## Decisions

These were approved with the requirements, design and tasks (`.kiro/specs/payroll-engine`).

- **D1.** A rule is in force for a month if in force on the first day of the month. `effectiveTo` is inclusive. Rule dates must be month-aligned, for every kind.
- **D2.** A data list `requirements` says which rules (by kind, name and party) must be in force for each employer type and worker category. Without it the engine cannot tell "nothing applies" from "the rule is missing".
- **D3.** A figure that depends on a missing or unverified rule is `null`, and so is any total built on it. Holiday pay adds nothing and is flagged.
- **D4.** Rates are exact decimals. Each money figure is rounded once, half up, per line.
- **D5.** Holiday pay uses `multiplier`, `hoursPerWeek` and `standardDayHours` on the `holidayPay` rule. The rule's data decides whether the multiplier is the extra on top of monthly pay or the full day rate.
- **D6.** A `publicHoliday` rule has an explicit `date`. Its `effectiveFrom` and `effectiveTo` describe the validity of the rule version. A holiday counts in a month when its rule is in force and its `date` falls in that month.
- **D7.** `maxDeduction` caps all non-statutory deductions combined (other deductions, then advances). Statutory items come first and are never reduced.
- **D8.** If other deductions alone exceed the cap, nothing is rejected: the engine deducts up to the cap, sets `deductionCapExceeded`, and returns the excess for each item.
- **D9.** `payeBands` rules can be stored but are ignored in v1.
- **D10.** `Money` is a branded safe-integer `number`, and results are plain JSON.
- **D11.** Errors are returned as values, not thrown.
- **D12.** Two versions of one rule (same kind, name and party) must not overlap in time for the same category.
- **D13.** Arrears results use the field `estimatedExposure`, carry the notice "NAPSA makes the final assessment.", and set `penaltiesCalculated: false`. A start month before the first pay entry is an input error.
- **D14.** At zero gross pay, employer-party fixed fees still apply and employee-party fixed fees are skipped, with `flags.employeeFeeSkippedZeroPay` set.

Approved notes:

- `maxDeduction` is optional in v1. With no verified cap, advances are limited only by the net-pay floor, `flags.deductionLimitNotVerified` is `true`, and `deductionCap` is `null`. If the cap is listed in `requirements` and is missing or unverified, nothing is deducted and every advance balance carries forward in full.
- `flags.netPayFloorReached` says net pay, not the cap, limited a deduction.
- Statutory items that alone exceed gross pay are an input error (`statutoryExceedsGross`), because net pay cannot be negative and statutory items are never reduced.

## Tests

```bash
npm test                                  # all tests, from the repo root
npm run typecheck -w @muntu/engine
npm run mutation-check -w @muntu/engine   # breaks the code five ways and checks the tests notice
```

- Tests use **fixture rules with made-up rates** (`src/fixtures`). No real rates appear in this package.
- Worked examples use round numbers, with the arithmetic in comments.
- Property tests (fast-check) check, over random inputs: net pay plus employee deductions equals gross pay; no negative money; no rule is used outside its dates; employee and employer shares are never swapped; an advance is never deducted twice and carried-forward balances add up; a saved result recalculated from its rule ids keeps its figures; rounding is exact to the ngwee against an independent oracle.
- `npm run mutation-check` applies five deliberate breaks to the source one at a time (rounding, the ceiling, the party split, the deduction cap, the in-force test), runs the tests, and restores the file. Every break must make at least one test fail.

## Not in this package

Real statutory rates, PAYE for businesses, penalties and interest, leave accrual, final pay, part-month proration, money formatting (`K1,300.00`), any UI, and any storage.
