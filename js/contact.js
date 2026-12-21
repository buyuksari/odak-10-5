import { contactEmail } from './contact-settings.js';

const form = document.querySelector('#iletisim-form');
const durum = document.querySelector('#iletisim-form-durum');
const canSend = location.protocol === 'https:' &&
  !['localhost','127.0.0.1','[::1]'].includes(location.hostname) && !form.hasAttribute('data-netlify');
let gonderiliyor = false;
const attempted = new Set();

if (!canSend && contactEmail) {
  document.querySelector('#iletisim-demo').textContent =
    'Formu doldur; e-posta uygulaman hazır bir taslakla açılır.';
}
const sayac = document.querySelector('#iletisim-sayac');
const alanlar = ['ad', 'eposta', 'konu', 'mesaj'].map((ad) => ({
  ad,
  girdi: document.getElementById('iletisim-' + ad),
  hata: document.getElementById('iletisim-' + ad + '-hata')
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
    delete durum.dataset.durum;
  });
}

function gonderimMesaji(metin, tur = 'bilgi') {
  durum.dataset.durum = tur;
  durum.textContent = metin;
}

function formVerisi() {
  const veri = new FormData(form);
  for (const field of alanlar) veri.set(field.girdi.name, field.girdi.value.trim());
  return veri;
}

const gonderDugmesi = form.querySelector('button[type="submit"]');

form.addEventListener('submit', async (olay) => {
  olay.preventDefault();
  if (gonderiliyor) return;
  const gecersiz = alanlar.filter((alan) => !dogrula(alan));
  if (gecersiz.length) {
    gonderimMesaji(gecersiz.length + ' alanı düzeltmen gerekiyor.', 'hata');
    gecersiz[0].girdi.focus();
    return;
  }
  const veri = formVerisi();
  if (String(veri.get('bot-field') || '').trim()) {
    gonderimMesaji('Mesaj gönderilemedi. Alanları kontrol edip yeniden deneyebilirsin.', 'hata');
    return;
  }
  if (!canSend) {
    if (!contactEmail) {
      gonderimMesaji('Mesaj şu an gönderilemiyor. Lütfen daha sonra yeniden dene.', 'hata');
      return;
    }
    const subject = 'Odak 10,5 – ' + veri.get('subject');
    const body = `Ad soyad: ${veri.get('name')}\nE-posta: ${veri.get('email')}\n\n${veri.get('message')}`;
    location.href = `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    gonderimMesaji('E-posta uygulaman açıldı; mesajını oradan gönderebilirsin.');
    return;
  }
  const payload = JSON.stringify({
    name: veri.get('name'), email: veri.get('email'), subject: veri.get('subject'),
    message: veri.get('message'), botField: String(veri.get('bot-field') || '')
  });
  gonderiliyor = true;
  gonderDugmesi.disabled = true;
  const eskiMetin = gonderDugmesi.textContent;
  gonderDugmesi.textContent = 'Gönderiliyor…';
  gonderimMesaji('Mesaj gönderiliyor…');
  try {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    const fingerprint = Array.from(new Uint8Array(hash)).join('.');
    if (attempted.has(fingerprint)) {
      gonderimMesaji('Bu mesajı zaten gönderdin. Yeni bir mesaj yazabilirsin.', 'hata');
      return;
    }
    attempted.add(fingerprint);
    const yanit = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      credentials: 'same-origin',
      redirect: 'error',
      referrerPolicy: 'same-origin',
      signal: AbortSignal.timeout(15_000)
    });
    if (!yanit.ok) {
      attempted.delete(fingerprint);
      gonderimMesaji(yanit.status === 429 ?
        'Kısa sürede çok fazla mesaj gönderildi. Biraz bekleyip yeniden dene; yazdıkların formda duruyor.' :
        yanit.status >= 500 ?
        'Mesajın şu an gönderilemedi. Yazdıkların formda duruyor; biraz sonra yeniden dene.' :
        'Mesajın gönderilemedi. Alanları kontrol edip yeniden dene.', 'hata');
      return;
    }
    form.reset();
    sayaciGuncelle();
    gonderimMesaji('Mesajın bize ulaştı! E-posta adresine onay bilgisi gönderdik; en kısa sürede dönüş yapacağız.', 'basari');
  } catch {
    attempted.clear();
    gonderimMesaji('Gönderim sonucu doğrulanamadı. Yazdıkların formda duruyor; bağlantını kontrol edip yeniden dene.', 'hata');
  } finally {
    gonderiliyor = false;
    gonderDugmesi.disabled = false;
    gonderDugmesi.textContent = eskiMetin;
  }
});

form.querySelector('fieldset').disabled = false;
sayaciGuncelle();
