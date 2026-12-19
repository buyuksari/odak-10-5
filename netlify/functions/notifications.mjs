import { databasePool } from '../../backend/config.mjs';
import { createGmailMail } from '../../backend/gmail-smtp.mjs';
import { deliverNotifications } from '../../backend/notifications.mjs';

export const config = { schedule: '*/5 * * * *' };
let db;

export default async function notifications() {
  const env = process.env;
  if (env.ODAK_API_MODE !== 'supabase' || env.ODAK_MAIL_ENABLED !== 'true') {
    return new Response(null, { status: 204 });
  }
  try {
    const origin = new URL(env.ODAK_MAIL_PUBLIC_ORIGIN);
    if (origin.protocol !== 'https:' || origin.origin !== env.ODAK_ALLOWED_ORIGIN ||
        origin.href !== origin.origin + '/') throw new Error('invalid_mail_origin');
    const provider = createGmailMail(env);
    if (!/^[a-f0-9]{64}$/i.test(env.ODAK_TOKEN_SECRET || '')) throw new Error('invalid_entry_secret');
    db ??= databasePool(env.ODAK_MAIL_DATABASE_URL, 'supabase', env.ODAK_DB_CA);
    await deliverNotifications(db, provider, {
      business: env.ODAK_MAIL_BUSINESS_ADDRESS, publicOrigin: origin.origin,
      limit: 3, demo: env.ODAK_MAIL_TRADE_APPROVED !== 'true',
      entrySecret: Buffer.from(env.ODAK_TOKEN_SECRET, 'hex'),
    });
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
