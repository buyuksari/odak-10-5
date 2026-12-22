import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createEntryPass } from './entry-pass.mjs';
import { renderReservationEmail } from './email-templates.mjs';

const COOKIE = 'odak_crm';
const MAX_AGE = 28800;
const ACCOUNTS = {
  'yonetici@odak105.com': 'admin',
  'resepsiyon@odak105.com': 'ops',
  'destek@odak105.com': 'support',
  'pazarlama@odak105.com': 'marketing',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FINANCE_KEYS = ['finans', 'netSatis', 'duzenliGelir', 'ortalamaSiparis'];
const SYSTEM_PROMPT = "Sen Bandırma'daki 7/24 açık Odak 10,5 Kütüphane & Kafe işletmesinin CRM Operasyon Asistanısın. Yalnızca verilen anonimleştirilmiş CRM özet verilerine ve oturumdaki rolün yetkilerine göre kısa, somut, aksiyon odaklı Türkçe yanıt ver. Veride olmayan sayı uydurma; kişisel müşteri bilgisi isteme. Markdown yıldız/başlık yığını kullanmadan sade paragraf veya kısa maddelerle (en fazla 5 madde) yanıtla.";
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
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

export function createCrmBridge({ db, origin, secret, staffPassword, local = false, mail, publicOrigin }) {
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

  // Maskeli roller de aynı kişiyi eşleştirebilsin diye: geri okunamayan, sunucu sırrıyla üretilen anahtar.
  const contactKey = (channel, value) => {
    const text = String(value ?? '').trim().toLowerCase();
    const normalized = channel === 'email' ? text : text.replace(/\D/g, '').slice(-10);
    return normalized ? createHmac('sha256', secret).update(`odak-crm-contact:${channel}:${normalized}`).digest('base64url').slice(0, 22) : '';
  };

  // Onay/iptal sonrası ziyaretçiye e-posta. Hata CRM yanıtını asla etkilemez.
  async function notifyTransition(reference, status) {
    try {
      if (!mail || !['confirmed', 'cancelled'].includes(status)) return;
      const { rows } = await db.query('select odak.crm_list_reservations($1, $2) as rows', [30, 60]);
      let list = rows[0]?.rows ?? [];
      if (typeof list === 'string') list = JSON.parse(list);
      const recs = list.filter((r) => String(r.reference ?? r.id).toLowerCase() === reference.toLowerCase());
      const targets = new Map();
      for (const r of recs) {
        const to = String(r.contact_value ?? '').trim();
        if (r.channel === 'email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) targets.set(to.toLowerCase(), { to, rec: r });
      }
      const base = publicOrigin || origin;
      const key = typeof secret === 'string' && /^[a-f0-9]{64}$/i.test(secret) ? Buffer.from(secret, 'hex') : secret;
      await Promise.race([
        Promise.allSettled([...targets.values()].map(({ to, rec }) => {
          const entryLink = status === 'confirmed' && Date.parse(rec.ends_at) > Date.now()
            ? base + '/rezervasyon.html#giris-karti=' + createEntryPass(reference, rec.ends_at, key) : '';
          const message = renderReservationEmail({ kind: status, audience: 'visitor', reference, area: rec.area, place: rec.place,
            startsAt: rec.starts_at, endsAt: rec.ends_at, partySize: rec.party_size, entryLink, publicOrigin: base, demo: false });
          return mail.send({ to, ...message, idempotencyKey: 'odak-crm-' + status + '-' + reference + '-' + to.toLowerCase() });
        })),
        new Promise((resolve) => setTimeout(resolve, 7000).unref?.()),
      ]);
    } catch { console.error('crm_mail_error'); }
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
        list = list.map((r) => ({ ...r, contact_key: contactKey(r.channel, r.contact_value),
          ...(current.role !== 'admin' && { contact_value: maskContact(r.contact_value) }) }));
        return reply({ ok: true, syncedAt: new Date().toISOString(), reservations: list });
      }
      if (path === '/api/crm/orders' && request.method === 'GET') {
        const current = session(request);
        if (!current) return reply({ ok: false, error: 'unauthorized' }, 401);
        const { rows } = await db.query('select odak.crm_list_app_records() as rows');
        let list = rows[0]?.rows ?? [];
        if (typeof list === 'string') list = JSON.parse(list);
        const records = list.map((r) => ({ ...r, customer: { ...r.customer,
          contactKeys: ['email', 'phone'].map((channel) => contactKey(channel, r.customer?.[channel])).filter(Boolean),
          ...(current.role !== 'admin' && { phone: maskContact(r.customer?.phone), email: maskContact(r.customer?.email) }),
        } }));
        return reply({ ok: true, syncedAt: new Date().toISOString(), records });
      }
      if (path === '/api/crm/assistant' && request.method === 'POST') {
        if (!local && request.headers.get('origin') !== origin) return reply({ ok: false, error: 'forbidden' }, 403);
        const current = session(request);
        if (!current) return reply({ ok: false, error: 'unauthorized' }, 401);
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) return reply({ ok: false, error: 'ai_unavailable' }, 503);
        const body = await request.json().catch(() => null);
        const question = typeof body?.question === 'string' ? body.question.trim() : '';
        const context = body?.context;
        if (question.length < 2 || question.length > 500 || !isPlain(context) || JSON.stringify(context).length > 4500) {
          return reply({ ok: false, error: 'invalid_body' }, 400);
        }
        const safeContext = { ...context };
        if (current.role !== 'admin') for (const key of FINANCE_KEYS) delete safeContext[key];
        const history = (Array.isArray(body.history) ? body.history : [])
          .filter((t) => t && (t.role === 'user' || t.role === 'model') && typeof t.text === 'string' && t.text.trim())
          .slice(-4).map((t) => ({ role: t.role, parts: [{ text: t.text.slice(0, 400) }] }));
        const model = process.env.ODAK_GEMINI_MODEL || 'gemini-3.5-flash-lite';
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [...history, { role: 'user', parts: [{ text: `CRM özeti (rol: ${current.role}):\n${JSON.stringify(safeContext)}\n\nSoru: ${question}` }] }],
            generationConfig: { maxOutputTokens: 512, temperature: 0.4 },
          }),
          signal: AbortSignal.timeout(18000),
        }).catch(() => null);
        if (!res || !res.ok) {
          console.error('crm_gemini_error', { model, status: res?.status ?? 0 });
          return reply({ ok: false, error: 'ai_unavailable' }, 503);
        }
        const json = await res.json().catch(() => null);
        const text = (json?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
        if (!text) return reply({ ok: false, error: 'ai_unavailable' }, 503);
        return reply({ ok: true, reply: text, model });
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
        await notifyTransition(reference, status);
        return reply({ ok: true, status });
      }
      return reply({ ok: false, error: 'not_found' }, 404);
    } catch (error) {
      if (error?.code === '22023') return reply({ ok: false, error: 'invalid_transition' }, 409);
      return reply({ ok: false, error: 'unavailable' }, 503);
    }
  };
}
