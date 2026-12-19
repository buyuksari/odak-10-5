import { contactEmail, contactFormMode } from './contact-settings.js';

const form = document.querySelector('#iletisim-form');
const onizleme = document.querySelector('#iletisim-onizleme');
const durum = document.querySelector('#iletisim-form-durum');
const gonder = document.querySelector('#iletisim-gonder');
const duzenle = document.querySelector('#iletisim-duzenle');
const temizle = document.querySelector('#iletisim-temizle');
const gonderimDurumu = document.querySelector('#iletisim-gonderim-durum');
const ozet = onizleme.querySelector('dl');
const not = document.querySelector('#iletisim-onizleme-notu');
const canSend = contactFormMode === 'netlify' && location.protocol === 'https:' &&
  !['localhost','127.0.0.1','[::1]'].includes(location.hostname) && !form.hasAttribute('data-netlify');
let gonderiliyor = false;
const attempted = new Set();

if (canSend) {
  document.querySelector('#iletisim-demo').textContent =
    'Mesajını önce gözden geçir. Mesajı gönder düğmesi yazdıklarını Netlify Forms’a iletir.';
} else if (contactEmail) {
  document.querySelector('#iletisim-demo').textContent =
    'Mesajını gözden geçir, ardından e-posta uygulamanda gönder.';
  document.querySelector('#iletisim-veri').textContent =
    'Mesajın e-posta uygulamanda açılır. Gönderim senin onayınla gerçekleşir. Hassas bilgi paylaşma.';
  gonder.textContent = 'E-posta ile gönder';
}
const sayac = document.querySelector('#iletisim-sayac');
const alanlar = ['ad', 'eposta', 'konu', 'mesaj'].map((ad) => ({
  ad,
  girdi: document.getElementById('iletisim-' + ad),
  hata: document.getElementById('iletisim-' + ad + '-hata'),
  cikti: onizleme.querySelector('[data-mesaj="' + ad + '"]')
}));
const mesaj = alanlar.find(({ ad }) => ad === 'mesaj').girdi;

function sayaciGuncelle() {
  sayac.textContent = mesaj.value.length + ' / ' + mesaj.maxLength + ' karakter';
}

function hataMetni({ ad, girdi }) {
  const deger = girdi.value.trim();
  switch (ad) {
    case 'ad':
      return /\p{L}.*\s+.*\p{L}/u.test(deger) ? '' : 'Adını ve soyadını gir.';
    case 'eposta':
      if (!deger) return 'E-posta adresini gir.';
      return girdi.validity.valid && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(deger)
        ? '' : 'Geçerli bir e-posta adresi gir. Örneğin ad@example.com.';
    case 'konu':
      return deger ? '' : 'Mesajın için bir konu seç.';
    case 'mesaj':
      if (!deger) return 'Mesajını yaz.';
      return girdi.value.length <= girdi.maxLength ? '' : 'Mesaj en fazla 1000 karakter olabilir.';
    default:
      return '';
  }
}

function dogrula(alan) {
  const metin = hataMetni(alan);
  alan.hata.textContent = metin;
  if (metin) alan.girdi.setAttribute('aria-invalid', 'true');
  else alan.girdi.removeAttribute('aria-invalid');
  return !metin;
}

for (const alan of alanlar) {
  alan.girdi.addEventListener('input', () => {
    if (alan.girdi === mesaj) sayaciGuncelle();
    if (alan.girdi.hasAttribute('aria-invalid')) dogrula(alan);
    durum.textContent = '';
  });
}

form.addEventListener('submit', (olay) => {
  olay.preventDefault();
  const gecersiz = alanlar.filter((alan) => !dogrula(alan));
  if (gecersiz.length) {
    durum.textContent = gecersiz.length + ' alanı düzeltmen gerekiyor.';
    gecersiz[0].girdi.focus();
    return;
  }
  durum.textContent = '';
  gonderimDurumu.textContent = '';
  ozet.hidden = false;
  not.hidden = false;
  not.textContent = canSend
    ? 'Bilgilerini kontrol et. Gönderdiğinde Netlify Forms tarafından işlenir.'
    : 'Mesajını e-posta uygulamanda açarak gönderebilirsin.';
  gonder.hidden = !canSend && !contactEmail;
  duzenle.hidden = false;
  temizle.textContent = 'Temizle';
  for (const alan of alanlar) alan.cikti.textContent = alan.girdi.value.trim();
  form.hidden = true;
  onizleme.hidden = false;
  document.querySelector('#iletisim-onizleme-baslik').focus();
});

function formaDon(temizle) {
  if (temizle) {
    form.reset();
    sayaciGuncelle();
  }
  // Gizli ön izlemede kişisel veriyi tekrar tutma.
  for (const alan of alanlar) alan.cikti.textContent = '';
  gonderimDurumu.textContent = '';
  onizleme.hidden = true;
  form.hidden = false;
  alanlar[0].girdi.focus();
}

function gonderimMesaji(metin, hata = false) {
  gonderimDurumu.dataset.durum = hata ? 'hata' : 'bilgi';
  gonderimDurumu.textContent = metin;
}

gonder.addEventListener('click', async () => {
  if (gonderiliyor || onizleme.hidden || gonder.hidden) return;

  const veri = new FormData(form);
  if (String(veri.get('bot-field') || '').trim()) {
    gonderimMesaji('Mesaj gönderilemedi. Alanları kontrol edip yeniden deneyebilirsin.', true);
    return;
  }
  for (const field of alanlar) veri.set(field.girdi.name, field.girdi.value.trim());
  if (!canSend && contactEmail) {
    const subject = 'Odak 10,5 – ' + veri.get('subject');
    const body = `Ad soyad: ${veri.get('name')}\nE-posta: ${veri.get('email')}\n\n${veri.get('message')}`;
    location.href = `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    gonderimMesaji('E-posta taslağını açtık. Gönderimi e-posta uygulamanda tamamla.');
    return;
  }
  veri.set('form-name', 'iletisim');
  const payload = new URLSearchParams(veri).toString();
  gonderiliyor = true;
  for (const dugme of [gonder, duzenle, temizle]) dugme.disabled = true;
  gonderimMesaji('Mesaj gönderiliyor…');
  let tamamlandi = false;
  try {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    const fingerprint = Array.from(new Uint8Array(hash)).join('.');
    if (attempted.has(fingerprint)) {
      gonderimMesaji('Aynı taslak daha önce gönderildi veya gönderim sonucu belirsiz. Yeniden göndermeden önce kontrol et.', true);
      return;
    }
    attempted.add(fingerprint);
    const yanit = await fetch('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: payload,
      credentials: 'same-origin',
      redirect: 'error',
      referrerPolicy: 'same-origin',
      signal: AbortSignal.timeout(15_000)
    });
    if (!yanit.ok) {
      if (yanit.status >= 400 && yanit.status < 500) attempted.delete(fingerprint);
      gonderimMesaji(yanit.status === 429 ?
        'Gönderim sınırına ulaşıldı. Biraz bekleyip yeniden dene.' :
        'Gönderim kabul edilmedi veya doğrulanamadı. Taslağın bu sayfada duruyor.', true);
      return;
    }
    tamamlandi = true;
    form.reset();
    sayaciGuncelle();
    for (const alan of alanlar) alan.cikti.textContent = '';
    ozet.hidden = true;
    not.hidden = true;
    gonder.hidden = true;
    duzenle.hidden = true;
    temizle.textContent = 'Yeni mesaj';
    gonderimMesaji('Mesaj Netlify Forms tarafından kabul edildi. E-posta teslimatı ayrıca gerçekleşir.');
    gonderimDurumu.focus();
  } catch {
    gonderimMesaji('Gönderim sonucu doğrulanamadı. Taslağın bu sayfada duruyor.', true);
  } finally {
    gonderiliyor = false;
    for (const dugme of [gonder, duzenle, temizle]) dugme.disabled = false;
    if (!tamamlandi) gonderimDurumu.focus();
  }
});

duzenle.addEventListener('click', () => formaDon(false));
temizle.addEventListener('click', () => formaDon(true));
form.querySelector('fieldset').disabled = false;
sayaciGuncelle();
