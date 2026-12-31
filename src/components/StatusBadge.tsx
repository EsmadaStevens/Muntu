import { copy } from '@/lib/copy';

export type BadgeKind = 'registered' | 'actionNeeded' | 'rateNotVerified' | 'payslipReady' | 'notRunYet';

const TONE: Record<BadgeKind, 'positive' | 'caution' | 'neutral'> = {
  registered: 'positive',
  actionNeeded: 'caution',
  rateNotVerified: 'caution',
  payslipReady: 'positive',
  notRunYet: 'neutral',
};

/** A small pill with a status in words. The words carry the meaning; the colour only repeats it. */
export function StatusBadge({ kind }: { kind: BadgeKind }) {
  return <span className={`status-badge status-${TONE[kind]}`}>{copy.badges[kind]}</span>;
}
