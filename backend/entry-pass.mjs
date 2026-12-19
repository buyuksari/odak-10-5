import { createHmac, timingSafeEqual } from 'node:crypto';

const format = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(\d{10})\.([A-Za-z0-9_-]{43})$/;
const sign = (secret, payload) => createHmac('sha256', secret)
  .update('odak-email-entry-v1:' + payload).digest('base64url');

export function createEntryPass(reference, end, secret) {
  const payload = reference + '.' + Math.floor(new Date(end).getTime() / 1000);
  return payload + '.' + sign(secret, payload);
}

export function readEntryPass(token, secret) {
  const match = typeof token === 'string' && format.exec(token);
  if (!match || Number(match[2]) <= Date.now() / 1000) return null;
  const expected = sign(secret, match[1] + '.' + match[2]);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(match[3])) ? match[1] : null;
}
