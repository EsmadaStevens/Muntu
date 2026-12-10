import { createClient } from '@aws-amplifygen3/backend-client-js';

let client: ReturnType<typeof createClient<any>> | undefined;

/**
 * Browser client. Call it only from browser code (effects and event handlers),
 * never while a page renders on the server. It uses the publishable key only.
 */
export function backend() {
  if (!client) {
    const url = process.env.AMPLIFY_BACKEND_URL;
    const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    if (!url || !key) {
      throw new Error('The backend URL or publishable key is not set.');
    }
    client = createClient(url, key);
  }
  return client;
}
