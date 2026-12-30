// The law guide's types and pure functions. The data is in `src/law/entries.ts`.

export type LawAct = 'employment-code-2019' | 'si-49-2023';

/** The draft and approved rule. Anything Muntu writes starts as a draft and is shown only once the owner has approved it in the data file. */
export interface Approval {
  status: 'draft' | 'approved';
  approvedBy?: 'Esmada Zimba';
  /** `YYYY-MM-DD`. */
  approvedAt?: string;
}

export interface LawSummary extends Approval {
  text: string;
}

export interface LawEntry {
  /** For example `act-2019-s75`. Used in the address of the page. */
  id: string;
  act: LawAct;
  /** `75`, or `para 4` for an order. */
  section: string;
  /** The Act's own heading for the section. */
  heading: string;
  /** The text of the law, word for word as in `law/sources`. Paragraphs are separated by a line break. */
  text: string;
  sourceUrl: string;
  /** What the source copy is, when it is not the government's own. Shown next to the link. */
  sourceKind?: 'third-party copy';
  summary: LawSummary;
  keywords: string[];
}

/** A common question and the section it points to. `focus` names the part of the section that answers it, for example `(3)`. */
export interface LawQuestion {
  text: string;
  entryId: string;
  focus?: string;
}

/**
 * The text as it is compared with the source: a hyphen at the end of a line joins the word (`twenty-` and `five`), and every run of
 * white space becomes one space. Used on both sides of the check, so a line break in the source never makes a difference.
 */
export const normaliseLaw = (text: string): string => text.replace(/-\s*\n\s*/g, '-').replace(/\s+/g, ' ').trim();

/** Whether the owner has approved it, with both approval fields filled in. */
export const isApproved = (item: Approval): boolean =>
  item.status === 'approved' && item.approvedBy === 'Esmada Zimba' && typeof item.approvedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.approvedAt);

/** The summary to show, or `null` while it is a draft (or approved without the approval fields). */
export const shownSummary = (entry: LawEntry): string | null => (isApproved(entry.summary) ? entry.summary.text : null);

export const entryById = (entries: readonly LawEntry[], id: string): LawEntry | undefined => entries.find((e) => e.id === id);

/**
 * Keyword search over headings, section numbers and keywords first, then the text of the law. Each word of the query must be found
 * somewhere in the entry. Entries come back best match first, and in the list's own order among equals. A draft summary is never searched.
 */
export function searchLaw(entries: readonly LawEntry[], query: string): LawEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w !== '');
  if (words.length === 0) return [];
  const scored: { entry: LawEntry; score: number; order: number }[] = [];
  entries.forEach((entry, order) => {
    const head = `${entry.heading} ${entry.section} ${entry.keywords.join(' ')}`.toLowerCase();
    const body = entry.text.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (head.includes(w)) score += 3;
      else if (body.includes(w)) score += 1;
      else return;
    }
    scored.push({ entry, score, order });
  });
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.entry);
}
