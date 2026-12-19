import { contactEmail } from '../js/contact-settings.js';
import { createEntryPass } from './entry-pass.mjs';

const dates = new Intl.DateTimeFormat('tr-TR',{ dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Istanbul' });
const escape = (text) => String(text).replace(/[&<>"']/g, (ch) =>
  ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[ch]);
const content = {
  pending: ['Talebin alındı', 'Yönetici onayı bekleniyor.'],
  confirmed: ['Test rezervasyonun onaylandı', 'Yönetici test talebini onayladı.'],
  cancelled: ['Test rezervasyonun iptal edildi', 'Talebin iptal edildi.'],
  expired: ['Talebin onay süresi doldu', 'Belirlenen sürede onay verilmedi. Uygunluğu yeniden kontrol edebilirsin.'],
};
const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function renderNotification(job, senderContact = contactEmail, { publicOrigin, demo = true, entrySecret } = {}) {
  let [subject, status] = job.audience === 'business'
    ? ['Yeni rezervasyon talebi', 'Talep yönetici onayını bekliyor. Yönetim panelinden inceleyebilirsin.']
    : content[job.kind];
  if (!demo && job.audience === 'visitor') {
    if (job.kind === 'confirmed') [subject, status] = ['Rezervasyonun onaylandı', 'Yönetici rezervasyonunu onayladı.'];
    if (job.kind === 'cancelled') subject = 'Rezervasyonun iptal edildi';
  }
  const rows = [
    ['Referans',job.reservation_id],['Çalışma alanı',job.area],
    ['Başlangıç',dates.format(new Date(job.starts_at))],['Bitiş',dates.format(new Date(job.ends_at))],
    ['Kişi sayısı',job.party_size],
  ];
  const disclaimer = demo ? 'Yerel ders projesi ve teknik demo. Ticari rezervasyon oluşturmaz.' : '';
  const help = emailPattern.test(senderContact) ? 'İletişim: ' + senderContact : '';
  const reservationPage = publicOrigin && new URL('/rezervasyon.html?mod=veritabani', publicOrigin);
  if (reservationPage && reservationPage.protocol !== 'https:') throw new Error('invalid_mail_origin');
  const logo = reservationPage && new URL('/assets/images/logo.png', reservationPage).href;
  const link = reservationPage && entrySecret && job.kind === 'confirmed' && job.audience === 'visitor' &&
    Date.parse(job.ends_at) > Date.now() ? reservationPage.href + '#giris-karti=' +
      createEntryPass(job.reservation_id, job.ends_at, entrySecret) : '';
  const linkHint = link ? 'Bu bağlantıyı yalnızca rezervasyondaki kişilerle paylaş.' : '';
  return {
    subject: 'Odak 10,5 | ' + subject,
    text: [subject,status,...rows.map(([label,value])=>label+': '+value),link,linkHint,
      disclaimer,help,'Senin alanın. Senin ritmin.'].filter(Boolean).join('\n'),
    html: '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
      '<div style="margin:0;background:#e6dec8;color:#333f4c;padding:20px;font:16px/1.55 Arial,sans-serif">' +
      '<div style="max-width:36rem;margin:auto">' +
      (logo ? '<img src="'+escape(logo)+'" width="96" alt="Odak 10,5" style="display:block;height:auto">' :
        '<p style="color:#1f5a48">Odak 10,5</p>') +
      '<h1 style="font:700 28px Georgia,serif;color:#0f3d6e">' + escape(subject) + '</h1><p>' + escape(status) + '</p><dl>' +
      rows.map(([label,value])=>'<dt><strong>'+escape(label)+'</strong></dt><dd style="margin:0 0 8px;overflow-wrap:anywhere">'+
        escape(value)+'</dd>').join('') +
      '</dl>'+(link ? '<p><a style="color:#0f3d6e;font-weight:bold" href="'+escape(link)+'">Giriş kartlarını aç</a></p><p>'+
        escape(linkHint)+'</p>' : '')+(disclaimer?'<p>'+escape(disclaimer)+'</p>':'')+
      (help?'<p>'+escape(help)+'</p>':'')+'<p style="color:#1f5a48">Senin alanın. Senin ritmin.</p></div></div></html>',
  };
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
