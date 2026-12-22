import QRCode from 'qrcode';
import { createHmac, createHash } from 'node:crypto';
import { uuid } from './config.mjs';
import { readEntryPass } from './entry-pass.mjs';
import { renderReservationEmail } from './email-templates.mjs';

const encodeCards = (cards) => Promise.all(cards.map(async ({ qr, manual, ...card }) => ({
  ...card, manual: 'ODAKM1:' + manual,
  image: await QRCode.toDataURL('ODAK1:' + qr, { width: 320, margin: 4, errorCorrectionLevel: 'M' }),
})));

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const messages = {
  bad_request: 'Gönderilen bilgileri kontrol edin.',
  unsupported_type: 'İstek JSON biçiminde olmalıdır.',
  too_large: 'İstek boyutu sınırı aşıldı.',
  forbidden_origin: 'Bu kaynaktan gelen istek kabul edilmedi.',
  unauthorized: 'Bu işlem için geçerli kimlik bilgisi gerekiyor.',
  forbidden: 'Bu işlem için yönetici yetkisi ve ikinci doğrulama gerekiyor.',
  not_found: 'Kayıt bulunamadı.',
  method: 'HTTP yöntemi desteklenmiyor.',
  past_start: 'Geçmiş bir başlangıç zamanı seçilemez.',
  unknown_area: 'Çalışma alanı bulunamadı.',
  quiet_single_only: 'Sessiz çalışma alanında sadece 1 kişilik rezervasyon yapılabilir.',
  max_duration: 'Bir rezervasyon en fazla 4 saat olabilir.',
  invalid_participants: 'Her katılımcı için ad soyad ve telefon veya e-posta gir.',
  duplicate_participant: 'Aynı kişi bir rezervasyonda birden fazla kez eklenemez.',
  participant_day_conflict: 'Bu kişi için aynı gün içinde başka bir rezervasyon zaten mevcut.',
  person_day_conflict: 'Aynı kişi için aynı gün içinde birden fazla rezervasyon oluşturulamaz.',
  insufficient_capacity: 'Bu alanda grup için yeterli kapasite yok.',
  no_available_place: 'Bu aralıkta uygun yer kalmadı.',
  invalid_transition: 'Rezervasyon mevcut durumunda bu işleme izin vermiyor.',
  request_key_conflict: 'Bu tekrar anahtarı farklı bir planla kullanılmış.',
  submission_conflict: 'Bu talep farklı iletişim bilgileriyle zaten gönderilmiş.',
  throttled: 'Çok sayıda istek alındı. Bir dakika sonra tekrar deneyin.',
  unavailable: 'Rezervasyon hizmetine şu anda ulaşılamıyor.',
  internal: 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.',
};

export class ApiError extends Error {
  constructor(status, code, headers) {
    super(code);
    Object.assign(this, { status, code, headers });
  }
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...headers } });
}

export function errorResponse(error) {
  if (error instanceof ApiError) return json({ error: { code: error.code, message: messages[error.code] } },
    error.status, error.headers);
  const expected = {
    '22023:past_start': [422, 'past_start'], '22023:unknown_area': [404, 'unknown_area'],
    '22023:quiet_single_only': [422, 'quiet_single_only'], '22023:invalid_participants': [422, 'invalid_participants'],
    '22023:duplicate_participant': [422, 'duplicate_participant'],
    '23505:participant_day_conflict': [409, 'participant_day_conflict'],
    '23505:person_day_conflict': [409, 'person_day_conflict'],
    '22023:insufficient_capacity': [422, 'insufficient_capacity'],
    '22023:unknown_hold': [404, 'not_found'], '22023:unknown_reservation': [404, 'not_found'],
    '22023:invalid_transition': [409, 'invalid_transition'], '23P01:no_available_place': [409, 'no_available_place'],
    '23505:request_key_conflict': [409, 'request_key_conflict'], '23505:submission_conflict': [409, 'submission_conflict'],
    '42501:admin_required': [403, 'forbidden'],
  };
  const mapped = expected[error?.code + ':' + error?.message];
  if (mapped) return errorResponse(new ApiError(...mapped));
  const unavailable = /^(08\w{3}|57P0[123]|57014|53300|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH)$/
    .test(error?.code || '') || /timeout exceeded|Query read timeout|Connection terminated|connection timeout/i.test(error?.message || '');
  return errorResponse(new ApiError(unavailable ? 503 : 500, unavailable ? 'unavailable' : 'internal'));
}

export async function body(req, fields, limit = 2048, optional = []) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new ApiError(415, 'unsupported_type');
  if (Number(req.headers.get('content-length')) > limit) throw new ApiError(413, 'too_large');
  if (!req.body) throw new ApiError(400, 'bad_request');
  const reader = req.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel().catch(() => {});
        throw new ApiError(413, 'too_large');
      }
      chunks.push(value);
    }
    const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (!result || Array.isArray(result) || typeof result !== 'object' ||
        !Object.keys(result).every((key) => fields.includes(key) || optional.includes(key)) ||
        !fields.every((key) => Object.hasOwn(result, key)))
      throw new ApiError(400, 'bad_request');
    return result;
  } catch (error) {
    throw error instanceof ApiError ? error : new ApiError(400, 'bad_request');
  } finally { reader.releaseLock(); }
}

function plan(data) {
  const { area, date, time, minutes, party } = data;
  if (typeof area !== 'string' || !/^[a-z][a-z0-9_-]{0,31}$/.test(area) ||
      typeof date !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(date) ||
      typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !Number.isInteger(minutes) || minutes < 30 ||
      !Number.isInteger(party) || party < 1 || party > 30) throw new ApiError(400, 'bad_request');
  if (minutes > 240) throw new ApiError(422, 'max_duration');
  if (minutes % 30) throw new ApiError(400, 'bad_request');
  if (area === 'iki' && party !== 1) throw new ApiError(422, 'quiet_single_only');
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date ||
      +day > Date.now() + 90 * 86400000) throw new ApiError(400, 'bad_request');
  return [area, date, time, minutes, party];
}

function contact(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
      Object.keys(entry).some((key) => !['name','channel','value','alternate'].includes(key)))
    throw new ApiError(422, 'invalid_participants');
  const { name, channel, value, alternate } = entry;
  function valid(kind, text) {
    return typeof text === 'string' && text.length <= 254 &&
      (kind === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim()) :
        kind === 'phone' && /^[+]?[0-9 .()-]{7,35}$/.test(text.trim()));
  }
  const other = channel === 'email' ? 'phone' : 'email';
  if (typeof name !== 'string' || !name.trim() || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name) ||
      !valid(channel, value) || (alternate != null && !valid(other, alternate)))
    throw new ApiError(400, 'bad_request');
  return { name: name.trim(), channel, value: value.trim(), alternate: alternate?.trim() || null };
}

function requestId(token) {
  const hex = createHash('sha256').update(token).digest('hex').slice(0, 32);
  return hex.replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
}

function bearer(req) {
  const match = /^Bearer ([A-Za-z0-9_.-]{1,8192})$/i.exec(req.headers.get('authorization') || '');
  if (!match) throw new ApiError(401, 'unauthorized');
  return match[1];
}

// Bildirim e-postaları: hata rezervasyon yanıtını bozmaz, bekleme en fazla 7 sn sürer.
// (Sunucusuz ortamda yanıttan sonra iş dondurulabileceği için bekleme sınırlıdır.)
async function notifySubmitted({ mail, businessEmail, publicOrigin, info, participants, id }) {
  const common = { kind: 'pending', reference: id, area: info.area, startsAt: info.starts_at, endsAt: info.ends_at,
    partySize: info.party_size, publicOrigin };
  const mails = [];
  if (businessEmail) mails.push({ to: businessEmail, ...renderReservationEmail({ ...common, audience: 'business' }) });
  const seen = new Set();
  for (const person of participants) {
    const address = (person.channel === 'email' ? person.value : person.alternate || '').trim().toLowerCase();
    if (!address || seen.has(address)) continue;
    seen.add(address);
    mails.push({ to: address, ...renderReservationEmail({ ...common, audience: 'visitor' }) });
  }
  const work = Promise.allSettled(mails.map((message, index) =>
    mail.send({ ...message, idempotencyKey: 'odak-submit-' + id + '-' + index + '-' + message.to })));
  let timer;
  await Promise.race([work, new Promise((resolve) => { timer = setTimeout(resolve, 7000); })]);
  clearTimeout(timer);
}

// rezervasyon.html'deki izin metni değişirse bu sürümü de güncelle.
const MARKETING_CONSENT_VERSION = '2026-12-22';

export function createApi({ origin, secret, booking, admin, verifyAdmin, rateLimit, mail, businessEmail, publicOrigin }) {
  const windows = new Map();
  function limit(ip, group, max) {
    const minute = Math.floor(Date.now() / 60000);
    const key = group + ':' + (ip || 'unknown');
    if (windows.size >= 4096) {
      for (const [entry, value] of windows) if (value.minute !== minute) windows.delete(entry);
      if (!windows.has(key) && windows.size >= 4096) throw new ApiError(429, 'throttled', { 'Retry-After': '60' });
    }
    const previous = windows.get(key);
    const count = previous?.minute === minute ? previous.count + 1 : 1;
    windows.set(key, { minute, count });
    if (count > max) throw new ApiError(429, 'throttled', { 'Retry-After': '60' });
  }

  async function summary(id, key) {
    const { rows } = await booking.query('select * from odak.reservation_summary($1,$2)', [id, key]);
    if (!rows.length) throw new ApiError(404, 'not_found');
    return rows[0];
  }

  return async function handle(req, ip) {
    try {
      const url = new URL(req.url);
      const path = url.pathname;
      const record = /^\/api\/reservations\/([0-9a-fA-F-]{36})(?:\/(submit|entry-cards))?$/.exec(path);
      const staff = /^\/api\/admin\/reservations\/([0-9a-fA-F-]{36})\/(confirm|cancel)$/.exec(path);
      if ((record || staff) && !uuid.test((record || staff)[1])) throw new ApiError(404, 'not_found');
      const methods = path === '/api/areas' ? ['GET'] :
        path === '/api/availability' || path === '/api/holds' || path === '/api/entry-pass' || staff || record?.[2] === 'submit' ? ['POST'] : record?.[2] === 'entry-cards' ? ['GET'] :
        record ? ['GET', 'DELETE'] : null;
      if (!methods) throw new ApiError(404, 'not_found');
      if (!methods.includes(req.method)) throw new ApiError(405, 'method', { Allow: methods.join(', ') });
      if (url.search) throw new ApiError(400, 'bad_request');
      const presentedOrigin = req.headers.get('origin');
      if (presentedOrigin && presentedOrigin !== origin) throw new ApiError(403, 'forbidden_origin');
      limit(ip, 'general', 90);
      if (path === '/api/entry-pass') {
        if (presentedOrigin !== origin) throw new ApiError(403, 'forbidden_origin');
        const { token } = await body(req, ['token'], 512);
        const id = readEntryPass(token, secret);
        if (!id) throw new ApiError(401, 'unauthorized');
        const { rows } = await booking.query('select odak.email_entry_cards($1) as cards', [id]);
        if (!rows[0].cards.length) throw new ApiError(404, 'not_found');
        return json({ cards: await encodeCards(rows[0].cards) });
      }
      if (path === '/api/areas') return json({ areas: (await booking.query('select * from odak.list_areas()')).rows });
      if (path === '/api/availability' || path === '/api/holds') {
        const input = plan(await body(req, ['area', 'date', 'time', 'minutes', 'party']));
        if (path === '/api/availability') {
          const { rows } = await booking.query('select odak.availability($1,$2,$3,$4,$5) as available', input);
          return json(rows[0]);
        }
        const replay = req.headers.get('idempotency-key') || '';
        if (!tokenPattern.test(replay)) throw new ApiError(400, 'bad_request');
        if (rateLimit) await rateLimit(ip, 'holds');
        else limit(ip, 'holds', 6);
        const accessToken = createHmac('sha256', secret).update('odak-hold-v1:' + replay).digest('base64url');
        const key = requestId(accessToken);
        const { rows } = await booking.query('select * from odak.create_reservation($1,$2,$3,$4,$5,$6)', [key, ...input]);
        return json({ ...await summary(rows[0].reservation_id, key), accessToken }, 200);
      }
      if (staff) {
        const token = bearer(req);
        if (!admin || !verifyAdmin) throw new ApiError(403, 'forbidden');
        let identity;
        try { identity = await verifyAdmin(token); }
        catch (error) {
          if (error?.code === 'ERR_JWKS_TIMEOUT' || error instanceof TypeError ||
              error?.code === 'ERR_JOSE_GENERIC') throw new ApiError(503, 'unavailable');
          throw new ApiError(401, 'unauthorized');
        }
        if (!uuid.test(identity?.sub || '') || identity?.aal !== 'aal2' || identity?.role !== 'authenticated')
          throw new ApiError(403, 'forbidden');
        const next = staff[2] === 'confirm' ? 'confirmed' : 'cancelled';
        const { rows } = await admin.query('select odak.api_admin_transition($1,$2,$3) as status',
          [staff[1], next, identity.sub]);
        return json({ reference: staff[1], ...rows[0] });
      }
      const [ , id, action ] = record;
      const token = bearer(req);
      if (!tokenPattern.test(token)) throw new ApiError(401, 'unauthorized');
      const key = requestId(token);
      if (action === 'entry-cards') {
        await summary(id, key);
        const { rows } = await booking.query('select odak.reservation_entry_cards($1,$2) as cards', [id, key]);
        return json({ cards: await encodeCards(rows[0].cards) });
      }
      if (req.method === 'GET') return json(await summary(id, key));
      if (req.method === 'DELETE') {
        const { rows } = await booking.query('select odak.cancel_hold($1,$2) as status', [id, key]);
        return json({ reference: id, ...rows[0] });
      }
      if (action === 'submit') {
        if (rateLimit) await rateLimit(ip, 'submit');
        const { participants, marketingConsent = false } = await body(req, ['participants'], 49152, ['marketingConsent']);
        if (typeof marketingConsent !== 'boolean') throw new ApiError(400, 'bad_request');
        if (!Array.isArray(participants) || participants.length < 1 || participants.length > 30)
          throw new ApiError(422, 'invalid_participants');
        const people = participants.map(contact);
        await booking.query('select odak.submit_reservation($1,$2,$3)', [id, key, JSON.stringify(people)]);
        // Kampanya izni yalnız rezervasyonu yapan kişiye yazılır. Yazılamazsa rezervasyon bozulmaz,
        // izin verilmemiş sayılır.
        if (marketingConsent) {
          try { await booking.query('select odak.record_marketing_consent($1,$2,$3)', [id, key, MARKETING_CONSENT_VERSION]); }
          catch { console.error('marketing_consent_error'); }
        }
        const info = await summary(id, key);
        if (mail) {
          try { await notifySubmitted({ mail, businessEmail, publicOrigin: publicOrigin || origin, info, participants: people, id }); }
          catch { console.error('reservation_mail_error'); }
        }
        return json(info);
      }
      throw new ApiError(404, 'not_found');
    } catch (error) { return errorResponse(error); }
  };
}
