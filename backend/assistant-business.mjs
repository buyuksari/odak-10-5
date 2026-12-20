import { pricing, formatPrice } from '../js/business-pricing.js';

export const business = Object.freeze({
  status: 'Odak 10,5, Bandırma, Balıkesir için 7/24 açık çalışma kütüphanesi ve kafedir.',
  hours: 'Haftanın 7 günü, 24 saat açık. Gece ve gece yarısını aşan rezervasyonlar desteklenir. Tek rezervasyon en fazla dört saattir.',
  pricing: {
    passes: pricing.passes.map(({ label, amount }) => label + ' ' + formatPrice(amount)),
    memberships: pricing.memberships.map(({ label, amount }) => label + ' ' + formatPrice(amount)),
    terms: pricing.terms,
  },
  smoking: 'Açık bahçede sigara içilebilir. Kapalı alanlarda sigara kullanılamaz.',
  refreshments: 'İçecek satışı zemin kattaki kafede yapılır. İçecekler bütün katlarda ve bahçede tüketilebilir.',
  menu: 'Ayrıntılı menü doğrulanmış bilgi kaynağında yok. Menü için Keşfet sayfasına yönlendir ve rezervasyonda yardımcı olmayı teklif et. Giriş ve üyelik tarifesi menüden ayrıdır.',
  equipment: 'Grup çalışma ve toplantı odalarında projeksiyon vardır. Sunum provası ve grup projelerine uygundur.',
  services: [
    '1. katta YKS/KPSS deneme oturumları (tekli 140 TL, 4’lü paket 480 TL) ve 4 adet ses yalıtımlı projeksiyonlu grup/toplantı odası (saatlik 320 TL, 5 saatlik paket 1.400 TL) sunulur.',
    '2. katta 60 adet kişisel şifreli eşya dolabı bulunur (aylık 30 gün 350 TL).',
  ],
  participation: 'Farklı katılımcılara ayrı başlangıç veya bitiş saatleri yok. Aynı grup için toplam kişi sayısı ortak aralığın başından ayırtılabilir.',
  reservations: [
    'En çok dört saat. Sessiz çalışma alanı yalnızca bireysel. Kişi başına aynı gün bir rezervasyon.',
    'Kişisel bilgiler klasik formda alınır. Uygunluk sorgusu yer tutmaz; talepler yönetici onayı gerektirir.',
  ],
});
export const areaDescriptions = Object.freeze({
  bahce: '15 kişilik ortak açık alan',
  zemin: '30 kişilik ortak iç mekân; kahve ve rahat çalışma',
  bir: 'Beş ortak masa, her biri altı kişilik; bireysel kullanım mümkün',
  toplanti: 'Dört projeksiyonlu özel toplantı odası; oda kapasitesi güncel envanterden gelir',
  iki: '40 tek kişilik masa; sessiz, bireysel çalışma',
});
