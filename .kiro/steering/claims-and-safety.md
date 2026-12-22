---
inclusion: always
---

# Claims and safety

## The principle above all others
Muntu must never give an employer the impression that they've fulfilled a legal obligation simply because the app has generated a document or calculated an amount. A payslip isn't proof of NAPSA registration. A payment reference isn't proof of payment. An estimated arrears figure isn't an official assessment.

## Who decides what
- **Code calculates every number.** Wages, contributions, arrears, penalties and totals come only from the payroll engine.
- **The AI only explains.** It may explain figures the engine produced and answer legal questions from the provided legal text. It must never produce, change or round a kwacha amount itself.
- **The app never decides legal status.** For short-term work it can flag "this may need review"; it never says someone is or is not a casual employee, contractor or exempt.

- **When anything about a rule is uncertain, follow the Employment Code** (Act No. 3 of 2019). If the Code does not settle it, the app says "rate not verified" and never guesses.

## Wording rules (UI, README, article, video)
- Arrears are an **"estimated exposure"**, never "what you owe" or "your NAPSA assessment". Always add: "NAPSA makes the final assessment."
- Penalties are shown only when the penalty rule is marked verified. Otherwise show "Penalties may apply."
- Law answers end with the source name, section and version date, and: "This is general information, not legal advice."
- A record the employer enters is an **"employer-signed record"**, never "verified" or "official". A mobile money transaction ID is a **"payment reference"**, never "proof of payment".
- Do not say the app files with, connects to, or is approved by NAPSA, NHIMA, ZRA, the Workers' Compensation Fund, or the Ministry of Labour.
- Do not say any figure is "guaranteed", "compliant" or "correct". Say "calculated using the rules dated ...".

## Law guide (no AI for now)
- The law guide has no AI model. It shows the exact text of a section, a short plain-English summary written by a person, and a source link. Every summary sits next to the exact text it summarises.
- Each entry names the source, the section and the version date, and ends with: "This is general information, not legal advice."
- Search or browse answers only from the law text we hold. If nothing matches, say: "I couldn't find this in the law I have."
- A section's text is copied word for word from the source. Code never rewrites it.
- If an optional on-device model is added later (it runs in the browser), the same rules apply: answer only from the law text we hold, quote it word for word, and show the source. Keep worker names, pay and other personal records out of any prompt.
- Only say a question never leaves the device if the model runs in the browser and the question is not logged or sent anywhere.
- If Bedrock access opens and a server-side model is added, a question is sent to a server. Say so, and keep worker names, pay and other personal records out of prompts unless the question cannot be answered without them.

## Worker data
- Do not collect NRC numbers, ID photos or bank details in version 1.
- Each record belongs to one employer account. No query may return another account's data.
- Payslip links: cryptographically random token; **store only a hash of the token**; no personal information in the URL; expiry and revocation enforced on the server; one token opens one payslip only; can be revoked by the employer.
- Offline payslips: saved only when the user explicitly chooses to; nothing else from the account is cached; private cached data is cleared on sign-out; show a warning about shared devices when saving.
- Demo households: each is its own isolated account. `expiresAt` is the access deadline and is checked in every query; cleanup (lazy on new demo creation, plus a daily job) is only eventual. Demo creation is rate-limited. Cleanup removes the demo's sign-in account as well as its records.
- Do not send worker personal data to the AI unless needed for the answer; never send phone numbers.

## Advances
Record three separate things: the money advanced, the worker's acknowledgement that they received it, and the deduction from wages. Acknowledging receipt is not agreement to any particular deduction. If an advance cannot be fully deducted in one pay period (net pay floor or deduction limit), carry the remaining balance forward; never deduct more than allowed.