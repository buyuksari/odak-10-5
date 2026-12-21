import { contactEmail } from '../js/contact-settings.js';
import { createEntryPass } from './entry-pass.mjs';
import { renderReservationEmail } from './email-templates.mjs';

const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function renderNotification(job, senderContact = contactEmail, { publicOrigin, demo = true, entrySecret } = {}) {
  const base = publicOrigin && new URL('/rezervasyon.html?mod=veritabani', publicOrigin);
  if (base && base.protocol !== 'https:') throw new Error('invalid_mail_origin');
  const entryLink = base && entrySecret && job.kind === 'confirmed' && job.audience === 'visitor' &&
    Date.parse(job.ends_at) > Date.now() ? base.href + '#giris-karti=' +
      createEntryPass(job.reservation_id, job.ends_at, entrySecret) : '';
  return renderReservationEmail({
    kind: job.kind, audience: job.audience, reference: job.reservation_id, area: job.area, place: job.place,
    startsAt: job.starts_at, endsAt: job.ends_at, partySize: job.party_size, entryLink,
    publicOrigin: base?.origin, demo, senderContact,
  });
}

// Sağlayıcı yalnız bağımlılık olarak verilir. Bu modül ağ gönderimi veya zamanlama başlatmaz.
export async function deliverNotifications(db, provider, { business = contactEmail, limit = 10, publicOrigin, demo, entrySecret } = {}) {
  const readyBusiness = typeof business === 'string' && emailPattern.test(business);
  await db.query('select odak.expire_notification_reservations()');
  const { rows } = await db.query('select * from odak.claim_notifications($1,$2)',[readyBusiness,limit]);
  const counts = { sent:0,failed:0,review:0,skipped:0 };
  for (const job of rows) {
    const to = job.audience === 'business' ? business : job.recipient;
    let state = 'skipped';
    if (typeof to === 'string' && emailPattern.test(to)) {
      try {
        const accepted = await provider.send({ to, ...renderNotification(job,business,{ publicOrigin, demo, entrySecret }), idempotencyKey:'odak-mail-'+job.id });
        state = accepted === true ? 'sent' : 'failed';
      } catch { state = 'review'; }
    }
    await db.query('select odak.finish_notification($1,$2)',[job.id,state]);
    counts[state]++;
  }
  return counts;
}

export function createMockMail() {
  const messages = [];
  let rejectNext = false;
  let uncertainNext = false;
  return {
    messages,
    rejectNext() { rejectNext = true; },
    uncertainNext() { uncertainNext = true; },
    async send(message) {
      if (!String(message.to).endsWith('.invalid')) throw new Error('mock_recipient_restricted');
      if (uncertainNext) { uncertainNext = false; throw new Error('mock_uncertain'); }
      if (rejectNext) { rejectNext = false; return false; }
      messages.push(message);
      return true;
    },
  };
}
