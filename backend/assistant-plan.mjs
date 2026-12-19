import { pricing, formatPrice } from '../js/business-pricing.js';
export const areaNames = Object.freeze({
  bahce: 'Bahçe', zemin: 'Kafe alanı', bir: 'Grup masaları', toplanti: 'Toplantı odaları', iki: 'Sessiz çalışma alanı',
});
export const fields = ['area', 'date', 'time', 'minutes', 'party', 'purpose', 'environment', 'later'];
const purposes = ['individual', 'group', 'exam', 'meeting', 'coffee'];
const environments = ['quiet', 'social', 'outdoor', 'private', 'shared'];
export const intents = ['plan', 'alternatives', 'info', 'unsupported', 'clarify'];
export const flags = ['date', 'time', 'minutes', 'party', 'area', 'staggered', 'daily', 'price'];
export const blank = () => Object.fromEntries(fields.map((field) => [field, null]));

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export function istanbul(now) {
  const p = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
}
export function validDate(date) {
  const epoch = Date.parse(date + 'T00:00:00Z');
  return typeof date === 'string' && /^20\d\d-\d\d-\d\d$/.test(date) &&
    Number.isFinite(epoch) && new Date(epoch).toISOString().startsWith(date);
}
export const validTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const validMinutes = (value) => Number.isInteger(value) && value >= 30 && value <= 240 && value % 30 === 0;
const validParty = (value) => Number.isInteger(value) && value >= 1 && value <= 30;
const valid = {
  area: (value) => Object.hasOwn(areaNames, value), date: validDate, time: validTime,
  minutes: validMinutes, party: validParty, purpose: (value) => purposes.includes(value),
  environment: (value) => environments.includes(value), later: (value) => typeof value === 'boolean',
};
const shape = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
export const validDraft = (value) => shape(value, fields) && fields.every((key) => value[key] === null || valid[key](value[key]));

export function readModel(value) {
  if (!shape(value, ['intent', 'patch', 'clear', 'flags']) || !intents.includes(value.intent) ||
      !shape(value.patch, fields) ||
      !Array.isArray(value.clear) || value.clear.length > fields.length || !value.clear.every((key) => fields.includes(key)) ||
      !Array.isArray(value.flags) || value.flags.length > flags.length || !value.flags.every((key) => flags.includes(key)))
    return null;
  const patch = { ...value.patch };
  for (const key of fields) {
    const entry = patch[key];
    if (entry === null) continue;
    if (['minutes', 'party'].includes(key)) {
      if (!Number.isSafeInteger(entry)) return null;
    } else if (key === 'later') {
      if (typeof entry !== 'boolean') return null;
    } else if (!valid[key](entry)) {
      if (!['purpose', 'environment'].includes(key) || typeof entry !== 'string' || entry.length > 60) return null;
      // Invalid optional labels cannot erase a previously accepted plan.
      patch[key] = null;
    }
  }
  return { ...value, patch };
}

const bookingFields = fields.slice(0, 5);
const what = { area: 'Hangi alanda çalışmak istersin?', date: 'Hangi gün gelmek istersin?',
  time: 'Başlangıç saatini netleştirelim. Örneğin 15.00 gibi yazabilirsin.',
  minutes: 'Ne kadar süre çalışacaksın? En fazla dört saat ayırabilirsin.',
  party: 'Toplam kaç kişi olacaksınız?' };
const areaInfo = {
  bahce: 'Bahçe, 15 kişilik ortak açık alandır.', zemin: 'Kafe alanı, 30 kişilik ortak iç mekândır.',
  bir: 'Beş ortak grup masası var. Her masa altı kişilik. Tek başına da kullanabilirsin.',
  toplanti: 'Üç ayrı toplantı odası var. Oda kapasitesi demo envanterine göre değişebilir.',
  iki: 'Sessiz katta 55 tek kişilik masa var. Bu alanda yalnızca bireysel rezervasyon yapılabilir.',
};
const startOf = (date, time) => Date.parse(date + 'T' + time + ':00+03:00');

export async function resolveTurn(previous, decision, catalog, available, now) {
  const draft = { ...previous };
  const notes = [];
  if (decision.intent === 'unsupported') return { draft, missing: [], availability: null, alternatives: [],
    reply: 'Alan bilgisi ve rezervasyon planı konusunda yardımcı olabilirim. Rezervasyon işlemleri klasik formda yapılır.' };
  for (const key of decision.clear) draft[key] = null;
  for (const key of fields) {
    const value = decision.patch[key];
    if (value !== null && valid[key](value)) draft[key] = value;
  }
  if (decision.patch.area !== null && decision.patch.environment === null) {
    draft.environment = { bahce: 'outdoor', zemin: 'social', bir: 'shared', toplanti: 'private', iki: 'quiet' }[draft.area];
  }
  for (const key of bookingFields) {
    if (decision.flags.includes(key)) draft[key] = null;
  }
  if (decision.patch.minutes !== null && !validMinutes(decision.patch.minutes)) {
    draft.minutes = null;
    notes.push('Süre 30 dakikalık adımlarla en fazla dört saat olabilir.');
  }
  if (decision.patch.party !== null && !validParty(decision.patch.party)) {
    draft.party = null;
    notes.push('Kişi sayısını 1 ile 30 arasında belirt.');
  }
  const today = istanbul(now).date;
  if (draft.date && (draft.date < today || startOf(draft.date, '00:00') > now.getTime() + 90 * 86400000)) {
    draft.date = null;
    notes.push('Önümüzdeki 90 gün içinde bir tarih seç.');
  }
  if (draft.date && draft.time && startOf(draft.date, draft.time) <= now.getTime()) {
    draft.time = null;
    notes.push('Başlangıç saati geçmişte kaldı.');
  }
  const area = catalog.find((item) => item.code === draft.area);
  if (!draft.area && draft.environment === 'quiet' && draft.party > 1)
    notes.push('Sessiz katta her rezervasyon tek kişiliktir. Grup masası veya toplantı odasını düşünebilirsin.');
  if (draft.area && (!area || (draft.party && draft.party > Number(area.max_party)))) {
    notes.push(draft.area === 'iki' ? 'Sessiz katta her rezervasyon tek kişiliktir. Grup masası veya toplantı odasını düşünebilirsin.' :
      area ? areaNames[draft.area] + ' için üst sınır ' + area.max_party + ' kişi.' : 'Bu alan şu anda seçenekler arasında görünmüyor.');
    draft.area = null;
  }
  if (decision.flags.includes('daily')) notes.push('Aynı katılımcı için aynı gün birden fazla rezervasyon yapılamaz.');
  if (decision.flags.includes('price')) notes.push('Güncel fiyat tarifesi: ' +
    [...pricing.passes, ...pricing.memberships].map(({ label, amount }) => label + ' ' + formatPrice(amount)).join(', ') +
    '. ' + pricing.terms);
  if (decision.intent === 'info' && area) notes.push(areaInfo[area.code]);
  if (draft.later || decision.flags.includes('staggered')) {
    draft.later = true;
    notes.push('Tek rezervasyonda herkes için ayrı başlangıç saati belirlenemiyor. İstersen grubun tamamı için ortak bir başlangıç seçebilir veya yalnızca kendi çalışma süreni planlayabilirsin.');
    return { draft, missing: ['participation'], availability: null, alternatives: [],
      reply: notes.join(' ') + ' Hangisi sana uygun?' };
  }
  const missing = bookingFields.filter((key) => draft[key] === null || decision.flags.includes(key));
  let availability = null;
  const alternatives = [];
  if (!missing.length && decision.intent !== 'info' && !decision.flags.includes('daily')) {
    const plan = Object.fromEntries(bookingFields.map((key) => [key, draft[key]]));
    availability = { available: await available(plan), checkedAt: new Date().toISOString() };
    if (availability.available) notes.push(areaNames[draft.area] + ' ' + draft.time +
      ' için uygun görünüyor. Henüz yer ayrılmadı. Taslağı klasik forma aktarabilirsin.');
    else {
      notes.push('Bu plan için uygun yer bulunamadı.');
      const candidates = catalog.filter((item) => item.code !== draft.area && item.max_party >= draft.party &&
        (draft.environment !== 'quiet' || item.code === 'iki') &&
        (draft.environment !== 'outdoor' || item.code === 'bahce') &&
        (draft.environment !== 'private' || item.code === 'toplanti')).slice(0, 3);
      for (const candidate of candidates) {
        if (await available({ ...plan, area: candidate.code })) alternatives.push({ ...plan, area: candidate.code });
      }
      if (alternatives.length) notes.push('Aynı saat için aşağıdaki alanları kontrol ettim.');
      else notes.push('İstersen farklı bir başlangıç saati deneyelim.');
    }
  } else if (missing.length && decision.intent !== 'info' && !decision.flags.includes('daily')) {
    const priority = missing.find((key) => decision.flags.includes(key)) || (draft.time && !draft.date ? 'date' : null);
    if (!priority && draft.area && missing.includes('date') && missing.includes('time')) {
      notes.push(areaNames[draft.area] + ' üzerinden ilerleyelim. Hangi gün ve saat sana uygun?');
    } else notes.push(what[priority || missing[0]]);
    if (priority) missing.splice(0, 0, ...missing.splice(missing.indexOf(priority), 1));
  }
  return { draft, missing, availability, alternatives, reply: notes.join(' ') || 'Planı görmek için alan ve zaman bilgilerini paylaşabilirsin.' };
}
