// POST /api/demo: make a sample household and answer once with the sign-in details for the visitor's own browser.
// POST only (Next answers 405 for anything else). The Origin must be this site. Never cached, never logged.
import { createDemoCore } from '@/server/demo';
import { realDemoDeps } from '@/server/demoDeps';

export const dynamic = 'force-dynamic';

export const DEMO_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'no-store',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export async function POST(request: Request): Promise<Response> {
  const h = request.headers;
  const result = await createDemoCore(
    {
      method: request.method,
      origin: h.get('origin'),
      hosts: [h.get('x-forwarded-host'), h.get('host')],
      clientAddress: h.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
    },
    realDemoDeps(),
  );
  return Response.json(result.body, { status: result.status, headers: DEMO_HEADERS });
}
