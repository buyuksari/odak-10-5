import { createHmac } from 'node:crypto';
import { createAppRecords } from '../../backend/app-records.mjs';
import { environment } from '../../backend/config.mjs';
import { sharedRateLimit } from '../../backend/rate-limit.mjs';

let handler;
export const config = { path: ['/api/orders', '/api/lockers'] };

export default function appRecordsApi(request, context) {
  try {
    if (process.env.ODAK_API_MODE !== 'supabase') throw new Error('hosted_mode_required');
    if (!handler) {
      const env = environment({ ...process.env, ODAK_ADMIN_DATABASE_URL: '' });
      // Rezervasyon kotasından ayrı bir sayaç anahtarı.
      const limit = sharedRateLimit(env.booking, createHmac('sha256', env.secret).update('odak-app-records').digest());
      handler = createAppRecords({ db: env.booking, origin: env.origin, rateLimit: (ip) => limit(ip, 'submit') });
    }
    return handler(request, context);
  } catch {
    return Response.json({ ok: false, error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
