# Hand-off: law-guide
Status: tasks 1 to 5 done; this is task 6. Not deployed yet.

## How to approve a summary
In `src/law/entries.ts`, on the entry, change `summary` to `{ text, status: 'approved', approvedBy: 'Esmada Zimba', approvedAt: '2026-12-DD' }`. The same for each part of `src/law/register.ts` (employer steps, worker steps, typical time). Run `npm test`.

## What is still a draft
Every summary (13 sections: s.35, 36, 38, 41, 53, 66, 68, 69, 71, 73, 74, 75, 76), and every part of How to register (all placeholders).

## Notes on the sources
- The Act text is from a third-party copy (hcwpolicylab.org). The extraction drops page heads and feet and the small side headings in the margin. In two places the PDF has "A female" without a space ("Afemale", s.41(8) and (10)); the entry keeps the source's text word for word.
- s.75 is headed "Over time" in the Act. Holiday pay is s.75(3); the hourly rate (208 or 240 hours) is s.75(4).
- s.69 is "Unauthorised deductions" (no deduction or advance as a price for the job). Advances are in s.68(1)(c).
- Found but not added: s.37, s.39, s.40, s.43, s.44, s.46, s.54, s.72 (and more). Say if you want any.

## Still to do
- SI 49 entries (minimum wage and allowances) after the OCR in `law/sources/si-49-2023.txt` is checked. Then update `rules/zm.sources.md`: paragraph 4(1) for the minimum wage (K1,100.00 a month, K5.29 an hour) and paragraph 6 for the K200.00 transport allowance. The K5.29 hourly rate is recorded as data for later short-term jobs and is not used.
- The real How to register content, after the owner confirms who registers.
- Offline use for `/law` (later polish list).
- "Edit worker" (role with `is_guard` in step, NAPSA registration, job type; pay changes through "pay applies from"). The plan comes first, including any migration or RLS change.
