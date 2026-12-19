import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { EncryptJWT, jwtDecrypt } from 'jose';
import QRCode from 'qrcode';
import { ApiError, body, errorResponse } from './api.mjs';
import { uuid } from './config.mjs';

const paths = {
  'GET /overview': 'overview', 'GET /reservations': 'reservations',
  'GET /inventory': 'inventory', 'GET /settings': 'settings', 'GET /history': 'history',
  'POST /places': 'add_place', 'PATCH /places': 'edit_place',
  'PATCH /areas': 'toggle_area', 'PUT /settings': 'save_settings',
};
const states = ['held', 'pending', 'confirmed', 'cancelled', 'expired'];
const digest = (value) => createHash('sha256').update(value).digest('hex');
const cookies = (req, name) => req.headers.get('cookie')?.split(/;\s*/).find((entry) =>
  entry.startsWith(name + '='))?.slice(name.length + 1) || '';
function json(value, status = 200, extra) {
  const headers = new Headers(extra);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return Response.json(value, { status, headers });
}
const invalid = () => { throw new ApiError(400, 'bad_request'); };
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;

function filters(search) {
  const data = Object.fromEntries(search);
  for (const [key, value] of Object.entries(data)) {
    const day = key === 'date' && /^20\d\d-\d\d-\d\d$/.test(value) ? new Date(value + 'T00:00Z') : null;
    if (!(day && Number.isFinite(+day) && day.toISOString().slice(0, 10) === value ||
      key === 'days' && ['1', '7'].includes(value) ||
      key === 'area' && /^[a-z][a-z0-9_-]{0,31}$/.test(value) ||
      key === 'place' && /^[A-Za-z0-9_-]{1,32}$/.test(value) ||
      key === 'status' && states.includes(value) ||
      key === 'reference' && uuid.test(value))) invalid();
  }
  return data;
}

async function mutation(req, op) {
  if (op === 'save_settings') {
    const data = await body(req, ['checkout_minutes', 'approval_minutes']);
    if (!integer(data.checkout_minutes, 1, 60) || !integer(data.approval_minutes, 1, 10080)) invalid();
    return data;
  }
  if (op === 'toggle_area') {
    const data = await body(req, ['area_id', 'active']);
    if (!integer(data.area_id, 1, 2147483647) || typeof data.active !== 'boolean') invalid();
    return data;
  }
  const id = op === 'add_place' ? 'area_id' : 'id';
  const data = await body(req, [id, 'code', 'capacity', 'active']);
  if (!integer(data[id], 1, 2147483647) || typeof data.code !== 'string' ||
      !/^[A-Za-z0-9_-]{1,32}$/.test(data.code) || !integer(data.capacity, 1, 30) ||
      typeof data.active !== 'boolean') invalid();
  return data;
}

export function createAdmin({ db, origin, secret, provider, local = false, ttl = 1800, rateLimit }) {
  const cookie = (name, value, age) => name + '=' + value + '; Path=/api/manage; HttpOnly; SameSite=Strict; Max-Age=' +
    age + (local ? '' : '; Secure');
  const signEntry = (actor, kind, token, expiry) => createHmac('sha256', secret)
    .update(['entry', actor, kind, token, expiry].join(':')).digest('hex');
  const throttles = new Map();
  async function session(op, token, actor = null, expiry = null) {
    const result = await db.query('select odak.admin_session($1,$2,$3,$4) as actor', [op, digest(token), actor, expiry]);
    return result.rows[0].actor;
  }
  async function issue(identity, previous) {
    const token = randomBytes(32).toString('base64url');
    const lifetime = Math.min(ttl, Math.floor(identity.exp - Date.now() / 1000));
    if (lifetime < 1 || !uuid.test(identity.sub || '')) throw new ApiError(401, 'unauthorized');
    const expiresAt = new Date(Date.now() + lifetime * 1000);
    if (!await session('open', token, identity.sub, expiresAt)) throw new ApiError(403, 'forbidden');
    if (previous) await session('close', previous);
    const headers = new Headers();
    headers.append('Set-Cookie', cookie('odak_admin', token, lifetime));
    headers.append('Set-Cookie', cookie('odak_mfa', '', 0));
    return json({ authenticated: true, expiresAt }, 200, headers);
  }
  function limit(ip) {
    const now = Math.floor(Date.now() / 60000);
    const key = ip || 'unknown';
    if (throttles.size >= 1024) {
      for (const [address, entry] of throttles) if (entry.minute !== now) throttles.delete(address);
      if (!throttles.has(key) && throttles.size >= 1024) throw new ApiError(429, 'throttled');
    }
    const entry = throttles.get(key);
    const count = entry?.minute === now ? entry.count + 1 : 1;
    throttles.set(key, { minute: now, count });
    if (count > 10) throw new ApiError(429, 'throttled', { 'Retry-After': '60' });
  }

  return async (request, ip) => {
    try {
      if (!db || !provider) throw new ApiError(503, 'unavailable');
      const url = new URL(request.url);
      const path = url.pathname.slice('/api/manage'.length);
      const method = request.method;
      const token = cookies(request, 'odak_admin');
      if (method !== 'GET' && request.headers.get('origin') !== origin) throw new ApiError(403, 'forbidden_origin');
      if (method === 'POST' && path === '/login') {
        if (rateLimit) await rateLimit(ip, 'admin-auth');
        else limit(ip);
        const input = await body(request, ['email', 'password']);
        if (typeof input.email !== 'string' || input.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) ||
            typeof input.password !== 'string' || input.password.length < 1 || input.password.length > 200) invalid();
        const result = await provider.password(input, async (user) => {
          const { rows } = await db.query('select odak.admin_member_active($1) as active', [user]);
          return rows[0].active;
        });
        if (!result.challenge) return await issue(result, token);
        const encrypted = await new EncryptJWT(result.challenge).setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
          .setAudience('odak-admin-mfa').setExpirationTime('4m').encrypt(secret);
        return json({ mfa: true, ...(result.enrollment && { enrollment: result.enrollment }) }, 200,
          { 'Set-Cookie': cookie('odak_mfa', encrypted, 240) });
      }
      if (method === 'POST' && path === '/mfa') {
        if (rateLimit) await rateLimit(ip, 'admin-auth');
        else limit(ip);
        const { code } = await body(request, ['code']);
        if (typeof code !== 'string' || !/^\d{6}$/.test(code)) invalid();
        let challenge;
        try {
          const result = await jwtDecrypt(cookies(request, 'odak_mfa'), secret, { audience: 'odak-admin-mfa' });
          challenge = result.payload;
        } catch { throw new ApiError(401, 'unauthorized'); }
        return await issue(await provider.mfa(challenge, code), token);
      }
      if (method === 'POST' && path === '/logout') {
        if (token) await session('close', token);
        const headers = new Headers();
        headers.append('Set-Cookie', cookie('odak_admin', '', 0));
        headers.append('Set-Cookie', cookie('odak_mfa', '', 0));
        return json({ authenticated: false }, 200, headers);
      }
      const actor = token && await session('read', token);
      if (!actor) throw new ApiError(401, 'unauthorized');
      if (method === 'GET' && path === '/session') return json({ authenticated: true, actor });
      if (path === '/admins' && ['GET', 'POST', 'PATCH'].includes(method)) {
        if (local || !provider.createUser) {
          if (method === 'GET') return json({ enabled: false, accounts: [] });
          throw new ApiError(403, 'forbidden');
        }
        const accounts = async (action, target = null, active = null) => {
          const { rows } = await db.query('select odak.admin_accounts($1,$2,$3,$4) as result',
            [actor, action, target, active]);
          if (rows[0].result === null) throw new ApiError(404, 'not_found');
          return rows[0].result;
        };
        if (method === 'GET') return json({ enabled: true, actor, accounts: await accounts('list') });
        if (rateLimit) await rateLimit(ip, 'admin-auth');
        else limit(ip);
        if (method === 'PATCH') {
          const { id, active } = await body(request, ['id', 'active']);
          if (typeof id !== 'string' || !uuid.test(id) || id.toLowerCase() === actor.toLowerCase() ||
            typeof active !== 'boolean') invalid();
          return json(await accounts('set_active', id, active));
        }
        const { email, password } = await body(request, ['email', 'password']);
        if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof password !== 'string' || password.length < 14 || password.length > 200) invalid();
        const user = await provider.createUser({ email: email.trim().toLowerCase(), password });
        try {
          await accounts('add', user);
        } catch (error) {
          // A failed membership grant must never leave a usable privileged account.
          await provider.deleteNewUser(user).catch(() => {});
          throw error;
        }
        return json({ ok: true }, 201);
      }
      if (method === 'POST' && ['/check-in/verify', '/check-in/confirm'].includes(path)) {
        const confirm = path.endsWith('/confirm');
        const { code, proof } = await body(request, confirm ? ['code', 'proof'] : ['code'], 512);
        const match = typeof code === 'string' && /^(ODAK1|ODAKM1):([0-9a-f-]{36})$/i.exec(code.trim());
        if (!match || !uuid.test(match[2])) invalid();
        const kind = match[1].toUpperCase() === 'ODAK1' ? 'qr' : 'manual';
        const entry = match[2].toLowerCase();
        if (confirm) {
          const parts = typeof proof === 'string' && /^(\d{13})\.([0-9a-f]{64})$/.exec(proof);
          if (!parts || Number(parts[1]) < Date.now() ||
              !timingSafeEqual(Buffer.from(parts[2]), Buffer.from(signEntry(actor, kind, entry, parts[1])))) invalid();
        }
        const { rows } = await db.query('select odak.entry_operation($1,$2,$3,$4) as result',
          [actor, kind, entry, confirm]);
        const result = rows[0].result;
        if (!result) throw new ApiError(403, 'forbidden');
        if (!confirm && result.state === 'eligible') {
          const expiry = String(Date.now() + 120000);
          result.proof = expiry + '.' + signEntry(actor, kind, entry, expiry);
        }
        return json(result);
      }
      const endpoint = /^\/reservations\/([a-fA-F0-9-]{36})(?:\/(confirm|cancel))?$/.exec(path);
      let op = paths[method + ' ' + path];
      let data = {};
      if (endpoint && uuid.test(endpoint[1])) {
        const operation = endpoint[2];
        if (method === (operation ? 'POST' : 'GET')) {
          op = operation || 'detail';
          data = { reference: endpoint[1] };
        }
      } else if (op === 'reservations') data = filters(url.searchParams);
      else if (op && method !== 'GET') data = await mutation(request, op);
      if (!op) throw new ApiError(404, 'not_found');
      const { rows } = await db.query('select odak.admin_operation($1,$2,$3) as result', [actor, op, data]);
      if (rows[0].result === null) throw new ApiError(404, 'not_found');
      return json(rows[0].result);
    } catch (error) {
      if (error.code === '23P01' && error.message === 'inventory_in_use')
        return json({ error: { code: 'inventory_in_use', message: 'Aktif veya gelecekteki kayıtlar bu yeri kullanıyor.' } }, 409);
      if (error.code === '23505')
        return json({ error: { code: 'duplicate_code', message: 'Bu kod zaten kullanılıyor.' } }, 409);
      return errorResponse(error);
    }
  };
}

export function localProvider(env) {
  if (env.ODAK_API_MODE !== 'local' || env.NETLIFY || !env.ODAK_LOCAL_ADMIN_PASSWORD ||
    !env.ODAK_LOCAL_ADMIN_EMAIL?.endsWith('@example.invalid') ||
    !uuid.test(env.ODAK_LOCAL_ADMIN_ACTOR || '')) return null;
  return { password: async ({ email, password }) => {
    if (email !== env.ODAK_LOCAL_ADMIN_EMAIL || !timingSafeEqual(Buffer.from(digest(password)),
        Buffer.from(digest(env.ODAK_LOCAL_ADMIN_PASSWORD)))) throw new ApiError(401, 'unauthorized');
    return { sub: env.ODAK_LOCAL_ADMIN_ACTOR, exp: Date.now() / 1000 + 3600 };
  }, mfa: async () => { throw new ApiError(401, 'unauthorized'); } };
}

export function hostedProvider(env, verify) {
  if (env.ODAK_API_MODE !== 'supabase' || !env.ODAK_SUPABASE_PUBLISHABLE_KEY || !verify) return null;
  const auth = new URL(env.ODAK_SUPABASE_URL).origin + '/auth/v1';
  async function call(path, payload, accessToken, method = 'POST') {
    let response;
    try {
      response = await fetch(auth + path, {
        method, signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', apikey: env.ODAK_SUPABASE_PUBLISHABLE_KEY,
          ...(accessToken && { Authorization: 'Bearer ' + accessToken }) },
        ...(payload && { body: JSON.stringify(payload) }),
      });
    } catch { throw new ApiError(503, 'unavailable'); }
    if (!response.ok) throw new ApiError(response.status >= 500 ? 503 : 401,
      response.status >= 500 ? 'unavailable' : 'unauthorized');
    return response.status === 204 ? null : response.json();
  }
  const adminKey = env.ODAK_SUPABASE_AUTH_ADMIN_KEY;
  async function authAdmin(path, method, payload) {
    let response;
    try {
      response = await fetch(auth + '/admin/users' + path, {
        method, signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', apikey: adminKey,
          ...(!adminKey.startsWith('sb_secret_') && { Authorization: 'Bearer ' + adminKey }) },
        ...(payload && { body: JSON.stringify(payload) }),
      });
    } catch { throw new ApiError(503, 'unavailable'); }
    if (!response.ok) throw new ApiError(response.status === 422 || response.status === 409 ? 400 : 503,
      response.status === 422 || response.status === 409 ? 'bad_request' : 'unavailable');
    return response.status === 204 ? null : response.json();
  }
  return {
    ...(adminKey && {
      createUser: async ({ email, password }) => {
        const user = await authAdmin('', 'POST', { email, password, email_confirm: true });
        if (!uuid.test(user?.id || '')) throw new ApiError(503, 'unavailable');
        return user.id;
      },
      deleteNewUser: (id) => authAdmin('/' + id, 'DELETE'),
    }),
    password: async (credentials, isMember) => {
      const result = await call('/token?grant_type=password', credentials);
      const claims = await verify(result.access_token);
      if (claims.role !== 'authenticated') throw new ApiError(403, 'forbidden');
      if (claims.aal === 'aal2') return claims;
      const factor = result.user?.factors?.find((entry) => entry.factor_type === 'totp' && entry.status === 'verified');
      if (!uuid.test(factor?.id || '')) {
        if (!adminKey || !isMember || !await isMember(claims.sub)) throw new ApiError(403, 'forbidden');
        // Replace only unfinished TOTP enrollments belonging to this verified user.
        for (const entry of result.user?.factors || []) {
          if (entry.factor_type === 'totp' && entry.status === 'unverified' && uuid.test(entry.id || ''))
            await call('/factors/' + entry.id, null, result.access_token, 'DELETE');
        }
        const setup = await call('/factors', { factor_type: 'totp', issuer: 'Odak 10,5' }, result.access_token);
        if (!uuid.test(setup?.id || '') || !setup.totp?.uri || !setup.totp?.secret) throw new ApiError(503, 'unavailable');
        const challenge = await call('/factors/' + setup.id + '/challenge', {}, result.access_token);
        return {
          challenge: { factor: setup.id, id: challenge.id, token: result.access_token },
          enrollment: { image: await QRCode.toDataURL(setup.totp.uri, { width: 240 }), secret: setup.totp.secret },
        };
      }
      const challenge = await call('/factors/' + factor.id + '/challenge', {}, result.access_token);
      return { challenge: { factor: factor.id, id: challenge.id, token: result.access_token } };
    },
    mfa: async ({ factor, id, token }, code) => {
      if (!uuid.test(factor || '') || !uuid.test(id || '') || typeof token !== 'string') invalid();
      const result = await call('/factors/' + factor + '/verify', { challenge_id: id, code }, token);
      const claims = await verify(result.access_token);
      if (claims.aal !== 'aal2' || claims.role !== 'authenticated') throw new ApiError(403, 'forbidden');
      return claims;
    },
  };
}
