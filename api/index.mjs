import reservations from '../netlify/functions/reservations.mjs';
import assistant from '../netlify/functions/assistant.mjs';
import crmBridge from '../netlify/functions/crm-bridge.mjs';
import manage from '../netlify/functions/manage.mjs';

function clientIp(request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')
    || '127.0.0.1';
}

const under = (path, base) => path === base || path.startsWith(`${base}/`);

function route(request) {
  const path = new URL(request.url).pathname;
  const ip = clientIp(request);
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
