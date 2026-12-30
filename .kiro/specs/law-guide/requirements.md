# Requirements: law-guide
Status: **approved** (2026-12-10), with the answers recorded under "Decisions". No AI. No new tables, migrations or server code. If a task needs one, I stop and ask first.

## What it is
A light, read-only guide to the law that applies to a household that employs a domestic worker. It shows the **text of the law** word for word, and, only when the owner has approved it, a short Muntu summary. One of its pages is "How to register" (NAPSA and NHIMA).

## Sources
- Employment Code Act, 2019 (Act No. 3 of 2019). Text layer present (79 pages), so the text can be extracted.
- Employment Code (Domestic Workers) (Minimum Wages and Conditions of Employment) Order, 2023, SI No. 49 of 2023. **A 2-page scan with no text layer** (checked 2026-12-10). Extraction needs OCR or a typed copy; see "Open points".
- The PDFs are in `law/pdfs/` and their text in `law/sources/*.txt`. Each file's SHA-256 and source address are recorded in `rules/zm.sources.md`. The Act copy is from hcwpolicylab.org (a third-party copy of the Act, as already noted there), SI 49 from zambialaws.com.

## Requirements
**R1. Exact text.**
1. Every passage the app shows as law appears **word for word** in `law/sources/*.txt` (ignoring only line breaks and repeated spaces). A test checks every entry.
2. An entry whose text is not found fails the test. The app never paraphrases inside the text of the law.

**R2. Entries.** Each entry has: act, section, heading, exact text, official source link, summary, and a status.
1. Required topics, with the sections the owner named: leave (s.36), notice (s.53), deductions (s.68), advances (s.69), records (s.71), gratuity (s.73), holiday pay (s.75), and the minimum wage and allowances in SI 49.
2. Also hours of work, sick leave and maternity leave **if found**. I name the sections I found. If a topic is not found, it is listed as "not found" in the hand-off, not guessed.
3. Section numbers come from the extracted text, not from memory. Where a number in this list does not match the text, I report it and do not change the entry silently.

**R3. Draft and approved summaries.**
1. I write every summary with `status: 'draft'`.
2. The owner approves one by setting `approvedBy: "Esmada Zimba"` and `approvedAt` in the data file.
3. The app shows a summary **only** when it is approved. Otherwise it shows the law text alone.
4. A test fails if an entry is `approved` without both fields, or has a draft status with an approver.

**R4. Pages.**
1. `/law`: a keyword search that runs in the browser, a list of common questions, and the list of sections.
2. One page per section.
3. Common questions: "How much leave?", "Can I deduct for a broken plate?", "How much notice?", "Do I pay more on a public holiday?". Each points to its section.
4. Every page carries the sentence: "This is the text of the law. Muntu's summary is not legal advice."
5. Light: no table and no server call after the first load. Offline use is **not** built now; it is on the later polish list.

**R5. How to register.** A page for NAPSA and NHIMA with four parts: the employer's steps, the worker's steps, official portal links, and the typical time ("usually up to 7 days").
1. Steps and times are **placeholders marked draft**, under the same approval rule as R3. Until approved, the page shows "Not yet available" for them and shows only the portal links.
2. The owner will send the real content after confirming who registers.
3. The worker card links to it when NAPSA registration is "no" or "not sure" (`napsaRegistered` false or null).

**R6. Links from the rest of the app.**
1. Holiday pay on the pay run to s.75.
2. Advances to s.68 (and s.69).
3. The arrears page to the NAPSA note on "How to register".

**R7. Wording.** The wording scan covers every new string. The law text itself is exempt from the banned-word scan, since it is quoted; Muntu's own words (headings, summaries, questions, labels) are not.

## Not in scope
AI answers, a chat, saving or sending anything, other countries, laws beyond the two sources, and legal advice.

## Decisions (owner, 2026-12-10)
1. SI 49 is OCRed into `law/sources/si-49-2023.txt`, marked "OCR, to be checked by Esmada". The owner checks it against the scan. The word-for-word test runs against that file.
2. `pdfjs-dist` is a dev dependency, used only by the extraction script.
3. The downloads from the links in `rules/zm.sources.md` are used and committed.
4. `/law` is public (no sign-in). No service worker for now; offline goes on the later polish list.
