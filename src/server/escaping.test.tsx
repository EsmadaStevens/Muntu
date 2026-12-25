import { ngwee, type StatutoryRule } from '@muntu/engine';
import { describe, expect, it } from 'vitest';
import { Payslip } from '@/components/Payslip';
import { sha256Base64 } from '@/lib/canonical';
import { buildPayRun } from '@/lib/payRun';
import { PRINT_HANDLER } from '@/lib/payslipCss';
import { newToken } from '@/lib/shareToken';
import { sha256Hex } from '@/lib/canonical';
import { makePayslipHandler } from './payslipHandler';
import type { FoundShare } from './payslipLookup';
import { escapeText, renderStatic } from './staticHtml';

// Every piece of free text that can reach the public page is escaped. Nothing is ever put into the page as raw HTML.

const HOSTILE = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  '" onmouseover="alert(1)',
  "' onmouseover='alert(1)",
  'a & b &amp; c &lt;',
  '</p><h1>owned</h1>',
  '<svg/onload=alert(1)>',
  'x`${7*7}`',
];
const ANY = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] } as StatutoryRule['appliesTo'];
const VERIFIED = { verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A. Person' } as const;
const src = 'https://www.parliament.gov.zm/test';

/** Markup with the app's own tags and attributes removed. Anything with `<` or `>` left is injected. */
const strip = (html: string) =>
  html.replace(/<\/?(article|h1|h3|h4|p|div|dl|dt|dd|span|section|ul|li|button|small)(?: class="[a-z -]*")?(?: type="button")?(?: onclick="[^"<>]*")?>/g, '');

async function hostileShare(bad: string): Promise<FoundShare> {
  const rules: StatutoryRule[] = [
    { id: 'r1', name: `Rule ${bad}`, kind: 'contribution', party: 'employee', rate: '0.05', calculationBasis: 'basic', appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED },
    { id: 'r2', name: `Fee ${bad}`, kind: 'fixedFee', party: 'employer', fixedAmount: ngwee(1000), appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED },
    { id: 'r3', name: `Holiday ${bad}`, kind: 'publicHoliday', date: '2026-11-12', appliesTo: ANY, effectiveFrom: '2026-11-01', effectiveTo: '2026-11-30', sourceUrl: src, ...VERIFIED },
    { id: 'r4', name: `Holiday pay ${bad}`, kind: 'holidayPay', multiplier: '2', hoursPerWeek: 48, standardDayHours: '8', appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED },
  ];
  const requirements = [{ kind: 'contribution' as const, name: `Rule ${bad}`, party: 'employee' as const, appliesTo: ANY }];
  const r = await buildPayRun({
    inputs: {
      month: '2026-11-01', basicNgwee: 130000, otherPay: [{ name: `Pay ${bad}`, amountNgwee: 5000 }],
      holidaysWorked: [{ ruleId: 'r3', hoursWorked: '8' }], otherDeductions: [{ label: `Deduction ${bad}`, amountNgwee: 1000 }], paymentReference: `Ref ${bad}`,
    },
    worker: { workerType: 'regular', startDate: '2026-03-01' }, advances: [{ id: 'a1', outstandingNgwee: 1000 }], rules, requirements, today: '2026-12-16',
  });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return {
    expiresAt: '2027-01-15T10:00:00Z', revokedAt: null,
    payRun: {
      month: '2026-11-01', status: 'final', result: r.value.result, rulesUsed: r.value.rulesUsed,
      employerName: `Household ${bad}`, workerName: `Worker ${bad}`, workerRole: `Role ${bad}`, paymentReference: `Ref ${bad}`,
    },
  };
}

async function page(bad: string) {
  const token = newToken();
  const share = await hostileShare(bad);
  const hash = await sha256Hex(token);
  const handler = makePayslipHandler({ nowMs: () => Date.parse('2026-12-20T10:00:00Z'), log: () => {}, find: async (h) => (h === hash ? share : null) });
  const response = await handler(new Request('https://x.example/'), { params: Promise.resolve({ token }) });
  return { response, html: await response.text() };
}

describe('escaping on the public page', () => {
  it.each(HOSTILE)('puts no raw HTML into the page for: %s', async (bad) => {
    const { response, html } = await page(bad);
    expect(response.status).toBe(200);
    const body = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    // Every free text field is there, but only as text.
    expect(body).toContain('Worker ');
    expect(body).toContain('Household ');
    expect(body).toContain('Role ');
    expect(body).toContain('Ref ');
    expect(body).toContain('Rule ');
    expect(body).toContain('Fee ');
    expect(body).toContain('Pay ');
    expect(body).toContain('Deduction ');
    const rest = strip(body.replace(/<main class="page">/, ''));
    expect(rest, 'markup left over after removing the app\'s own tags').not.toMatch(/[<>]/);
    expect(body).not.toMatch(/<(script|img|svg|iframe)|<h1>owned/i);
    // Only the one print handler is an attribute with a script in it.
    expect(body.match(/<[a-z][^>]*\son[a-z]+=/g) ?? []).toHaveLength(1);
  });

  it('a quote in a name cannot start a new attribute', async () => {
    const { html } = await page('" onmouseover="alert(1)');
    expect(html).toContain('&quot; onmouseover=&quot;alert(1)');
    expect(html).not.toContain('" onmouseover="alert(1)');
  });

  it('an ampersand is escaped once, so &amp; shows as text and does not become &', async () => {
    const { html } = await page('a & b &amp; c');
    expect(html).toContain('a &amp; b &amp;amp; c');
  });
});

describe('staticHtml escaping', () => {
  it('escapes the five characters in text and in attribute values', () => {
    expect(escapeText(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#x27;');
    expect(renderStatic(<p title={'" onmouseover="x'}>{'<script>'}</p>)).toBe('<p title="&quot; onmouseover=&quot;x">&lt;script&gt;</p>');
    expect(renderStatic(<p>{"it's <b>"}</p>)).toBe('<p>it&#x27;s &lt;b&gt;</p>');
  });
  it('escapes text inside nested components, arrays and numbers', () => {
    const Inner = ({ v }: { v: string }) => <span>{v}</span>;
    expect(renderStatic(<div>{[<Inner key="a" v="<i>" />, 5, null, false, '&']}</div>)).toBe('<div><span>&lt;i&gt;</span>5&amp;</div>');
  });
  it('never trusts a name that looks like markup, an attribute or an entity', () => {
    for (const bad of HOSTILE) {
      const out = renderStatic(<Payslip data={{ month: '2026-11-01', employerName: bad, workerName: bad, workerRole: bad, paymentReference: bad, result: emptyResult(), rulesUsed: [] }} />);
      expect(strip(out)).not.toMatch(/[<>]/);
    }
  });
  it('has no way to insert raw HTML: no innerHTML, no dangerouslySetInnerHTML', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    for (const f of ['staticHtml.ts', 'payslipHandler.tsx']) {
      expect(readFileSync(join(__dirname, f), 'utf8').replace(/\/\/.*$/gm, '')).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    }
    for (const f of ['Payslip.tsx', 'ResultLines.tsx']) {
      expect(readFileSync(join(__dirname, '..', 'components', f), 'utf8')).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
    }
  });
});

function emptyResult() {
  return {
    month: { year: 2026, month: 11 }, employerType: 'household', workerType: 'regular', basic: 0, otherPay: [], holidayPay: [], gross: 0, contributions: [], fixedFees: [],
    otherDeductions: [], advances: [], deductionCap: null,
    flags: { deductionCapExceeded: false, netPayFloorReached: false, deductionLimitNotVerified: false, employeeFeeSkippedZeroPay: false },
    employeeStatutoryTotal: 0, netPay: 0, employerShareTotal: 0, employerTotalCost: 0, rateNotVerified: [], ruleIdsUsed: [],
  } as never;
}

describe('the headers and the Content-Security-Policy', () => {
  it('every outcome sends no-store, noindex, no-referrer and a strict policy', async () => {
    const good = newToken();
    const share = await hostileShare('x');
    const hash = await sha256Hex(good);
    const handler = makePayslipHandler({ nowMs: () => Date.parse('2026-12-20T10:00:00Z'), log: () => {}, find: async (h) => (h === hash ? share : null) });
    const broken = makePayslipHandler({ nowMs: () => 0, log: () => {}, find: async () => { throw new Error('down'); } });
    const call = (h: typeof handler, token: string) => h(new Request('https://x.example/'), { params: Promise.resolve({ token }) });
    const answers = [await call(handler, good), await call(handler, newToken()), await call(handler, 'bad'), await call(broken, newToken())];
    expect(answers.map((a) => a.status)).toEqual([200, 404, 404, 503]);
    for (const a of answers) {
      expect(a.headers.get('cache-control')).toBe('no-store');
      expect(a.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(a.headers.get('referrer-policy')).toBe('no-referrer');
      const csp = a.headers.get('content-security-policy')!;
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("base-uri 'none'");
      expect(csp).toContain("form-action 'none'");
      expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*|https?:|data:/);
    }
  });

  it('the policy hashes are the hashes of the style and the print handler that are on the page', async () => {
    const { response, html } = await page('x');
    const csp = response.headers.get('content-security-policy')!;
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
    expect(csp).toContain(`style-src 'sha256-${await sha256Base64(style)}'`);
    expect(csp).toContain(`script-src 'unsafe-hashes' 'sha256-${await sha256Base64(PRINT_HANDLER)}'`);
    expect(html).toContain(`onclick="${PRINT_HANDLER}"`);
  });
});