import { reservationError, focusReservationField } from './reservation-errors.js';
import { alternatifler, alanlar, ata, ornekDoluluk, saatDegeri, sinirlar, tarihDegeri } from './reservation-data.js';
import { zamanDogrula } from './validation.js';
import { alanOner } from './assistant.js';

import { participantsUi } from './reservation-participants.js';
import { bookingDays, durationNotice, quietNotice } from './reservation-rules.js';

const id = (deger) => document.getElementById(deger);
const form = id('rez-form');
const participants = participantsUi();
const uygulama = id('rez-uygulama');
const bolumler = [...form.querySelectorAll('[data-adim]')];
const adlar = ['Çalışma alanı', 'Zaman ve kişi sayısı', 'İletişim bilgisi', 'Ön izleme'];
const zamanAlanlari = ['tarih', 'saat', 'sure', 'kisi'];
const gorunenTarih = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const sayi = new Intl.NumberFormat('tr-TR');
const demoKayitlari = ornekDoluluk(new Date());
const oturumKayitlari = [];
let adim = 0;
let yontem = 'klasik';
let etkinKayit = null;

const paketAdlari = { cay: 'Giriş + Çay (150 TL)', filtre: 'Giriş + Filtre Kahve (180 TL)', ozel: 'Giriş + Özel Kahve (220 TL)' };
function paketNotunuUygula() {
  const anahtar = new URLSearchParams(location.search).get('paket');
  const paket = Object.hasOwn(paketAdlari, anahtar) ? paketAdlari[anahtar] : null;
  const not = document.getElementById('rez-mod-notu');
  if (paket && not) not.textContent = `Seçilen giriş paketi: ${paket} · Ödeme girişte yapılır, saatlik ücret yoktur. Seçtiğin alana göre en uygun masa otomatik atanır.`;
}
paketNotunuUygula();

function takvimiSinirla() {
  const simdi = new Date();
  id('tarih').min = tarihDegeri(simdi);
  const sonrakiDakika = new Date(+simdi + 60_000);
  id('saat').min = id('tarih').value === id('tarih').min && tarihDegeri(sonrakiDakika) === id('tarih').min
    ? saatDegeri(sonrakiDakika) : '';
}

function alanSec(alan) {
  form.elements.alan.value = alan;
  const input = id('kisi');
  const adjusted = alan === 'iki' && Number(input.value) > 1;
  input.max = alanlar[alan] ? Math.max(...alanlar[alan].yerler.map((yer) => yer.kisi)) : sinirlar.enCokKisi;
  input.readOnly = alan === 'iki';
  if (alan === 'iki') input.value = '1';
  id('rez-kisi-bilgi').textContent = alan === 'iki' ? quietNotice +
    (adjusted ? ' Kişi sayısı 1 olarak güncellendi.' : '') : '';
  id('kisi-kural').textContent = alan === 'iki' ? quietNotice : 'Bu seçim için en fazla ' + input.max + ' kişi.';
  alanHatasi('');
  uygunluguTemizle();
  ozetiGuncelle();
}

function zamanVerisi() {
  return { alan: form.elements.alan.value, ...Object.fromEntries(zamanAlanlari.map((alan) => [alan, id(alan).value])) };
}

function kayitlar() {
  return demoKayitlari.concat(oturumKayitlari.filter((kayit) => kayit !== etkinKayit));
}

function ozetiGuncelle() {
  const veri = zamanVerisi();
  const { plan } = zamanDogrula(veri, new Date());
  const yer = plan && ata(plan, kayitlar()).yer;
  const ozet = {
    alan: alanlar[veri.alan]?.ad || 'Seçilmedi',
    basla: plan ? gorunenTarih.format(plan.basla) : 'Belirlenmedi',
    bitis: plan ? gorunenTarih.format(plan.bitis) : 'Belirlenmedi',
    sure: Number(veri.sure) > 0 ? sayi.format(Number(veri.sure)) + ' saat' : 'Belirlenmedi',
    kisi: Number(veri.kisi) > 0 ? veri.kisi : 'Belirlenmedi',
    yer: adim === 4 && etkinKayit ? etkinKayit.kod : yer?.kod || 'Atanmadı'
  };
  if (adim === 4 && etkinKayit) {
    ozet.basla = gorunenTarih.format(etkinKayit.basla);
    ozet.bitis = gorunenTarih.format(etkinKayit.bitis);
  }
  Object.entries(ozet).forEach(([anahtar, deger]) => {
    uygulama.querySelector('[data-ozet="' + anahtar + '"]').textContent = deger;
  });
}

function uygunluguTemizle() {
  id('rez-uygunluk').textContent = '';
  id('rez-alternatif').replaceChildren();
}

function alanHatasi(metin) {
  const first = form.elements.alan[0];
  reservationError(first, metin);
}

function hatalariGoster(alanlar, hatalar) {
  for (const alan of alanlar) reservationError(id(alan), hatalar[alan]);
  focusReservationField(id(alanlar.find((alan) => hatalar[alan])));
}

function gorunumuGuncelle(odak = false) {
  bolumler.forEach((bolum, sira) => { bolum.hidden = sira !== adim; });
  id('rez-adim').textContent = adim === 4 ? 'Ön izleme tamamlandı' : 'Adım ' + (adim + 1) + ' / 4 · ' + adlar[adim];
  id('rez-asistan').hidden = yontem !== 'asistan';
  id('rez-aktar').hidden = yontem !== 'asistan' || adim !== 1;
  id('rez-geri').hidden = adim === 0;
  id('rez-geri').textContent = adim === 4 ? 'Düzenle' : 'Geri';
  id('rez-ileri').hidden = adim === 4;
  id('rez-ileri').textContent = adim === 3 ? 'Rezervasyonu tamamla' : 'Devam et';
  id('rez-yeni').hidden = adim !== 4;
  takvimiSinirla();
  ozetiGuncelle();
  if (odak) bolumler[adim].querySelector('h2').focus();
}

function uygunluguKontrolEt(plan) {
  const sonuc = ata(plan, kayitlar());
  uygunluguTemizle();
  if (sonuc.yer) return sonuc.yer;

  id('rez-uygunluk').textContent = sonuc.neden === 'kapasite'
    ? 'Bu alanda kişi sayına uygun örnek yer yok. Kişi sayısını azaltabilir veya başka bir alan seçebilirsin.'
    : 'Uygun büyüklükteki örnek yerler bu saat aralığında dolu. Başka bir saat veya alan dene.';
  for (const secenek of alternatifler(plan, kayitlar())) {
    const dugme = document.createElement('button');
    dugme.type = 'button';
    dugme.textContent = alanlar[secenek.alan].ad + ' · ' + gorunenTarih.format(secenek.basla);
    dugme.addEventListener('click', () => {
      id('tarih').value = tarihDegeri(secenek.basla);
      id('saat').value = saatDegeri(secenek.basla);
      alanSec(secenek.alan);
      takvimiSinirla();
      id('saat').focus();
    });
    id('rez-alternatif').append(dugme);
  }
  id('rez-uygunluk').tabIndex = -1;
  id('rez-uygunluk').focus();
  return null;
}

function zamanKontrolu() {
  takvimiSinirla();
  const { hatalar, plan } = zamanDogrula(zamanVerisi(), new Date());
  hatalariGoster(zamanAlanlari, hatalar);
  return plan;
}

function iletisimKontrolu() {
  const data = participants.read();
  if (!data) return false;
  id('rez-katilimci-ozet').textContent = 'Katılımcılar: ' + data.map((person) => person.name).join(', ');
  return true;
}

function yontemSec(yeni) {
  yontem = yeni;
  uygulama.querySelector('input[name="yontem"][value="' + yeni + '"]').checked = true;
  gorunumuGuncelle();
}

form.addEventListener('submit', (olay) => {
  olay.preventDefault();
  if (adim === 0 && !form.elements.alan.value) {
    alanHatasi('Devam etmek için bir kat seç.');
    form.elements.alan[0].focus();
    return;
  }
  if (adim === 1) {
    const plan = zamanKontrolu();
    if (!plan || !uygunluguKontrolEt(plan)) return;
    participants.count(plan.kisi);
  }
  if (adim === 2 && !iletisimKontrolu()) return;
  if (adim === 3) {
    const { plan } = zamanDogrula(zamanVerisi(), new Date());
    if (!plan || !ata(plan, kayitlar()).yer) {
      adim = 1;
      gorunumuGuncelle(true);
      const gecerliPlan = zamanKontrolu();
      if (gecerliPlan) uygunluguKontrolEt(gecerliPlan);
      return;
    }
    const { yer } = ata(plan, kayitlar());
    const people = participants.read(false);
    if (!people) return;
    const identities = people.flatMap(({ channel, value, alternate }) => [channel + ':' + value,
      ...(alternate ? [(channel === 'email' ? 'phone:' : 'email:') + alternate] : [])]);
    const days = bookingDays(plan.basla,plan.bitis);
    if (oturumKayitlari.some((entry) => entry !== etkinKayit && [...entry.days].some((day) => days.has(day)) &&
      entry.identities.some((identity) => identities.includes(identity)))) {
      adim = 2;
      gorunumuGuncelle(true);
      id('rez-katilimci-hata').textContent = people.length === 1 ?
        'Aynı kişi için aynı gün içinde birden fazla rezervasyon oluşturulamaz.' :
        'Bu kişi için aynı gün içinde başka bir rezervasyon zaten mevcut.';
      return;
    }
    const kayit = { kod: yer.kod, basla: plan.basla, bitis: plan.bitis, kisi: plan.kisi, identities, days };
    if (etkinKayit) oturumKayitlari[oturumKayitlari.indexOf(etkinKayit)] = kayit;
    else oturumKayitlari.push(kayit);
    etkinKayit = kayit;
    for (const alan of ['ad', 'ulasim', 'not']) id(alan).value = '';
  }
  if (adim < 4) adim += 1;
  gorunumuGuncelle(true);
});

form.addEventListener('input', (olay) => {
  const alan = olay.target.id;
  if (alan === 'kisi' && form.elements.alan.value === 'iki' && Number(olay.target.value) > 1) alanSec('iki');
  if (olay.target.name === 'alan') {
    alanSec(olay.target.value);
  } else if (zamanAlanlari.includes(alan)) {
    takvimiSinirla();
    uygunluguTemizle();
    ozetiGuncelle();
  }
  if (id(alan + '-hata')) {
    if (zamanAlanlari.includes(alan) && olay.target.hasAttribute('aria-invalid'))
      reservationError(olay.target, zamanDogrula(zamanVerisi(), new Date()).hatalar[alan]);
  }
});

function oner(metin) {
  const onerilen = alanOner(metin);
  id('ihtiyac').value = '';
  if (onerilen.alan) alanSec(onerilen.alan);
  id('rez-yanit').textContent = onerilen.metin;
}

for (const dugme of uygulama.querySelectorAll('[data-ihtiyac]')) {
  dugme.addEventListener('click', () => oner(dugme.dataset.ihtiyac));
}
id('ihtiyac-yanitla').addEventListener('click', () => oner(id('ihtiyac').value));
id('ihtiyac').addEventListener('keydown', (olay) => {
  if (olay.key !== 'Enter' || olay.isComposing) return;
  olay.preventDefault();
  oner(id('ihtiyac').value);
});
uygulama.querySelector('.rez-yontem').addEventListener('change', (olay) => yontemSec(olay.target.value));
id('rez-aktar').addEventListener('click', () => {
  yontemSec('klasik');
  bolumler[adim].querySelector('h2').focus();
});
id('rez-geri').addEventListener('click', () => {
  adim = adim === 4 ? 1 : adim - 1;
  gorunumuGuncelle(true);
});
id('rez-yeni').addEventListener('click', () => {
  etkinKayit = null;
  form.reset();
  participants.clear();
  alanSec('');
  id('rez-yanit').textContent = '';
  uygunluguTemizle();
  adim = 0;
  gorunumuGuncelle(true);
});

Object.assign(id('sure'), { min: sinirlar.enAzSaat, max: sinirlar.enCokSaat, step: sinirlar.saatAdimi });
Object.assign(id('kisi'), { min: 1, max: sinirlar.enCokKisi, step: 1 });
id('sure-kural').textContent = durationNotice;
id('kisi-kural').textContent = 'Kapasite seçtiğin alana göre değişir.';
gorunumuGuncelle();
uygulama.inert = false;
id('rez-yukleme').hidden = true;
