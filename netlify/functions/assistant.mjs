import { createHash, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { createApi } from '../../backend/api.mjs';
import { assistantHandler } from '../../backend/assistant.mjs';
import { environment } from '../../backend/config.mjs';
import { providerFor } from '../../backend/assistant-provider.mjs';
import { sharedRateLimit } from '../../backend/rate-limit.mjs';

let handler, app, limit;
export const config = { path: ['/api/assistant/status', '/api/assistant/turn', '/api/assistant/clear', '/api/assistant/access'] };

export default async function assistant(request, context) {
  const off = () => Response.json({ mode: 'off' }, { status: request.method === 'GET' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' } });
  try {
    const env = process.env;
    const code = env.ODAK_AI_TEACHER_CODE;
    const publicOpen = env.ODAK_API_MODE === 'supabase' && env.ODAK_AI_MODE === 'gemini' &&
      env.ODAK_AI_PILOT === 'true' && env.ODAK_AI_PUBLIC_APPROVED === 'true';
    if (!publicOpen && (env.ODAK_API_MODE !== 'supabase' || env.ODAK_AI_TEACHER_APPROVED !== 'true' ||
        env.ODAK_AI_MODE !== 'gemini' || !/^[A-Za-z0-9_-]{32,}$/.test(code || ''))) return off();
    if (!handler) {
      const provider = providerFor(env, { hosted: true });
      if (!provider) return off();
      app = environment({ ...env, ODAK_ADMIN_DATABASE_URL: '' });
      limit = sharedRateLimit(app.booking, createHash('sha256').update(app.secret).update('teacher-demo').digest());
      const visitor = createApi(app);
      handler = assistantHandler({ ...app, visitor }, env, { hosted: true, provider });
    }
    if (publicOpen) return new URL(request.url).pathname.endsWith('/access') ? off() : await handler(request, context.ip);
    if (new URL(request.url).pathname.endsWith('/access')) {
      const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8',
        'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };
      if (request.method === 'GET') return new Response('<!doctype html><html lang="tr"><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Odak 10,5 öğretmen demosu</title>' +
        '<h1>Odak 10,5 öğretmen demosu</h1><p>Bu kapalı demo 18 yaş ve üzeri yetkili öğretmenler içindir. ' +
        'Yalnızca sentetik bilgiler kullan. Konuşma Google Gemini’ye iletilir.</p>' +
        '<form method="post"><label>Demo kodu <input type="password" name="code" required maxlength="128"></label> ' +
        '<button>Demoyu aç</button></form>', { headers });
      if (request.method !== 'POST' || request.headers.get('origin') !== app.origin ||
          !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
          !/^[1-9]\d{0,2}$/.test(request.headers.get('content-length') || '')) return off();
      await limit(context.ip, 'admin-auth');
      const submitted = new URLSearchParams(await request.text()).get('code') || '';
      const hash = (value) => createHash('sha256').update(value).digest();
      if (!timingSafeEqual(hash(submitted), hash(code))) return new Response('Demo kodu geçersiz.', { status: 403, headers });
      const token = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setAudience('odak-teacher')
        .setExpirationTime('2h').sign(app.secret);
      return new Response(null, { status: 303, headers: { ...headers, Location: '/rezervasyon.html?odak-pilot=1',
        'Set-Cookie': 'odak_teacher=' + token + '; Path=/api/assistant; Secure; HttpOnly; SameSite=Strict; Max-Age=7200' } });
    }
    const cookie = /(?:^|;\s*)odak_teacher=([\w.-]+)(?:;|$)/.exec(request.headers.get('cookie') || '')?.[1];
    if (!cookie) return off();
    await jwtVerify(cookie, app.secret, { algorithms: ['HS256'], audience: 'odak-teacher' });
    return await handler(request, context.ip);
  } catch { return off(); }
}
