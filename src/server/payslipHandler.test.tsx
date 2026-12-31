import { ngwee, type StatutoryRule } from '@muntu/engine';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '@/lib/copy';
import { buildPayRun } from '@/lib/payRun';
import { sha256Hex } from '@/lib/canonical';
import { newToken } from '@/lib/shareToken';
import { wordProblems } from '@/test/wording';
import { Payslip } from '@/components/Payslip';
import { payslipFromRow } from '@/lib/payslipData';
import { renderStatic } from './staticHtml';
import { makePayslipHandler } from './payslipHandler';
import { PUBLIC_SELECT } from './payslipSource';
import type { FoundShare } from './payslipLookup';

const ANY = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] } as StatutoryRule['appliesTo'];
const VERIFIED = { verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A. Person' } as const;
const RULES: StatutoryRule[] = [
  { id: 't-pe', name: 'Test pension', kind: 'contribution', party: 'employee', rate: '0.05', calculationBasis: 'basic', appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: 'https://www.parliament.gov.zm/test', ...VERIFIED },
  { id: 't-fee', name: 'Test fee', kind: 'fixedFee', party: 'employer', fixedAmount: ngwee(1000), appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: 'https://www.parliament.gov.zm/test', ...VERIFIED },
];
const REQ = [{ kind: 'contribution' as const, name: 'Test pension', party: 'employee' as const, appliesTo: ANY }];
const NOW = Date.parse('2026-12-20T10:00:00Z');

async function share(name: string, patch: Partial<FoundShare> = {}, run: Partial<FoundShare['payRun']> = {}, basic = 130000): Promise<FoundShare> {
  const r = await buildPayRun({
    inputs: { month: '2026-11-01', basicNgwee: basic, otherPay: [], holidaysWorked: [], otherDeductions: [], paymentReference: 'REF-7' },
    worker: { workerType: 'regular', startDate: '2026-03-01' }, advances: [], rules: RULES, requirements: REQ, today: '2026-12-16',
  });
  if (!r.ok) throw new Error('build failed');
  return {
    expiresAt: '2027-01-15T10:00:00Z',
    revokedAt: null,
    payRun: { month: '2026-11-01', status: 'final', result: r.value.result, rulesUsed: r.value.rulesUsed, employerName: 'Zimba household', workerName: name, workerRole: 'Cook', paymentReference: 'REF-7', ...run },
    ...patch,
  };
}

/** A fake data source: rows by the hash of their token. It records every hash it is asked for. */
function setup(rows: Map<string, FoundShare>, behaviour: { throws?: boolean } = {}) {
  const asked: string[] = [];
  const logs: string[] = [];
  const handler = makePayslipHandler({
    nowMs: () => NOW,
    log: (k) => logs.push(k),
    async find(hash) {
      asked.push(hash);
      if (behaviour.throws) throw new Error('database down');
      return rows.get(hash) ?? null;
    },
  });
  const get = (token: string) => handler(new Request(`https://muntu.example/payslip/${token}`), { params: Promise.resolve({ token }) });
  return { get, asked, logs };
}
async function rowsFor(entries: [string, FoundShare][]) {
  const map = new Map<string, FoundShare>();
  for (const [token, row] of entries) map.set(await sha256Hex(token), row);
  return map;
}
const HEADERS = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' };
const expectHeaders = (r: Response) => {
  for (const [k, v] of Object.entries(HEADERS)) expect(r.headers.get(k), k).toBe(v);
  expect(r.headers.get('content-type')).toContain('text/html');
};

afterEach(() => vi.restoreAllMocks());

describe('a good link', () => {
  it('gives 200 and the payslip, with every header', async () => {
    const token = newToken();
    const s = setup(await rowsFor([[token, await share('Mary Banda')]]));
    const r = await s.get(token);
    expect(r.status).toBe(200);
    expectHeaders(r);
    const html = await r.text();
    expect(html).toContain('Mary Banda, Cook');
    expect(html).toContain('Zimba household');
    expect(html).toContain('Employer-signed record');
    expect(html).toContain('Payment reference (entered by the employer)');
    expect(html).toContain('K1,300.00');
    expect(wordProblems(html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' '))).toEqual([]);
  });

  it('looks up by the SHA-256 hash of the token and by nothing else', async () => {
    const token = newToken();
    const s = setup(await rowsFor([[token, await share('Mary Banda')]]));
    await s.get(token);
    expect(s.asked).toEqual([await sha256Hex(token)]);
    expect(s.asked[0]).not.toContain(token);
  });

  it('one token opens one payslip only: a token for A never returns B', async () => {
    const [ta, tb] = [newToken(), newToken()];
    const s = setup(await rowsFor([[ta, await share('Alice Aaa')], [tb, await share('Bobby Bbb', {}, {}, 150000)]]));
    const a = await (await s.get(ta)).text();
    const b = await (await s.get(tb)).text();
    expect(a).toContain('Alice Aaa');
    expect(a).not.toContain('Bobby Bbb');
    expect(b).toContain('Bobby Bbb');
    expect(b).not.toContain('Alice Aaa');
    expect(await (await s.get(newToken())).text()).not.toContain('Aaa');
  });

  it('the page loads nothing from anywhere: no script file, link, image, font or address, and one inline print button', async () => {
    const token = newToken();
    const html = await (await setup(await rowsFor([[token, await share('Mary Banda')]])).get(token)).text();
    expect(html).not.toMatch(/<script|<link|<img|<iframe|<video|<audio|@import|url\(|src=|https?:\/\//i);
    expect(html.match(/onclick=/g)).toHaveLength(1);
    expect(html).toContain('onclick="window.print()"');
    expect(html).toContain('<style>');
    expect(html).toContain('name="robots"');
    expect(html).toContain('Print or save as PDF');
  });
});

describe('a link that is not available', () => {
  it('a wrong, expired, revoked, malformed or draft link each give 404 with identical bodies and headers', async () => {
    const [good, expired, revoked, draft] = [newToken(), newToken(), newToken(), newToken()];
    const s = setup(
      await rowsFor([
        [good, await share('Mary Banda')],
        [expired, await share('Mary Banda', { expiresAt: '2026-12-20T09:59:59Z' })],
        [revoked, await share('Mary Banda', { revokedAt: '2026-12-10T00:00:00Z' })],
        [draft, await share('Mary Banda', {}, { status: 'draft', result: null, rulesUsed: null, workerName: null, workerRole: null })],
      ]),
    );
    const answers = [await s.get(newToken()), await s.get(expired), await s.get(revoked), await s.get('short'), await s.get(`${'a'.repeat(43)}+`), await s.get(draft)];
    const bodies = await Promise.all(answers.map((a) => a.text()));
    for (const a of answers) {
      expect(a.status).toBe(404);
      expectHeaders(a);
    }
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0]).toContain('This link is not available. Ask the person who sent it for a new one.');
    expect(bodies[0]!.replace(/<style>[\s\S]*?<\/style>/g, '')).not.toMatch(/Mary|expired|revoked|draft|wrong/i);
  });

  it('a link that ends exactly now is expired', async () => {
    const t = newToken();
    const s = setup(await rowsFor([[t, await share('Mary Banda', { expiresAt: '2026-12-20T10:00:00Z' })]]));
    expect((await s.get(t)).status).toBe(404);
  });

  it('a malformed token makes no source call', async () => {
    const s = setup(new Map());
    for (const bad of ['', 'abc', 'a'.repeat(44), `${'a'.repeat(42)}!`, '../../etc/passwd']) expect((await s.get(bad)).status).toBe(404);
    expect(s.asked).toEqual([]);
  });
});

describe('when the source fails', () => {
  it('gives 503 with the plain sentence and every header', async () => {
    const s = setup(new Map(), { throws: true });
    const r = await s.get(newToken());
    expect(r.status).toBe(503);
    expectHeaders(r);
    expect(await r.text()).toContain('We could not open this payslip. Please try again later.');
  });
});

describe('a stored row that cannot be shown', () => {
  it('gives the 503 page with every header, not a 500', async () => {
    const token = newToken();
    const bad = await share('Mary Banda');
    (bad.payRun as { result: unknown }).result = { gross: 1 };
    const s = setup(await rowsFor([[token, bad]]));
    const r = await s.get(token);
    expect(r.status).toBe(503);
    expectHeaders(r);
    expect(await r.text()).toContain('We could not open this payslip. Please try again later.');
    expect(s.logs).toEqual(['error']);
  });
});

describe('the log', () => {
  it('holds only the kind of failure, never the token, its hash or a name', async () => {
    const [good, expired] = [newToken(), newToken()];
    const lines: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void lines.push(a.join(' ')));
    const rows = await rowsFor([[good, await share('Mary Banda')], [expired, await share('Mary Banda', { expiresAt: '2020-01-01T00:00:00Z' })]]);
    // The real log (no override), so the real console.error is what is checked.
    const handler = makePayslipHandler({ nowMs: () => NOW, find: async (h) => rows.get(h) ?? null });
    const call = (t: string) => handler(new Request('https://x.example/'), { params: Promise.resolve({ token: t }) });
    const wrong = newToken();
    for (const t of [good, expired, wrong, 'bad']) await call(t);
    const broken = makePayslipHandler({ nowMs: () => NOW, find: async () => { throw new Error(`down ${good}`); } });
    await broken(new Request('https://x.example/'), { params: Promise.resolve({ token: wrong }) });
    expect(lines.length).toBeGreaterThan(3);
    for (const line of lines) {
      expect(line).toMatch(/^payslip: (malformed|not-found|revoked|expired|not-final|error)$/);
      for (const secret of [good, expired, wrong, await sha256Hex(good), 'Mary']) expect(line).not.toContain(secret);
    }
  });
});

describe('the source', () => {
  const text = (file: string) => readFileSync(join(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  it('reads only the listed columns, with no id or worker id; of the household only whether it is a sample and when it ends', () => {
    expect(PUBLIC_SELECT).toBe('expires_at,revoked_at,pay_runs(month,status,result,rules_used,employer_name,worker_name,worker_role,payment_reference,workers(employers(is_demo,expires_at)))');
    expect(PUBLIC_SELECT).not.toMatch(/\bid\b|worker_id|owner_id|employer_id|token/);
  });
  it('finds a row by the token hash only, never by an id from the URL, a query string or a header', () => {
    const source = text('payslipSource.ts');
    const filters = [...source.matchAll(/\.eq\(([^)]*)\)/g)].map((m) => m[1]!.trim());
    expect(filters).toEqual(["'token_hash', tokenHash"]);
    for (const file of ['payslipSource.ts', 'payslipLookup.ts', 'payslipHandler.tsx']) {
      expect(text(file), file).not.toMatch(/searchParams|request\.url|headers\.get|new URL\(/);
    }
  });
  it('the handler never reads the request at all, only the token from the path', () => {
    expect(text('payslipHandler.tsx')).toMatch(/_request/);
  });
});
describe('the static renderer', () => {
  it('gives the same markup as react-dom/server for the payslip, in every state', async () => {
    const states: FoundShare[] = [
      await share('Mary Banda'),
      await share('Joe <b>&"Phiri'),
      await share('Mary Banda', {}, { employerName: null, paymentReference: null }),
      await share('Mary Banda', {}, {}, 5_000_000_00),
    ];
    for (const s of states) {
      const data = payslipFromRow({ id: 'x', workerId: 'w', month: s.payRun.month, status: 'final', basicNgwee: 1, otherPay: [], holidaysWorked: [], otherDeductions: [], paymentReference: s.payRun.paymentReference, result: s.payRun.result, rulesUsed: s.payRun.rulesUsed, ruleIdsUsed: [], employerName: s.payRun.employerName, workerName: s.payRun.workerName, workerRole: s.payRun.workerRole, finalisedAt: 'x' })!;
      expect(renderStatic(<Payslip data={data} />)).toBe(renderToStaticMarkup(<Payslip data={data} />));
    }
  });
  it('escapes text and attribute values', () => {
    expect(renderStatic(<p title={'a"b<c'}>{'<script>&'}</p>)).toBe('<p title="a&quot;b&lt;c">&lt;script&gt;&amp;</p>');
  });
});
