import reservations from '../netlify/functions/reservations.mjs';
import assistant from '../netlify/functions/assistant.mjs';
import crmBridge from '../netlify/functions/crm-bridge.mjs';
import manage from '../netlify/functions/manage.mjs';
import appRecords from '../netlify/functions/app-records.mjs';
import { createAppAi } from '../backend/app-ai.mjs';
import { createContactHandler } from '../backend/contact-mail.mjs';
import { createOptionalGmailMail } from '../backend/gmail-smtp.mjs';

const appAi = createAppAi();
const APP_AI_PATHS = new Set(['/api/health', '/api/ai-chat', '/api/ai-plan', '/api/ai-transcribe']);

let contactHandler;
function contact(request, ip) {
  contactHandler ??= createContactHandler({
    origin: process.env.ODAK_ALLOWED_ORIGIN,
    mail: createOptionalGmailMail(process.env),
    businessEmail: process.env.ODAK_SMTP_USER || 'odak3550@gmail.com',
    publicOrigin: process.env.ODAK_ALLOWED_ORIGIN || 'https://odak-10-5.vercel.app',
  });
  return contactHandler(request, { ip });
}

function clientIp(request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')
    || '127.0.0.1';
}

const under = (path, base) => path === base || path.startsWith(`${base}/`);

function route(request) {
  const path = new URL(request.url).pathname;
  const ip = clientIp(request);
  if (path === '/api/contact') return contact(request, ip);
  if (APP_AI_PATHS.has(path)) return appAi(request, { ip });
  if (path === '/api/orders' || path === '/api/lockers') return appRecords(request, { ip });
  if (under(path, '/api/crm')) return crmBridge(request);
  if (under(path, '/api/assistant')) return assistant(request, { ip });
  if (under(path, '/api/manage')) return manage(request, { ip });
  if (['/api/areas', '/api/availability', '/api/holds', '/api/entry-pass'].some((base) => under(path, base))
    || path.startsWith('/api/reservations/') || path.startsWith('/api/admin/')) {
    return reservations(request, { ip });
  }
  return Response.json({ error: { code: 'not_found', message: 'Bulunamadı.' } },
    { status: 404, headers: { 'Cache-Control': 'no-store' } });
}

export const GET = route;
export const POST = route;
export const DELETE = route;
export const PATCH = route;
export const OPTIONS = route;
