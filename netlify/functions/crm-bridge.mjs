import { createCrmBridge } from '../../backend/crm-bridge.mjs';
import { createOptionalGmailMail } from '../../backend/gmail-smtp.mjs';
import { environment } from '../../backend/config.mjs';

let handler;
export const config = { path: ['/api/crm/:path*'] };

export default function crm(request) {
  try {
    if (process.env.ODAK_API_MODE !== 'supabase') throw new Error('crm_closed');
    if (!handler) {
      const env = environment(process.env);
      if (!env.admin) throw new Error('crm_closed');
      handler = createCrmBridge({ db: env.admin, origin: env.origin, secret: env.secret,
        staffPassword: process.env.ODAK_CRM_PASSWORD, local: false,
        mail: createOptionalGmailMail(process.env), publicOrigin: env.origin });
    }
    return handler(request);
  } catch {
    return Response.json({ ok: false, error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
