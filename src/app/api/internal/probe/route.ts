// TEMPORARY: removed in task 6 of pay-runs, right after preview answers the two questions in src/server/probe.ts.
import { adminClient, userClient } from '@/server/clients';
import { handleProbe, type ProbeDeps } from '@/server/probe';

export const dynamic = 'force-dynamic';

const deps: ProbeDeps = {
  async readAsUser(token) {
    const { error, status } = await userClient(token).from('employers').select('id').limit(1);
    return error ? { failed: true, status, code: error.code } : { failed: false };
  },
  async countAsAdmin() {
    const { error, status } = await adminClient().from('employers').select('id', { count: 'exact', head: true });
    return error ? { failed: true, status, code: error.code } : { failed: false };
  },
};

export async function GET(request: Request) {
  return handleProbe(request, deps);
}
