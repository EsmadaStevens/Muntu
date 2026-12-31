import { zmRateGuards, zmRequirements, zmRules } from '@rules/zm';
import { describe, expect, it, vi } from 'vitest';
import { copy } from '@/lib/copy';
import type { FinaliseWrite } from './finalise';
import { DEMO_EMAIL_DOMAIN, DEMO_EMPLOYER_NAME, createDemoCore, originAllowed, type DemoDeps, type DemoRequest, type DemoSeed } from './demo';

const TODAY = '2026-12-31';
const SEED: DemoSeed = {
  expiresAt: '2027-01-01T10:00:00Z',
  months: ['2026-10-01', '2026-11-01'],
  workers: [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Mwila Sample', role: 'Cook', startDate: '2026-04-05', basicNgwee: 150000, transportNgwee: 20000 },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Chanda Sample', role: 'Gardener', startDate: '2025-10-10', basicNgwee: 110000, transportNgwee: 0 },
  ],
  advances: [
    { id: 'a-confirmed', workerId: '11111111-1111-4111-8111-111111111111', amountNgwee: 30000, dateGiven: '2026-11-02', repayPerMonthNgwee: 10000 },
    { id: 'a-open', workerId: '22222222-2222-4222-8222-222222222222', amountNgwee: 20000, dateGiven: TODAY, repayPerMonthNgwee: 10000 },
  ],
};
const PASSWORD = 'x'.repeat(43);
const request = (patch: Partial<DemoRequest> = {}): DemoRequest => ({
  method: 'POST',
  origin: 'https://preview-cmti--muntu.amplify.app',
  hosts: ['preview-cmti--muntu.amplify.app', 'internal-host'],
  clientAddress: '197.212.1.2',
  ...patch,
});
function deps(patch: Partial<DemoDeps> = {}) {
  const writes: FinaliseWrite[] = [];
  const logs: string[] = [];
  const d: DemoDeps = {
    configured: () => true,
    hashAddress: vi.fn((a: string) => `hash-of-${a}`),
    claimSlot: vi.fn(async () => 'ok' as const),
    randomHex: (n: number) => 'ab'.repeat(n),
    randomPassword: () => PASSWORD,
    createUser: vi.fn(async () => ({ ok: true as const, id: 'user-1' })),
    deleteUser: vi.fn(async () => true),
    createHousehold: vi.fn(async () => SEED),
    writeFinal: vi.fn(async (w: FinaliseWrite) => {
      writes.push(w);
      return { ok: true as const, id: `run-${writes.length}` };
    }),
    today: () => TODAY,
    rules: zmRules,
    requirements: zmRequirements,
    guards: zmRateGuards,
    log: (k: string) => logs.push(k),
    ...patch,
  };
  return { d, writes, logs };
}

describe('the Origin check', () => {
  it('allows only this site, over https (http only for localhost)', () => {
    const hosts = ['muntu.amplify.app', null];
    expect(originAllowed('https://muntu.amplify.app', hosts)).toBe(true);
    // Browsers send the origin in lower case; anything else is not what a browser sends, so it is refused.
    expect(originAllowed('https://MUNTU.amplify.app', hosts)).toBe(false);
    expect(originAllowed('http://muntu.amplify.app', hosts)).toBe(false);
    expect(originAllowed('https://evil.example', hosts)).toBe(false);
    expect(originAllowed('https://muntu.amplify.app.evil.example', hosts)).toBe(false);
    expect(originAllowed('https://muntu.amplify.app/path', hosts)).toBe(false);
    expect(originAllowed(null, hosts)).toBe(false);
    expect(originAllowed('null', hosts)).toBe(false);
    expect(originAllowed('', hosts)).toBe(false);
    expect(originAllowed('not a url', hosts)).toBe(false);
    expect(originAllowed('http://localhost:3000', ['localhost:3000'])).toBe(true);
    expect(originAllowed('https://muntu.amplify.app', [null, null])).toBe(false);
  });
});

describe('making a sample household', () => {
  it('answers 201 with an unguessable address under the reserved domain and a password of at least 32 characters', async () => {
    const { d } = deps();
    const r = await createDemoCore(request(), d);
    expect(r.status).toBe(201);
    if (r.status !== 201) return;
    expect(r.body.email).toMatch(new RegExp(`^demo-[0-9a-f]{32}@${DEMO_EMAIL_DOMAIN.replace(/\./g, '\\.')}$`));
    expect(r.body.password.length).toBeGreaterThanOrEqual(32);
    expect(d.createUser).toHaveBeenCalledWith(r.body.email, r.body.password);
    expect(d.createHousehold).toHaveBeenCalledWith('user-1', TODAY);
  });

  it('hashes the network address for the rate limit and never passes the address on', async () => {
    const { d } = deps();
    await createDemoCore(request(), d);
    expect(d.hashAddress).toHaveBeenCalledWith('197.212.1.2');
    expect(d.claimSlot).toHaveBeenCalledWith('hash-of-197.212.1.2');
    const noAddress = deps();
    await createDemoCore(request({ clientAddress: null }), noAddress.d);
    expect(noAddress.d.hashAddress).toHaveBeenCalledWith('unknown');
  });

  it('finalises two past months for each worker with the sample household name, and takes the confirmed advance in the latest month only', async () => {
    const { d, writes } = deps();
    await createDemoCore(request(), d);
    expect(writes.map((w) => `${w.p_worker_name} ${w.p_month}`)).toEqual([
      'Mwila Sample 2026-10-01',
      'Mwila Sample 2026-11-01',
      'Chanda Sample 2026-10-01',
      'Chanda Sample 2026-11-01',
    ]);
    for (const w of writes) expect(w.p_employer_name).toBe(DEMO_EMPLOYER_NAME);
    expect(DEMO_EMPLOYER_NAME).toContain('made-up');
    const advanceLines = writes.map((w) => (w.p_result as { advances: { id: string; deducted: number }[] }).advances);
    expect(advanceLines[0]).toEqual([]);
    expect(advanceLines[1]).toMatchObject([{ id: 'a-confirmed', deducted: 10000 }]);
    // The advance given today is not in last month's pay run: it stays open, for the WhatsApp step.
    expect(advanceLines[2]).toEqual([]);
    expect(advanceLines[3]).toEqual([]);
    expect(writes[0]!.p_other_pay).toEqual([{ name: copy.addWorker.fields.transport, amountNgwee: 20000 }]);
    expect(writes[2]!.p_other_pay).toEqual([]);
  });

  it('refuses anything but POST, a foreign or missing Origin, and an unconfigured server, making nothing', async () => {
    for (const [req, status] of [
      [request({ method: 'GET' }), 405],
      [request({ origin: 'https://evil.example' }), 403],
      [request({ origin: null }), 403],
    ] as const) {
      const { d } = deps();
      expect((await createDemoCore(req, d)).status).toBe(status);
      expect(d.claimSlot).not.toHaveBeenCalled();
      expect(d.createUser).not.toHaveBeenCalled();
    }
    const off = deps({ configured: () => false });
    expect(await createDemoCore(request(), off.d)).toEqual({ status: 503, body: { message: copy.demo.unavailable } });
    expect(off.d.createUser).not.toHaveBeenCalled();
  });

  it('answers 429 over the rate limit, and makes no user', async () => {
    const { d } = deps({ claimSlot: vi.fn(async () => 'limited' as const) });
    expect(await createDemoCore(request(), d)).toEqual({ status: 429, body: { message: copy.demo.tooMany } });
    expect(d.createUser).not.toHaveBeenCalled();
  });

  it('refuses a password shorter than 32 characters', async () => {
    const { d } = deps({ randomPassword: () => 'short' });
    expect((await createDemoCore(request(), d)).status).toBe(500);
    expect(d.createUser).not.toHaveBeenCalled();
  });

  it('removes the user (and so the household) when any later step fails, and answers the plain sentence', async () => {
    const failures: Partial<DemoDeps>[] = [
      { createHousehold: vi.fn(async () => null) },
      { writeFinal: vi.fn(async () => ({ ok: false as const, code: 'failed' as const })) },
      { createHousehold: vi.fn(async () => { throw new Error('boom'); }) },
    ];
    for (const patch of failures) {
      const { d } = deps(patch);
      expect(await createDemoCore(request(), d)).toEqual({ status: 500, body: { message: copy.demo.failed } });
      expect(d.deleteUser).toHaveBeenCalledWith('user-1');
    }
    const noUser = deps({ createUser: vi.fn(async () => ({ ok: false as const })) });
    expect((await createDemoCore(request(), noUser.d)).status).toBe(500);
    expect(noUser.d.deleteUser).not.toHaveBeenCalled();
  });

  it('logs only the kind of failure: never the address, the password, the network address or the request', async () => {
    const all: string[] = [];
    for (const patch of [{}, { writeFinal: vi.fn(async () => ({ ok: false as const, code: 'failed' as const })) }, { claimSlot: vi.fn(async () => 'failed' as const) }] as Partial<DemoDeps>[]) {
      const { d, logs } = deps(patch);
      await createDemoCore(request(), d);
      await createDemoCore(request({ origin: 'https://evil.example' }), d);
      all.push(...logs);
    }
    expect(all.length).toBeGreaterThan(0);
    for (const line of all) {
      expect(line).toMatch(/^[a-z-]+$/);
      expect(line).not.toContain('197.212');
      expect(line).not.toContain(PASSWORD);
      expect(line).not.toContain('@');
    }
  });
});
