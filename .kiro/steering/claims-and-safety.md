---
inclusion: always
---

# Claims and safety

## Who decides what
- **Code calculates every number.** Wages, contributions, arrears, penalties and totals come only from the payroll engine.
- **The AI only explains.** It may explain figures the engine produced and answer legal questions from the provided legal text. It must never produce, change or round a kwacha amount itself.
- **The app never decides legal status.** For short-term work it can flag "this may need review"; it never says someone is or is not a casual employee, contractor or exempt.

## Wording rules (UI, README, article, video)
- Arrears are an **"estimated exposure"**, never "what you owe" or "your NAPSA assessment". Always add: "NAPSA makes the final assessment."
- Penalties are shown only when the penalty rule is marked verified. Otherwise show "Penalties may apply."
- Law answers end with the source name, section and version date, and: "This is general information, not legal advice."
- A record the employer enters is an **"employer-signed record"**, never "verified" or "official". A mobile money transaction ID is a **"payment reference"**, never "proof of payment".
- Do not say the app files with, connects to, or is approved by NAPSA, NHIMA, ZRA, the Workers' Compensation Fund, or the Ministry of Labour.
- Do not say any figure is "guaranteed", "compliant" or "correct". Say "calculated using the rules dated ...".

## Law Q&A
- Answer only from the retrieved legal passages. If they do not answer the question, say: "I couldn't find this in the law I have."
- Every cited section must appear in the retrieved passages. Code checks this; an answer with an unmatched citation is replaced by the "couldn't find" message.

## Worker data
- Do not collect NRC numbers, ID photos or bank details in version 1.
- Each record belongs to one employer account. No query may return another account's data.
- Payslip links: random, unguessable token; expire (default 30 days); open one payslip only; can be revoked.
- Do not send worker personal data to the AI unless needed for the answer; never send phone numbers.