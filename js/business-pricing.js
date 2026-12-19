export const pricing = Object.freeze({
  passes: [
    { label: 'Tek giriş + çay', amount: 150 },
    { label: 'Tek giriş + filtre kahve', amount: 180 },
    { label: 'Tek giriş + özel kahve', amount: 220 },
  ],
  memberships: [
    { label: 'Aylık üyelik', amount: 2750 },
    { label: '3 aylık üyelik', amount: 7500 },
    { label: '6 aylık üyelik', amount: 13500 },
    { label: 'Yıllık üyelik', amount: 24000 },
  ],
  terms: 'Ücretler kişi başıdır. Rezervasyon süresi, kat ve gece-gündüz farkı fiyatı değiştirmez. Saatlik ücretlendirme yoktur. Ödeme girişte yapılır.',
});

const amountFormat = new Intl.NumberFormat('tr-TR');
export const formatPrice = (amount) => amountFormat.format(amount) + ' TL';
