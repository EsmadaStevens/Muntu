# Design: payroll-engine

Package: `packages/engine` (`@muntu/engine`). Status: **approved**, with the two notes in section 9. Tasks come next.

This design implements the approved requirements (`requirements.md`, decisions D1 to D13). Requirement numbers appear in brackets, for example [R7.2].

## 1. Overview

The engine is a set of pure functions over plain JSON data. Nothing reads a clock, a random source, the network or the file system. Every public function validates its input first and returns a `Result`: either `{ ok: true, value }` or `{ ok: false, errors }`. It never throws for bad data [R2.7, R2.8].

All money maths uses `bigint` internally, so intermediate products cannot lose precision. Money crosses the public API as a safe-integer `number`, so results stay plain JSON [R1.8, D10]. Rates are exact decimal strings, never binary floats [R3.4, D4].

```mermaid
flowchart TD
  A[Input + rules + month + options] --> B[validate rules and input]
  B -->|errors| X[return ok:false, errors]
  B --> C[select rules in force, verified, applicable]
  C --> D[find missing and unverified: rateNotVerified]
  D --> E[holiday pay lines]
  E --> F[gross]
  F --> G[contributions and fixed fees]
  G --> H[net pay after statutory items]
  H --> I[cap and room]
  I --> J[other deductions, then advances]
  J --> K[net pay, employer cost, rule IDs used]
```

## 2. Package layout

```
packages/engine/src/
  index.ts            public API only
  types.ts            public types
  money.ts            Money, ngwee(), isMoney(), checked conversion from bigint
  decimal.ts          parseDecimal(): exact decimals as bigint numerator and scale
  rounding.ts         roundHalfUp(): the one rounding function
  dates.ts            Month and ISO date helpers, no Date object
  errors.ts           EngineError, ErrorCode, Result helpers
  validate/
    rules.ts          validateRules()
    input.ts          validators for pay, deductions, history
  select.ts           selectRules(), findRateNotVerified()
  contributions.ts    contribution and fixed-fee lines
  holiday.ts          holiday pay lines
  deductions.ts       cap, room, other deductions, advances
  minimumWage.ts      checkMinimumWage()
  calculatePay.ts     calculatePay()
  arrears.ts          estimateArrears()
  fixtures/           fixtureRules.ts (test only, not exported from index.ts)
  *.test.ts           unit and property tests next to each module
README.md             rounding rule, in-force rule, decisions D1 to D13
```

No runtime dependencies [R13.1]. `index.ts` exports types, `selectRules`, `checkMinimumWage`, `calculatePay`, `estimateArrears`, `roundHalfUp` and `validateRules` [R13.3]. The `fixtures/` folder is not exported.

## 3. Data model

### 3.1 Primitives

```ts
export type Money = number & { readonly __ngwee: unique symbol }; // integer ngwee, safe integer, >= 0 in results
export const ngwee = (n: number): Money => /* throws only for programmer error in tests; API boundary uses validators */;

export type Decimal = string;          // "0.05", "2", "1.5". /^\d+(\.\d{1,6})?$/
export type IsoDate = string;          // "2027-01-31", checked without Date
export interface Month { year: number; month: number } // month 1..12

export type EmployerType = "household" | "business";
export type WorkerType = "regular" | "shortTerm";
export type Party = "employee" | "employer";
export type CalculationBasis = "basic" | "gross";
export type RuleKind =
  | "contribution" | "minimumWage" | "fixedFee" | "payeBands"
  | "publicHoliday" | "holidayPay" | "maxDeduction";
```

### 3.2 `StatutoryRule`

```ts
export interface StatutoryRule {
  id: string;                      // unique per version
  name: string;                    // stable key across versions
  kind: RuleKind;
  party?: Party;                   // contribution, fixedFee
  rate?: Decimal;                  // 0 to 1
  fixedAmount?: Money;
  ceiling?: Money;                 // monthly cap on the base
  bands?: { from: Money; to?: Money; rate: Decimal }[]; // payeBands: stored, never applied (D9)
  components?: { name: string; minimum: Money }[];      // minimumWage
  calculationBasis?: CalculationBasis;
  appliesTo: { employerTypes: EmployerType[]; workerTypes: WorkerType[] };
  effectiveFrom: IsoDate;          // first day of a month
  effectiveTo?: IsoDate;           // last day of a month, inclusive
  sourceUrl: string;
  verified: boolean;
  verifiedAt?: IsoDate;
  verifiedBy?: string;
  // added by requirements (D5, D6)
  multiplier?: Decimal;            // holidayPay, >= 0
  hoursPerWeek?: number;           // holidayPay, whole number > 0
  standardDayHours?: Decimal;      // holidayPay, default hours for a worked holiday
  date?: IsoDate;                  // publicHoliday
}
```

**Required fields by kind** (checked by `validateRules`) [R2.6]:

| kind | required | optional |
|---|---|---|
| contribution | `party`, `rate`, `calculationBasis` | `ceiling` |
| fixedFee | `party`, `fixedAmount` | |
| minimumWage | `components` (non-empty) or `fixedAmount` | both |
| payeBands | `bands` (non-empty) | |
| publicHoliday | `date` | |
| holidayPay | `multiplier`, `hoursPerWeek` | `standardDayHours` |
| maxDeduction | `rate` (with `calculationBasis`) or `fixedAmount` | both |

Common checks for every rule: unique `id`; non-empty `name` and `sourceUrl`; non-empty `appliesTo` lists; `effectiveFrom` is a month's first day and `effectiveTo` its last day; `effectiveTo` not before `effectiveFrom`; `verified` true needs `verifiedAt` and `verifiedBy`; `rate` between 0 and 1; `publicHoliday.date` inside the rule's own dates; no two rules overlap in time with the same `kind`, `name` and `party` and intersecting `appliesTo` (D12).

### 3.3 Inputs

```ts
export interface RuleRequirement { kind: RuleKind; name: string; party?: Party;
  appliesTo: { employerTypes: EmployerType[]; workerTypes: WorkerType[] } }   // D2

export interface PayInput {
  employerType: EmployerType;
  workerType: WorkerType;
  basic: Money;
  otherPay?: { name: string; amount: Money }[];       // allowances, for example transport
  holidaysWorked?: { ruleId: string; hoursWorked?: Decimal }[];
  otherDeductions?: { label: string; amount: Money }[];
  advances?: { id: string; outstanding: Money }[];
}

export interface CalcOptions {
  requirements: RuleRequirement[];
  recordedRuleIds?: string[];                         // frozen recalculation [R11]
}
```

`hoursWorked` is a decimal string with at most 2 decimal places and at most 24, so there are no float hours. When it is absent, the `holidayPay` rule's `standardDayHours` is used.

### 3.4 Results

All results are plain JSON. Absent values are `null`, never `undefined` [R1.8].

```ts
export type Result<T> = { ok: true; value: T } | { ok: false; errors: EngineError[] };
export interface EngineError { code: ErrorCode; path: string; message: string }  // plain English [R2.7]

export interface RateNotVerified {
  kind: RuleKind; name: string; party: Party | null;
  reason: "missing" | "unverified"; ruleId: string | null;  // ruleId set for "unverified"
}

export interface PayResult {
  month: Month; employerType: EmployerType; workerType: WorkerType;
  basic: Money; otherPay: { name: string; amount: Money }[];
  holidayPay: { ruleId: string; name: string; date: IsoDate; hoursWorked: Decimal; amount: Money }[];
  gross: Money;
  contributions: { name: string; employee: Share; employer: Share }[];
  fixedFees: { name: string; party: Party; ruleId: string; amount: Money }[];
  otherDeductions: { label: string; requested: Money; deducted: Money; excess: Money }[];
  advances: { id: string; outstanding: Money; deducted: Money; carriedForward: Money }[];
  deductionCap: { ruleId: string; amount: Money } | null;
  flags: { deductionCapExceeded: boolean; netPayFloorReached: boolean; deductionLimitNotVerified: boolean; employeeFeeSkippedZeroPay: boolean };
  employeeStatutoryTotal: Money | null;
  netPay: Money | null;
  employerShareTotal: Money | null;
  employerTotalCost: Money | null;
  rateNotVerified: RateNotVerified[];
  ruleIdsUsed: string[];                                 // sorted, unique [R10.7]
}
export interface Share { ruleId: string | null; base: Money | null; amount: Money | null }
```

## 4. Core mechanics

### 4.1 Money and arithmetic [R3]

- Public `Money` is a branded safe integer. Validators check `Number.isSafeInteger(n) && n >= 0` at the boundary and re-brand [R2.1, R2.2, R2.4].
- Inside the engine, values are `bigint`. `money.ts` converts a `bigint` back to `Money` and fails with `moneyOverflow` above `Number.MAX_SAFE_INTEGER`.
- No `Number` arithmetic is used on money, and no floating-point literals appear in calculation code.

### 4.2 Decimals [R3.4]

`parseDecimal("0.05")` returns `{ units: 5n, scale: 100n }`. Rates allow up to 6 decimal places. A rate is checked as `units <= scale`. `multiplier` is checked as `units >= 0`. The product of a `Money` and a decimal is `money × units` over `scale`, kept as an exact fraction until rounding.

### 4.3 Rounding [R3.1 to R3.3]

One exported function, documented in code and README:

```ts
/** Round numerator ÷ denominator to a whole number, halves round up (away from zero).
 *  Both arguments are non-negative bigints; denominator > 0. */
export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator);   // bigint division floors
}
```

Rounding is applied **once per money figure that comes from a rate, a multiplier or a division**: each contribution share, the cap, and each holiday-pay line. Everything else is an exact integer sum. Totals are sums of already-rounded lines.

### 4.4 Dates [R4.2]

`dates.ts` works on `{ year, month }` and `YYYY-MM-DD` strings only. It has `isIsoDate`, `isFirstOfMonth`, `isLastOfMonth` (own days-in-month with the leap-year rule), `firstDay(month)`, `lastDay(month)`, `monthOf(date)` and `nextMonth`. ISO dates compare correctly as strings. There is no `Date` object, so there is no time-zone dependence.

**In force for a month** (D1): `effectiveFrom <= firstDay(month)` and (`effectiveTo` absent or `effectiveTo >= firstDay(month)`). It applies to every kind. Because dates are month-aligned, a rule is in force for the whole month or not at all.

## 5. Behaviour by module

### 5.1 `validate` [R2]

`validateRules(rules)` and the input validators return `EngineError[]`, collecting all problems. Error codes include: `negativeMoney`, `notWholeNumber`, `unsafeInteger`, `invalidMonth`, `invalidDate`, `rateOutOfRange`, `invalidDecimal`, `duplicateRuleId`, `ruleDatesInvalid`, `ruleDatesNotMonthAligned`, `ruleFieldMissing`, `holidayDateOutsideRule`, `ambiguousRules`, `unknownRuleId`, `holidayNotInMonth`, `statutoryExceedsGross`, `recordedRuleMissing`, `recordedRuleNotInForce`, `rangeInvalid`, `rangeTooLong`, `historyInvalid`, `moneyOverflow`. Each message names the value and what is wrong, in short plain sentences, for example: "Basic pay is -5000. Pay cannot be negative."

### 5.2 `select.ts` [R4, R5]

`selectRules(rules, month, employerType, workerType, requirements?)` returns:

```ts
{ month, rules: StatutoryRule[], ruleIds: string[], rateNotVerified: RateNotVerified[] }
```

Steps: keep rules whose `appliesTo` has both types and that are in force for the month. Verified ones go in `rules` and are the only ones used. A rule in force and applicable but not verified is reported as `unverified` and is never used. This applies whether or not it is listed in the requirements, so a rule can never be skipped silently. Then each requirement that applies to the employer type and worker category and has no in-force rule gets `missing`. Validation guarantees at most one in-force version per (`kind`, `name`, `party`) [D12].

### 5.3 `contributions.ts` [R7]

For each in-force verified `contribution` rule: base = `basic` or `gross` by `calculationBasis`; `base = min(base, ceiling)` when a ceiling exists; `amount = roundHalfUp(base × rate)`. Lines are grouped by `name`, with the employee-party rule filling `employee` and the employer-party rule filling `employer`. A party with no usable rule has `{ ruleId: null, base: null, amount: null }` and a `rateNotVerified` entry [R7.5]. Employee and employer cannot swap because each share reads only the rule whose `party` matches. `fixedFee` rules apply `fixedAmount` to their `party` and ignore pay [R7.6]. When gross pay is zero, employer-party fees still apply, and employee-party fees are skipped with `flags.employeeFeeSkippedZeroPay` set. A missing or unverified employee fee is still reported at zero gross, but does not make the employee total or net pay `null` [R7.7, D14].

### 5.4 `holiday.ts` [R8]

For each worked holiday: find the `publicHoliday` rule by `ruleId`. If it is not in the list, or its `date` is not in the month, or it is not in force for the month, return an input error. If it is in force but unverified, add nothing and report `unverified`. If any holiday is worked, the `holidayPay` rule must be in force and verified. Otherwise add nothing and report `missing` or `unverified`. No `holidayPay` rule is needed when no holiday was worked [R8.7].

```
holidayPay = roundHalfUp( basic × 12 × hours × multiplier ,  52 × hoursPerWeek )   // one exact expression, rounded once; the hourly rate is never rounded separately
```

with `hours` and `multiplier` as exact decimals. Check against the requirements example: `260000 × 12 × 8 × 2 ÷ (52 × 48) = 20000`.

### 5.5 `deductions.ts` [R9]

Inputs: gross, statutory employee total, the `maxDeduction` rule if any, `otherDeductions`, `advances`.

1. **Net after statutory** = gross − statutory employee total. If any statutory employee figure is `null`, it is `null`. If statutory exceeds gross, return `statutoryExceedsGross` [R9.13].
2. **Cap**: from the `maxDeduction` rule: `rate × base`, rounded once, limited by `fixedAmount` when both exist, or `fixedAmount` alone. No verified rule in force and none required means no cap: advances are limited only by the net-pay floor, and `flags.deductionLimitNotVerified` is `true` (section 9). A rule required but missing or unverified means the cap is unknown (R9.11).
3. If net after statutory is `null`, or the cap is unknown: deduct nothing, return every other deduction as excess, carry every advance forward [R9.11].
4. Otherwise `room = min(capRemaining, netAfterStatutory)`. Take each other deduction in order: `take = min(requested, room)`, `excess = requested − take`, `room −= take`. Then each advance: `take = min(outstanding, room)`, `carriedForward = outstanding − take`.
5. `deductionCapExceeded` is set when the sum of other deductions is greater than the cap [R9.7]. `netPayFloorReached` is set when an item was cut short and net pay, not the cap, was the tighter limit at that point [R9.8].

Every amount here is an integer, so `deducted + excess = requested` and `deducted + carriedForward = outstanding` hold exactly [R9.6, R9.9].

### 5.6 `calculatePay.ts` [R10, R11]

1. Validate rules, input and options.
2. Select rules (or, in frozen mode, take exactly the recorded rules, below).
3. Holiday lines, then `gross = basic + otherPay + holidayPay`.
4. Contribution and fee lines. Employee statutory total = employee shares + employee fixed fees. Employer share total = employer shares + employer fixed fees. Each is `null` if any part is `null`.
5. Deductions (5.5).
6. `netPay = gross − statutory − otherDeducted − advancesDeducted`, or `null` when any employee statutory figure is `null`. `employerTotalCost = gross + employerShareTotal`, or `null` when any employer figure is `null`. Advance repayments do not change employer cost [R10.4].
7. `ruleIdsUsed` = the ID of **every rule that decided part of the result, including a decision to charge nothing** [R10.7, section 9 note 3]. It is sorted and unique. In detail:
   - every contribution rule that produced a share, including a share of zero;
   - every fixed-fee rule that produced a fee, **and every employee-party fixed-fee rule that decided not to charge because gross pay was zero** (D14);
   - `holidayPay` and each `publicHoliday` rule that produced a holiday-pay line, including a line of zero;
   - the `maxDeduction` rule whenever its cap applied, even when nothing was deducted under it.

   A rule is **not** used when it changed nothing: a `holidayPay` rule when no worked holiday could be paid; a `publicHoliday` rule that was not worked; an unverified rule (reported in `rateNotVerified` instead); a `payeBands` rule (ignored in v1, D9); and a `minimumWage` rule (the pay calculation does not use it).

By construction `netPay + statutory + otherDeducted + advancesDeducted = gross` [R10.3].

**Frozen recalculation** [R11]: when `recordedRuleIds` is given, selection is replaced by lookup: each recorded ID must exist (`recordedRuleMissing`), apply to the employer type and worker category, and be in force for the month (`recordedRuleNotInForce`). Exactly those rules are used and no others. Later versions in the list are ignored, so figures are unchanged. Frozen mode reproduces **figures**. For a result that had `rateNotVerified`, the reasons may differ, so frozen recalculation is meant for complete results. A finalised payslip stores its figures and is never recalculated [R11.5].

### 5.7 `minimumWage.ts` [R6]

`checkMinimumWage(pay, rules, month, scope)` with `pay = { components: Record<string, Money> }` and `scope = { employerType, workerType }`. Select the `minimumWage` rule in force. None in force or not verified gives `{ status: "rateNotVerified", ruleName, reason }` with no verdict. Otherwise, for each rule component compare `paid = pay.components[name] ?? 0` with `minimum`. Total minimum = `fixedAmount` if present, else the sum of component minimums. Total paid = sum of all pay components. Return `{ status: "pass", ruleId }` or `{ status: "shortfall", ruleId, components: [{ name, minimum, paid, shortfall }], total: { minimum, paid, shortfall } }` with shortfalls only where short. It does no proration [R6.8].

### 5.8 `arrears.ts` [R12]

`estimateArrears(history, rules, fromMonth, toMonth, scope, options)`.

- `history` is `PayChange[]` with `{ from: Month, basic: Money, otherPay?: [...] }`. Sort by `from`. Duplicate months or none are `historyInvalid`.
- `fromMonth` before the first change, or `toMonth` before `fromMonth`, is `rangeInvalid`. A range over 600 months is `rangeTooLong`.
- For each month, the pay is the latest change on or before it. Gross = basic + otherPay (no holiday pay, advances or deductions) [R12.10].
- Each month reuses the same `contributions.ts` and `select.ts` as `calculatePay`, so the two cannot disagree.
- Month result: `{ month, basic, gross, employeeShare, employerShare, lines, ruleIdsUsed, rateNotVerified }`. A share is `null` if any contribution's share for that party is `null`.
- Totals add only months with a figure, per party. `incomplete` is true if any month has a `null` share.

```ts
{ months: [...],
  estimatedExposure: { employee: Money, employer: Money, combined: Money, incomplete: boolean },
  penaltiesCalculated: false,
  notice: "NAPSA makes the final assessment." }
```

## 6. Correctness properties

| Property (R14.5) | How it is checked |
|---|---|
| 1. net + employee deductions = gross | Random valid inputs against fixture rules, with and without worked holidays. `netPay + statutory + otherDeducted + advancesDeducted === gross`. |
| 2. no negative money | Walk every number in a `PayResult` and an arrears result. Money fields are `>= 0` or `null`. |
| 3. no rule outside its dates | Random rule lists with several versions per rule, then a random month. Every ID in `ruleIdsUsed` is applicable and in force for that month. |
| 4. shares never swapped | Fixture rates differ per party. Generate random distinct rates per party. The employee share equals the exact rounding of the employee rule and the employer share the employer rule, never the other. |
| 5. advance never deducted twice | Simulate several pay runs, feeding each run's `carriedForward` into the next. Total deducted + final balance = starting balance, and no run deducts more than outstanding. |
| 6. frozen payslip | Calculate, then append later versions and end old ones after the month. Recalculation with `recordedRuleIds` has identical figures. |
| 7. rounding to the ngwee | Compare engine results with an independent oracle in the test: exact `bigint` fractions rounded half up. Include exact half cases. |

Generators avoid invalid rule lists by building versions in sequence with month-aligned dates.

## 7. Testing and fixtures

- Tests are Vitest, next to each module. `src/fixtures/fixtureRules.ts` holds the made-up rules and `ruleRequirements`. No real rates appear [R14.1].
- Fixtures: NAPSA-like contribution rule at 5% employee and 10% employer on basic with a ceiling (made-up numbers), a second contribution on gross with other rates, a fixed fee for each party, a `minimumWage` rule with `basic` and `transport` components, a `holidayPay` rule (48 hours a week, multiplier 2), a few `publicHoliday` rules with dates, a `maxDeduction` rule at 40% of gross, plus an older version of one rule that ends mid-history.
- Worked examples use round numbers with the arithmetic in a comment, such as the requirements example [R14.3].
- Edge cases: [R14.4] as listed, plus the empty-input and `business` employer type paths.
- The package must type-check (`tsc --noEmit`) and pass all tests before each commit.

## 8. Design decisions to confirm

| # | Decision | Recommendation |
|---|---|---|
| DD1 | `Money` is a branded `number` with an `ngwee()` helper. | Keep. It stops a kwacha float being passed as ngwee at compile time. Callers loading JSON go through the validators, which return branded values. |
| DD2 | Internal maths uses `bigint`. | Keep. It is exact and supported in every current browser. The public API stays `number`. |
| DD3 | Rates, multipliers and hours are decimal strings. | Keep. It keeps rule data and results JSON-safe and exact. |
| DD4 | Signatures differ slightly from your brief: a `scope` argument (employer type and worker category) for `checkMinimumWage` and `estimateArrears`, and an `options` argument (`requirements`, `recordedRuleIds`) for `calculatePay`. | Keep. Rule selection needs the employer type and worker category, and D2 and R11 need the options. |
| DD5 | An in-force rule that is unverified is always reported, whether or not it is in `requirements`. | Keep. A rule can never be skipped silently. |
| DD6 | Frozen mode guarantees identical figures, not identical `rateNotVerified` reasons. | Keep. Finalised payslips are complete. |
| DD7 | New flag `netPayFloorReached` beside your `deductionCapExceeded`. | Keep, it distinguishes the two limits. |
| DD8 | Arrears ranges are limited to 600 months. | Keep. It guards against a huge loop. |
| DD9 | Statutory items that alone exceed gross are an error, not a flag. | Keep. Net pay cannot be negative and statutory items are never reduced. |
| DD10 | The Next.js app will need `transpilePackages: ["@muntu/engine"]` once it imports the engine, because the package exports TypeScript source. | Outside this spec. I will do it when the app first uses the engine, and report it. |

## 9. Approved notes

1. **`maxDeduction` is optional in v1 (not in `ruleRequirements`) until the legal limit is verified.**
   - With no verified `maxDeduction` rule in force, other deductions and advances are limited only by the net-pay floor (R9.5).
   - The result then sets `flags.deductionLimitNotVerified: true`, and `deductionCap` is `null`. The flag is `false` when a verified `maxDeduction` rule applied the cap.
   - An in-force `maxDeduction` rule that is unverified and not required is also listed in `rateNotVerified` (DD5). It is not used, so the floor is the only limit, and the flag is `true`.
   - When `maxDeduction` **is** listed in `ruleRequirements` and is missing or unverified, R9.11 applies unchanged: nothing is deducted, and every balance carries forward.
   - The flag tells the UI to show a warning that no verified deduction limit was applied. It does not state or imply a legal limit.
2. **Holiday pay is one exact expression, rounded once.**
   - `holidayPay = roundHalfUp(basic � 12 � hours � multiplier, 52 � hoursPerWeek)`, with exact decimals for `hours` and `multiplier`.
   - The hourly rate is never rounded, never stored and never appears in the result. A test must show that rounding the hourly rate first would give a different answer for some inputs, and that the engine does not.

3. **`ruleIdsUsed` means every rule that decided part of the result (approved).**
   - It includes decisions to charge nothing. The first case found is the employee fixed fee skipped at zero gross pay (D14). Its rule is listed, so frozen recalculation reproduces `flags.employeeFeeSkippedZeroPay` and does not report the fee as `missing`.
   - Audit of the other paths where a selected rule produces zero or no line: a contribution of zero, a holiday line of zero (multiplier 0 or zero basic pay) and a cap with nothing to deduct all already produce a line or a cap figure, so they are listed. A `holidayPay` rule with no payable holiday changed nothing and is not listed. `payeBands` and `minimumWage` are not applied by `calculatePay`.
   - A complete result (no `rateNotVerified`) is reproduced whole by frozen recalculation: figures, flags and `rateNotVerified`. A result with `rateNotVerified` is outside that guarantee (DD6), because unverified rules are not recorded.
