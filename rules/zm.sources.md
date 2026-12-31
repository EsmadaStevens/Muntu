# Zambian rules: source checklist

**Rule for anything uncertain: follow the Employment Code.** Where a source is unclear or two sources disagree, the Employment Code Act, 2019 decides, and the app says "rate not verified" instead of guessing.

Thirteen rules in `rules/zm.ts` are verified: the minimum wage, NAPSA (both shares, one rule a year for 2024 to 2027), NHIMA (both shares), holiday pay and Workers' Compensation.
Each has `verified: true`, `verifiedBy: Esmada Zimba` and a `verifiedAt` of 2026-12-21 (the NAPSA ceilings for 2025 and 2026: 2026-12-22). The public holidays are **not** verified.
The NAPSA and NHIMA figures were confirmed by a NAPSA/NHIMA practitioner. Nothing here is legal advice.

Date copied: 2026-12-14 (NHIMA, holiday pay and Workers' Compensation: 2026-12-16; verification notes: 2026-12-21). A figure that was not found
is not in `zm.ts`; it is listed under "Not found".

## Rules in `zm.ts`

### Minimum wage

| Rule id | Figure | Source | Section or page | Date copied | What was checked, and what is left |
| --- | --- | --- | --- | --- | --- |
| `zm-minwage-domestic-2024-01` | **Verified 2026-12-21 by Esmada Zimba; changed 2026-12-30 on the owner's decision (see below).** Basic pay of at least **K1,100.00 a month** (or K5.29 an hour, data only, see "Recorded for later"), not counting an amount paid in lieu of rations. From 2024-01-01, no end date. Household, regular worker. **The old K1,300.00 total no longer applies.** The rule has the basic minimum only. The K200.00 transport allowance is required only when the worker lives more than 3 km from work and the employer provides no transport (paragraph 6); the app adds a K200.00 transport minimum for that worker only (`zmSeparateAllowances` holds the K200.00). | Employment Code (Domestic Workers) (Minimum Wages and Conditions of Employment) Order, 2023, SI No. 49 of 2023: <https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2023/049.pdf>. Also <https://zambialii.org/akn/zm/act/si/2023/49/eng@2023-11-24/source.pdf> | **Paragraph 4(1)** (minimum wage: K5.29 an hour or K1,100.00 a month, not counting an amount paid in lieu of rations); **paragraph 6** (transport allowance of K200.00 a month for a worker who resides beyond a three kilometre radius, unless the employer provides transport); paragraph 1(2) (comes into operation 1 January 2024) | 2026-12-14, text checked against the scan by Esmada Zimba 2026-12-30 | Paragraph numbers corrected on 2026-12-30 after the owner checked `law/sources/si-49-2023.txt` against the scan: the amount is 4(1), not 5; 5 is separation benefits. **Decided by the owner (2026-12-30):** (a) with the worker's answer "no" or "not sure" the minimum is basic of K1,100.00 only; (b) with "yes" it is basic of at least K1,100.00 and transport of at least K200.00 (a total of K1,300.00 is the same thing), and no transport but a total of at least K1,300.00 is a caution ("Show the K200 transport allowance separately on the payslip.") and not a shortfall; (c) otherwise a transport shortfall. With "not sure" a caution says when K200.00 is due ("K200 transport is due if the worker lives more than 3 km away and you don't provide transport (SI 49 para 6)."). **The K1,300.00 total no longer applies (paragraph 6 makes the K200.00 conditional).** Still open: no later order replacing it was found. |

### Contributions and holiday pay

| Rule id | Figure | Source | Section or page | Date copied | What was checked, and what is left |
| --- | --- | --- | --- | --- | --- |
| `zm-napsa-ee-2024-01` and `zm-napsa-er-2024-01` | **Verified 2026-12-21 by Esmada Zimba.** 5% of gross pay from the employee and 5% from the employer, due by the 10th of the following month. 2024-01-01 to 2024-12-31. Household, regular worker. **No official ceiling found for 2024**, so the rule has none and a guard applies: above **K29,816.00** gross the NAPSA figure says "rate not verified". K29,816.00 is 4 x K7,454, the 2024 average earnings figure, **worked out by us, not stated by NAPSA**. | NAPSA Domestic Workers FAQ: <https://www.napsa.co.zm/?p=7223> | The FAQ for domestic workers | 2026-12-21 | Confirmed by a NAPSA/NHIMA practitioner. The start month 2024-01 is the first month the app supports (agreed by the owner), not a date in the source. Give me an official 2024 ceiling and I set it on the rule and remove the guard. |
| `zm-napsa-ee-2025-01` and `zm-napsa-er-2025-01` | **Verified 2026-12-22 by Esmada Zimba.** 5% of gross pay each, capped: pay ceiling **K34,164.00**, so at most **K1,708.20** each side a month. 2025-01-01 to 2025-12-31. | NAPSA's own news page: <https://www.napsa.co.zm/news/details?id=df81c3bb-5416-4a43-b521-73923e0ccf93> | The 2025 ceiling announcement | 2026-12-22 | The rate comes from the FAQ above. The engine's `ceiling` is the most pay the 5% is worked out on (3,416,400 ngwee), which gives at most 170,820 ngwee each side; a test checks it. |
| `zm-napsa-ee-2026-01` and `zm-napsa-er-2026-01` | **Verified 2026-12-22 by Esmada Zimba.** 5% of gross pay each, capped: pay ceiling **K37,236.00**, so at most **K1,861.80** each side a month (K3,723.60 in all). 2026-01-01 to 2026-12-31. | NAPSA contribution calculator, the 2026 setting: <https://www.napsa.co.zm/self-service/calculators> | "maximum total contribution is K3,723.60 per month, K1,861.80 each for employee and employer" | 2026-12-22 | The ceiling is 3,723,600 ngwee of pay (a test checks it gives 186,180 ngwee each side). |
| `zm-napsa-ee-2027-01` and `zm-napsa-er-2027-01` | **Verified 2026-12-21 by Esmada Zimba (rate only).** 5% of gross pay each, from 2027-01-01, no end date. **The 2027 ceiling is not announced**, so the rule has none and a guard applies: above **K37,236.00** gross (the 2026 ceiling) the NAPSA figure says "rate not verified" until the 2027 figure is added. | NAPSA Domestic Workers FAQ: <https://www.napsa.co.zm/?p=7223> | The FAQ for domestic workers | 2026-12-21 | **The ceiling is set each January from the national average earnings figure,** so it changes every year. When NAPSA announces the 2027 ceiling, end this rule on 2026-12-31 only if the figure is for a new year: add it to this rule, remove the 2027 guard, and add a new rule for 2028 with its own guard. |
| `zm-nhima-ee-2019-10` | **Verified 2026-12-21 by Esmada Zimba.** Employee: 1% of basic salary, deducted from the employee. From 2019-10-01 (owner's decision), no end date. Household, regular worker. | NHIMA brochure "What you need to know", 4th edition, 2025: <https://www.nhima.co.zm/wp-content/uploads/2025/09/All-you-need-to-know-Brochure-2025.pdf> | Page headed "Contributions", under "For Employees" | 2026-12-16 | Confirmed by a NAPSA/NHIMA practitioner. **It may move to gross pay from January 2027. This is unconfirmed.** Until it is confirmed the rule stays on basic pay; when it is confirmed, end this rule on 2026-12-31 and add a gross-pay version from 2027-01-01 (a new rule id). The National Health Insurance Act, 2018, section 15(1) says only "a prescribed percentage". |
| `zm-nhima-er-2019-10` | **Verified 2026-12-21 by Esmada Zimba.** Employer: 1% of basic salary. Same dates, scope and notes. | Same brochure | Same | 2026-12-16 | Same. |
| `zm-holidaypay-2020-01` | **Verified 2026-12-21 by Esmada Zimba, against the Act.** Double the hourly rate for work on a public holiday (or a weekly rest day) that is not part of the normal working week. The hourly rate is the month's basic wages divided by 208 hours for a full-time employee. 8-hour day. From 2020-01-01 (owner's decision, see "Decided by the owner"). Household, regular and short-term worker. | Employment Code Act, 2019 (Act No. 3 of 2019): <https://www.hcwpolicylab.org/wp-content/uploads/2024/04/2019_Zambia_Employment-code-act.pdf>. A third-party copy of the Act, not a government copy; a copy also appears at <https://natlex.ilo.org/dyn/natlex2/natlex2/files/download/108714/ZMB108714.pdf> | **Section 75(3)** (double the hourly rate), **section 75(4)(a)** (divide by 208), section 74(1) (8-hour day), section 3 ("full-time" is at most 48 hours a week), section 1 (commencement) | 2026-12-16, read again 2026-12-21 | The engine's formula is basic x 12 / (52 x hours a week) x hours x 2. With 48 hours a week that is exactly basic / 208, so the figures match section 75(4)(a) (a test checks 208,000 ngwee a month gives 1,000 ngwee an hour). **Watchperson or guard: section 75(4)(b) says 240 hours.** See "Guards and watchpersons". **Time off instead of pay: section 75 does not allow it** (see below). The Act's own start date was not read. |
| `zm-wcfcb-domestic-2021-04` | **Verified 2026-12-21 by Esmada Zimba.** Employer pays ZMW 10.00 (K10.00) every month the domestic worker is employed. From 2021-04-01 (owner's decision), no end date. Household, regular and short-term worker. | Workers' Compensation (Domestic Workers) Regulations, SI No. 13 of 2021: <https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2021/013.pdf>. Also <https://zambialii.org/akn/zm/act/si/2021/13/eng@2021-03-11/source> | The paragraph on the rate of assessment | 2026-12-16 | Verified against SI 13 of 2021 by the owner. The start month 2021-04-01 is the owner's choice (the Regulations were gazetted on 11 March 2021), not a date in the source. |
| `zm-maxdeduction-none-2020-01` | **Verified 2026-12-26 by Esmada Zimba.** No statutory cap on total deductions or on the monthly recovery of an advance. Held as the largest amount the engine can hold, so the rule is "applied" and the result no longer says the limit is not verified. The net-pay floor still stops any deduction taking pay below zero. From 2020-01-01 (owner's decision), no end date. Household, regular and short-term worker. | Employment Code Act, 2019 (Act No. 3 of 2019): <https://www.hcwpolicylab.org/wp-content/uploads/2024/04/2019_Zambia_Employment-code-act.pdf> | **Section 68(1)** (the list of allowed deductions; advance "on the terms agreed" at 68(1)(c)) and **section 69** (no deduction for providing or keeping the job). Read 2026-12-25. | 2026-12-25 | The text sets no cap. If a later order or amendment sets one, end this rule and add a new one. A clean "no cap" rule needs an engine change (not made). |

### Guards and watchpersons: holiday pay (decided 2026-12-22: option 2, app only)

Section 75(4)(b) divides by **240 hours** for a full-time watchperson or guard, where section 75(4)(a) divides by 208. The engine takes a whole number of hours a week and cannot hold 240 (55.38 hours a week), and it does not know a worker's role. So, **with no engine change**: a worker can be marked **"Guard or watchperson"** (a tick box, off by default). For a marked worker, when a holiday was worked, the holiday pay rule is not used and the figure says "rate not verified", with the note **"s.75(4)(b) uses 240 hours; not yet supported."** Without a holiday worked, nothing changes. If credits remain after the main features, the engine change (a rule that holds the 208 or 240 divisor and a worker category) will be done, with the owner's go-ahead.

### Time off instead of pay (Employment Code section 75)

Section 75(3) says an employer **shall pay** double the hourly rate for work on a public holiday or on a weekly rest day outside the normal working week. Sections 75 and 76 contain **no time off in place of that pay**. The only "in lieu" provisions in the Act are pay in place of annual leave (section 36(5)) and pay in place of notice (section 53). So the app adds no time-off option for holiday work.

### Public holidays (Schedule of the Public Holidays Act, Cap. 272)

Source for all rows: Public Holidays Act, Chapter 272, Schedule and section 2:
<https://www.parliament.gov.zm/sites/default/files/documents/acts/Public%20Holidays%20Act.pdf>. Date copied: 2026-12-14.
Derived dates are worked out by calculation and are not written in the Act: Good Friday and Holy Saturday from the date of Easter
(Easter Sunday is 5 April 2026 and 28 March 2027); Heroes Day, Unity Day and Farmers Day from "first Monday" and "Tuesday following".
New Year's Day has no date in the Act text, so 1 January is assumed.

| Rule id | Date | Derived? | What a person must check |
| --- | --- | --- | --- |
| `zm-ph-2026-01-01-new-years-day` | 2026-01-01 | assumed 1 Jan | The date and that it is a paid holiday for domestic workers. |
| `zm-ph-2026-03-12-youth-day` | 2026-03-12 | no | The date in the Act. |
| `zm-ph-2026-04-03-good-friday` | 2026-04-03 | yes (Easter) | Easter 2026 is 5 April. |
| `zm-ph-2026-04-04-holy-saturday` | 2026-04-04 | yes (Easter) | Same. |
| `zm-ph-2026-05-01-labour-day` | 2026-05-01 | no | The date in the Act. |
| `zm-ph-2026-05-25-african-freedom-day` | 2026-05-25 | no | The date in the Act. |
| `zm-ph-2026-07-06-heroes-day` | 2026-07-06 | yes (first Monday in July) | 1 July 2026 is a Wednesday, so the first Monday is 6 July. |
| `zm-ph-2026-07-07-unity-day` | 2026-07-07 | yes (Tuesday after Heroes Day) | Same. |
| `zm-ph-2026-08-03-farmers-day` | 2026-08-03 | yes (first Monday in August) | 1 August 2026 is a Saturday, so the first Monday is 3 August. |
| `zm-ph-2026-10-24-independence-day` | 2026-10-24 | no | A Saturday in 2026, so no Monday observance applies. |
| `zm-ph-2026-12-25-christmas-day` | 2026-12-25 | assumed 25 Dec | The date. The Act text gives none for Christmas Day. |
| `zm-ph-2027-01-01-new-years-day` | 2027-01-01 | assumed 1 Jan | As above. |
| `zm-ph-2027-03-12-youth-day` | 2027-03-12 | no | The date in the Act. |
| `zm-ph-2027-03-26-good-friday` | 2027-03-26 | yes (Easter) | Easter 2027 is 28 March. |
| `zm-ph-2027-03-27-holy-saturday` | 2027-03-27 | yes (Easter) | Same. |
| `zm-ph-2027-05-01-labour-day` | 2027-05-01 | no | A Saturday in 2027. |
| `zm-ph-2027-05-25-african-freedom-day` | 2027-05-25 | no | The date in the Act. |
| `zm-ph-2027-07-05-heroes-day` | 2027-07-05 | yes (first Monday in July) | 1 July 2027 is a Thursday, so the first Monday is 5 July. |
| `zm-ph-2027-07-06-unity-day` | 2027-07-06 | yes (Tuesday after Heroes Day) | Same. |
| `zm-ph-2027-08-02-farmers-day` | 2027-08-02 | yes (first Monday in August) | 1 August 2027 is a Sunday, so the first Monday is 2 August. |
| `zm-ph-2027-12-25-christmas-day` | 2027-12-25 | assumed 25 Dec | A Saturday in 2027. |

These rules stay unverified. The copy of the Act on parliament.gov.zm may be out of date. It does not list Women's Day (8 March) or any day declared under section 3,
and I could not confirm the current list. A person must check the current list of public holidays for each year, including holidays
declared by notice or statutory instrument, before verifying these rules.

## Not found

| Item | What was looked for | What was found | What a person needs to do |
| --- | --- | --- | --- |
| NAPSA earnings ceiling for 2024, and from 2027 | Official figures from NAPSA. | **2024: none found.** **2027: not announced.** The ceiling is set each January from the national average earnings figure. For 2025 and 2026 NAPSA's own pages give it (see the rules above). | Send the 2024 and 2027 figures when found. Until then, the guards above apply (K29,816.00 in 2024, worked out by us; K37,236.00 from 2027). |
| Hourly minimum wage for short-term workers | SI 49 of 2023, paragraph 4(1). | The order gives K5.29 per hour as well as K1,100.00 a month. The rate is recorded as data under "Recorded for later" and is not used. A `minimumWage` rule holds monthly amounts only. | Decide how to use it for short-term jobs. |
| Public holidays declared by statutory instrument (for example Women's Day) and the 2027 list | A current official list. | An SI declaring holidays for 2025 exists (SI No. 4 of 2025, <https://zambialii.org/akn/zm/act/si/2025/4/eng@2025-02-18/source>), which I could not read. No 2027 notice was found. | Find the official list for 2026 and 2027 and add the missing days. |
| Whether the Public Holidays (Amendment) Bill, N.A.B. 76 of 2026, became law | Parliament pages, the Government Gazette. | The Bill (23 April 2026) would delete section 2(2), the Monday observance when a holiday falls on a Sunday. A committee report exists. No Act was found. | Check whether it was passed. It decides Monday 25 October 2027 (see below). |
| Whether a later order replaced SI 49 of 2023 | Search of the Ministry of Labour and zambialii. | None found. The order itself is a scan. | A person who handles this should confirm. |

## Starts mid-month: needs a decision

| Item | Detail | Decision needed |
| --- | --- | --- |
| Independence Day 2027 (Monday 25 October 2027) | 24 October 2027 is a Sunday. Section 2(2) of the Act moves the holiday to Monday, but N.A.B. 76 of 2026 would remove that. The 2027 Independence Day rule is left out of `zm.ts`. | Decide once you know whether the Bill passed. |

## Ends mid-month: needs a decision

None found. SI No. 49 of 2023 has no end date, and I found no order replacing it.

## Recorded for later features (not rules yet)

From the owner's verification on 2026-12-21. The NAPSA and NHIMA items were confirmed by a NAPSA/NHIMA practitioner. The Employment Code items are read from the Act (the copy named above). None of these is calculated in the app today.

| Topic | What is recorded | Source |
| --- | --- | --- |
| NAPSA late payment | A penalty of **10% for each month** the contribution is late. Households are included. | NAPSA/NHIMA practitioner |
| NHIMA late payment | **No penalty.** | NAPSA/NHIMA practitioner |
| Seasonal workers | A seasonal worker engaged for **3 months or more** needs contributions. | NAPSA/NHIMA practitioner |
| Annual leave | **2 days for each month** after 12 months of continuous employment, in addition to public holidays and weekly rest. Wages in lieu of leave only by agreement. | Employment Code section 36(1), (2), (5) |
| Notice | Where the contract has no notice period: **30 days** for a contract of more than 3 months (in writing when more than 6 months); 14 days for more than 1 month up to 3 months; 24 hours for up to 1 month. Pay in place of notice if none is given. | Employment Code section 53(2), (4) |
| Gratuity | At least **25% of the basic pay earned** during a long-term contract, prorated if it ends early. | Employment Code section 73(1), (2) and section 53(6) |
| Deductions | An employer may deduct only: taxes and other deductions under a written law; contributions to a registered social security, medical or other fund the employee must or has agreed in writing to pay; a salary advance on agreed terms; amounts owed to a third party on written terms or by court judgment; an amount paid in error; a reasonable amount for damage or loss proved through the disciplinary process; a shortage proved through the disciplinary process. No deduction for providing or keeping the job (section 69). | Employment Code section 68(1) and section 69 |

## Decided by the owner

2026-12-16:
- NHIMA starts on 2019-10-01. The scheme began on 20 September 2019 under SI No. 63 of 2019 (from NHIMA's brochure). September 2019 is not estimated.
- Holiday pay starts on 2020-01-01. The Employment Code Act, 2019 was assented to on 11 April 2019 and "shall come into operation on the date appointed by the Minister by statutory instrument" (section 1). That instrument was not read (SI No. 29 of 2019, gazetted 10 May 2019, may be it). 2020-01-01 is a month start chosen so that no date is guessed.
- Workers' Compensation starts on 2021-04-01. SI No. 13 of 2021 was gazetted on 11 March 2021 and its commencement paragraph was not read.
- Official publications of an authority itself (NHIMA, NAPSA, WCFCB) count as sources. Third-party summaries do not.

2026-12-21:
- Esmada Zimba verified the minimum wage (K1,100 basic + K200 transport, SI 49 of 2023), NAPSA (5% + 5% on gross, due the 10th), NHIMA (1% + 1% on basic) , Workers' Compensation (K10 a month from 2021-04-01, SI 13 of 2021) and holiday pay (Employment Code section 75(3) and (4)).
- The NAPSA earnings ceiling is not confirmed. Pay above K37,000 a month shows "rate not verified" for NAPSA.
- For anything uncertain, follow the Employment Code.
- The holiday list stays unverified.

2026-12-22:
- Minimum wage: basic must be at least K1,100 and the total at least K1,300. A fail only if basic is under K1,100 or the total is under K1,300. A pay that passes with transport under K200 gets the caution note. (Replaced on 2026-12-30, below.)
- The NAPSA start month 2024-01 is fine. The source is the NAPSA Domestic Workers FAQ, <https://www.napsa.co.zm/?p=7223>.
- NAPSA ceilings (verified 2026-12-22, from NAPSA's own pages): 2025, K1,708.20 each side (pay ceiling K34,164.00); 2026, K1,861.80 each side (pay ceiling K37,236.00). 2024: none found, guard above K29,816.00 (4 x the 2024 average earnings figure of K7,454, worked out by us). From 2027-01-01: not announced, guard at K37,236.00 until the 2027 figure is added. The old K37,000 guard is removed. The ceiling is set each January from the national average earnings figure.
- Guard divisor (section 75(4)(b)): option 2, app only. A "Guard or watchperson" tick box on the worker; holiday pay then says "rate not verified" with the note "s.75(4)(b) uses 240 hours; not yet supported." The engine change comes later if credits remain.
- No time off instead of holiday pay: section 75 says "shall pay".

- Deductions and advances (decided 2026-12-25, Employment Code s.68 and s.69): the Code sets no cap on total deductions or on monthly advance recovery. An advance is recovered "on the terms agreed" (s.68(1)(c)), so each advance can carry an agreed monthly repayment (empty means the whole advance, as far as pay allows), and the pay run takes the smaller of that and what is outstanding. The zero-pay floor (deductions never take pay below zero) stays as our own safeguard. An advance can be cancelled only while the worker has not confirmed it and nothing has been deducted.

2026-12-30 (minimum wage and transport, SI 49 paragraphs 4(1) and 6):
- The K1,300.00 total no longer applies. Paragraph 6 makes the K200.00 transport allowance due only when the worker lives more than 3 km from work and the employer provides no transport. Each worker has an answer (yes, no or not sure; not sure until it is changed), set when the worker is added or on the Edit worker screen.
- No or not sure: basic of at least K1,100.00. Not sure also shows a caution while transport paid is under K200.00. Yes: basic of at least K1,100.00 and transport of at least K200.00; no transport but a total of at least K1,300.00 is a caution ("Show the K200 transport allowance separately on the payslip."), otherwise a transport shortfall.
- Existing workers start as "not sure".

## Law texts used by the law guide (`law/pdfs`, `law/sources`)
Downloaded 2026-12-10 from the addresses already listed above. The PDFs are committed in `law/pdfs/`; their text is in `law/sources/`. The word-for-word test for the law guide runs against the text files.
| File | SHA-256 | Source address | Text file | How the text was made |
| --- | --- | --- | --- | --- |
| `law/pdfs/employment-code-act-2019.pdf` | `2f6e404c8b1208ab50cfb2eac56f84864c70fab313fe1005c573733558333e3a` | <https://www.hcwpolicylab.org/wp-content/uploads/2024/04/2019_Zambia_Employment-code-act.pdf> (a **third-party copy** of the Act, not a government copy; if an official copy is supplied it replaces this one and the check is run again) | `law/sources/employment-code-2019.txt` | `node scripts/extract-law.mjs` (`pdfjs-dist`, text layer). Page heads and feet and the side headings in the margin are left out. |
| `law/pdfs/si-49-2023.pdf` | `e11abe2ada38249e3e41a94caec107e4c24c272185284b69ef59d3e8b511b79d` | <https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2023/049.pdf> (a third-party site) | `law/sources/si-49-2023.txt` | Windows OCR of the two page images (a scan with no text layer), then **corrected and checked against the scan by Esmada Zimba on 2026-12-30** (the first line of the text file says so). |

## Recorded for later (SI 49 of 2023; not used by the app yet)
- **Hourly minimum wage: K5.29** an hour (paragraph 4(1)), as well as K1,100.00 a month. Data only, for later short-term jobs. The app uses the monthly amount only.
- **Wages are due on the last day of the month** for a monthly paid domestic worker, and on completion of the task for a worker employed to perform a task (paragraph 4(3)(a) and (b)).
- **Separation benefits**: not less than one month's basic pay for every two completed years of service, and any other dues, when the contract is terminated; a worker is **not entitled to both separation benefits and gratuity** (paragraph 5).
- **Payments in lieu of rations are excluded** from the minimum wage (paragraph 4(1)).
- **Piece work is excluded**: the order does not apply to an employee who performs domestic work on a piece work basis (paragraph 2(2)(c)).
- A worker who was paid more than the minimum before 1 January 2024 keeps that wage (paragraph 4(2)).

2026-12-31 (NAPSA source address):
- The NAPSA Domestic Workers FAQ is now cited at <https://www.napsa.co.zm/?p=7223> (the owner's address for it). It replaces <https://napsa.co.zm/faq/Domestic%20Workers> everywhere above and in `rules/zm.ts`. The figures are unchanged. The same page is the source of the approved NAPSA part of "How to register" (`src/law/register.ts`).
