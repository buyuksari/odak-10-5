import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'odak_crm';
const MAX_AGE = 28800;
const ACCOUNTS = {
  'yonetici@odak105.com': 'admin',
  'resepsiyon@odak105.com': 'ops',
  'destek@odak105.com': 'support',
  'pazarlama@odak105.com': 'marketing',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRANSITION = /^\/api\/crm\/reservations\/([^/]+)\/(confirm|cancel)$/;

const reply = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});
const digest = (value) => createHash('sha256').update(String(value)).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));

export function maskContact(value) {
  const text = String(value ?? '');
  if (!text) return '';
  const at = text.indexOf('@');
  if (at > 0) return text.slice(0, 2) + '***' + text.slice(at);
  const digits = text.replace(/\D/g, '');
  return digits.length > 2 ? '*'.repeat(digits.length - 2) + digits.slice(-2) : '*'.repeat(digits.length);
}

export function createCrmBridge({ db, origin, secret, staffPassword, local = false }) {
  const password = staffPassword || process.env.ODAK_CRM_PASSWORD || 'Odak105!';
  const sign = (payload) => createHmac('sha256', secret).update('odak-crm-v1:' + payload).digest('base64url');
  const cookieFlags = (age) => `; Path=/api/crm; HttpOnly; SameSite=Strict; Max-Age=${age}` + (local ? '' : '; Secure');

  function session(request) {
    const raw = /(?:^|;\s*)odak_crm=([\w.-]+)(?:;|$)/.exec(request.headers.get('cookie') || '')?.[1];
    const [payload, mac] = (raw || '').split('.');
    if (!payload || !mac || !same(sign(payload), mac)) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      return data.exp > Date.now() / 1000 && Object.values(ACCOUNTS).includes(data.role) ? data : null;
    } catch { return null; }
  }

  return async function handle(request) {
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    try {
      if (path === '/api/crm/login' && request.method === 'POST') {
        if (!local && request.headers.get('origin') !== origin) return reply({ ok: false, error: 'forbidden' }, 403);
        const body = await request.json().catch(() => null);
        const email = String(body?.email ?? '').trim().toLowerCase();
        const role = Object.hasOwn(ACCOUNTS, email) ? ACCOUNTS[email] : null;
        const passOk = same(String(body?.password ?? ''), password);
        if (!role || !passOk) return reply({ ok: false, error: 'invalid_credentials' }, 401);
        const payload = Buffer.from(JSON.stringify({ role, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString('base64url');
        return reply({ ok: true, role }, 200, { 'Set-Cookie': `${COOKIE}=${payload}.${sign(payload)}${cookieFlags(MAX_AGE)}` });
      }
      if (path === '/api/crm/logout' && request.method === 'POST') {
        return reply({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=${cookieFlags(0)}` });
      }
      if (path === '/api/crm/reservations' && request.method === 'GET') {
        const current = session(request);
        if (!current) return reply({ ok: false, error: 'unauthorized' }, 401);
        const { rows } = await db.query('select odak.crm_list_reservations($1, $2) as rows', [30, 60]);
        let list = rows[0]?.rows ?? [];
        if (typeof list === 'string') list = JSON.parse(list);
        if (current.role !== 'admin') list = list.map((r) => ({ ...r, contact_value: maskContact(r.contact_value) }));
        return reply({ ok: true, syncedAt: new Date().toISOString(), reservations: list });
      }
      const transition = request.method === 'POST' ? TRANSITION.exec(path) : null;
      if (transition) {
        if (!local && request.headers.get('origin') !== origin) return reply({ ok: false, error: 'forbidden' }, 403);
        const current = session(request);
        if (!current) return reply({ ok: false, error: 'unauthorized' }, 401);
        if (current.role !== 'admin' && current.role !== 'ops') return reply({ ok: false, error: 'forbidden' }, 403);
        const [, reference, action] = transition;
        if (!UUID.test(reference)) return reply({ ok: false, error: 'invalid_reference' }, 400);
        const { rows } = await db.query('select odak.crm_transition_reservation($1, $2) as status', [reference, action]);
        const status = rows[0]?.status ?? null;
        if (status === null) return reply({ ok: false, error: 'not_found' }, 404);
        return reply({ ok: true, status });
      }
      return reply({ ok: false, error: 'not_found' }, 404);
    } catch (error) {
      if (error?.code === '22023') return reply({ ok: false, error: 'invalid_transition' }, 409);
      return reply({ ok: false, error: 'unavailable' }, 503);
    }
  };
}
