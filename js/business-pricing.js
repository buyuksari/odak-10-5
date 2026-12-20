export const pricing = Object.freeze({
  passes: [
    { label: 'Günlük geçiş (içecek hariç)', amount: 120 },
    { label: 'Gece geçişi (23.00–07.00)', amount: 100 },
    { label: 'Giriş + çay paketi', amount: 150 },
    { label: 'Giriş + filtre kahve paketi', amount: 180 },
    { label: 'Giriş + özel kahve paketi', amount: 220 },
  ],
  memberships: [
    { label: 'Haftalık paket (7 gün)', amount: 650 },
    { label: 'Sınav dönemi paketi (15 gün)', amount: 1150 },
    { label: 'Aylık standart üyelik (30 gün)', amount: 1950 },
    { label: 'Kurucu üyelik depozitosu (iade edilebilir)', amount: 500 },
  ],
  terms: 'Ücretler kişi başıdır. Saatlik çalışma ücreti yoktur; giriş paketi veya üyelik seçilir, ödeme girişte yapılır.',
});

const amountFormat = new Intl.NumberFormat('tr-TR');
export const formatPrice = (amount) => amountFormat.format(amount) + ' TL';
