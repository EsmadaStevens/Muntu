// Turns a token from a link into a payslip, or into "not available". One token opens one payslip: the only key used
// to find a row is the SHA-256 hash of the token.
import type { PayResult, StatutoryRule } from '@muntu/engine';
import { sha256Hex } from '@/lib/canonical';
import type { PayslipData } from '@/lib/payslipData';
import { isWellFormedToken } from '@/lib/shareToken';

/** The share row and the pay run it points to: only what a payslip shows. No id, worker id or household data. */
export interface FoundShare {
  expiresAt: string;
  revokedAt: string | null;
  /** When the household is a sample: when it is deleted. A link of a sample household stops then. */
  sampleExpiresAt?: string | null;
  payRun: {
    month: string;
    status: 'draft' | 'final';
    result: PayResult | null;
    rulesUsed: StatutoryRule[] | null;
    employerName: string | null;
    workerName: string | null;
    workerRole: string | null;
    paymentReference: string | null;
  };
}

export interface LookupDeps {
  /** Reads the one share whose `token_hash` equals this hash, with its pay run. `null` when there is none. */
  find(tokenHash: string): Promise<FoundShare | null>;
  nowMs(): number;
}

export type UnavailableReason = 'malformed' | 'not-found' | 'revoked' | 'expired' | 'not-final';

export type LookupResult = { kind: 'found'; data: PayslipData } | { kind: 'unavailable'; reason: UnavailableReason } | { kind: 'unreachable' };

export async function lookupPayslip(token: unknown, deps: LookupDeps): Promise<LookupResult> {
  if (!isWellFormedToken(token)) return { kind: 'unavailable', reason: 'malformed' };
  let found: FoundShare | null;
  try {
    found = await deps.find(await sha256Hex(token));
  } catch {
    return { kind: 'unreachable' };
  }
  if (found === null) return { kind: 'unavailable', reason: 'not-found' };
  if (found.revokedAt !== null) return { kind: 'unavailable', reason: 'revoked' };
  if (Date.parse(found.expiresAt) <= deps.nowMs()) return { kind: 'unavailable', reason: 'expired' };
  if (found.sampleExpiresAt && Date.parse(found.sampleExpiresAt) <= deps.nowMs()) return { kind: 'unavailable', reason: 'expired' };
  const p = found.payRun;
  if (p.status !== 'final' || p.result === null || p.rulesUsed === null || p.workerName === null || p.workerRole === null) {
    return { kind: 'unavailable', reason: 'not-final' };
  }
  return {
    kind: 'found',
    data: {
      month: p.month,
      employerName: p.employerName,
      workerName: p.workerName,
      workerRole: p.workerRole,
      result: p.result,
      rulesUsed: p.rulesUsed,
      paymentReference: p.paymentReference,
    },
  };
}