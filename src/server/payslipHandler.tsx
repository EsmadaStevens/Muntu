import { Payslip } from '@/components/Payslip';
import { sha256Base64 } from '@/lib/canonical';
import { copy } from '@/lib/copy';
import { PAYSLIP_CSS, PRINT_HANDLER, PUBLIC_PAGE_CSS, TOKENS_CSS } from '@/lib/payslipCss';
import { escapeText, renderStatic } from './staticHtml';
import { lookupPayslip, type LookupDeps } from './payslipLookup';

// The public payslip route's logic. `GET /payslip/<token>` is a route handler (not a page) so that it controls the status
// code and every header exactly. The page loads nothing from anywhere: one inline style, and one inline print button.

const escape = escapeText;
const STYLE = `${TOKENS_CSS}\n${PUBLIC_PAGE_CSS}\n${PAYSLIP_CSS}`;

let headers: Promise<Record<string, string>> | null = null;

/**
 * Sent with every answer, whatever it is. One helper, so no branch can forget them. The policy allows nothing but this
 * page's own style (by hash) and its one print handler (by hash): no other script, style, image, font, frame or request.
 */
function responseHeaders(): Promise<Record<string, string>> {
  headers ??= (async () => {
    const style = await sha256Base64(STYLE);
    const print = await sha256Base64(PRINT_HANDLER);
    return {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; style-src 'sha256-${style}'; script-src 'unsafe-hashes' 'sha256-${print}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    };
  })();
  return headers;
}

function page(body: string): string {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">' +
    `<title>${escape(copy.payslip.title)}</title>` +
    `<style>${STYLE}</style></head>` +
    `<body><main class="page">${body}</main></body></html>`
  );
}

const message = (text: string) => page(`<h1>${escape(copy.payslip.title)}</h1><p>${escape(text)}</p>`);
const respond = async (status: number, html: string) => new Response(html, { status, headers: await responseHeaders() });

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
      let html: string;
      try {
        html = page(renderStatic(<Payslip data={result.data} />) + printButton);
      } catch {
        // A stored row that cannot be shown is a plain failure, never a 500 or a half page.
        log('error');
        return await respond(503, message(copy.publicPayslip.unreachable));
      }
      return await respond(200, html);
    }
    if (result.kind === 'unreachable') {
      log('error');
      return await respond(503, message(copy.publicPayslip.unreachable));
    }
    // A wrong, malformed, expired, revoked or draft link all get the same page and the same status.
    log(result.reason);
    return await respond(404, message(copy.publicPayslip.notAvailable));
  };
}