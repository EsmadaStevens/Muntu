# Zambian rules: source checklist

Every rule in `rules/zm.ts` has `verified: false`. A person must check the rule against the source,
then set `verified: true`, `verifiedAt` and `verifiedBy` in `zm.ts`. Nothing here is legal advice.

Date copied: 2026-12-14. Figures were copied from the sources named below. A figure that was not found
is not in `zm.ts`; it is listed under "Not found".

## Rules in `zm.ts`

### Minimum wage

| Rule id | Figure | Source | Section or page | Date copied | What a person must check |
| --- | --- | --- | --- | --- | --- |
| `zm-minwage-domestic-2024-01` | K1,100.00 per month (the order also says K5.29 per hour), not counting an amount paid in lieu of rations. From 2024-01-01, no end date. Applies to household, regular worker. | Employment Code (Domestic Workers) (Minimum Wages and Conditions of Employment) Order, 2023, SI No. 49 of 2023: <https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2023/049.pdf>. Also <https://zambialii.org/akn/zm/act/si/2023/49/eng@2023-11-24/source.pdf> | Paragraph 5(1) (amount); paragraph 1(2) (comes into operation 1 January 2024) | 2026-12-14 | The PDF is a scan with no text layer, and I could read it only through quoted text in search results. Open the PDF and read paragraphs 1(2) and 5(1). Confirm that no later order replaced SI 49 of 2023. Confirm the K1,100 is compared with basic pay only, or with basic plus allowances, and how "rations" are treated (the rule compares the `basic` component). Confirm the order covers a part-time or short-term worker (the rule applies to regular workers only). |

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
| NAPSA contribution rate and monthly ceiling | A primary source: the pension regulations or the Act. | The National Pension Scheme Act, 2026 (Act No. 72 of 2026, <https://www.parliament.gov.zm>, Part IV, section 24) says the contribution is at a "prescribed percentage" and gives no number. The regulations that set the ceiling are SI No. 103 of 2025, National Pension Scheme (Pensionable Earnings) (Amendment) Regulations, 2025 (<https://zambialii.org/akn/zm/act/si/2025/103/eng@2025-12-31/source.pdf>), but that site refused my download, so I did not read it. | Read SI 103 of 2025 and the regulations that set the rate. Also confirm whether the 1996 Act's regulations continue to apply under the 2026 Act (section 67), and whether a household with a domestic worker must contribute. For orientation only, not copied into `zm.ts`: PwC, Sage, Deloitte and a Rolls-Royce tax note report 5% each for employee and employer and a 2026 ceiling of K37,236 a month (K1,861.80 each); napsa.co.zm shows K3,416.40 for 2025. |
| NHIMA contribution rate | A primary source: the Act or regulations. | The National Health Insurance Act, 2018, section 15(1) says "a prescribed percentage" and gives no number. The National Health Insurance (General) Regulations, 2019 (SI No. 63 of 2019, <https://zambialii.org/akn/zm/act/si/2019/63/eng@2019-09-20/source>) do not contain a rate in the text I read. | Find the instrument that sets the percentage. For orientation only, not copied into `zm.ts`: NHIMA's own brochure (<https://www.nhima.co.zm/wp-content/uploads/2025/09/All-you-need-to-know-Brochure-2025.pdf>) says the employer pays 1% of basic salary and 1% is deducted from the employee. That is a publication by the authority, not the law. Also confirm whether it applies to a household employing a domestic worker. |
| Holiday pay for a worked public holiday | Employment Code Act, 2019 (Act No. 3 of 2019). | Section 74(3): double the hourly rate for work on a public holiday that is not part of the normal working week. Section 74(4): hourly rate is basic wages for the month divided by 208 hours for a full-time employee. Section 74(1) and the definition of "full-time": an 8-hour day and at most 48 hours a week. Section 35: the Minister designates a paid public holiday by statutory instrument. I read these in a copy at <https://www.hcwpolicylab.org/wp-content/uploads/2024/04/2019_Zambia_Employment-code-act.pdf>, not a government copy. | The Act's start date is unknown and may be mid-month: see "Starts mid-month" below. Also read SI 49 of 2023 (a scan) for any hours or holiday rule specific to domestic workers. Then decide the start month and set `multiplier`, `hoursPerWeek` and `standardDayHours`. |
| Hourly minimum wage for short-term workers | SI 49 of 2023. | The order gives K5.29 per hour as well as K1,100 per month. A `minimumWage` rule holds monthly amounts only. | Decide whether to model the hourly rate. |
| Public holidays declared by statutory instrument (for example Women's Day) and the 2027 list | A current official list. | An SI declaring holidays for 2025 exists (SI No. 4 of 2025, <https://zambialii.org/akn/zm/act/si/2025/4/eng@2025-02-18/source>), which I could not read. A secondary source says the 18 October National Day of Prayer ended after 2025. No 2027 notice was found. | Find the official list for 2026 and 2027 and add the missing days. |
| Whether the Public Holidays (Amendment) Bill, N.A.B. 76 of 2026, became law | Parliament pages, the Government Gazette. | The Bill (23 April 2026) would delete section 2(2), the Monday observance when a holiday falls on a Sunday. A committee report exists. No Act was found. | Check whether it was passed. It decides whether Monday 25 October 2027 is a holiday (see below). |

## Starts mid-month: needs a decision

| Item | Detail | Decision needed |
| --- | --- | --- |
| Employment Code Act, 2019 holiday pay and hours (section 74) | The Act's date of assent is 11 April 2019 (mid-month). The date it came into force was not found. The rule would start mid-month or on an unknown date. | Choose the start month for `holidayPay`, or find the commencement date. |
| NHIMA contribution | The scheme began on 20 September 2019 under SI No. 63 of 2019 (from NHIMA's brochure). That is mid-month. The percentage's own start date is not known. | Choose the start month once the rate and its source are found. |
| Independence Day 2027 (Monday 25 October 2027) | 24 October 2027 is a Sunday. Section 2(2) of the Act moves the holiday to Monday, but N.A.B. 76 of 2026 would remove that. This is a date question, not a month-start question, so it is listed here for a decision. The 2027 Independence Day rule is left out of `zm.ts`. | Decide the date once you know whether the Bill passed. |

## Ends mid-month: needs a decision

None found. SI No. 49 of 2023 has no end date, and I found no order replacing it.
