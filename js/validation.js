import { durationNotice, quietNotice } from './reservation-rules.js';
import { alanlar, bitisZamani, saatDegeri, sinirlar, tarihDegeri } from './reservation-data.js';

export function zamanDogrula(veri, simdi) {
  const hatalar = {};
  const { alan, tarih, saat } = veri;
  const sure = Number(veri.sure);
  const kisi = Number(veri.kisi);
  const basla = new Date(tarih + 'T' + saat);

  if (!tarih) hatalar.tarih = 'Tarih seç.';
  else if (tarih < tarihDegeri(simdi)) hatalar.tarih = 'Geçmiş bir tarih seçemezsin.';
  if (!saat) hatalar.saat = 'Başlangıç saati seç.';
  else if (tarih && (!Number.isFinite(+basla) || saatDegeri(basla) !== saat)) hatalar.saat = 'Geçerli bir yerel saat seç.';
  else if (tarih && !hatalar.tarih && basla <= simdi) hatalar.saat = 'Başlangıç saati gelecekte olmalı.';
  if (sure < sinirlar.enAzSaat || sure > sinirlar.enCokSaat || sure % sinirlar.saatAdimi !== 0) {
    hatalar.sure = sure > sinirlar.enCokSaat ? durationNotice : '0,5 ile 4 saat arasında, yarım saatlik bir süre gir.';
  }
  const max = alanlar[alan] ? Math.max(...alanlar[alan].yerler.map((yer) => yer.kisi)) : sinirlar.enCokKisi;
  if (!Number.isInteger(kisi) || kisi < 1 || kisi > max) {
    hatalar.kisi = alan === 'iki' ? quietNotice : 'Bu alan için 1 ile ' + max + ' arasında tam sayı gir.';
  }
  const plan = Object.keys(hatalar).length === 0 && Object.hasOwn(alanlar, alan)
    ? { alan, basla, bitis: bitisZamani(basla, sure), sure, kisi } : null;
  return { hatalar, plan };
}

export function iletisimDogrula(ad, ulasim) {
  const hatalar = {};
  if (!/\p{L}+.*\s+.*\p{L}/u.test(ad.trim())) hatalar.ad = 'Adını ve soyadını gir.';
  const deger = ulasim.trim();
  const telefon = /^\+?[\d\s().-]+$/.test(deger) && /^\d{10,15}$/.test(deger.replace(/\D/g, ''));
  const eposta = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(deger);
  if (!telefon && !eposta) hatalar.ulasim = 'Geçerli bir telefon numarası veya e-posta adresi gir.';
  return hatalar;
}
