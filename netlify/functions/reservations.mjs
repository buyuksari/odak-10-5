import { createApi, ApiError, errorResponse } from '../../backend/api.mjs';
import { environment } from '../../backend/config.mjs';
import { sharedRateLimit } from '../../backend/rate-limit.mjs';
import { createOptionalGmailMail } from '../../backend/gmail-smtp.mjs';
import { reservationCookies } from '../../backend/preview.mjs';

let handler;
export default function reservationApi(request, context) {
  try {
    if (process.env.ODAK_API_MODE !== 'supabase') throw new Error('hosted_mode_required');
    if (!handler) {
      const env = environment(process.env);
      const api = createApi({ ...env, rateLimit: sharedRateLimit(env.booking, env.secret),
        mail: createOptionalGmailMail(process.env), publicOrigin: env.origin,
        businessEmail: process.env.ODAK_SMTP_USER || 'odak3550@gmail.com' });
      handler = reservationCookies(api, env.origin, { secure: true });
    }
    return handler(request, context.ip);
  } catch {
    return errorResponse(new ApiError(503, 'unavailable'));
  }
}

export const config = { path: [
  '/api/areas', '/api/availability', '/api/holds', '/api/entry-pass', '/api/reservations/:reference',
  '/api/reservations/:reference/submit', '/api/reservations/:reference/entry-cards', '/api/admin/reservations/:reference/:action',
] };
