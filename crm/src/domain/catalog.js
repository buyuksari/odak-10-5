/**
 * Odak 10,5 ürün kataloğu (23 kalem). Tüm fiyatlar KURUŞ cinsinden tamsayıdır.
 * - revenueType: 'deposit' olanlar gelir değil yükümlülüktür (net satışa katılmaz).
 * - membershipDays: satışı bir Memberships kaydı açar.
 * - recurring: MRR hesabına giren aylık yinelenen ürünler.
 */
export const CATEGORIES = Object.freeze({
  ENTRY: 'Giriş & Üyelik',
  SPACE: 'Özel Alan, Dolap & Deneme',
  CAFE: 'Kafe',
});

const item = (id, name, category, priceKurus, extra = {}) =>
  Object.freeze({ id, name, category, priceKurus, revenueType: 'sale', active: true, ...extra });

export const CATALOG = Object.freeze([
  item('PRD-GIR-01', 'Günlük Geçiş', CATEGORIES.ENTRY, 12000),
  item('PRD-GIR-02', 'Gece Geçişi 23.00-07.00', CATEGORIES.ENTRY, 10000),
  item('PRD-GIR-03', 'Haftalık Paket', CATEGORIES.ENTRY, 65000, { membershipDays: 7 }),
  item('PRD-GIR-04', 'Aylık Standart Üyelik', CATEGORIES.ENTRY, 195000, { membershipDays: 30, recurring: true }),
  item('PRD-GIR-05', 'Sınav Dönemi 15 Günlük Paket', CATEGORIES.ENTRY, 115000, { membershipDays: 15 }),
  item('PRD-GIR-06', 'Kurucu Üyelik Depozitosu', CATEGORIES.ENTRY, 50000, { revenueType: 'deposit' }),
  item('PRD-GIR-07', 'Giriş + Çay Paketi', CATEGORIES.ENTRY, 15000),
  item('PRD-GIR-08', 'Giriş + Filtre Kahve Paketi', CATEGORIES.ENTRY, 18000),
  item('PRD-GIR-09', 'Giriş + Özel Kahve Paketi', CATEGORIES.ENTRY, 22000),

  item('PRD-ALN-01', 'Yalıtımlı Grup Odası 1 Saat', CATEGORIES.SPACE, 32000, { floor: 2 }),
  item('PRD-ALN-02', 'Grup Odası 5 Saatlik Paket', CATEGORIES.SPACE, 140000, { floor: 2 }),
  item('PRD-ALN-03', 'Aylık Şifreli Dolap', CATEGORIES.SPACE, 35000, { floor: 3, membershipDays: 30, recurring: true }),
  item('PRD-ALN-04', 'Tekli YKS/KPSS Deneme Oturumu', CATEGORIES.SPACE, 14000, { floor: 2 }),
  item('PRD-ALN-05', "4'lü Deneme Paketi", CATEGORIES.SPACE, 48000, { floor: 2 }),

  item('PRD-KAF-01', 'Filtre Kahve', CATEGORIES.CAFE, 9000, { floor: 1 }),
  item('PRD-KAF-02', 'Americano', CATEGORIES.CAFE, 10000, { floor: 1 }),
  item('PRD-KAF-03', 'Latte/Cappuccino', CATEGORIES.CAFE, 12000, { floor: 1 }),
  item('PRD-KAF-04', 'Büyük Demleme Çay', CATEGORIES.CAFE, 4500, { floor: 1 }),
  item('PRD-KAF-05', 'Soğuk Kahve', CATEGORIES.CAFE, 13500, { floor: 1 }),
  item('PRD-KAF-06', 'Tost/Sandviç', CATEGORIES.CAFE, 14500, { floor: 1 }),
  item('PRD-KAF-07', 'Brownie/Kurabiye', CATEGORIES.CAFE, 9500, { floor: 1 }),
  item('PRD-KAF-08', 'Ev Yapımı Limonata', CATEGORIES.CAFE, 9500, { floor: 1 }),
  item('PRD-KAF-09', 'Tereyağlı Kruvasan', CATEGORIES.CAFE, 11000, { floor: 1 }),
]);

export const getProduct = (id) => CATALOG.find((p) => p.id === id) ?? null;
