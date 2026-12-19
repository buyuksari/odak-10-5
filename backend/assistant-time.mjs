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
