# Tasks: law-guide
Status: **approved** (2026-12-10). Six tasks. One commit each. `npm run build`, then `npm run typecheck`, then `npm test` before every commit. Nothing is pushed or deployed without your go-ahead. If a task needs a table, a migration, an engine change or server code, I stop and ask first.

- [x] 1. Sources and extraction
  - Put the two PDFs in `law/pdfs/` (you add them, or I download them from the links in `rules/zm.sources.md`). Add `scripts/extract-law.mjs` and write `law/sources/employment-code-2019.txt` and `law/sources/si-49-2023.txt`. Report which sections I found for leave, notice, deductions, advances, records, gratuity, holiday pay, hours, sick leave and maternity leave, with their section numbers from the text.
  - Requirements: R1, R2.3.
  - Commit: "law-guide: add the sources and their extracted text".
- [ ] 2. Data, the check and the wording
  - Tests first: every entry's text is in the source; ids unique; approved needs both fields; `shownSummary` hides drafts; search finds "broken plate" through "deductions"; every question points to an entry; the wording scan covers `copy.law` and the set sentence is exact.
  - Add `src/law/entries.ts` (all summaries `draft`), `src/lib/law.ts`, `copy.law`, and the scan.
  - Requirements: R1, R2, R3, R7.
  - Commit: "law-guide: add the entries, the draft and approved rule and the wording".
- [ ] 3. The /law pages
  - Tests first: the search box filters in the browser with no request; the question list links to its section; a section page shows the exact text and no summary while draft, the summary once approved; the not-legal-advice sentence is on every page; no hooks in the server-rendered parts; print styles.
  - Add `/law`, `/law/[id]` and a navigation link. No service worker.
  - Requirements: R4.
  - Commit: "law-guide: add the law pages".
- [ ] 4. How to register
  - Tests first: the page shows the portal links and "Not yet available" for draft steps and times; approved content shows; the worker card shows the link when `napsaRegistered` is false or null and not when true.
  - Add `src/law/register.ts` with placeholder draft steps, `/law/register`, and the link in `WorkerList.tsx`.
  - Requirements: R5.
  - Commit: "law-guide: add How to register and the worker card link".
- [ ] 5. Links from the pay run, advances and arrears
  - Tests first: each link points to its entry (s.75, s.68, the NAPSA note) and has plain link text.
  - Add `LawLink` and use it in the three places.
  - Requirements: R6.
  - Commit: "law-guide: link the pay run, advances and arrears to the law".
- [ ] 6. README, hand-off and verification
  - README section and `handoff.md` (how to approve a summary, what was not found, what is still draft). Full check, clean install check, preview deploy after your go-ahead.
  - Commit: "law-guide: README, hand-off notes and final verification".
