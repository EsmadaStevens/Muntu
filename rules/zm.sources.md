# Zambian rules: source checklist

Every rule in `rules/zm.ts` has `verified: false`. A person must check the rule against the source,
then set `verified: true`, `verifiedAt` and `verifiedBy` in `zm.ts`. Nothing here is legal advice.

Date copied: 2026-12-14 (NHIMA, holiday pay and Workers' Compensation: 2026-12-16). Figures were copied from the sources named below. A figure that was not found
is not in `zm.ts`; it is listed under "Not found".

## Rules in `zm.ts`

### Minimum wage

| Rule id | Figure | Source | Section or page | Date copied | What a person must check |
| --- | --- | --- | --- | --- | --- |
| `zm-minwage-domestic-2024-01` | K1,100.00 per month (the order also says K5.29 per hour), not counting an amount paid in lieu of rations. From 2024-01-01, no end date. Applies to household, regular worker. | Employment Code (Domestic Workers) (Minimum Wages and Conditions of Employment) Order, 2023, SI No. 49 of 2023: <https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2023/049.pdf>. Also <https://zambialii.org/akn/zm/act/si/2023/49/eng@2023-11-24/source.pdf> | Paragraph 5(1) (amount); paragraph 1(2) (comes into operation 1 January 2024) | 2026-12-14 | The PDF is a scan with no text layer, and I could read it only through quoted text in search results. Open the PDF and read paragraphs 1(2) and 5(1). Confirm that no later order replaced SI 49 of 2023. Confirm the K1,100 is compared with basic pay only, or with basic plus allowances, and how "rations" are treated (the rule compares the `basic` component). Confirm the order covers a part-time or short-term worker (the rule applies to regular workers only). |

### Contributions and holiday pay

| Rule id | Figure | Source | Section or page | Date copied | What a person must check |
| --- | --- | --- | --- | --- | --- |
| `zm-nhima-ee-2019-10` | Employee: 1% of basic salary, deducted from the employee. From 2019-10-01 (owner's decision), no end date. Household, regular worker. | NHIMA brochure "What you need to know", 4th edition, 2025: <https://www.nhima.co.zm/wp-content/uploads/2025/09/All-you-need-to-know-Brochure-2025.pdf> | Page headed "Contributions", under "For Employees" | 2026-12-16 | The brochure is the authority's own publication, not the law. The National Health Insurance Act, 2018, section 15(1) says only "a prescribed percentage". Find the instrument that sets the percentage. Confirm it applies to a household employing a domestic worker, and the start month. |
| `zm-nhima-er-2019-10` | Employer: 1% of basic salary. Same dates and scope. | Same brochure | Same | 2026-12-16 | Same. |
| `zm-holidaypay-2020-01` | Double the hourly rate for work on a public holiday that is not part of the normal working week; 8-hour day; 48 hours a week. From 2020-01-01 (owner's decision, see "Decided by the owner"). Household, regular and short-term worker. | Employment Code Act, 2019 (Act No. 3 of 2019): <https://www.hcwpolicylab.org/wp-content/uploads/2024/04/2019_Zambia_Employment-code-act.pdf>. This is a third-party copy of the Act, not a government copy; a copy also appears at <https://natlex.ilo.org/dyn/natlex2/natlex2/files/download/108714/ZMB108714.pdf> | Section 74(1) (8-hour day), section 74(3) (double rate), section 74(4) (hourly rate is the month's basic wages divided by 208 hours), section 3 ("full-time" is at most 48 hours a week), section 1 (commencement) | 2026-12-16 | Check the text against a government copy. Check SI 49 of 2023 for any hours or holiday rule specific to domestic workers. Check section 35 (paid public holidays are designated by statutory instrument). |
| `zm-wcfcb-domestic-2021-04` | Employer pays ZMW 10.00 (K10.00) every month the domestic worker is employed. From 2021-04-01 (owner's decision), no end date. Household, regular and short-term worker. | Workers' Compensation (Domestic Workers) Regulations, SI No. 13 of 2021: <https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2021/013.pdf>. Also <https://zambialii.org/akn/zm/act/si/2021/13/eng@2021-03-11/source> | The paragraph on the rate of assessment (read only as quoted text in search results; the PDF is a scan) | 2026-12-16 | Open the PDF and read the rate paragraph and the commencement paragraph. The Regulations were gazetted on 11 March 2021, so the start month 2021-04-01 is the owner's choice, not a date in the source. Confirm they apply to a household, and that no later instrument changed the rate. |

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

The copy of the Act on parliament.gov.zm may be out of date. It does not list Women's Day (8 March) or any day declared under section 3,
and I could not confirm the current list. A person must check the current list of public holidays for each year, including holidays
declared by notice or statutory instrument, before verifying these rules.

## Not found

| Item | What was looked for | What was found | What a person needs to do |
| --- | --- | --- | --- |
| NAPSA contribution (employee and employer) | A rate and ceiling from NAPSA itself (napsa.co.zm) or from the law. | The NAPSA calculator page (<https://www.napsa.co.zm/self-service/calculators>) states only a 2025 ceiling: K3,416.40 in total, K1,708.20 each for employee and employer. It does not state a rate in the text I could read (the site loads its content with scripts), and it has no 2026 figure. The National Pension Scheme Act, 2026 (Act No. 72 of 2026, Part IV, section 24) says "prescribed percentage" and gives no number. The regulations that set the ceiling, SI No. 103 of 2025 (<https://zambialii.org/akn/zm/act/si/2025/103/eng@2025-12-31/source.pdf>), refused my download. | Read the NAPSA site in a browser and SI 103 of 2025. Give me the rate, the monthly ceiling on earnings (the engine caps the base earnings, not the kwacha contribution) and the start month, and I add the rule. Also confirm whether a household employing a domestic worker must contribute. The 5% each and K37,236 for 2026 reported by PwC, Sage and others are third-party summaries and were not used. |
| Hourly minimum wage for short-term workers | SI 49 of 2023. | The order gives K5.29 per hour as well as K1,100 per month. A `minimumWage` rule holds monthly amounts only. | Decide whether to model the hourly rate. |
| Public holidays declared by statutory instrument (for example Women's Day) and the 2027 list | A current official list. | An SI declaring holidays for 2025 exists (SI No. 4 of 2025, <https://zambialii.org/akn/zm/act/si/2025/4/eng@2025-02-18/source>), which I could not read. No 2027 notice was found. | Find the official list for 2026 and 2027 and add the missing days. |
| Whether the Public Holidays (Amendment) Bill, N.A.B. 76 of 2026, became law | Parliament pages, the Government Gazette. | The Bill (23 April 2026) would delete section 2(2), the Monday observance when a holiday falls on a Sunday. A committee report exists. No Act was found. | Check whether it was passed. It decides Monday 25 October 2027 (see below). |
| Whether a later order replaced SI 49 of 2023 | Search of the Ministry of Labour and zambialii. | None found. The order itself is a scan. | A person who handles this should confirm. |

## Starts mid-month: needs a decision

| Item | Detail | Decision needed |
| --- | --- | --- |
| Independence Day 2027 (Monday 25 October 2027) | 24 October 2027 is a Sunday. Section 2(2) of the Act moves the holiday to Monday, but N.A.B. 76 of 2026 would remove that. The 2027 Independence Day rule is left out of `zm.ts`. | Decide once you know whether the Bill passed. |

## Ends mid-month: needs a decision

None found. SI No. 49 of 2023 has no end date, and I found no order replacing it.

## Decided by the owner (2026-12-16)

- NHIMA starts on 2019-10-01. The scheme began on 20 September 2019 under SI No. 63 of 2019 (from NHIMA's brochure). September 2019 is not estimated.
- Holiday pay starts on 2020-01-01. The Employment Code Act, 2019 was assented to on 11 April 2019 and "shall come into operation on the date appointed by the Minister by statutory instrument" (section 1). That instrument was not read (SI No. 29 of 2019, gazetted 10 May 2019, may be it). 2020-01-01 is a month start chosen so that no date is guessed.
- Workers' Compensation starts on 2021-04-01. SI No. 13 of 2021 was gazetted on 11 March 2021 and its commencement paragraph was not read.
- NAPSA stays under "Not found" until confirmed figures (the earnings ceiling and the start date) are given.
- Official publications of an authority itself (NHIMA, NAPSA, WCFCB) count as sources for unverified rules. Third-party summaries do not.
- The holiday list and SI 49 of 2023 are being checked by a person who handles this. Both stay unverified.
