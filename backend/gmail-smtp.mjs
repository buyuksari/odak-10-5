import nodemailer from 'nodemailer';
import { createHash } from 'node:crypto';

export function createGmailMail(env, { testRecipient } = {}) {
  const { ODAK_SMTP_HOST: host, ODAK_SMTP_USER: user } = env;
  const port = Number(env.ODAK_SMTP_PORT);
  const pass = env.ODAK_SMTP_APP_PASSWORD?.replace(/\s+/g, '');
  if (host !== 'smtp.gmail.com' || ![465, 587].includes(port) ||
      !/^[a-z0-9.+-]+@gmail\.com$/i.test(user || '') || !/^[a-z0-9]{16}$/i.test(pass || '')) {
    throw new Error('invalid_smtp_configuration');
  }
  const transport = nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: port === 587,
    auth: { user, pass }, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8500,
    disableFileAccess: true, disableUrlAccess: true,
  });
  return {
    verify: () => transport.verify(),
    async send({ to, subject, text, html, idempotencyKey, replyTo }) {
      if (testRecipient && to !== testRecipient) return false;
      const id = createHash('sha256').update(idempotencyKey).digest('hex');
      const response = await transport.sendMail({
        from: { name: 'Odak 10,5', address: user }, to, subject, text, html, ...(replyTo ? { replyTo } : {}),
        messageId: '<' + id + '@gmail.com>',
      });
      return response.accepted.some((address) => address.toLowerCase() === to.toLowerCase());
    },
  };
}

// Yapılandırma eksikse hata fırlatmadan null döner (yerel geliştirme ve testleri bozmaz).
export function createOptionalGmailMail(env) {
  if (!env.ODAK_SMTP_HOST || !env.ODAK_SMTP_PORT || !env.ODAK_SMTP_USER || !env.ODAK_SMTP_APP_PASSWORD) return null;
  try { return createGmailMail(env); } catch { return null; }
}
