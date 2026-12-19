import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { ApiError } from './api.mjs';

export function sharedRateLimit(db, secret) {
  return async (ip, scope) => {
    if (!isIP(ip || '')) throw new ApiError(503, 'unavailable');
    const key = createHmac('sha256', secret).update('odak-rate-v1:' + ip).digest('hex');
    const { rows } = await db.query('select odak.consume_rate($1,$2) as retry_after', [scope, key]);
    const retryAfter = rows[0].retry_after;
    if (retryAfter) throw new ApiError(429, 'throttled', { 'Retry-After': String(retryAfter) });
  };
}
