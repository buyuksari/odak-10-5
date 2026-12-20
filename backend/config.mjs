import pg from 'pg';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Netlify tek satırlı env kutusu PEM satır sonlarını boşluğa çevirebilir; geçerli PEM'e geri döndürür.
export function normalizeCa(ca) {
  if (!ca || !String(ca).trim()) return undefined;
  const text = String(ca).replace(/\\n/g, '\n').replace(/\r\n?/g, '\n');
  const blocks = text.replace(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g, (_, label, body) => {
    const trimmed = body.trim();
    const lines = trimmed.includes('\n') ? trimmed.split('\n').map((l) => l.trim()).filter(Boolean)
      : (trimmed.replace(/\s+/g, '').match(/.{1,64}/g) || []);
    return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----`;
  });
  return blocks.trim() + '\n';
}

export function databasePool(value, mode, ca) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search ||
      (mode === 'local') !== loopback.has(url.hostname)) throw new Error('invalid_database_config');
  return new pg.Pool({
    connectionString: value,
    ssl: mode === 'supabase' ? { rejectUnauthorized: true, ca: normalizeCa(ca) } : false,
    max: 4, connectionTimeoutMillis: 6000, statement_timeout: 4500, idleTimeoutMillis: 10000,
  }).on('error', () => {});
}

export function supabaseVerify(projectUrl) {
  const url = new URL(projectUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash) throw new Error('invalid_auth_config');
  const issuer = url.origin + '/auth/v1';
  const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'), { timeoutDuration: 2000 });
  return async (token) => {
    const { payload } = await jwtVerify(token, keys, {
      issuer, audience: 'authenticated', algorithms: ['RS256', 'ES256'],
      requiredClaims: ['sub', 'exp', 'iat'], clockTolerance: 5,
    });
    return payload;
  };
}

export function environment(env) {
  const mode = env.ODAK_API_MODE;
  if (!['local', 'supabase'].includes(mode) || (env.NETLIFY === 'true' && mode !== 'supabase'))
    throw new Error('invalid_api_mode');
  const origin = new URL(env.ODAK_ALLOWED_ORIGIN);
  if (origin.origin !== env.ODAK_ALLOWED_ORIGIN ||
      (mode === 'local' ? !loopback.has(origin.hostname) : origin.protocol !== 'https:'))
    throw new Error('invalid_origin');
  const secret = env.ODAK_TOKEN_SECRET;
  if (!/^[a-f0-9]{64}$/i.test(secret || '')) throw new Error('invalid_token_secret');
  const booking = databasePool(env.ODAK_DATABASE_URL, mode, env.ODAK_DB_CA);
  const admin = env.ODAK_ADMIN_DATABASE_URL ?
    databasePool(env.ODAK_ADMIN_DATABASE_URL, mode, env.ODAK_DB_CA) : null;
  return {
    origin: origin.origin, secret: Buffer.from(secret, 'hex'), booking, admin,
    verifyAdmin: mode === 'supabase' && admin ? supabaseVerify(env.ODAK_SUPABASE_URL) : null,
  };
}
