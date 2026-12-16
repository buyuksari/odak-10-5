const dateTime = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
const date = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' });

export const fmtDateTime = (iso) => (iso ? dateTime.format(new Date(iso)) : '—');
export const fmtDate = (iso) => (iso ? date.format(new Date(iso)) : '—');
export const lower = (text) => String(text ?? '').trim().toLocaleLowerCase('tr');

/** "12,50" -> 1250; geçersizse null. */
export function parseTL(text) {
  const clean = String(text).trim().replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}
