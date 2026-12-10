---
inclusion: always
---

# Tech

## Stack
- **Region:** everything runs in **eu-north-1** (Stockholm): the Amplify app "muntu", its backend, and Bedrock. Set the AWS CLI region to `eu-north-1` (or pass `--region eu-north-1`). The account's organization policy denies `amplifygen3` calls in `us-east-1`.
- **Frontend and server:** Next.js 16 (App Router) + TypeScript, installable PWA, mobile-first. Hosted on AWS Amplify Hosting (new Amplify, `aws amplifygen3` CLI, `amplify.jsonc`). This is **not** Amplify Gen 2: do not use `ampx`, `amplify/backend.ts`, `amplify.yml`, `aws-amplify`, CDK, AppSync or DynamoDB.
- **Backend:** Amplify Gen 3 backend: managed Postgres with sign-in and row level security, behind one Data API endpoint. Configured in `amplify.jsonc` (`backend` block).
  - Auth: email and password sign-in (`backend.auth`). Sign-in UI is our own form using `@aws-amplifygen3/backend-client-js`.
  - Data: Postgres. The schema is **SQL migrations** in `migrations/`; never edit a migration once applied. Every table's migration also grants access, enables row level security and adds its policies. Never disable RLS and never use `USING (true)` on private data.
  - Every record is owned by one employer account. Policies restrict access to the owner using `(select auth.uid())`. Owner columns are `text`.
  - **Foreign keys on employer-owned tables use `ON DELETE CASCADE`**, so deleting an employer (demo cleanup) removes everything under it.
  - Server code: Next.js route handlers and server actions. There are no Lambda functions and no scheduled jobs in the backend. Server code that must cross accounts (payslip share lookup, demo seeding and cleanup) uses a `service_role` client (`awsCredentialsProvider`, no key) or `createServerAdmin`, server-side only.
  - AI: Amazon Bedrock through the Amplify `bedrock` integration, called from server routes with the AI SDK, for explanations and law Q&A only. Model: Amazon Nova Micro through the **`eu.amazon.nova-micro-v1:0`** inference profile. Set `AI_MODEL_ID` to that profile id, not the bare model id. Pin it with `--arn` using the system-defined inference profile ARN (`aws bedrock list-inference-profiles --type-equals SYSTEM_DEFINED --region eu-north-1`). A quota increase for it is pending; until it is granted, expect throttling and handle it with a plain "try again later" message. Call the model once in the Bedrock console before the app does. AI calls are capped per account in code.
- **Payslip share tokens:** random, unguessable; store only a SHA-256 hash with `expires_at` and `revoked`. The public payslip route hashes the URL token and looks it up server-side.
- **Keep-alive and cleanup:** the Basic plan pauses an unused backend after 7 days. A daily GitHub Actions cron (1) makes an authenticated Data API read, (2) calls a token-protected cleanup route that deletes expired demo accounts, and (3) runs `aws amplifygen3 app get` and fails the run if the backend shows `PAUSED`. The cleanup token is an Amplify secret (`var set --secret`) and a GitHub secret. Never in the repo.
- **Payroll engine:** `packages/engine`, a pure TypeScript package with **no AWS or network dependencies**. Used by server code and the frontend. It must also run in a browser on its own.
- **Workspace:** npm workspaces. Tests with Vitest; property-based tests with fast-check.
- **Plan:** Basic (free). Limits to respect: 1 GiB per branch database, 100 backend BCU-hours a month, no overage, no firewall rate limiting. Note anything that costs money (Bedrock is billed separately, outside the plan).
- Browser code gets only the publishable key (`AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`). Never put `service_role` access, AWS keys or secrets in `NEXT_PUBLIC_*` variables.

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
- Production deploys (`deploy -e production`), `--allow-destroy`, and anything that deletes data or an environment need the user's explicit go-ahead.
