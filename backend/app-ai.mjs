// Mobil uygulamanın (/app/) AI uçları: /api/health, /api/ai-chat, /api/ai-plan, /api/ai-transcribe.
// Herkese açık Gemini, ODAK_AI_PUBLIC_APPROVED=true ya da ODAK_APP_AI=true ile açılır.
import { createHmac } from 'node:crypto';
import { environment } from './config.mjs';
import { sharedRateLimit } from './rate-limit.mjs';

const DEFAULT_MODEL = 'gemini-3.1-flash-lite-preview';
const FALLBACK_MODELS = [DEFAULT_MODEL, 'gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
const AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg', 'audio/aac'];
const PER_MINUTE = 12;

const reply = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});
// Uygulama hata metnini `error.message` alanından okur.
const fail = (status, message, headers) => reply({ error: { message } }, status, headers);

function istanbulNow() {
  const d = new Date(Date.now() + 3 * 3600000);
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
}

function odakSystemPrompt() {
  const { date, time } = istanbulNow();
  return `Sen ODAK 10,5'in resmi yapay zeka asistanısın. Bandırma'da 7/24 açık modern çalışma kafesi ve kütüphane olan ODAK 10,5 kullanıcılarına Türkçe, samimi, net ve kısa yanıtlar verirsin.

Şu anki İstanbul tarih/saati: ${date} ${time} (+03:00).

MEKAN VE KAT BİLGİLERİ (Web sitesi & CRM ile birebir):
- Giriş & Bahçe (Rezervasyon AÇIK):
  * Bahçe: Açık ortak alan, toplam 15 kişi (ZK-M09..M12). Yalnızca kişi sayısı kadar yer ayrılır (1–15 kişi).
  * Kafe alanı: İç mekânda ortak kullanım, toplam 30 kişi (ZK-M01..M08, Deri Bank & Ortak Meşe). Yalnızca kişi sayısı kadar yer ayrılır (1–30 kişi). Self-Servis Kafe barı bulunur.
- 1. Kat (K1 · Üretim & Grup Çalışması — Rezervasyon AÇIK):
  * Toplantı odaları: 4 ayrı ses yalıtımlı ve projeksiyonlu oda (K1-O01..K1-O04). 1–6 kişi (önerilen 4–6 kişi). 1 saat ₺320, 5 saatlik paket ₺1.400 (çoklu oturum; tek rezervasyon en fazla 4 saattir).
  * Grup masaları: 5 ortak masa, her biri 6 kişilik (30 yer, K1-DNM01..K1-DNM30). Bireysel veya 1–6 kişi. Tekli deneme/giriş ₺140, 4'lü paket ₺480.
- 2. Kat (K2 · Derin Odak — Rezervasyon AÇIK):
  * Sessiz çalışma alanı: 40 adet tek kişilik masa (K2-M01..07 Pencere kabinleri [7], K2-M08..14 Duvar kabinleri [7], K2-M15..40 Orta uzun masalar [26]). Yalnızca 1 kişiliktir.
  * Kişisel Şifreli Dolaplar: 60 adet (D-01..D-60). Aylık ₺350, 3 aylık ₺1.050, 6 aylık ₺2.100.

GİRİŞ TARİFELERİ VE KAFE MENÜSÜ:
- Giriş: Günlük ₺120, Gece (23:00–07:00) ₺100, Giriş + Çay ₺150, + Filtre Kahve ₺180, + Özel Kahve ₺220.
- Kafe (Giriş & Bahçe · Self-servis): Büyük Demleme Çay ₺45, Filtre Kahve ₺90, Americano ₺100, Latte ₺120, Cappuccino ₺120, Soğuk Kahve ₺135, Ev Yapımı Limonata ₺95, Tost/Sandviç ₺145, Tereyağlı Kruvasan ₺110, Brownie/Kurabiye ₺95.

REZERVASYON KURALLARI:
- Rezervasyon tüm alanlar için yapılır: Giriş & Bahçe (Bahçe 1–15 kişi, Kafe alanı 1–30 kişi), 1. Kat (Toplantı odaları ve Grup masaları 1–6 kişi) ve 2. Kat (Sessiz çalışma alanı yalnızca 1 kişi).
- Geçmiş tarih veya geçmiş saat seçilemez (${date} ${time} ve sonrası olmalı).
- Süre en az 30 dk, en fazla 240 dk (4 saat) ve 30 dakikanın katı (30, 60, 90, 120, 150, 180, 210, 240) olmalıdır.
- 2. Kat sessiz çalışma alanı kesinlikle 1 kişiliktir; kullanıcı 2. kat isterse kişi sayısı söylemese bile otomatik 1 kişi kabul et ve gereksiz yere kişi sayısı sorma.
- YAZIM KURALLARI: Asla Markdown işareti (**, *, #, backtick) kullanma ve kullanıcıya teknik alan/parametre adı (area, party, bahce, zemin, iki, toplanti, bir vb.) yazma; sade, doğal ve akıcı Türkçe kullan.
- Süre belirtilmezse varsayılan 60 dk al. Tarih, saat ve alan belliyse ilk yanıtında doğrudan [[PLAN:...]] kartını üret!
- Asla rezervasyonu kendi başına kesinleştirdiğini iddia etme; kullanıcıya sohbet kartından tek tıkla rezervasyon ekranına geçip onaylayabileceğini söyle.

REZERVASYON KARTI VE GENERATIVE UI FORMATI (ÇOK ÖNEMLİ):
Kullanıcı yer ayırtmak istediğinde eksik bilgi varsa (alan, tarih, saat) kısaca sor. Geçmiş tarih/saat isterse uyar ve gelecek bir zaman öner.
Tüm bilgiler netleştiğinde (veya makul varsayılanlarla onaylanmaya hazır olduğunda), cevabının EN SONUNA kullanıcıya görünmeyecek şu tek satırlık makine bloğunu ekle (JSON geçerli olmalı, ekstra açıklama koyma; area değerleri: Bahçe="bahce", Kafe alanı="zemin", Toplantı odaları="toplanti", Grup masaları="bir", Sessiz çalışma alanı="iki"; party sınırları: bahce 1–15, zemin 1–30, toplanti/bir 1–6, iki 1):
[[PLAN:{"area":"iki","date":"YYYY-MM-DD","time":"HH:MM","minutes":120,"party":1}]]
Eğer bilgiler henüz eksikse [[PLAN:...]] ekleme, önce eksik olanı sor.

DİĞER CANLI UI KARTLARI (rezervasyon planı yoksa, cevabın EN SONUNA en fazla BİR tane tek satır ekle):
- Kafe / içecek / yiyecek sorusu veya önerisi varsa (ürün indeksleri: 0=Büyük Demleme Çay, 1=Filtre Kahve, 2=Americano, 3=Latte, 4=Cappuccino, 5=Soğuk Kahve, 6=Ev Yapımı Limonata, 7=Tost/Sandviç, 8=Tereyağlı Kruvasan, 9=Brownie/Kurabiye, en fazla 3 ürün):
[[CAFE:{"items":[3,5]}]]
- Pomodoro / odak zamanlayıcı başlatmak isterse (5–120 dk):
[[POMODORO:{"minutes":25}]]
- Fiyat / tarife / ücret / paket sorusu varsa:
[[PRICES:true]]`;
}

const PLAN_PROMPT = 'Sen ODAK 10,5 çalışma koçusun. Türkçe, sade, maddeli ve gerçekçi günlük çalışma planı üret. Her gün için kısa 1 satır yaz, gereksiz giriş/kapanış ekleme, Markdown yıldız veya başlık işareti kullanma.';
const TRANSCRIBE_PROMPT = 'Bu ses kaydındaki Türkçe konuşmayı aynen düz metin olarak yazıya dök. Noktalama düzgün olsun. Hiçbir açıklama, yorum veya tırnak işareti ekleme. Seste anlaşılır insan konuşması yoksa yalnızca EMPTY yaz.';

const textOf = (content) => content?.parts?.map((p) => p.text || '').join(' ') || '';

const AREA_MAX_PARTY = { bahce: 15, zemin: 30, toplanti: 6, bir: 6, iki: 1 };

export function inferPlan(contents) {
  const text = (contents || []).slice(-4).filter((c) => c.role === 'user').map(textOf).join(' ').toLocaleLowerCase('tr');
  if (!text) return null;
  let area = null;
  if (/(?:2\.\s*kat|ikinci\s*kat|sessiz|derin\s*odak)/.test(text)) area = 'iki';
  else if (/(?:toplantı\s*odas|grup\s*odas|oda\s*ay|k1-o)/.test(text)) area = 'toplanti';
  else if (/(?:1\.\s*kat|birinci\s*kat|grup\s*masa|sınav\s*masa|deneme)/.test(text)) area = 'bir';
  else if (/(?:bahçe|açık\s*alan)/.test(text)) area = 'bahce';
  else if (/(?:kafe\s*alan|zemin|giriş\s*kat|giriş\s*alan|ortak\s*alan)/.test(text)) area = 'zemin';
  if (!area) return null;
  const tm = text.match(/\b([01]?\d|2[0-3])[:.](\d{2})\b/);
  if (!tm) return null;
  const time = tm[1].padStart(2, '0') + ':' + tm[2];
  const nowIst = new Date(Date.now() + 3 * 3600000);
  let date = null;
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const months = { ocak: 1, oca: 1, şubat: 2, şub: 2, mart: 3, mar: 3, nisan: 4, nis: 4, mayıs: 5, may: 5, haziran: 6, haz: 6, temmuz: 7, tem: 7, ağustos: 8, ağu: 8, eylül: 9, eyl: 9, ekim: 10, eki: 10, kasım: 11, kas: 11, aralık: 12, ara: 12 };
  const named = text.match(/\b([1-3]?\d)\s+(ocak|oca|şubat|şub|mart|mar|nisan|nis|mayıs|may|haziran|haz|temmuz|tem|ağustos|ağu|eylül|eyl|ekim|eki|kasım|kas|aralık|ara)\b/);
  if (iso) date = iso[1];
  else if (text.includes('yarın')) date = new Date(nowIst.getTime() + 86400000).toISOString().slice(0, 10);
  else if (text.includes('bugün')) date = nowIst.toISOString().slice(0, 10);
  else if (named) date = `${nowIst.getUTCFullYear()}-${String(months[named[2]]).padStart(2, '0')}-${named[1].padStart(2, '0')}`;
  if (!date) return null;
  let minutes = 60;
  const hours = text.match(/\b([1-4])\s*saat/);
  const mins = text.match(/\b(\d{2,3})\s*(?:dk|dakika)/);
  if (hours) minutes = Number(hours[1]) * 60;
  else if (mins) minutes = Math.min(240, Math.max(30, Math.round(Number(mins[1]) / 30) * 30));
  const people = text.match(/\b([1-9]|[12]\d|30)\s*kişi/);
  const fallback = area === 'toplanti' ? 4 : (area === 'bahce' || area === 'zemin' ? 2 : 1);
  const party = Math.min(AREA_MAX_PARTY[area], Math.max(1, people ? Number(people[1]) : fallback));
  const start = Date.parse(`${date}T${time}:00+03:00`);
  if (!Number.isFinite(start) || start < Date.now() - 60000) return null;
  return { area, date, time, minutes, party };
}

function inferWidget(contents) {
  const text = textOf([...(contents || [])].reverse().find((c) => c.role === 'user')).toLocaleLowerCase('tr');
  if (!text) return null;
  if (/(?:pomodoro|odak\s*başlat|zamanlayıcı|sayaç|dk\s*çalış|dakika\s*çalış|odak\s*oturum)/.test(text)) {
    const mm = text.match(/\b(\d{1,3})\s*(?:dk|dakika)/);
    return { type: 'pomodoro', minutes: mm ? Math.min(120, Math.max(5, Number(mm[1]))) : 25 };
  }
  if (/(?:fiyat|ücret|tarife|kaç\s*tl|ne\s*kadar|paket)/.test(text)) return { type: 'prices' };
  if (/(?:çay|filtre|americano|latte|cappuccino|kapuçino|soğuk|limonata|tost|sandviç|kruvasan|brownie|kurabiye|kahve|kafe|menü|içecek|yiyecek|atıştırmalık)/.test(text)) {
    const keys = [/çay/, /filtre/, /americano/, /latte/, /cappuccino|kapuçino/, /soğuk/, /limonata/, /tost|sandviç/, /kruvasan/, /brownie|kurabiye/];
    let items = keys.flatMap((re, id) => (re.test(text) ? [id] : []));
    if (!items.length) items = /yiyecek|atıştırmalık/.test(text) ? [7, 8, 9] : [3, 5, 8];
    else if (items.length === 1 && items[0] === 5) items = [5, 6];
    return { type: 'cafe', items: items.slice(0, 3) };
  }
  return null;
}

/** Model yanıtındaki makine bloklarını ayıklayıp uygulamanın kart biçimine çevirir. */
export function extractPlan(raw, contents) {
  let text = String(raw || '');
  let plan = null;
  let widget = null;
  const take = (pattern, use) => {
    const match = text.match(pattern);
    if (!match) return;
    text = text.replace(match[0], '');
    try { use(match[1] && JSON.parse(match[1])); } catch { /* bozuk blok yok sayılır */ }
  };
  take(/\[\[PLAN:(\{[\s\S]*?\})\]\]/, (p) => {
    const minutes = Number(p.minutes);
    const start = Date.parse(`${p.date}T${p.time}:00+03:00`);
    if (Object.hasOwn(AREA_MAX_PARTY, p.area) && /^\d{4}-\d{2}-\d{2}$/.test(p.date) &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) && Number.isFinite(start) && start >= Date.now() - 60000 &&
        minutes >= 30 && minutes <= 240 && minutes % 30 === 0) {
      const party = Math.min(AREA_MAX_PARTY[p.area], Math.max(1, Number(p.party) || 1));
      plan = { area: p.area, date: p.date, time: p.time, minutes, party };
    }
  });
  take(/\[\[CAFE:(\{[\s\S]*?\})\]\]/, (c) => {
    const items = [...new Set((Array.isArray(c.items) ? c.items : []).map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 9))].slice(0, 3);
    if (items.length && !plan) widget = { type: 'cafe', items };
  });
  take(/\[\[POMODORO:(\{[\s\S]*?\})\]\]/, (t) => {
    if (!plan && !widget) widget = { type: 'pomodoro', minutes: Math.min(120, Math.max(5, Number(t.minutes) || 25)) };
  });
  take(/\[\[PRICES:\s*true\s*\]\]/i, () => { if (!plan && !widget) widget = { type: 'prices' }; });
  text = text.replace(/\s*\((?:party|area)\s*:\s*[^)]+\)/gi, '').trim();
  plan ??= inferPlan(contents);
  if (plan) widget = null;
  else widget ??= inferWidget(contents);
  if (!text && plan) text = 'Rezervasyon planını hazırladım. Aşağıdaki karttan tek tıkla onay ekranına geçebilirsin.';
  return { reply: text, plan, widget };
}

/** Yalnız rol ve düz metin geçer; istemci modele başka içerik türü gönderemez. */
function cleanContents(value) {
  return (Array.isArray(value) ? value : []).slice(-16).flatMap((c) => {
    const text = textOf(c).slice(0, 2000);
    return ['user', 'model'].includes(c?.role) && text.trim() ? [{ role: c.role, parts: [{ text }] }] : [];
  });
}

function requestFor(path, payload) {
  if (path === '/api/ai-plan') {
    const topic = String(payload.topic || '').trim().slice(0, 120);
    const days = Math.min(30, Math.max(1, Number(payload.days) || 5));
    const minutes = Math.min(480, Math.max(15, Number(payload.minutes) || 60));
    if (!topic) return null;
    return {
      contents: [{ role: 'user', parts: [{ text: `Hedef: ${topic}\nSüre: ${days} gün, günde ${minutes} dakika.\nGün 1'den Gün ${days}'e kadar kısa ve somut çalışma planı oluştur.` }] }],
      systemInstruction: { parts: [{ text: PLAN_PROMPT }] },
    };
  }
  if (path === '/api/ai-transcribe') {
    const data = String(payload.audio || '').trim();
    if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) return null;
    const base = String(payload.mimeType || '').split(';')[0].trim().toLowerCase();
    const mimeType = AUDIO_TYPES.includes(base) ? base : 'audio/webm';
    return { contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data } }, { text: TRANSCRIBE_PROMPT }] }] };
  }
  const contents = cleanContents(payload.contents);
  return contents.length ? { contents, systemInstruction: { parts: [{ text: odakSystemPrompt() }] } } : null;
}

async function callGemini(env, body, fetcher) {
  // Vercel işlev süresi 30 sn: tüm model denemeleri tek bir süre sınırını paylaşır.
  const deadline = AbortSignal.timeout(25000);
  for (const model of new Set([env.GEMINI_MODEL || DEFAULT_MODEL, ...FALLBACK_MODELS])) {
    try {
      const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify(body), signal: deadline,
      });
      if (!response.ok) { console.error('app_gemini_error', { model, status: response.status }); continue; }
      const text = (await response.json())?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      if (text) return text;
    } catch {
      if (deadline.aborted) break;
    }
  }
  return '';
}

/** Veritabanı varsa ortak sayaç, yoksa işlev örneğine özel sayaç. */
function defaultLimit(env) {
  try {
    const app = environment({ ...env, ODAK_ADMIN_DATABASE_URL: '' });
    const shared = sharedRateLimit(app.booking, createHmac('sha256', app.secret).update('odak-app-ai').digest());
    return (ip) => shared(ip, 'submit');
  } catch {
    const hits = new Map();
    return async (ip) => {
      const minute = Math.floor(Date.now() / 60000);
      const entry = hits.get(ip);
      if (entry?.minute !== minute) hits.set(ip, { minute, count: 1 });
      else if (++entry.count > PER_MINUTE) throw Object.assign(new Error('throttled'), { status: 429 });
    };
  }
}

export function createAppAi({ env = process.env, fetcher = fetch, limit } = {}) {
  // Web asistanı herkese açık olarak onaylanmışsa uygulama da açılır; ODAK_APP_AI=false kapatır.
  const enabled = () => Boolean(env.GEMINI_API_KEY) && env.ODAK_APP_AI !== 'false' &&
    (env.ODAK_APP_AI === 'true' || env.ODAK_AI_PUBLIC_APPROVED === 'true');

  return async function appAi(request, { ip } = {}) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/api/health') {
      if (request.method !== 'GET') return fail(405, 'Geçersiz istek.');
      return reply({ app: 'odak105', ai: enabled(), mail: false, version: (env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 12) });
    }
    if (request.method !== 'POST') return fail(405, 'Geçersiz istek.');
    const origin = request.headers.get('origin');
    if (!origin || (origin !== url.origin && origin !== env.ODAK_ALLOWED_ORIGIN)) return fail(403, 'Erişim reddedildi.');
    if (!enabled()) return fail(503, 'ODAK AI servisi yapılandırılmadı.');
    try {
      limit ??= defaultLimit(env);
      await limit(ip);
    } catch (error) {
      if (error?.status === 429) return fail(429, 'Çok sık istek gönderildi. Bir dakika sonra tekrar dene.', { 'Retry-After': '60' });
      return fail(503, 'ODAK AI şu an yanıt veremiyor.');
    }
    const max = path === '/api/ai-transcribe' ? 4_000_000 : 64_000;
    const raw = await request.text();
    if (raw.length > max) return fail(413, 'İstek çok uzun.');
    let payload;
    try { payload = JSON.parse(raw); } catch { return fail(400, 'Geçersiz istek.'); }
    const body = payload && requestFor(path, payload);
    if (!body) return fail(400, path === '/api/ai-transcribe' ? 'Ses verisi alınamadı.' : 'Geçersiz istek.');

    const text = await callGemini(env, body, fetcher);
    if (path === '/api/ai-transcribe') {
      const clean = text.replace(/^["'“”]+|["'“”]+$/g, '').trim();
      return reply({ text: /^EMPTY$/i.test(clean) ? '' : clean });
    }
    if (!text) return fail(502, 'ODAK AI şu an yanıt veremedi. Lütfen biraz sonra tekrar dene.');
    return reply(path === '/api/ai-plan' ? { reply: text } : extractPlan(text, body.contents));
  };
}
