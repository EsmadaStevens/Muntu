import { createHash, timingSafeEqual } from 'node:crypto';

export const dynamic = 'force-dynamic';

function tokensMatch(given: string, expected: string): boolean {
  // Hash both sides so the buffers have equal length for timingSafeEqual.
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Deletes expired demo accounts. Called daily by the keep-alive workflow.
 * Protected by a bearer token (CLEANUP_TOKEN, an Amplify secret).
 * Stub: there are no demo tables yet, so it deletes nothing.
 */
export async function POST(request: Request) {
  const expected = process.env.CLEANUP_TOKEN;
  if (!expected) {
    // Fail closed: with no token configured, nobody can call this route.
    return Response.json({ error: 'Not configured' }, { status: 503 });
  }

  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  if (!given || !tokensMatch(given, expected)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // TODO(first migration): with a service_role client, find employers where
  // is_demo and expires_at < now(), delete them, then delete their sign-in
  // users. Foreign keys use ON DELETE CASCADE, so child rows go with them.
  return Response.json({ deleted: 0 });
}
