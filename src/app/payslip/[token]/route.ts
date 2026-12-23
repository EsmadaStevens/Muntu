import { makePayslipHandler } from '@/server/payslipHandler';
import { realPayslipDeps } from '@/server/payslipSource';

// A route handler, not a page: it sets the status code and headers itself. Never cached.
export const dynamic = 'force-dynamic';

export const GET = makePayslipHandler(realPayslipDeps);