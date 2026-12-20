---
inclusion: always
---

# Product: Muntu

## What we are building
Muntu ("person" in Bemba) is a web app that helps employers in Lusaka, Zambia employ workers legally and fairly. Version 1 serves **households employing domestic workers** (maids, housekeepers, gardeners, guards, nannies, cooks, drivers). The data model also supports **small businesses with 1 or 2 staff** (`employerType: "business"`), but version 1 builds and tests the household path only.

Built solo for the AWS "Amplify Your Ideas" hackathon (deadline Jan 15, 2027). The app must be live on AWS Amplify at a public URL throughout judging.

## Version 1 features (in build order)
1. **Payroll engine** (pure TypeScript package): minimum-wage check, monthly pay calculation, contributions, payslip figures.
2. **Add a worker** with a live minimum-wage check that shows the exact shortfall. Leave balance tracked from the start date.
3. **Monthly pay run + payslip**, shared through an expiring link the employer sends on WhatsApp. Includes:
   - **Advance ledger:** log a mid-month advance; it is deducted in that month's pay run; a pre-filled WhatsApp message lets the worker acknowledge it. Net pay never goes below zero; warn when deductions take a large share of pay.
   - **Public holiday and rest-day pay:** holidays are dated rule data, not code. The pay run asks whether the worker worked on each holiday in the month.
4. **Arrears estimate** for a worker who was never registered with NAPSA: employment start date, pay changes, rules per period, employee and employer shares shown separately.
5. **Law guide (no AI for now)**: the exact section text of the Employment Code Act 2019 and the domestic workers' minimum wage order, short plain-English summaries written by a person, and a source link for each. It answers only from the law text we hold. An optional on-device model in the browser may come later.
6. **Final pay at exit:** days worked in the last month, unused leave, outstanding advances; gratuity and notice pay show "not calculated, check before paying" until their rules are verified. Generates a certificate of service.
7. **Short-term jobs** (lowest priority): job record, payment receipt, history, and a repeat-hire flag.

## Polish (week 5, plan the data fields now)
- **Demo household:** a "Try a demo household" button creates a fresh, isolated sample account (fictional names, labelled "Sample household"), deleted after 24 hours. There is no hosted AI for now, so there is no AI cap per demo account (if Bedrock access opens, calls are capped per account in code). Fields: `isDemo`, `expiresAt` on the employer.
- **Payment reference:** optional mobile money transaction ID on each pay run (`paymentReference`), shown on the payslip.
- **Low data:** system fonts, no animations, payslip page cached for offline viewing, export with a print stylesheet (no PDF library).

## Not in version 1
Real payments or mobile money; worker accounts; NRC numbers or ID photos; SMS or phone login; finding or hiring workers (no marketplace); landlords, events or businesses beyond the data field.

## Users
- **Employer** (household head): signs in, manages workers, runs pay, asks questions.
- **Worker**: no account. Opens one payslip through a link that expires.

## Tone
Plain English, short sentences, kwacha amounts written as `K1,300.00`. Helpful, never alarming or accusatory. The employer is trying to do the right thing.