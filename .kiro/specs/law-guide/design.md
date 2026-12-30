# Design: law-guide
Status: **draft, waiting for approval**.

## Data
`src/law/entries.ts` (one typed array, no database):
```ts
interface LawEntry {
  id: string;                 // 'act-2019-s75'
  act: 'employment-code-2019' | 'si-49-2023';
  section: string;            // '75' or 'para 5'
  heading: string;            // the Act's own heading
  text: string;               // exact text, checked against law/sources
  sourceUrl: string;          // official link
  summary: { text: string; status: 'draft' | 'approved'; approvedBy?: 'Esmada Zimba'; approvedAt?: string };
  keywords: string[];
}
interface Question { text: string; entryId: string }
```
`src/law/register.ts` holds the "How to register" content in the same draft/approved shape: `{ scheme: 'napsa'|'nhima', employerSteps, workerSteps, portals, typicalTime }`, each text field with its own status.

## Pure functions (`src/lib/law.ts`)
- `shownSummary(entry)`: returns the summary only when `status === 'approved'` and both approval fields exist.
- `searchLaw(entries, query)`: case-insensitive, matches heading, section and keywords first, then text; returns entries in a stable order. No network.
- `entryById`, `questionTarget`.

## Sources and the check
- `law/pdfs/` holds the PDFs; `scripts/extract-law.mjs` writes `law/sources/*.txt` (Act: text layer; SI 49: OCR or typed, per open point 1). The script is run by hand, not in the build.
- `src/law/entries.test.ts` normalises whitespace in the source text and in each entry and requires `source.includes(entry.text)`. It also checks: ids are unique, every question points to a real entry, every source link is HTTPS, every approved summary has both approval fields, and no draft summary is ever returned by `shownSummary`.

## Pages
- `/law` (client component for the search box, the rest static): search, questions, section list.
- `/law/[id]`: heading, act and section, the exact text in a quote block, the summary only if approved, source link, the not-legal-advice sentence.
- `/law/register`: How to register. Draft parts show "Not yet available".
- Same shell, tokens and print rules as the other pages. 44 px targets.
- Offline: a small service worker (`public/law-sw.js`) registered only on `/law`, caching `/law` pages and their assets on first visit. Skipped if you say no to open point 3.

## Links
- `LawLink` component: `<Link href="/law/act-2019-s75">`. Used on the pay run holiday-pay line (s.75), the advance form (s.68), the arrears page (to `/law/register#napsa`), and the worker card when `napsaRegistered !== true` (to `/law/register`).

## Wording
A `copy.law` block with its own entries in the scan (`lawProblems`): the same banned words as the rest of the app (no "official" for Muntu's own words, no "proof", no "you owe"); the quoted law text is exempt. The sentence "This is the text of the law. Muntu's summary is not legal advice." is a set phrase tested verbatim.

## Decisions to confirm
- Static data in code, not a table: changes need a commit, which suits an owner-approved rule.
- Approval is the data file, not a screen.
