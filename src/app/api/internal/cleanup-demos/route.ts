import { createHash, timingSafeEqual } from 'node:crypto';
import { cleanupDemosCore } from '@/server/demoCleanup';
import { realCleanupDeps } from '@/server/demoDeps';

export const dynamic = 'force-dynamic';

function tokensMatch(given: string, expected: string): boolean {
  // Hash both sides so the buffers have equal length for timingSafeEqual.
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const HEADERS = { 'Cache-Control': 'no-store' };

/**
 * Deletes expired sample households and their sign-in users. Called once a day by cron-job.org.
 * Protected by a bearer token (CLEANUP_TOKEN, an Amplify secret). Answers with counts only.
 */
export async function POST(request: Request) {
  const expected = process.env.CLEANUP_TOKEN;
  if (!expected) {
    // Fail closed: with no token configured, nobody can call this route.
    return Response.json({ error: 'Not configured' }, { status: 503, headers: HEADERS });
  }

  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  if (!given || !tokensMatch(given, expected)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401, headers: HEADERS });
  }

  try {
    const counts = await cleanupDemosCore(realCleanupDeps());
    return Response.json(counts, { headers: HEADERS });
  } catch {
    console.error('cleanup-demos: failed');
    return Response.json({ error: 'Failed' }, { status: 500, headers: HEADERS });
  }
}
