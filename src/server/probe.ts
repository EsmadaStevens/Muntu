// TEMPORARY. Settles two questions on preview before any server code is built on them (pay-runs DD12):
//   S2: does the server accept a user's token from `backend.auth.token()` and act as that user?
//   S1: can deployed server code act as the server-only role?
// It is deleted right after (task 6). It answers only "ok" or a short code. It never returns a row, a count,
// a message from the backend, or the token it was given.

export interface ProbeStep {
  ok: boolean;
  /** A short code such as `http_403` or `no_client`. Never free text. */
  reason?: string;
}

export interface ProbeAnswer {
  user: ProbeStep;
  admin: ProbeStep;
}

export interface ProbeDeps {
  /** Reads `employers` as the user the token belongs to. Returns the error's status and code, if any. */
  readAsUser(token: string): Promise<{ failed: false } | { failed: true; status?: number; code?: string }>;
  /** Counts `employers` as the server-only role, without returning the count. */
  countAsAdmin(): Promise<{ failed: false } | { failed: true; status?: number; code?: string }>;
}

const SAFE = /^[A-Za-z0-9_]{1,24}$/;

/** A short, safe reason from a status and a code. Anything that is not plain letters and digits is dropped. */
export function reasonOf(e: { status?: number; code?: string }): string {
  const code = e.code && SAFE.test(e.code) ? e.code : undefined;
  if (code) return `code_${code}`;
  return typeof e.status === 'number' ? `http_${e.status}` : 'failed';
}

async function step(run: () => Promise<{ failed: false } | { failed: true; status?: number; code?: string }>): Promise<ProbeStep> {
  try {
    const r = await run();
    return r.failed ? { ok: false, reason: reasonOf(r) } : { ok: true };
  } catch (e) {
    return { ok: false, reason: e instanceof Error && /not set/.test(e.message) ? 'not_configured' : 'threw' };
  }
}

/** The token must look like a JWT: three dot-separated base64url parts. */
export const looksLikeJwt = (value: string): boolean => /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value) && value.length < 4096;

export function bearerOf(request: Request): string | null {
  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return looksLikeJwt(token) ? token : null;
}

const NO_STORE = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } as const;

/** 404 with no body for anything that is not a request with a plausible user token. The server-only step runs only after the user step worked. */
export async function handleProbe(request: Request, deps: ProbeDeps): Promise<Response> {
  const token = bearerOf(request);
  if (token === null) return new Response(null, { status: 404, headers: NO_STORE });

  const user = await step(() => deps.readAsUser(token));
  const admin: ProbeStep = user.ok ? await step(() => deps.countAsAdmin()) : { ok: false, reason: 'skipped' };
  const answer: ProbeAnswer = { user, admin };
  return Response.json(answer, { status: 200, headers: NO_STORE });
}
