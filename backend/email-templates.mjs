// Odak 10,5 marka tasarımlı HTML e-posta şablonları.
// Tablo tabanlı + satır içi stil: Gmail, Apple Mail ve Outlook uyumlu. Ağ veya zamanlama başlatmaz.

const FALLBACK_CONTACT = 'odak3550@gmail.com';
const SLOGAN = 'Senin alanın. Senin ritmin.';
const SERIF = "Georgia,'Times New Roman',serif";
const SANS = "'Segoe UI',Helvetica,Arial,sans-serif";
const emailPattern = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const timeOnly = new Intl.DateTimeFormat('tr-TR', { timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const dayOnly = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'Europe/Istanbul' });

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(+date) ? dateTime.format(date) : String(value ?? '');
}

function formatRange(start, end) {
  const a = new Date(start), b = new Date(end);
  if (!Number.isFinite(+a) || !Number.isFinite(+b)) return formatDate(start) + ' – ' + formatDate(end);
  return dayOnly.format(a) === dayOnly.format(b)
    ? dayOnly.format(a) + ' · ' + timeOnly.format(a) + ' – ' + timeOnly.format(b)
    : dateTime.format(a) + ' – ' + dateTime.format(b);
}

const AREA_NAMES = {
  bahce: 'Bahçe',
  zemin: 'Kafe Alanı (Zemin Kat)',
  toplanti: 'Toplantı Odası (1. Kat)',
  bir: 'Grup Masaları (1. Kat)',
  iki: 'Sessiz Çalışma Alanı (2. Kat)',
};
export const areaName = (code) => AREA_NAMES[code] || String(code ?? '');

function origin(publicOrigin) {
  try {
    const url = new URL(publicOrigin || '');
    return url.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(url.hostname) ? url.origin : '';
  } catch { return ''; }
}

const PILLS = {
  ok: ['#1F5A48', '#A7F3D0'],
  alert: ['#EE5406', '#FFFFFF'],
  muted: ['#334155', '#E2E8F0'],
};

function button(label, href, bg = '#EE5406') {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px"><tr>' +
    '<td align="center" bgcolor="' + bg + '" style="border-radius:999px;background-color:' + bg + '">' +
    '<a href="' + escapeHtml(href) + '" target="_blank" style="display:inline-block;padding:13px 28px;font:700 15px/1.2 ' + SANS +
    ';color:#FFFFFF;text-decoration:none;border-radius:999px">' + escapeHtml(label) + '</a></td></tr></table>';
}

function infoCard(rows) {
  const body = rows.filter(Boolean).map(([label, value, badge], index) => {
    const cell = badge
      ? '<span style="display:inline-block;background:#FFF1E6;border:1px solid #EE5406;color:#C2410C;border-radius:999px;padding:3px 10px;font-weight:700">' +
        escapeHtml(value) + '</span>'
      : escapeHtml(value);
    return '<tr><td valign="top" style="padding:10px 14px;' + (index ? 'border-top:1px solid #E3D9C4;' : '') +
      'width:38%;font:700 11px/1.4 ' + SANS + ';letter-spacing:.06em;text-transform:uppercase;color:#64748B">' + escapeHtml(label) +
      '</td><td valign="top" style="padding:10px 14px;' + (index ? 'border-top:1px solid #E3D9C4;' : '') +
      'font:700 14px/1.5 ' + SANS + ';color:#0F3D6E;word-break:break-word">' + cell + '</td></tr>';
  }).join('');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;background:#FAF7F0;border:1px solid #E3D9C4;border-radius:12px">' +
    body + '</table>';
}

function quoteBox(message) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0">' +
    '<tr><td style="background:#FBF8F1;border-left:3px solid #EE5406;padding:14px 16px;font:15px/1.6 ' + SANS + ';color:#334155;word-break:break-word">' +
    escapeHtml(message).replace(/\r\n|\r|\n/g, '<br>') + '</td></tr></table>';
}

function layout({ preheader, pill, tone, title, intro, blocks, base, contact }) {
  const [pillBg, pillFg] = PILLS[tone];
  const logo = base ? base + '/assets/images/logo.png' : '';
  const brand = (logo
    ? '<td valign="middle" style="padding-right:12px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#FAF7F0" style="background:#FAF7F0;border-radius:10px;padding:4px">' +
      '<img src="' + escapeHtml(logo) + '" width="40" height="40" alt="Odak 10,5" style="display:block;width:40px;height:40px;border:0">' +
      '</td></tr></table></td>' : '') +
    '<td valign="middle" style="font:700 20px/1.2 ' + SERIF + ';color:#FAF7F0">Odak 10,5</td>';
  const mail = emailPattern.test(contact) ? contact : FALLBACK_CONTACT;
  return '<!doctype html><html lang="tr"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">' +
    '<title>' + escapeHtml(title) + '</title></head>' +
    '<body style="margin:0;padding:0;background:#F4EFE6">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F4EFE6">' + escapeHtml(preheader) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4EFE6" style="background:#F4EFE6"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="580" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:580px;background:#FFFFFF;border:1px solid #E3D9C4;border-radius:16px;overflow:hidden">' +
    '<tr><td height="4" style="height:4px;line-height:4px;font-size:0;background-color:#EE5406;background:linear-gradient(90deg,#EE5406 0%,#F59E0B 52%,#34B388 100%)">&nbsp;</td></tr>' +
    '<tr><td bgcolor="#0E294B" style="background:#0E294B;padding:16px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="left"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' + brand + '</tr></table></td>' +
    '<td align="right" valign="middle"><span style="display:inline-block;background:' + pillBg + ';color:' + pillFg +
    ';border-radius:999px;padding:6px 12px;font:700 11px/1.2 ' + SANS + ';letter-spacing:.04em;text-transform:uppercase;white-space:nowrap">' + escapeHtml(pill) + '</span></td>' +
    '</tr></table></td></tr>' +
    '<tr><td style="padding:28px 28px 8px">' +
    '<h1 style="margin:0 0 12px;font:700 24px/1.3 ' + SERIF + ';color:#0F3D6E">' + escapeHtml(title) + '</h1>' +
    '<p style="margin:0;font:15px/1.6 ' + SANS + ';color:#334155">' + escapeHtml(intro) + '</p>' +
    blocks + '</td></tr>' +
    '<tr><td style="padding:20px 28px 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #E3D9C4;padding-top:16px;font:12px/1.6 ' + SANS + ';color:#64748B">' +
    'Odak 10,5 · Bandırma, Balıkesir · 7/24 Kütüphane &amp; Kafe<br>' +
    '<span style="color:#1F5A48;font-weight:700">' + SLOGAN + '</span><br>' +
    '<a href="mailto:' + escapeHtml(mail) + '" style="color:#64748B;text-decoration:underline">' + escapeHtml(mail) + '</a>' +
    '</td></tr></table></td></tr></table></td></tr></table></body></html>';
}

const clean = (value, max = 1000) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max);

export function renderContactBusinessEmail({ name, email, subject, message, receivedAt, publicOrigin }) {
  const base = origin(publicOrigin);
  const n = clean(name, 100), e = clean(email, 150), s = clean(subject, 120), m = clean(message);
  const when = formatDate(receivedAt || new Date());
  const reply = 'mailto:' + encodeURIComponent(e).replace(/%40/g, '@') + '?subject=' + encodeURIComponent('Re: ' + s);
  return {
    subject: 'Odak 10,5 | Yeni iletişim mesajı: ' + s.replace(/[\r\n]+/g, ' '),
    text: ['Yeni iletişim mesajı', '', 'Gönderen: ' + n, 'E-posta: ' + e, 'Konu: ' + s, 'Alındığı zaman: ' + when,
      '', m, '', 'Yanıtlamak için bu e-postayı yanıtla veya ' + e + ' adresine yaz.', '', 'Odak 10,5 · ' + SLOGAN].join('\n'),
    html: layout({
      preheader: n + ' yeni bir mesaj gönderdi: ' + s, pill: 'Yeni Mesaj', tone: 'alert', base, contact: FALLBACK_CONTACT,
      title: 'Web sitesinden yeni mesaj', intro: n + ' iletişim formundan bir mesaj gönderdi. Yanıtlamak için “Ziyaretçiyi Yanıtla” düğmesini kullanabilirsin.',
      blocks: infoCard([['Gönderen', n], ['E-posta', e], ['Konu', s], ['Alındığı zaman', when]]) + quoteBox(m) +
        button('Ziyaretçiyi Yanıtla →', reply),
    }),
  };
}

export function renderContactVisitorEmail({ name, subject, message, publicOrigin }) {
  const base = origin(publicOrigin);
  const n = clean(name, 100), s = clean(subject, 120), m = clean(message);
  const first = n.split(/\s+/)[0] || n;
  const link = (base || 'https://odak-10-5.vercel.app') + '/kesfet.html';
  return {
    subject: 'Odak 10,5 | Mesajın bize ulaştı',
    text: ['Merhaba ' + first + ',', '', 'Mesajın bize ulaştı. En kısa sürede bu e-posta adresine dönüş yapacağız.', '',
      'Konu: ' + s, '', m, '', 'Çalışma alanlarını keşfet: ' + link, '', 'Odak 10,5 · ' + SLOGAN, FALLBACK_CONTACT].join('\n'),
    html: layout({
      preheader: 'Mesajını aldık, en kısa sürede dönüş yapacağız.', pill: 'Alındı', tone: 'ok', base, contact: FALLBACK_CONTACT,
      title: 'Mesajın bize ulaştı', intro: 'Merhaba ' + first + ', mesajını aldık. En kısa sürede bu e-posta adresine dönüş yapacağız. Gönderdiğin mesajın bir kopyası aşağıda.',
      blocks: infoCard([['Konu', s]]) + quoteBox(m) + button('Çalışma Alanlarını Keşfet →', link, '#0F3D6E'),
    }),
  };
}

const KINDS = {
  pending: { pill: 'Alındı', tone: 'ok' },
  confirmed: { pill: 'Onaylandı', tone: 'ok' },
  cancelled: { pill: 'İptal', tone: 'muted' },
  expired: { pill: 'Süre Doldu', tone: 'muted' },
};

function reservationCopy(kind, audience, demo) {
  if (audience === 'business') return {
    subject: 'Yeni rezervasyon talebi', title: 'Yeni rezervasyon talebi · CRM’de onayla', pill: 'Yeni Talep', tone: 'alert',
    intro: 'Yeni bir rezervasyon talebi geldi ve yönetici onayını bekliyor. CRM’den inceleyip onaylayabilir veya reddedebilirsin.',
  };
  const t = {
    pending: ['Talebin alındı', 'Rezervasyon talebini aldık. Yönetici onayı bekleniyor; sonucu bu e-posta adresine ileteceğiz.'],
    confirmed: [demo ? 'Test rezervasyonun onaylandı' : 'Rezervasyonun onaylandı',
      demo ? 'Yönetici test talebini onayladı.' : 'Yönetici rezervasyonunu onayladı. Giriş için dijital QR kartını kullanabilirsin.'],
    cancelled: [demo ? 'Test rezervasyonun iptal edildi' : 'Rezervasyonun iptal edildi',
      'Rezervasyon talebin iptal edildi. İstersen yeni bir rezervasyon oluşturabilirsin.'],
    expired: ['Talebin onay süresi doldu', 'Belirlenen sürede onay verilmedi. Uygunluğu yeniden kontrol edebilirsin.'],
  }[kind];
  return { subject: t[0], title: t[0], intro: t[1], ...KINDS[kind] };
}

export function renderReservationEmail({ kind, audience = 'visitor', reference, area, place, startsAt, endsAt, partySize,
  entryLink, publicOrigin, demo = false, senderContact }) {
  if (!KINDS[kind]) throw new Error('invalid_mail_kind');
  const base = origin(publicOrigin);
  const copy = reservationCopy(kind, audience, demo);
  const contact = emailPattern.test(senderContact || '') ? senderContact : FALLBACK_CONTACT;
  const rows = [
    ['Referans', clean(reference, 64)], ['Çalışma alanı', areaName(clean(area, 64))],
    place ? ['Yer kodu', clean(place, 32), true] : null,
    ['Tarih ve saat', formatRange(startsAt, endsAt)], ['Kişi sayısı', String(partySize ?? '')],
  ];
  const disclaimer = demo ? 'Yerel ders projesi ve teknik demo. Ticari rezervasyon oluşturmaz.' : '';
  const safeEntry = kind === 'confirmed' && audience === 'visitor' && /^https?:\/\//.test(entryLink || '') ? entryLink : '';
  let cta = '', note = '', ctaText = '';
  if (audience === 'business') {
    cta = button('CRM’de İncele ve Onayla →', (base || 'https://odak-10-5.vercel.app') + '/crm/');
    ctaText = 'CRM’de incele ve onayla: ' + (base || 'https://odak-10-5.vercel.app') + '/crm/';
  } else if (safeEntry) {
    cta = button('Dijital QR Giriş Kartını Aç →', safeEntry);
    note = 'Bu bağlantıyı yalnızca rezervasyondaki kişilerle paylaş.';
    ctaText = 'Dijital QR giriş kartı: ' + safeEntry + '\n' + note;
  } else if (kind === 'cancelled' || kind === 'expired') {
    const href = (base || 'https://odak-10-5.vercel.app') + '/rezervasyon.html';
    cta = button('Yeni Rezervasyon Oluştur →', href);
    ctaText = 'Yeni rezervasyon oluştur: ' + href;
  }
  const noteHtml = (note ? '<p style="margin:10px 0 0;font:13px/1.5 ' + SANS + ';color:#64748B">' + escapeHtml(note) + '</p>' : '') +
    (disclaimer ? '<p style="margin:14px 0 0;font:13px/1.5 ' + SANS + ';color:#64748B">' + escapeHtml(disclaimer) + '</p>' : '');
  return {
    subject: 'Odak 10,5 | ' + copy.subject,
    text: [copy.title, copy.intro, '', ...rows.filter(Boolean).map(([l, v]) => l + ': ' + v), '', ctaText, disclaimer,
      'İletişim: ' + contact, SLOGAN].filter((line, i, all) => line || (all[i - 1] !== '' && i)).join('\n'),
    html: layout({
      preheader: copy.intro, pill: copy.pill, tone: copy.tone, base, contact,
      title: copy.title, intro: copy.intro, blocks: infoCard(rows) + cta + noteHtml,
    }),
  };
}
