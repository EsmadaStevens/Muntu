import { Payslip } from '@/components/Payslip';
import { copy } from '@/lib/copy';
import { PAYSLIP_CSS, PRINT_HANDLER, PUBLIC_PAGE_CSS, TOKENS_CSS } from '@/lib/payslipCss';
import { renderStatic } from './staticHtml';
import { lookupPayslip, type LookupDeps } from './payslipLookup';

// The public payslip route's logic. `GET /payslip/<token>` is a route handler (not a page) so that it controls the status
// code and every header exactly. The page loads nothing from anywhere: one inline style, and one inline print button.

/** Sent with every answer, whatever it is. One helper, so no branch can forget them. */
const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
} as const;

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function page(body: string): string {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">' +
    `<title>${escape(copy.payslip.title)}</title>` +
    `<style>${TOKENS_CSS}\n${PUBLIC_PAGE_CSS}\n${PAYSLIP_CSS}</style></head>` +
    `<body><main class="page">${body}</main></body></html>`
  );
}

const message = (text: string) => page(`<h1>${escape(copy.payslip.title)}</h1><p>${escape(text)}</p>`);
const respond = (status: number, html: string) => new Response(html, { status, headers: HEADERS });

export type PayslipHandler = (request: Request, context: { params: Promise<{ token: string }> }) => Promise<Response>;

export function makePayslipHandler(deps: LookupDeps & { log?: (kind: string) => void }): PayslipHandler {
  const log = deps.log ?? ((kind: string) => console.error(`payslip: ${kind}`));
  return async (_request, context) => {
    let token: unknown;
    try {
      token = (await context.params).token;
    } catch {
      token = undefined;
    }
    const result = await lookupPayslip(token, deps);
    if (result.kind === 'found') {
      const printButton = `<p class="no-print"><button type="button" onclick="${PRINT_HANDLER}">${escape(copy.payslip.print)}</button></p>`;
      return respond(200, page(renderStatic(<Payslip data={result.data} />) + printButton));
    }
    if (result.kind === 'unreachable') {
      log('error');
      return respond(503, message(copy.publicPayslip.unreachable));
    }
    // A wrong, malformed, expired, revoked or draft link all get the same page and the same status.
    log(result.reason);
    return respond(404, message(copy.publicPayslip.notAvailable));
  };
}