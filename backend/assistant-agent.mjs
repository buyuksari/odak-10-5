import { business, areaDescriptions } from './assistant-business.mjs';
import { ApiError } from './api.mjs';
import { areaNames, blank, fields, istanbul, validDraft } from './assistant-plan.mjs';
import { spokenDate, spokenTime } from './assistant-time.mjs';

const properties = {
  area: { type: ['string', 'null'], enum: [...Object.keys(areaNames), null] },
  date: { type: ['string', 'null'], description: 'YYYY-MM-DD' },
  time: { type: ['string', 'null'], description: '24 saat HH:MM' },
  minutes: { type: ['integer', 'null'], description: 'Kullanıcının istediği dakika; sınırı aşsa bile aynen gönder, kısaltma.' },
  endTime: { type: ['string', 'null'], description: 'Kullanıcı saat aralığı verdiyse HH:MM bitiş; duration yerine kullan.' },
  party: { type: ['integer', 'null'] },
  purpose: { type: ['string', 'null'], enum: ['individual','group','exam','meeting','coffee',null] },
  environment: { type: ['string', 'null'], enum: ['quiet','social','outdoor','private','shared',null] },
  later: { type: ['boolean', 'null'], description: 'Katılım saatleri hâlâ farklı mı?' },
};
const timing = ['date', 'time', 'minutes'];
const evidence = Object.fromEntries([...timing, 'endTime'].map((field) => [field, { type: 'string' }]));
const definitions = {
  update_draft: ['Kullanıcının kesinleştirdiği değişiklikleri kaydet. Yalnızca değişen alanları gönder. null ve eksik alanlar önceki değeri korur. Tam taslakta uygunluğu sorgular. Değişen tarih, saat ve süre için kullanıcının o bilgiyi belirttiği metni evidence içinde aynen alıntıla. Saat aralığında minutes yerine endTime ve evidence.endTime gönder. Açık bir aralık, süre sorulmasını gerektirmez.', {
    ...properties, evidence: { type: 'object', properties: evidence, additionalProperties: false },
  }],
  inspect_plan: ['Güncel taslağı doğrula ve tam ise PostgreSQL uygunluğunu kontrol et. Hiçbir yer ayırmaz.', {}],
  alternatives: ['Tam taslak için uygun diğer alanları ve yakın saatleri kontrol et. Hiçbir yer ayırmaz.', {}],
};
const tools = Object.entries(definitions).map(([name, [description, properties]]) => ({
  type: 'function', function: { name, description, parameters: { type: 'object', properties, additionalProperties: false } },
}));
const bookingFields = fields.slice(0, 5);
const unsupportedClaims = /(?:onaylandı|kesinleşti|yer(?:iniz|in)?\s+(?:ayrıldı|tutuldu)|rezervasyon.{0,32}(?:yapıldı|oluşturuldu|tamamlandı|hazırlandı)|istedi(?:ğiniz|ğinizin|ğin)\s+zaman|telefon\s+numaran|adınızı|adını\s+(?:ver|paylaş|yaz)|soyadınızı|e-postanızı|(?:kaydı|talebi|rezervasyonu)\s+(?:alayım|alacağım|açacağım|onaylayayım|onaylarım)|kahve köşesi|ses yalıtımı|hemen giriş yap|alanı ayarlandı|rezervasyon\w*\s+hazır|rezervasyon\s+(?:hazır|kesin)|sadece siz olursunuz|herhangi bir çakışma yok|rezervasyon\s+(?:kodu|referansı)\s*[:#]|garanti.{0,20}(?:yer|rezervasyon))/iu;
const operationalClaim = /(?:taleb\p{L}*|rezervasyon\p{L}*).{0,55}(?:işleme\s+ald|onaya\s+sun|onayına\s+sun|onaylay|yapmayı|oluşturmayı)|(?:yer\p{L}*|alan\p{L}*).{0,25}(?:ayarladım|hazırlıyorum|sana\s+ayırdım)|bekleriz|orada görüşürüz/iu;
const internalAreaCode = /`(?:bahce|zemin|bir|toplanti|iki)`/iu;
const ttl = 20 * 60_000;
const instructions = `Sen Odak 10,5'in kafe görevlisisin. Türkçe, kısa ve doğal cevap ver. Çalışma alanını çalışma ihtiyacına göre öner. Kahve içmek isteyen biri sessiz alan seçebilir; satış noktası yer seçimini belirlemez. Kesin çalışma saatlerini ve giriş/üyelik fiyatlarını kaynaktaki gibi ver. Menü ayrıntısı sorulursa ürün sıralama; Keşfet sayfasına yönlendir ve rezervasyonda yardımcı olmayı teklif et. İşletme kaynağı dışındaki ayrıntılar için Keşfet sayfasına veya resepsiyona yönlendir; kaynakta olmayan hizmet veya fiyat uydurma.
Rezervasyon istendiğinde ilk iş olarak, kullanıcının net söylediği alan, kişi, gün, saat ve süre değişikliklerini tek update_draft çağrısıyla kaydet. Mekân belirtilmişse onu kullan; belirtilmemişse öner, kabul edilince kaydet. İstanbul tarihine göre göreli zamanı çöz. Saat aralığında başlangıç ve endTime kullan. Tarih, saat ve süre alıntılarını ilgili kullanıcı mesajından al.
Yalnız farklı geliş saatleri açıkça belirtilirse later=true gönder. Kullanıcı herkes için ortak aralık kabul ederse later=false gönder.
Araçtan dönen güncel durumu izle: eksik bilgiyi sor, bilinen bilgiyi tekrar sorma. Taslak değerlerini sıralama; kullanıcı doğrulanmış özette görüyor. Doluysa alternatives ile kontrol et. Araç bir kural reddi döndürürse sebebini ve geçerli bir seçenek söyle, değişiklik için açık onay iste, karttan bahsetme. Elde edilmemiş uygunluk, yer tutma, talep veya onay iddia etme. Uygun bir taslak hazırsa kullanıcıdan sohbet kartındaki planı onaylamasını iste; iletişim bilgileri sonraki ekranda alınır. Kişisel bilgileri sohbetten isteme. Kullanıcı sadece bilgi soruyorsa doğal şekilde cevap ver.`;
const planLiteral = /\d{1,2}\s*[:.]\s*\d{2}|\d{1,4}[-/]\d{1,2}[-/]\d{1,4}|(?:\d+|tek|bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on)\s*(?:kişilik|kişi|saatlik|saat|dakika)\b/iu;
const durationWords = { yarım: .5, bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
function explicitDuration(message) {
  const matches = [...quoteKey(message).matchAll(/(?:^|[^\p{L}\d])((?:\d+(?:,\d+)?|yarım|bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on)\s+(?:saat|dakika))(?![\p{L}\d])/gu)];
  if (matches.length !== 1 || /(?:saat|dakika)\s+(?:değil|gibi|civarı|kadar|veya|ya da|daha|sonra|önce)|(?:en az|en çok|yaklaşık)\s+/iu.test(message)) return null;
  const [amount, unit] = matches[0][1].split(' ');
  const value = durationWords[amount] ?? Number(amount.replace(',', '.'));
  return Number.isFinite(value) ? { minutes: value * (unit === 'saat' ? 60 : 1), evidence: matches[0][1] } : null;
}
const { participation: staggeredPolicy, ...publicBusiness } = business;
// "2. kat" gibi sıra sayılarındaki nokta cümle sonu değildir.
const splitReply = (text) => text.match(/(?:\d[.:](?=\d)|\d\.(?=\s*\p{Ll})|[^.!?\n])+[.!?]*/gu) || [];
const quoteKey = (value) => value.normalize('NFKC').toLocaleLowerCase('tr-TR')
  .replace(/[’‘]/g, "'").replace(/(?<=\d)\.(?=\d{2}\b)/g, ':').replace(/\s+/g, ' ').trim();
const minutesBetween = (start, end) => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(end || '')) return null;
  const minute = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  return (minute(end) - minute(start) + 1440) % 1440;
};
const epoch = ({ date, time }) => Date.parse(date + 'T' + time + ':00+03:00');
const asPlan = (draft) => Object.fromEntries(bookingFields.map((field) => [field, draft[field]]));
const asksQuestion = (message) => /\?|(?<!\p{L})(?:m[ıiuü](?:y[ıiuü]m|y[ıiuü]z|s[ıiuü]n|s[ıiuü]n[ıiuü]z)?|fiyat\p{L}*|ücret\p{L}*|nasıl|neden|hangi\p{L}*|öner\p{L}*)(?!\p{L})/iu.test(message.toLocaleLowerCase('tr-TR'));
const questions = { date: 'hangi gün', time: 'saat kaçta', minutes: 'kaç saat kalacaksınız', party: 'kaç kişi olacaksınız' };
// Durum netse yanıtı sunucu yazar: eksik bilgi net sorulur, ikinci model çağrısı gerekmez.
function stateReply(draft, ambiguous) {
  const missing = bookingFields.filter((field) => draft[field] === null);
  if (!missing.length) return 'Planın hazır ve şu an uygun görünüyor; henüz yer ayrılmadı. Aşağıdaki karttan kontrol edip onaylayabilirsin.';
  if (ambiguous && draft.time === null)
    return 'Saati netleştirelim: ' + ambiguous.map((time) => time.replace(':', '.') + ' olarak mı').join(', ') + '?';
  if (missing.includes('area'))
    return 'Not aldım. Hangi alanı istersin: bahçe, kafe, grup masaları, toplantı odası veya sessiz çalışma alanı?';
  const parts = missing.map((field) => questions[field]);
  const asked = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' ve ' + parts.at(-1) : parts[0];
  return 'Not aldım. ' + asked[0].toLocaleUpperCase('tr-TR') + asked.slice(1) + '?';
}

export function createAgent() {
  const sessions = new Map();
  return {
    clear(key) { sessions.delete(key); },
    async turn({ key, message, now, lookup, complete, nativeHistory = false, clientDraft = null, earlier = [] }) {
      const current = +now;
      for (const [id, entry] of sessions) if (current - entry.at >= ttl) sessions.delete(id);
      const prior = sessions.get(key);
      const pending = prior?.pending?.message === message ? prior.pending : null;
      // Sunucu belleği kalıcı değildir; tarayıcının gönderdiği taslak her zaman günceldir.
      const initial = clientDraft || prior?.draft || blank();
      let draft = pending?.draft || initial;
      const { areas } = await lookup('/api/areas');
      const area = (code) => areas.find((entry) => entry.code === code);
      const context = { now: istanbul(now), timezone: 'Europe/Istanbul', draft,
        business: publicBusiness,
        areas: areas.map(({ code, name, max_party }) => ({ code, name, max_party, description: areaDescriptions[code] })) };
      const user = { role: 'user', content: message };
      const history = prior?.history || [];
      const messages = [{ role: 'system', content: instructions },
        ...(pending?.exchange || [user])];
      const historySize = history.length;
      messages.splice(1, 0, ...history);
      const save = (entry) => {
        if (!sessions.has(key) && sessions.size >= 256) sessions.delete(sessions.keys().next().value);
        sessions.set(key, { at: current, ...entry });
      };
      let terminal = pending?.terminal || false;
      function checkpoint() {
        if (nativeHistory) save({ draft, history, groups: prior?.groups,
          pending: { message, draft, exchange: messages.slice(historySize + 1), availability, alternatives, terminal, rule } });
      }
      const checks = new Map();
      let availability = pending?.availability || null;
      let rule = pending?.rule || prior?.rule || null;
      const stated = nativeHistory ? explicitDuration(message) : null;
      const spoken = nativeHistory ? spokenTime(message) : null;
      const day = nativeHistory ? spokenDate(message, context.now.date) : null;
      const remembered = [...earlier, ...history.filter(({ role, content }) => role === 'user' && content).map(({ content }) => content)];
      let time = spoken?.time || null;
      const ambiguous = spoken?.ambiguous || null;
      const answer = /^(öğleden sonra|öğlen|gündüz|akşam|gece|sabah)(?: olan| olsun| lütfen)?[.! ]*$/u.exec(message.trim().toLocaleLowerCase('tr-TR'));
      if (nativeHistory && answer && draft.time === null) {
        const options = remembered.map((text) => spokenTime(text)).filter(Boolean).at(-1)?.ambiguous;
        if (options) time = options[['gece', 'sabah'].includes(answer[1]) ? 0 : 1];
      }
      const lost = !history.length && earlier.length > 0;
      function reject(code, fields = {}) {
        rule = { code, ...fields };
        availability = null;
        alternatives = [];
        return { error: code, rule, draft, holdCreated: false };
      }
      let alternatives = pending?.alternatives || [];
      const validate = (value) => {
        if (value.area && (!area(value.area) || value.party > Number(area(value.area).max_party ?? 30) ||
            value.area === 'iki' && value.party > 1)) return 'area_capacity';
        if (value.date && (value.date < context.now.date || epoch({ date: value.date, time: '00:00' }) > current + 90 * 864e5 ||
            value.time && epoch(value) <= current)) return 'date_range';
        return null;
      };
      async function check(value) {
        const plan = asPlan(value);
        const signature = JSON.stringify(plan);
        if (!checks.has(signature)) checks.set(signature, await lookup('/api/availability', plan));
        return checks.get(signature).available === true;
      }
      const range = time && spoken?.endTime ? minutesBetween(time, spoken.endTime) : null;
      const duration = range || stated?.minutes || null;
      if (ambiguous && !pending) draft = { ...draft, time: null };
      // Mesajda açıkça yazan gün, saat ve süre modele bağlı kalmadan taslağa geçer.
      if (nativeHistory && !pending && !asksQuestion(message)) {
        for (const [field, value] of [['date', day], ['time', time], ['minutes', duration]]) {
          const next = { ...draft, [field]: value };
          if (value !== null && validDraft(next) && !validate(next)) draft = next;
        }
      }
      async function invoke(name, args) {
        if (name === 'update_draft') {
          let { evidence: quotes, endTime, ...patch } = args;
          if (nativeHistory) {
            if (day) patch.date = day;
            if (time) patch.time = time;
            if (ambiguous) delete patch.time;
            if (duration) { patch.minutes = duration; endTime = null; }
          }
          const known = { date: day, time, minutes: duration };
          const acceptedLimit = rule?.code === 'max_duration' && /^(?:evet|olur|tamam|onaylıyorum|kabul ediyorum)(?:[.! ]*)$/iu.test(message.trim());
          if (acceptedLimit && patch.minutes == null) patch.minutes = 240;
          const source = [...remembered, message];
          const signals = {
            date: /\d|bugün|yarın|pazartesi|salı|çarşamba|perşembe|cuma|pazar|hafta|gün|ay/i,
            time: /\d|saat|buçuk|öğle|akşam|sabah|gece/i,
            minutes: /\d|saat|dakika|buçuk/i,
          };
          const next = { ...draft, ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== null)) };
          const uncertain = timing.filter((field) => next[field] !== null && next[field] !== draft[field] &&
            !(known[field] !== null && next[field] === known[field]) &&
            !(field === 'minutes' && acceptedLimit && next.minutes === 240) &&
            !(typeof quotes?.[field] === 'string' && quotes[field].trim().length >= 2 &&
              signals[field].test(quotes[field]) && source.some((text) => quoteKey(text).includes(quoteKey(quotes[field])))));
          for (const field of uncertain) next[field] = draft[field];
          if (endTime != null) {
            const basis = quotes?.endTime;
            if (uncertain.includes('time') || typeof basis !== 'string' || basis.trim().length < 2 ||
                !source.some((text) => quoteKey(text).includes(quoteKey(basis)))) uncertain.push('endTime');
            else {
              const minutes = minutesBetween(next.time, endTime);
              if (!minutes) return { error: 'invalid_interval', draft };
              next.minutes = minutes;
            }
          }
          if (nativeHistory && next.minutes > 240)
            return reject('max_duration', { maximumMinutes: 240, suggestedStart: next.time, requiresUserApproval: true });
          if (nativeHistory && (next.minutes != null && (!Number.isInteger(next.minutes) || next.minutes < 30 || next.minutes % 30)))
            return reject('duration_step', { minimumMinutes: 30, stepMinutes: 30 });
          if (nativeHistory && next.party != null && (!Number.isInteger(next.party) || next.party < 1 || next.party > 30))
            return reject('party_range', { minimum: 1, maximum: 30 });
          if (!validDraft(next)) return nativeHistory ? reject('invalid_fields') : { error: 'invalid_fields', draft };
          const error = validate(next);
          if (error) return nativeHistory ? reject(error, error === 'area_capacity' ? { maxParty: area(next.area)?.max_party } : {}) : { error, draft };
          rule = null;
          if (JSON.stringify(next) !== JSON.stringify(draft)) {
            availability = null;
            alternatives = [];
          }
          draft = next;
          if (!draft.later && bookingFields.every((field) => draft[field] !== null))
            availability = { available: await check(draft), checkedAt: now.toISOString() };
          return { draft, availability,
            missing: bookingFields.filter((field) => draft[field] === null),
            ...(draft.later && { policy: staggeredPolicy }),
            needsConfirmation: uncertain, holdCreated: false };
        }
        const missing = bookingFields.filter((field) => draft[field] === null);
        const error = validate(draft);
        if (error || rule || missing.length || draft.later) return { error: error || rule?.code, missing, later: draft.later };
        if (name === 'inspect_plan') {
          availability = { available: await check(draft), checkedAt: now.toISOString() };
          return { ...availability, plan: asPlan(draft), holdCreated: false };
        }
        const nearby = [30, 60].map((minutes) => ({ ...draft, ...istanbul(new Date(epoch(draft) + minutes * 60_000)) }));
        const candidates = [...areas.filter(({ code }) => code !== draft.area).map(({ code }) => ({ ...draft, area: code })), ...nearby];
        alternatives = [];
        for (const candidate of candidates.slice(0, 6)) {
          if (!validate(candidate) && await check(candidate)) alternatives.push(asPlan(candidate));
          if (alternatives.length === 2) break;
        }
        return { alternatives, holdCreated: false };
      }
      const usedTools = new Map();
      let calls = 0;
      let reply;
      let replyRejected = false;
      let written = false;
      const direct = async () => {
        if (!nativeHistory || rule || draft.later || asksQuestion(message)) return null;
        if (!ambiguous && JSON.stringify(draft) === JSON.stringify(initial)) return null;
        // Alan henüz seçilmediyse öneriyi model yapar.
        if (!ambiguous && draft.area === null) return null;
        if (bookingFields.every((field) => draft[field] !== null)) {
          if (validate(draft)) return null;
          availability = { available: await check(draft), checkedAt: now.toISOString() };
          if (!availability.available) return null;
        }
        return stateReply(draft, ambiguous);
      };
      let acceptedParts;
      const relevantBooking = () => bookingFields.some((field) => draft[field] !== null) || draft.later === true;
      if (stated?.minutes > 240 && !rule) reject('max_duration', { maximumMinutes: 240, requiresUserApproval: true });
      checkpoint();
      for (let round = 0; round < 4; round++) {
        messages[0] = { role: 'system', content: instructions + '\n' + JSON.stringify({ ...context, draft,
          ...(lost && { earlierVisitorMessages: earlier }), ...(ambiguous && { ambiguousTime: ambiguous }),
          missing: bookingFields.filter((field) => draft[field] === null), verifiedAvailability: availability, rule, ...(stated && { explicitDuration: stated }), ...(draft.later && { participationPolicy: staggeredPolicy }) }) };
        const result = await complete({ messages, tools, tool_choice: nativeHistory && terminal ? 'none' : 'auto', parallel_tool_calls: false });
        if (!result.tool_calls?.length) {
          reply = await direct();
          if (reply) { written = true; break; }
          const candidate = result.content?.trim();
          const usable = (sentence) => {
            const unverified = !availability && !alternatives.length &&
              /(?:boş yer var|yer mevcut|yer buldum|tamamen uygun|yer bulunamadı|boş görünüyor)/iu.test(sentence);
            return !unsupportedClaims.test(sentence) && !unverified &&
              !(nativeHistory && (operationalClaim.test(sentence) || internalAreaCode.test(sentence) ||
                !rule && relevantBooking() && planLiteral.test(sentence)));
          };
          const safe = candidate && (usable(candidate) ? candidate :
            nativeHistory ? splitReply(candidate).map((part) => part.trim()).filter((part) => !/^\p{Ll}/u.test(part) && usable(part)).join(' ') : '');
          if (safe && /\p{L}[^\n]{5}/u.test(safe)) {
            acceptedParts = safe === candidate ? result.nativeParts : undefined;
            reply = safe.replace(/\*\*([^*]+)\*\*/g, '$1');
            break;
          }
          if (replyRejected) break;
          replyRejected = true;
          terminal = true;
          messages.push({ role: 'assistant', content: candidate || '', ...(result.nativeParts && { nativeParts: result.nativeParts }) }, { role: 'user',
            content: 'Sunucu açıklaması: Son yanıt sunulmadı. Tarih, saat, süre veya kişi sayısını metinde tekrarlama; kullanıcı bu bilgileri taslakta görüyor. Tamamlanmış rezervasyon veya ek hizmet iddiası çıkarma. Sadece taslaktan söz et, kodları veya gerçekleşmemiş işlemleri belirtme. Yalnız eksik alanları sor ve kısa doğal Türkçe kullan.' });
          checkpoint();
          continue;
        }
        if (round === 3 || calls + result.tool_calls.length > 4) break;
        messages.push({ role: 'assistant', content: null, tool_calls: result.tool_calls, ...(result.nativeParts && { nativeParts: result.nativeParts }) });
        const native = Boolean(result.nativeParts);
        let clean = true;
        for (const call of result.tool_calls) {
          const name = call.function?.name;
          const args = call.function?.arguments;
          let parsed;
          if (typeof args === 'string' && args.length < 1500) {
            try { parsed = JSON.parse(args); } catch { /* invalid tool arguments */ }
          }
          const allowed = Object.hasOwn(definitions, name) && parsed && typeof parsed === 'object' &&
            !Array.isArray(parsed) && Object.keys(parsed).every((key) => Object.hasOwn(definitions[name][1], key));
          const signature = JSON.stringify([name, parsed, draft]);
          let result = usedTools.get(signature);
          if (!result) {
            result = allowed ? await invoke(name, parsed) : { error: 'unauthorized_or_invalid_tool' };
            usedTools.set(signature, result);
          }
          messages.push({ role: 'tool', tool_call_id: call.id, ...(native && { name, nativeId: call.nativeId }), content: JSON.stringify(result) });
          if (nativeHistory) terminal = Boolean(rule) || !result.error && !result.needsConfirmation?.length &&
            result.availability?.available !== false && result.available !== false;
          calls++;
          clean &&= name === 'update_draft' && !result.error &&
            !result.needsConfirmation?.some((field) => draft[field] !== null);
        }
        checkpoint();
        if (clean) {
          reply = await direct();
          if (reply) { written = true; break; }
        }
      }
      // Model kullanılabilir bir yanıt üretemezse ziyaretçi hata yerine sıradaki soruyu görür.
      if (!reply && nativeHistory && !rule && !draft.later && relevantBooking() && availability?.available !== false &&
          bookingFields.some((field) => draft[field] === null)) reply = stateReply(draft, ambiguous);
      // Onay düğmesi yalnız tam planda görünür; eksik planda "onayla" denmez, eksik bilgi sorulur.
      if (reply && !written && nativeHistory && !rule && !draft.later && relevantBooking() &&
          bookingFields.some((field) => draft[field] === null) && /onayl|kartındaki|karttan|planın?ız? hazır/iu.test(reply)) {
        reply = stateReply(draft, ambiguous);
        written = true;
      }
      if (!reply || reply.length > 1600) throw new ApiError(502, 'assistant_output');
      const final = { role: 'assistant', content: reply, ...(!written && acceptedParts && { nativeParts: acceptedParts }) };
      if (nativeHistory) {
        const groups = [...(prior?.groups || []), [...messages.slice(historySize + 1), final]].slice(-5);
        save({ draft, groups, history: groups.flat(), rule });
      } else save({ draft, history: [...history, user, final].slice(-10) });
      return { reply, draft, availability, alternatives, ...(rule && { rule }), inference: 'agent',
        missing: [...bookingFields.filter((field) => draft[field] === null), ...(draft.later ? ['participation'] : [])],
        ...(draft.later && { participationNote: staggeredPolicy }),
        changed: fields.filter((key) => draft[key] !== initial[key]),
        ...(draft.date && draft.time && draft.minutes && { end: istanbul(new Date(epoch(draft) + draft.minutes * 60_000)) }),
      };
    },
  };
}
