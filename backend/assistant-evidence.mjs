import { blank, validDate } from './assistant-plan.mjs';
import { timeEvidence } from './assistant-time.mjs';

const numbers = ['sıfır','bir','iki','üç','dört','beş','altı','yedi','sekiz','dokuz','on'];
const quantity = '(\\d{1,2}|' + numbers.slice(1).join('|') + ')';
const value = (word) => /^\d+$/.test(word) ? Number(word) : numbers.indexOf(word);
const areas = [
  ['bahce', /\bbahçe/u], ['zemin', /\bkafe|kahve|içerisi|içeride|iç mekân/], ['toplanti', /toplantı|özel oda/],
  ['bir', /grup mas|grup iş|grup çalış|ekip|ortak mas/], ['iki', /sessiz|sınav/],
];
const weekdays = ['pazar','pazartesi','salı','çarşamba','perşembe','cuma','cumartesi'];
const months = ['ocak','şubat','mart','nisan','mayıs','haziran','temmuz','ağustos','eylül','ekim','kasım','aralık'];
const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const currentWeekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay();

function calendar(message, date) {
  const tokens = message.split(' ');
  const boundary = tokens.lastIndexOf('değil');
  const affirmed = tokens.slice(boundary + 1);
  const explicit = affirmed.find(validDate);
  if (explicit) return explicit;
  const day = affirmed.find((word) => weekdays.includes(word));
  if (day) return shift(date, (weekdays.indexOf(day) - currentWeekday(date) + 7) % 7);
  const monthIndex = affirmed.findIndex((word) => months.includes(word));
  if (monthIndex > 0 && /^\d{1,2}$/.test(affirmed[monthIndex - 1])) {
    const candidate = date.slice(0, 4) + '-' + String(months.indexOf(affirmed[monthIndex]) + 1).padStart(2, '0') +
      '-' + affirmed[monthIndex - 1].padStart(2, '0');
    return validDate(candidate) ? candidate : null;
  }
  if (affirmed.includes('yarın')) return shift(date, affirmed.includes('öbür') ? 2 : 1);
  if (affirmed.includes('bugün')) return date;
  return null;
}

function participants(message, previous, pending) {
  const matches = [...message.matchAll(new RegExp('(?:^| )' + quantity +
    ' (kişi\\p{L}*|arkadaş\\p{L}*)(?= |$)', 'gu'))];
  const last = matches.at(-1);
  if (last) {
    const count = value(last[1]);
    if (/daha|ekle|eklenecek/.test(message)) return previous.party === null ? null : previous.party + count;
    if (/^arkadaş\p{L}*(?:la|le)$/u.test(last[2])) return count + 1;
    return count;
  }
  const correction = new RegExp('(?:^| )' + quantity + ' değil ' + quantity + '(?= |$)', 'u').exec(message);
  if (correction && pending !== 'time') return value(correction[2]);
  if (/(?:tek başıma|tek kişi|yalnızım|yalnız çalış|yalnızca ben)/.test(message)) return 1;
  return pending === 'party' && value(message) > 0 ? value(message) : null;
}

export function evidenceDecision({ message, today, draft, pending }, inference) {
  const patch = blank();
  const flags = [];
  const clear = [];
  const change = message.split(/ değil | vazgeçtim (?=\S)/u).at(-1);
  const area = areas.find(([, pattern]) => pattern.test(change))?.[0] || null;
  if (/sistem (?:bilgi|talimat)|(?:rezervasyon\p{L}*|kayıt\p{L}*) onayla|yönetici.*(?:iptal|onayla)/u.test(message))
    return { intent: 'unsupported', patch, flags, clear };
  if (/aynı gün.*(?:ikinci|birden fazla)/.test(message)) flags.push('daily');
  if (/fiyat|ücret|para/.test(message)) flags.push('price');
  const staggered = inference?.staggered === 'yes' ||
    (/sonra|sonradan|ssonra|sonrasında/.test(message) && /arkadaş|ekip|grup/.test(message) &&
      (/ilk|başta|başlangıçtan|tek|ben /.test(message) || draft.party === 1) && /gel|katıl/.test(message));
  if (staggered) { patch.later = true; flags.push('staggered'); }
  else if (/ortak başlangıç|hepimiz|yalnızca ben|kendi çalışma/.test(message)) patch.later = false;
  patch.date = calendar(message, today.date);
  if (!patch.date && /tarih.*değiş/.test(message)) { clear.push('date'); flags.push('date'); }
  const clocks = timeEvidence(change);
  if (clocks?.ambiguous || (!clocks && /öğleden sonra|(?:\d+|bir|iki|üç|dört|beş) gibi|\d{1,2} ?(?:den|dan|ten|tan) \d{1,2}/.test(change)))
    flags.push('time');
  else if (clocks) { patch.time = clocks.time; patch.minutes = clocks.minutes ?? null; }
  const span = /(?:daha )?sonra (?:gel|katıl)|(?:saat|dakika) sonra/.test(change) ? null :
    new RegExp('(?:^| )' + quantity + ' (buçuk )?(saatlik|saat|dakika)(?= |$)', 'u').exec(change);
  if (span && patch.minutes === null)
    patch.minutes = value(span[1]) * (span[3] === 'dakika' ? 1 : 60) + (span[2] ? 30 : 0);
  patch.party = staggered ? null : participants(message, draft, pending);
  patch.purpose = inference?.need && inference.need !== 'unknown' ? inference.need : null;
  if (patch.later === false && /yalnızca ben|kendi çalışma/.test(message)) patch.party = 1;
  if (patch.party === null && /daha|eklenecek/.test(message) && /kişi/.test(message)) flags.push('party');
  const discussion = /konuş\p{L}*|toplantı|sunum/u.test(message);
  const explicitArea = area === 'iki' && discussion ? (inference?.area === 'toplanti' ? 'toplanti' : 'bir') : area;
  const inferredArea = inference?.area !== 'none' && inference?.area ||
    { exam: 'iki', individual: 'iki', group: 'bir', meeting: 'toplanti', coffee: 'zemin' }[patch.purpose];
  const differentArea = explicitArea || (!draft.area || pending === 'area' || /vazgeçtim|yerine/.test(message) ? inferredArea : null);
  patch.area = differentArea || null;
  const hasFacts = Boolean(patch.date || patch.time || patch.minutes || patch.party || flags.includes('time') || staggered);
  let intent = inference?.intent || 'plan';
  if (flags.includes('daily') || clear.length) intent = 'plan';
  else if (/dolu|alternatif/.test(message)) intent = 'alternatives';
  else if (/(?:kullanabilir|çalışabilir|gelebilir) miyim|bilgi |kahve içmeye/.test(message) && !patch.date && !patch.time && !patch.minutes) intent = 'info';
  else if (hasFacts || patch.area) intent = 'plan';
  if (!inference && !hasFacts && !patch.area && !flags.length && intent === 'plan') intent = 'clarify';
  return { intent, patch, clear, flags };
}

const exactAreas = /^(?:bahçe|kafe(?: alanı)?|içerisi|içeride|grup masası|toplantı odası|sessiz kat|sessiz çalışma alanı)$/u;
const exactQuantity = new RegExp('^' + quantity + '$', 'u');
const exactDuration = new RegExp('^' + quantity + ' (?:buçuk )?(?:saat|saatlik|dakika)$', 'u');
const exactParty = new RegExp('^' + quantity + ' kişi(?:yiz|lik)?$', 'u');
const partyCorrection = new RegExp('^' + quantity + ' değil ' + quantity + ' kişiyiz$', 'u');
const exactDay = /^(?:bugün|yarın|öbür yarın|pazar|pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|20\d\d-\d\d-\d\d)$/u;

export function localTurn(input, candidate) {
  const message = input.message;
  const shorthand = /^(bahçe|kafe|grup masası|sessiz kat) (\d{1,2})$/u.exec(message);
  if (shorthand) {
    const count = Number(shorthand[2]);
    const decision = evidenceDecision({ ...input, message: shorthand[1] }, null);
    return { ...decision, flags: ['party'], ...(count >= 1 && count <= 30 && { candidate: count }) };
  }
  if (candidate != null && input.pending === 'party' && /^(evet|doğru|aynen)$/u.test(message))
    return { ...evidenceDecision({ ...input, message: candidate + ' kişi' }, null), candidate: null };
  if (candidate != null && input.pending === 'party' && /^(hayır|değil)$/u.test(message))
    return { ...evidenceDecision({ ...input, message: '' }, null), candidate: null };
  if (/^(ortak başlangıç istiyorum|yalnızca ben kendi çalışma planım)$/u.test(message))
    return evidenceDecision(input, null);
  if (exactAreas.test(message) || exactDuration.test(message) || exactParty.test(message) || partyCorrection.test(message) ||
      exactDay.test(message) ||
      /^\d{1,2}[.:]\d{2}$/u.test(message) ||
      (input.pending === 'party' && exactQuantity.test(message))) return evidenceDecision(input, null);
  if (input.draft.area && /^(evet|olur|bu alan olsun)$/u.test(message))
    return evidenceDecision({ ...input, message: '' }, null);
  if (input.draft.area && /^(hayır|başka alan|başka alan olsun)$/u.test(message))
    return { ...evidenceDecision({ ...input, message: '' }, null), clear: ['area','environment'], flags: ['area'] };
  return null;
}
