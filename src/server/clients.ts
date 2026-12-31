// The ONLY place that builds the two special backend clients. Server code only: never import this from a
// component or from `src/lib` (a test checks that).
//
//   userClient(token): acts as a signed-in user, from that user's own short-lived token. Row level
//                      security applies, so it sees only what that user may see.
//   adminClient():     acts as the server-only role (`service_role`), signed with the environment's AWS
//                      credentials. It BYPASSES row level security, so every use must name exactly the row
//                      it needs, after the caller has been proved with `userClient`.
//   authAdmin():       the auth service's admin API, as the server-only role. Used only to make and remove the sign-in
//                      users of sample households.
import { createServerAdmin } from '@aws-amplifygen3/auth-js/server';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';

function backendUrl(): string {
  const url = process.env.AMPLIFY_BACKEND_URL;
  if (!url) throw new Error('The backend address is not set.');
  return url;
}

export function userClient(accessToken: string) {
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!key) throw new Error('The backend key is not set.');
  return createClient(backendUrl(), key, { webTokenProvider: () => accessToken });
}

export function adminClient() {
  return createClient(backendUrl(), { awsCredentialsProvider: fromNodeProviderChain() });
}

export function authAdmin() {
  return createServerAdmin({ baseUrl: `${backendUrl().replace(/\/$/, '')}/auth`, awsCredentialsProvider: fromNodeProviderChain() });
}
