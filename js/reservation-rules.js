export { contactEmail } from './contact-settings.js';
export const cancellationMessage = 'Bu rezervasyon iptal edildi. İptal hakkında bilgi almak için ';
export const sharedAreas = new Set(['bahce','zemin','bir']);
export const bookingDays = (starts, ends) => {
  const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul',dateStyle:'short'});
  return new Set([day.format(starts),day.format(new Date(+ends - 1))]);
};
export const quietNotice = 'Sessiz çalışma alanı yalnızca bireysel kullanım içindir. Bu katta sadece 1 kişilik rezervasyon yapılabilir.';
export const durationNotice = 'Bir rezervasyon en fazla 4 saat olabilir.';
export const areaDetails = {
  bahce: 'Açık ortak alan, toplam 15 kişi. Yalnızca kişi sayın kadar yer ayrılır.',
  zemin: 'İç mekânda ortak kullanım, toplam 30 kişi. Yalnızca kişi sayın kadar yer ayrılır.',
  toplanti: 'Birinci katta 4 ayrı toplantı odası (her biri 4–6 kişilik).',
  bir: '5 ortak masa, her biri 6 kişilik. Birlikte gelenler aynı masada kalır. Bireysel rezervasyon da yapılabilir.',
  iki: '40 tek kişilik masa, yalnızca bireysel rezervasyon.',
};
export function identityValue(channel, value) {
  if (channel === 'email') return value.trim().toLowerCase();
  const digits = value.replace(/\D/g, '');
  if (/^0\d{10}$/.test(digits)) return '9' + digits;
  if (/^\d{10}$/.test(digits)) return '90' + digits;
  return digits.replace(/^00/, '');
}
