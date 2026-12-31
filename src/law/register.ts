// "How to register": NAPSA and NHIMA. Each part is shown only once the owner has approved it here: status 'approved',
// approvedBy 'Esmada Zimba' and approvedAt 'YYYY-MM-DD'. A part that is still a draft is not shown.
// NAPSA: written and approved by the owner on 2026-12-31, from the NAPSA Domestic Workers FAQ. NHIMA: still a draft.
import type { Approval } from '@/lib/law';

export type RegisterScheme = 'napsa' | 'nhima';

export interface RegisterPart extends Approval {
  heading: string;
  text: string;
}
export interface RegisterGuideEntry {
  scheme: RegisterScheme;
  /** The parts, in order. Only approved ones are shown. */
  parts: RegisterPart[];
  /** Shown when no part is approved yet. */
  whileDraft?: string;
  /** Where the content comes from, shown as a link under the parts. */
  source?: { label: string; url: string };
  portals: { label: string; url: string }[];
}

export const NAPSA_FAQ_URL = 'https://www.napsa.co.zm/?p=7223';
const APPROVED = { status: 'approved', approvedBy: 'Esmada Zimba', approvedAt: '2026-12-31' } as const;

export const REGISTER_GUIDE: readonly RegisterGuideEntry[] = [
  {
    scheme: 'napsa',
    parts: [
      { heading: 'Who', text: "You, the employer. Registering the worker is the employer's duty.", ...APPROVED },
      { heading: 'When', text: 'Within one month of the worker starting, even if your agreement is only spoken.', ...APPROVED },
      {
        heading: 'How',
        text: "Register as an employer of a domestic worker on the eNAPSA online platform, or with the employer and member registration forms at any NAPSA office. NAPSA gives you an employer account number, and your worker is registered under it. You'll need the worker's NRC. Muntu never asks for or keeps NRC numbers.",
        ...APPROVED,
      },
      { heading: 'Contributions', text: '10% of gross pay, half from you and half from the worker (Muntu works these out on each payslip).', ...APPROVED },
    ],
    source: { label: 'NAPSA Domestic Workers FAQ', url: NAPSA_FAQ_URL },
    portals: [{ label: 'NAPSA website', url: 'https://www.napsa.co.zm' }],
  },
  {
    scheme: 'nhima',
    parts: [],
    whileDraft: 'Check with NHIMA how your worker should be registered.',
    portals: [{ label: 'NHIMA website', url: 'https://www.nhima.co.zm' }],
  },
];
