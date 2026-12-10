---
inclusion: always
---

# Tech

## Stack
- **Frontend:** React + TypeScript (Vite), installable PWA, mobile-first. Hosted on AWS Amplify Hosting.
- **Backend:** AWS Amplify Gen 2 (everything defined in TypeScript under `amplify/`).
  - Auth: Amplify Auth (Cognito), **email** sign-in.
  - Data: Amplify Data (AppSync + DynamoDB). Every record is owned by one employer account; authorization rules restrict access to the owner.
  - Functions: Amplify Functions (Lambda) for pay runs, payslip share tokens and law Q&A retrieval.
  - AI: Amazon Bedrock through the Amplify AI kit, for explanations and law Q&A only.
- **Payroll engine:** `packages/engine`, a pure TypeScript package with **no AWS or network dependencies**. Used by Amplify Functions and the frontend. It must also run in a browser on its own.
- **Workspace:** npm workspaces. Tests with Vitest; property-based tests with fast-check.
- Stay inside the AWS free tier where possible. Note anything that costs money.

## Engine rules
- **Money is integer ngwee** (K1.00 = 100). Never use floating-point numbers for money. One rounding function, used everywhere, documented with its rule.
- **Statutory rules are data, not code.** Rates, ceilings, fixed amounts and minimum wages live in a versioned rules list. Each rule has `effectiveFrom`, optional `effectiveTo`, `sourceUrl`, `verifiedAt`, `verifiedBy` and a `verified` flag.
- The engine picks the rule in force for each pay month. A month with no verified rule returns a result marked `"rateNotVerified"`; it never guesses.
- A pay run result records the IDs of every rule it used, so a saved payslip never changes when the rules change later.
- The rules list is **append-only**: never edit or delete a published rule; end it with `effectiveTo` and add a new version with a new ID. A finalised payslip stores its figures, not just rule IDs, and is never recalculated.
- Engine functions are pure: same input, same output; no clock, no I/O. Pass dates in.
- Tests use **fixture rules** with made-up rates, so engine correctness does not depend on real statutory figures. Real rules go in a separate file once verified by a person.

## Working method
- For any spec: show requirements, then design, then tasks, and **wait for approval** at each step before implementing.
- One commit per task, with a clear message. Run all tests before each commit.
- If an edit fails or a test fails unexpectedly, stop and report. Do not work around it silently.
- Report any change from the approved design before making it.
- Never put keys or secrets in the repo.