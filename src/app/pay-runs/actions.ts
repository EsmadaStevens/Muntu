'use server';

import { finalisePayRunCore } from '@/server/finalise';
import { realFinaliseDeps } from '@/server/finaliseDeps';
import type { FinaliseOutcome } from '@/lib/payRun';

/** Finalises a pay run. The browser sends only inputs, its token and a digest; the server works out and stores the figures. */
export async function finalisePayRun(request: unknown): Promise<FinaliseOutcome> {
  return finalisePayRunCore(request, realFinaliseDeps());
}