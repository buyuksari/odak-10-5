import { pricing, formatPrice } from './business-pricing.js';
import { urunler } from './urunler-data.js?v=katalog-7';

const liste = document.querySelector('#urun-listesi');
const filtreler = document.querySelector('.urun-filtreleri');
const sonuc = document.querySelector('#urun-sonuc');
const dialog = document.querySelector('#urun-detay');
const kapat = dialog.querySelector('.urun-detay-kapat');
const detayResmi = dialog.querySelector('img');
const detayAd = dialog.querySelector('#urun-detay-baslik');
const detayAciklama = dialog.querySelector('.urun-detay-aciklama');
const detayIcerik = dialog.querySelector('.urun-detay-icerik');
const detayNot = dialog.querySelector('.urun-detay-not');
const detayFiyat = dialog.querySelector('.urun-detay-fiyat');
const detayBaglanti = dialog.querySelector('.urun-detay-baglanti');
const urunIndeksi = new Map(urunler.map((urun) => [urun.id, urun]));

function fiyatListesi(baslik, prices) {
  const section = document.createElement('details');
  section.open = true;
  const heading = document.createElement('summary');
  const list = document.createElement('dl');
  heading.textContent = baslik;
  for (const { label, amount } of prices) {
    const row = document.createElement('div');
    const name = document.createElement('dt');
    const price = document.createElement('dd');
    name.textContent = label;
    price.textContent = formatPrice(amount);
    row.append(name, price);
    list.append(row);
  }
  section.append(heading, list);
  return section;
}

function gorselAyarla(resim, urun) {
  resim.src = 'assets/images/urunler/' + urun.gorsel;
  resim.alt = urun.alt;
}

const gruplar = [...liste.querySelectorAll('.urun-grubu')];

function filtrele(kategori) {
  filtreler.querySelectorAll('button').forEach((dugme) => {
    dugme.setAttribute('aria-pressed', String(dugme.dataset.kategori === kategori));
  });

  let gorunen = 0;
  for (const bolum of gruplar) {
    const goster = kategori === 'tumu' || kategori === bolum.dataset.kategori;
    bolum.hidden = !goster;
    if (goster) gorunen += bolum.querySelectorAll('[data-urun]').length;
  }
  sonuc.textContent = gorunen + ' sonuç';
}

filtreler.addEventListener('click', (olay) => {
  const dugme = olay.target.closest('button[data-kategori]');
  if (dugme) filtrele(dugme.dataset.kategori);
});

liste.addEventListener('click', (olay) => {
  const kart = olay.target.closest('[data-urun]');
  if (!kart || dialog.open || kart.querySelector('button').hidden) return;

  const urun = urunIndeksi.get(kart.dataset.urun);
  gorselAyarla(detayResmi, urun);
  detayAd.textContent = urun.ad;
  detayAciklama.textContent = urun.aciklama;
  detayIcerik.replaceChildren(...urun.icerik.map((deger) => {
    const oge = document.createElement('li');
    oge.textContent = deger;
    return oge;
  }));
  detayNot.textContent = urun.not;
  detayFiyat.hidden = urun.id !== 'g04' && !urun.ornekFiyatlar && !urun.fiyat;
  if (urun.id === 'g04') {
    const kosullar = document.createElement('p');
    kosullar.textContent = pricing.terms;
    detayFiyat.replaceChildren(
      fiyatListesi('Tek giriş paketleri · Güncel tarife', pricing.passes),
      fiyatListesi('Üyelikler · Güncel tarife', pricing.memberships),
      kosullar,
    );
  } else if (urun.ornekFiyatlar) {
    detayFiyat.replaceChildren(fiyatListesi('Güncel tarife', urun.ornekFiyatlar));
  } else {
    detayFiyat.textContent = urun.fiyat || '';
  }
  const kat = urun.kategori === 'katlar';
  detayBaglanti.href = kat ? 'rezervasyon.html' : 'iletisim.html';
  detayBaglanti.textContent = kat ? 'Rezervasyon Yap' : 'Bilgi Al';

  // Görsele fareyle tıklansa bile tarayıcı kapanışta odağı kartın düğmesine döndürür.
  kart.querySelector('button').focus({ preventScroll: true });
  dialog.showModal();
  dialog.scrollTop = 0;
});

kapat.addEventListener('click', () => dialog.close());

// closedby desteklenmeyen tarayıcılarda yalnız panel dışında başlayan ve biten işaretçi kapanışı tetikler.
if (!('closedBy' in dialog)) {
  let disaridaBasladi = false;
  const noktaDisarida = (olay) => {
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return olay.clientX < left || olay.clientX > right || olay.clientY < top || olay.clientY > bottom;
  };
  dialog.addEventListener('pointerdown', (olay) => {
    disaridaBasladi = noktaDisarida(olay);
  });
  dialog.addEventListener('pointerup', (olay) => {
    if (disaridaBasladi && noktaDisarida(olay)) dialog.close();
    disaridaBasladi = false;
  });
  dialog.addEventListener('pointercancel', () => { disaridaBasladi = false; });
}

// Modalın etkileşimli öğeleri arasında klavye odağı döngüde kalır.
dialog.addEventListener('keydown', (olay) => {
  if (olay.key !== 'Tab') return;
  const ilk = kapat;
  const son = detayBaglanti;
  if (olay.shiftKey && document.activeElement === ilk) {
    olay.preventDefault();
    son.focus();
  } else if (!olay.shiftKey && document.activeElement === son) {
    olay.preventDefault();
    ilk.focus();
  }
});

filtrele('tumu');
liste.querySelectorAll('button').forEach((dugme) => { dugme.hidden = false; });
filtreler.hidden = false;
function tarifeBaglantisiniAc() {
  if (location.hash !== '#fiyat-tarifesi' || dialog.open) return;
  filtrele('tumu');
  document.querySelector('#fiyat-tarifesi button').click();
}
window.addEventListener('hashchange', tarifeBaglantisiniAc);
tarifeBaglantisiniAc();
