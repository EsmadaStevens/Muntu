// "How to register": NAPSA and NHIMA. The steps and the typical time are placeholders, written as drafts. A draft is not shown.
// The owner approves a part by setting status: 'approved', approvedBy: 'Esmada Zimba' and approvedAt: 'YYYY-MM-DD' on it, in this file.
// The real steps will come from the owner after confirming who registers. The portal links are the websites named in rules/zm.sources.md.
import type { Approval } from '@/lib/law';

export type RegisterScheme = 'napsa' | 'nhima';

export interface RegisterSteps extends Approval {
  steps: string[];
}
export interface RegisterTime extends Approval {
  text: string;
}
export interface RegisterGuideEntry {
  scheme: RegisterScheme;
  portals: { label: string; url: string }[];
  employerSteps: RegisterSteps;
  workerSteps: RegisterSteps;
  typicalTime: RegisterTime;
}

export const REGISTER_GUIDE: readonly RegisterGuideEntry[] = [
  {
    scheme: 'napsa',
    portals: [
      { label: 'NAPSA website', url: 'https://www.napsa.co.zm' },
      { label: 'NAPSA domestic workers FAQ', url: 'https://napsa.co.zm/faq/Domestic%20Workers' },
    ],
    employerSteps: { steps: ['Placeholder: the employer\'s first step.', 'Placeholder: the employer\'s second step.'], status: 'draft' },
    workerSteps: { steps: ['Placeholder: the worker\'s first step.', 'Placeholder: the worker\'s second step.'], status: 'draft' },
    typicalTime: { text: 'Usually up to 7 days.', status: 'draft' },
  },
  {
    scheme: 'nhima',
    portals: [{ label: 'NHIMA website', url: 'https://www.nhima.co.zm' }],
    employerSteps: { steps: ['Placeholder: the employer\'s first step.', 'Placeholder: the employer\'s second step.'], status: 'draft' },
    workerSteps: { steps: ['Placeholder: the worker\'s first step.', 'Placeholder: the worker\'s second step.'], status: 'draft' },
    typicalTime: { text: 'Usually up to 7 days.', status: 'draft' },
  },
];
