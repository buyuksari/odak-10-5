import { sharedAreas } from './reservation-rules.js';
export const sinirlar = { enAzSaat: 0.5, enCokSaat: 4, saatAdimi: 0.5, enCokKisi: 30 };
const yerler = (onEk, adet, kisi) => Array.from({ length: adet }, (_, index) => ({
  kod: onEk + '-' + String(index + 1).padStart(2, '0'), kisi
}));
export const alanlar = {
  bahce: { ad: 'Bahçe', yerler: yerler('B', 1, 15) },
  zemin: { ad: 'Kafe alanı', yerler: yerler('Z', 1, 30) },
  toplanti: { ad: 'Toplantı odaları', yerler: yerler('T', 3, 6) },
  bir: { ad: 'Grup masaları', yerler: yerler('G', 5, 6) },
  iki: { ad: 'Sessiz çalışma alanı', yerler: yerler('S', 55, 1) },
};

const dakika = 60_000;
export const tarihDegeri = (tarih) => [
  tarih.getFullYear(), tarih.getMonth() + 1, tarih.getDate()
].map((parca) => String(parca).padStart(2, '0')).join('-');
export const saatDegeri = (tarih) => [
  tarih.getHours(), tarih.getMinutes()
].map((parca) => String(parca).padStart(2, '0')).join(':');
export const bitisZamani = (basla, sure) => new Date(+basla + sure * 60 * dakika);

export function ornekDoluluk(simdi) {
  const yarin = new Date(simdi);
  yarin.setDate(yarin.getDate() + 1);
  yarin.setHours(10, 0, 0, 0);
  return alanlar.bir.yerler.map(({ kod }) => ({ kod, kisi:6, basla: yarin, bitis: bitisZamani(yarin, 2) }));
}

export function ata(plan, kayitlar) {
  const adaylar = alanlar[plan.alan].yerler.filter(({ kisi }) => kisi >= plan.kisi);
  if (!adaylar.length) return { neden: 'kapasite' };
  const yer = adaylar.find(({ kod, kisi }) => {
    const overlapping = kayitlar.filter((record) => record.kod === kod && plan.basla < record.bitis && record.basla < plan.bitis);
    if (!sharedAreas.has(plan.alan)) return overlapping.length === 0;
    const points = [plan.basla, ...overlapping.map((record) => record.basla).filter((start) => start > plan.basla)];
    return points.every((at) => plan.kisi + overlapping.reduce((used, record) =>
      used + (record.basla <= at && record.bitis > at ? record.kisi : 0), 0) <= kisi);
  });
  return yer ? { yer } : { neden: 'cakisma' };
}

export function alternatifler(plan, kayitlar) {
  const baskaAlan = Object.keys(alanlar).find((alan) =>
    alan !== plan.alan && ata({ ...plan, alan }, kayitlar).yer
  );
  const sonuc = baskaAlan ? [{ ...plan, alan: baskaAlan }] : [];
  for (let adim = 1; adim <= 48; adim += 1) {
    const basla = new Date(+plan.basla + adim * 30 * dakika);
    const yeni = { ...plan, basla, bitis: bitisZamani(basla, plan.sure) };
    if (ata(yeni, kayitlar).yer) {
      sonuc.push(yeni);
      break;
    }
  }
  return sonuc;
}
