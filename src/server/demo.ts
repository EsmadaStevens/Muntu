// "Try a sample household": the testable heart of POST /api/demo. It takes everything it touches as arguments.
// It makes a new sign-in user with a random, unguessable address and a long random password, a sample household for
// that user (server-only database function), and the past pay runs (the same builder and the same server-only write as
// a real finalise). It answers with the address and the password once, for the visitor's own browser to sign in with.
// Nothing here logs the address, the password, the network address or the request: only the kind of failure.
import type { RuleRequirement, StatutoryRule } from '@muntu/engine';
import { outstandingAdvances, type FinalRunRecord, type StoredAdvance } from '@/lib/advances';
import { copy } from '@/lib/copy';
import { buildPayRun, type RateGuard } from '@/lib/payRun';
import type { FinaliseWrite } from './finalise';

/** The name the sample household carries on every payslip, so each one says it is made-up data. */
export const DEMO_EMPLOYER_NAME = 'Sample household (made-up data)';
/** The reserved domain of every sample sign-in address. `.invalid` can never receive mail. */
export const DEMO_EMAIL_DOMAIN = 'demo.muntu.invalid';

export interface DemoRequest {
  method: string;
  /** The `Origin` header, or null. */
  origin: string | null;
  /** The hosts this request was made to: `x-forwarded-host` and `host`, as sent. */
  hosts: (string | null)[];
  /** The first address in `x-forwarded-for`, or null. Used only to make the salted hash. */
  clientAddress: string | null;
}

export interface DemoSeed {
  expiresAt: string;
  /** The two past months, `YYYY-MM-01`, oldest first. */
  months: string[];
  workers: { id: string; name: string; role: string; startDate: string; basicNgwee: number; transportNgwee: number }[];
  advances: { id: string; workerId: string; amountNgwee: number; dateGiven: string; repayPerMonthNgwee: number | null }[];
}

export interface DemoDeps {
  /** False when a setting the feature needs is missing. Then nothing is made. */
  configured(): boolean;
  /** The salted SHA-256 of the network address, 64 hex characters. */
  hashAddress(address: string): string;
  /** Records one sample household for this hash, or refuses when over the limit. */
  claimSlot(hash: string): Promise<'ok' | 'limited' | 'failed'>;
  /** Random bytes as hex or base64url. */
  randomHex(bytes: number): string;
  randomPassword(): string;
  createUser(email: string, password: string): Promise<{ ok: true; id: string } | { ok: false }>;
  deleteUser(id: string): Promise<boolean>;
  createHousehold(ownerId: string, today: string): Promise<DemoSeed | null>;
  writeFinal(write: FinaliseWrite): Promise<{ ok: true; id: string } | { ok: false; code: 'already_final' | 'failed' }>;
  today(): string;
  rules: readonly StatutoryRule[];
  requirements: readonly RuleRequirement[];
  guards: readonly RateGuard[];
  /** The kind of failure only. */
  log(kind: string): void;
}

export type DemoResponse =
  | { status: 201; body: { email: string; password: string } }
  | { status: 403 | 405 | 429 | 500 | 503; body: { message: string } };

const D = copy.demo;
const fail = (status: 403 | 405 | 429 | 500 | 503, message: string): DemoResponse => ({ status, body: { message } });

/** The browser's Origin must name this site exactly: https, and the host the request came to. Anything else is refused. */
export function originAllowed(origin: string | null, hosts: (string | null)[]): boolean {
  if (origin === null || origin === '' || origin === 'null') return false;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin !== origin) return false;
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return false;
  const wanted = hosts.flatMap((h) => (h ? h.split(',').map((x) => x.trim().toLowerCase()) : [])).filter((h) => h !== '');
  return wanted.includes(url.host.toLowerCase());
}

export async function createDemoCore(request: DemoRequest, deps: DemoDeps): Promise<DemoResponse> {
  if (request.method !== 'POST') return fail(405, D.failed);
  if (!originAllowed(request.origin, request.hosts)) {
    deps.log('origin');
    return fail(403, D.failed);
  }
  if (!deps.configured()) {
    deps.log('not-configured');
    return fail(503, D.unavailable);
  }
  let userId: string | null = null;
  try {
    const slot = await deps.claimSlot(deps.hashAddress(request.clientAddress ?? 'unknown'));
    if (slot === 'limited') return fail(429, D.tooMany);
    if (slot === 'failed') {
      deps.log('slot');
      return fail(500, D.failed);
    }
    const email = `demo-${deps.randomHex(16)}@${DEMO_EMAIL_DOMAIN}`;
    const password = deps.randomPassword();
    if (password.length < 32) {
      deps.log('password');
      return fail(500, D.failed);
    }
    const user = await deps.createUser(email, password);
    if (!user.ok) {
      deps.log('user');
      return fail(500, D.failed);
    }
    userId = user.id;
    const today = deps.today();
    const seed = await deps.createHousehold(userId, today);
    if (seed === null) throw new Error('household');
    for (const worker of seed.workers) {
      const stored: StoredAdvance[] = seed.advances
        .filter((a) => a.workerId === worker.id)
        .map((a) => ({ id: a.id, amountNgwee: a.amountNgwee, dateGiven: a.dateGiven, repayPerMonthNgwee: a.repayPerMonthNgwee, cancelledAt: null }));
      const runs: FinalRunRecord[] = [];
      for (const month of seed.months) {
        const inputs = {
          month,
          basicNgwee: worker.basicNgwee,
          otherPay: worker.transportNgwee > 0 ? [{ name: copy.addWorker.fields.transport, amountNgwee: worker.transportNgwee }] : [],
          holidaysWorked: [],
          otherDeductions: [],
          paymentReference: null,
        };
        const built = await buildPayRun({
          inputs,
          worker: { workerType: 'regular', startDate: worker.startDate, isGuard: false },
          advances: outstandingAdvances(stored, runs, month),
          rules: deps.rules,
          requirements: deps.requirements,
          guards: deps.guards,
          today,
        });
        if (!built.ok) throw new Error('build');
        const figures = built.value;
        const written = await deps.writeFinal({
          p_worker_id: worker.id,
          p_month: month,
          p_basic_ngwee: inputs.basicNgwee,
          p_other_pay: inputs.otherPay,
          p_holidays_worked: inputs.holidaysWorked,
          p_other_deductions: inputs.otherDeductions,
          p_payment_reference: null,
          p_advances_taken_in: figures.advancesTakenIn,
          p_result: figures.result,
          p_rules_used: figures.rulesUsed,
          p_rule_ids_used: figures.ruleIdsUsed,
          p_employer_name: DEMO_EMPLOYER_NAME,
          p_worker_name: worker.name,
          p_worker_role: worker.role,
        });
        if (!written.ok) throw new Error('write');
        runs.push({ month, result: { advances: figures.result.advances.map((l) => ({ id: l.id, deducted: Number(l.deducted) })) } });
      }
    }
    return { status: 201, body: { email, password } };
  } catch (e) {
    deps.log(e instanceof Error && /^[a-z-]+$/.test(e.message) ? e.message : 'error');
    if (userId !== null) {
      // Removing the user removes the household and everything under it (owner_id cascades).
      const removed = await deps.deleteUser(userId).catch(() => false);
      if (!removed) deps.log('rollback-failed');
    }
    return fail(500, D.failed);
  }
}
