import { ApiError, errorResponse } from '../../backend/api.mjs';
import { createAdmin, hostedProvider } from '../../backend/admin.mjs';
import { environment } from '../../backend/config.mjs';
import { sharedRateLimit } from '../../backend/rate-limit.mjs';

let handler;
export const config = { path: ['/api/manage/:path*'] };
export default function manage(request, context) {
  try {
    if (process.env.ODAK_API_MODE !== 'supabase') throw new Error('admin_closed');
    if (!handler) {
      const env = environment(process.env);
      handler = createAdmin({ ...env, db: env.admin, provider: hostedProvider(process.env, env.verifyAdmin),
        rateLimit: sharedRateLimit(env.admin, env.secret) });
    }
    return handler(request, context.ip);
  } catch { return errorResponse(new ApiError(503, 'unavailable')); }
}
