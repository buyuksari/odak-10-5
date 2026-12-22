const numbers = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on'];
const number = '(\\d{1,2}|' + numbers.slice(1).join('|') + ')';
const explicit = /(?:^| )(\d{1,2})[.:](\d{2})(?= |$)/gu;
const named = new RegExp('(?:^| )(öğleden sonra|öğle|akşam|gece|sabah|saat) ' + number + '(?= |$)', 'gu');

export function timeEvidence(message) {
  const clocks = [];
  for (const match of message.matchAll(explicit)) {
    const hour = Number(match[1]), minute = Number(match[2]);
    if (hour > 23 || minute > 59) return { ambiguous: true };
    clocks.push({ index: match.index, minute: hour * 60 + minute });
  }
  let ambiguous = false;
  for (const match of message.matchAll(named)) {
    let hour = /^\d/.test(match[2]) ? Number(match[2]) : numbers.indexOf(match[2]);
    const part = match[1];
    if (hour < 13 && part === 'saat') {
      ambiguous = true;
      continue;
    }
    if (hour < 12 && (part === 'öğleden sonra' || part === 'akşam')) hour += 12;
    if (part === 'gece' && hour >= 7 && hour < 12) hour += 12;
    if (hour === 12 && part === 'gece') hour = 0;
    if (hour > 23) return { ambiguous: true };
    clocks.push({ index: match.index, minute: hour * 60 });
  }
  const midnight = /(?:^| )gece ?yarısına kadar/.exec(message);
  if (midnight) clocks.push({ index: midnight.index, minute: 0 });
  clocks.sort((a, b) => a.index - b.index);
  if (ambiguous || clocks.length > 2) return { ambiguous: true };
  if (!clocks.length) return null;
  const start = clocks[0].minute;
  const time = String(Math.floor(start / 60)).padStart(2, '0') + ':' + String(start % 60).padStart(2, '0');
  if (clocks.length === 1) return { time };
  if (!/(?:^| )(kadar|arası|arasında|ten|den|tan|dan)(?: |$)/.test(message)) return { ambiguous: true };
  return { time, minutes: (clocks[1].minute - start + 1440) % 1440 };
}

// Ajan yolunda model saati atlasa bile mesajda açıkça yazılan saat ve gün kaybolmasın diye okunur.
const hourWords = { 'on bir': 11, 'on iki': 12, bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
const hourPattern = '(?<hour>\\d{1,2}|' + Object.keys(hourWords).join('|') + ')';
const dayPart = '(?:öğleden sonra|öğlen|öğle|akşam|sabah|gece)';
const notClock = "(?!\\s*(?:\\.\\s*kat|saat|kişi|dakika|dk|gün|kat|arkadaş|tl))";
const marked = new RegExp('(?<![\\p{L}\\d])(?:(?<part>' + dayPart + ')\\s+(?:saat\\s+)?|saat\\s+)' + hourPattern +
  "(?![.:]?\\d)(?<half>\\s*buçuk)?(?:'?(?:den|dan|ten|tan|de|da|te|ta|ye|ya|e|a))?(?![\\p{L}\\d])" + notClock, 'dgu');
const suffixed = /(?<![\p{L}\d.:])(?<hour>\d{1,2})(?<half>\s*buçuk)?'?(?:den|dan|ten|tan|de|da|te|ta|ye|ya)(?![\p{L}\d])/dgu;
// "10 da geleceğim": ek ayrı yazıldıysa yalnız geliş fiiliyle birlikte saat sayılır.
const spaced = /(?<![\p{L}\d.:])(?<hour>\d{1,2})(?<half>\s*buçuk)?\s+(?:de|da|te|ta)(?=\s+(?:gel|başla|orada|ordayız|buluş))/dgu;
const written = /(?<![\p{L}\d.:])(?<hour>\d{1,2})[:.](?<minute>\d{2})(?!\d|[.:]\d)/dgu;
const lower = (text) => text.normalize('NFKC').toLocaleLowerCase('tr-TR').replace(/[’‘]/g, "'");
const affirmed = (text) => text.split(/(?<!\p{L})değil(?!\p{L})/u).at(-1);
const clockText = (minutes) => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');

export function spokenTime(raw) {
  const text = affirmed(lower(raw).replace(/\d{1,2}[./]\d{1,2}[./]\d{2,4}|20\d\d-\d\d-\d\d/g, ' '));
  if (/(?<!\p{L})(?:veya|ya da)(?!\p{L})/u.test(text)) return null;
  const found = new Map();
  for (const pattern of [written, marked, suffixed, spaced]) {
    for (const match of text.matchAll(pattern)) {
      const index = match.indices.groups.hour[0];
      if (!found.has(index)) found.set(index, match);
    }
  }
  const matches = [...found].sort(([a], [b]) => a - b);
  if (!matches.length || matches.length > 2) return null;
  if (matches.length === 2 && !/[-–]|(?<!\p{L})(?:kadar|arası|arasında|ile)(?!\p{L})|\d'?(?:den|dan|ten|tan)(?!\p{L})/u.test(text))
    return null;
  const clocks = matches.map(([index, { groups }]) => {
    let hour = hourWords[groups.hour] ?? Number(groups.hour);
    const minute = groups.minute ? Number(groups.minute) : groups.half ? 30 : 0;
    const part = groups.part || [...text.slice(0, index).matchAll(new RegExp('(?<!\\p{L})' + dayPart, 'gu'))].at(-1)?.[0];
    if (hour > 23 || minute > 59) return null;
    let vague = false;
    if (part === 'öğleden sonra' || part === 'akşam') { if (hour < 12) hour += 12; }
    else if (part === 'gece') { if (hour === 12) hour = 0; else if (hour >= 7 && hour < 12) hour += 12; }
    else if (part === 'öğle' || part === 'öğlen') { if (hour < 6) hour += 12; }
    else if (!part && groups.minute === undefined && hour >= 1 && hour <= 6) vague = true;
    return { minutes: hour * 60 + minute, vague };
  });
  if (clocks.some((clock) => !clock)) return null;
  const [start, end] = clocks;
  if (start.vague) return { ambiguous: [clockText(start.minutes), clockText(start.minutes + 720)] };
  if (!end) return { time: clockText(start.minutes) };
  const finish = end.minutes <= start.minutes && end.minutes < 720 && end.minutes + 720 > start.minutes
    ? end.minutes + 720 : end.minutes;
  return { time: clockText(start.minutes), endTime: clockText(finish % 1440) };
}

const monthNames = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
export function spokenDate(raw, today) {
  const text = affirmed(lower(raw));
  const shift = (days) => new Date(Date.parse(today + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  const named = new RegExp('(?<![\\p{L}\\d])(\\d{1,2}) (' + monthNames.join('|') + ')', 'u').exec(text);
  if (named) {
    const rest = '-' + String(monthNames.indexOf(named[2]) + 1).padStart(2, '0') + '-' + named[1].padStart(2, '0');
    let date = today.slice(0, 4) + rest;
    if (date < today) date = (Number(today.slice(0, 4)) + 1) + rest;
    const epoch = Date.parse(date + 'T00:00:00Z');
    return Number.isFinite(epoch) && new Date(epoch).toISOString().startsWith(date) ? date : null;
  }
  const word = (pattern) => new RegExp('(?<!\\p{L})(?:' + pattern + ')(?!\\p{L})', 'u').test(text);
  if (word('öbür gün|yarından sonra')) return shift(2);
  const tomorrow = word('yarın|yarin');
  const sameDay = word('bugün|bugun');
  return tomorrow === sameDay ? null : shift(tomorrow ? 1 : 0);
}
