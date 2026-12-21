import { renderContactBusinessEmail, renderContactVisitorEmail } from './email-templates.mjs';

const reply = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});
const control = /[\u0000-\u001f\u007f]/;
const emailPattern = /^[^\s@<>"']+@[^\s@<>"'.]+(?:\.[^\s@<>"'.]+)+$/;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;

export function createContactHandler({ origin, mail, businessEmail, publicOrigin, local = false }) {
  const hits = new Map();

  function limited(ip) {
    const now = Date.now();
    if (hits.size > 2048) for (const [key, list] of hits) if (!list.some((t) => now - t < WINDOW_MS)) hits.delete(key);
    const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= MAX_PER_WINDOW) { hits.set(ip, recent); return true; }
    recent.push(now);
    hits.set(ip, recent);
    return false;
  }

  function validate(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const { name, email, subject, message, botField } = data;
    if ([name, email, subject, message].some((v) => typeof v !== 'string')) return null;
    if (botField != null && typeof botField !== 'string') return null;
    const n = name.trim(), e = email.trim(), s = subject.trim(), m = message.trim();
    if (n.length < 3 || n.length > 100 || control.test(n) || n.split(/\s+/).filter(Boolean).length < 2) return null;
    if (e.length > 150 || !emailPattern.test(e)) return null;
    if (s.length < 2 || s.length > 120 || control.test(s)) return null;
    if (m.length < 2 || m.length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(m)) return null;
    return { name: n, email: e, subject: s, message: m };
  }

  return async function handle(request, { ip } = {}) {
    if (request.method !== 'POST') return reply({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST' });
    if (!local && request.headers.get('origin') !== origin) return reply({ ok: false, error: 'forbidden' }, 403);
    try {
      if (Number(request.headers.get('content-length')) > 8192) return reply({ ok: false, error: 'too_large' }, 413);
      const raw = await request.text();
      if (raw.length > 8192) return reply({ ok: false, error: 'too_large' }, 413);
      let data = null;
      try { data = JSON.parse(raw); } catch { /* geçersiz JSON */ }
      if (data && typeof data.botField === 'string' && data.botField.trim()) return reply({ ok: false, error: 'invalid' }, 400);
      const input = validate(data);
      if (!input) return reply({ ok: false, error: 'invalid' }, 400);
      const key = ip || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        request.headers.get('x-real-ip') || 'unknown';
      if (limited(key)) return reply({ ok: false, error: 'rate_limited' }, 429, { 'Retry-After': '600' });
      if (!mail) return reply({ ok: false, error: 'mail_unavailable' }, 503);
      const stamp = Date.now() + '-' + Math.random().toString(36).slice(2);
      const sent = await mail.send({
        to: businessEmail, replyTo: input.email, idempotencyKey: 'odak-contact-biz-' + stamp,
        ...renderContactBusinessEmail({ ...input, receivedAt: new Date().toISOString(), publicOrigin }),
      });
      if (sent !== true) return reply({ ok: false, error: 'mail_unavailable' }, 503);
      try {
        await mail.send({
          to: input.email, idempotencyKey: 'odak-contact-vis-' + stamp,
          ...renderContactVisitorEmail({ ...input, publicOrigin }),
        });
      } catch (error) {
        console.error('contact_ack_error', { code: String(error?.code || 'unknown').slice(0, 40) });
      }
      return reply({ ok: true });
    } catch (error) {
      console.error('contact_mail_error', { code: String(error?.code || 'unknown').slice(0, 40) });
      return reply({ ok: false, error: 'mail_unavailable' }, 503);
    }
  };
}
