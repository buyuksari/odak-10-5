/**
 * Ana site (odak-10-5) web rezervasyonlarını CRM store'una aktaran köprü.
 * Sunucu yoksa ya da hata verirse sessizce "bağlı değil" kalır; yerel sentetik mod bozulmaz.
 */
import { useSyncExternalStore } from 'react';
import { resourceIds } from '../domain/constants.js';
import { applyConsents } from './crmActions.js';

const API_URL = '../api/crm/reservations';
const ORDERS_URL = '../api/crm/orders';
const TIMEOUT_MS = 5000;
const DISCONNECTED = Object.freeze({ connected: false, count: 0, latestDay: null });

const range = (prefix, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${String(from + i).padStart(2, '0')}`);

/** Web alanı -> CRM kaynağı. `n`, yer kodundaki sıra numarasıdır (B-03 -> 3). */
const AREAS = {
  bahce: { floor: 1, resourceType: 'masa', pool: () => range('ZK-M', 9, 12), pick: (pool, n) => pool[(n - 1) % pool.length] },
  zemin: { floor: 1, resourceType: 'masa', pool: () => range('ZK-M', 1, 8), pick: (pool, n) => pool[(n - 1) % pool.length] },
  toplanti: { floor: 2, resourceType: 'grup_odasi', pool: () => range('K1-O', 1, 4), pick: (pool, n) => pool[Math.min(n, 4) - 1] },
  bir: { floor: 2, resourceType: 'deneme', pool: () => resourceIds(2, 'deneme'), pick: (pool, n) => pool[(n - 1) % pool.length] },
  iki: { floor: 3, resourceType: 'masa', pool: () => resourceIds(3, 'masa'), pick: (pool, n) => pool[(n - 1) % pool.length] },
};
/** Web alan anahtarının Türkçe adı. */
export const AREA_LABELS = { bahce: 'Bahçe', zemin: 'Kafe Alanı', toplanti: 'Toplantı Odası', bir: 'Grup Masası', iki: 'Sessiz Alan' };
const PREFIX_AREA ={ B: 'bahce', Z: 'zemin', T: 'toplanti', G: 'bir', S: 'iki' };

const overlaps = (r, startMs, endMs) => Date.parse(r.startsAt) < endMs && Date.parse(r.endsAt) > startMs && r.status !== 'cancelled';

/**
 * Web alanı ve yer kodunu CRM kaynağına çevirir. Saat aralığında boş kaynak seçilir;
 * hepsi doluysa yer kodundan türeyen deterministik kaynağa düşer. Eşleşmezse null.
 */
export function mapWebPlace(area, place, existingReservations, startsAt, endsAt) {
  const code = String(place ?? '').toUpperCase();
  const key = String(area ?? '').toLowerCase() in AREAS ? String(area).toLowerCase() : PREFIX_AREA[code[0]];
  const target = AREAS[key];
  if (!target) return null;
  const n = Math.max(1, Number.parseInt(code.replace(/\D/g, ''), 10) || 1);
  const pool = target.pool();
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  const busy = new Set(existingReservations.filter((r) => r.floor === target.floor && r.resourceType === target.resourceType && overlaps(r, start, end)).map((r) => r.resourceId));
  const wanted = target.pick(pool, n);
  // Birebir eşleşen kaynaklar (oda, 2. kat masası) önce denenir; sonra ilk boş kaynak.
  const exact = key === 'toplanti' || (key === 'iki' && n <= 40);
  const resourceId = (exact && !busy.has(wanted) ? wanted : pool.find((id) => !busy.has(id))) ?? wanted;
  return { floor: target.floor, resourceType: target.resourceType, resourceId };
}

/** Saat dilimi yoksa İstanbul saati kabul edilir; çıktı her zaman `+03:00` ofsetlidir. */
export function toIso(value) {
  if (!value) return null;
  const text = String(value).trim().replace(' ', 'T');
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(text);
  const ms = Date.parse(hasZone ? text : `${text.length === 10 ? `${text}T00:00:00` : text}+03:00`);
  if (Number.isNaN(ms)) return null;
  return `${new Date(ms + 3 * 3_600_000).toISOString().slice(0, 19)}+03:00`;
}

const digits = (v) => String(v ?? '').replace(/\D/g, '').slice(-10);
const WEB_STATUS = { pending: 'confirmed', confirmed: 'confirmed', cancelled: 'cancelled', expired: 'cancelled' };

const isMasked = (value) => String(value ?? '').includes('*');

/**
 * Aynı kişiyi önce sunucunun eşleştirme anahtarıyla, sonra açık telefon (son 10 hane) ya da
 * e-posta ile bulur. Maskeli değer hiçbir zaman eşleştirmede kullanılmaz.
 */
function findCustomer(customers, channel, value, contactKey) {
  const byKey = contactKey ? customers.find((c) => c.webContactKey === contactKey) : undefined;
  if (byKey || isMasked(value)) return byKey;
  if (channel === 'email') {
    const mail = String(value ?? '').trim().toLowerCase();
    return mail ? customers.find((c) => c.email?.toLowerCase() === mail) : undefined;
  }
  const phone = digits(value);
  return phone.length >= 7 ? customers.find((c) => digits(c.phone) === phone) : undefined;
}

const shortId = (reference) => String(reference).replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();

/** Eşleştirme anahtarını ve sonradan maskesiz (Yönetici) gelen iletişimi müşteriye işler. */
function completeCustomer(customers, customerId, r) {
  const holder = customers.find((c) => c.customerId === customerId);
  if (!holder || holder.status === 'anonymized') return customers;
  const patch = {};
  if (r.contact_key && !holder.webContactKey) patch.webContactKey = r.contact_key;
  const field = r.channel === 'email' ? 'email' : r.channel === 'phone' ? 'phone' : null;
  const raw = String(r.contact_value ?? '').trim();
  if (field && raw && !isMasked(raw) && (!holder[field] || isMasked(holder[field]))) patch[field] = raw;
  return Object.keys(patch).length ? customers.map((c) => (c === holder ? { ...c, ...patch } : c)) : customers;
}

/** Tek bir web kaydını `{ customers, reservations }` listelerine uygular; değişiklik yoksa aynı diziyi döndürür. */
function applyOne(r, customers, reservations) {
  const key = `WEB-${r.reference}`;
  const status = WEB_STATUS[r.status];
  const existing = reservations.find((x) => x.idempotencyKey === key);
  if (existing) {
    const { customerId } = existing;
    customers = completeCustomer(customers, customerId, r);
    // Yerelde tamamlanan / gelmedi işaretlenen kayıt web durumuyla ezilmez.
    if (!status || status === existing.status || !['confirmed', 'cancelled'].includes(existing.status)) return { customers, reservations, added: 0, customerId };
    return { customers, reservations: reservations.map((x) => (x === existing ? { ...x, status } : x)), added: 0, customerId };
  }

  const startsAt = toIso(r.starts_at ?? r.startsAt ?? (r.date && `${r.date}T${r.start_time ?? r.start ?? '00:00'}`));
  const endsAt = toIso(r.ends_at ?? r.endsAt ?? (r.date && `${r.date}T${r.end_time ?? r.end ?? '23:59'}`));
  const slot = startsAt && endsAt && Date.parse(endsAt) > Date.parse(startsAt) && status && mapWebPlace(r.area, r.place, reservations, startsAt, endsAt);
  if (!slot) return { customers, reservations, added: 0 };

  let customer = findCustomer(customers, r.channel, r.contact_value, r.contact_key);
  let nextCustomers = customers;
  if (!customer) {
    const createdAt = toIso(r.created_at ?? r.createdAt);
    customer = {
      customerId: `CUS-W${shortId(r.reference)}`,
      fullName: String(r.full_name ?? 'Web Müşterisi').trim() || 'Web Müşterisi',
      phone: r.channel === 'phone' ? String(r.contact_value ?? '') : '',
      email: r.channel === 'email' ? String(r.contact_value ?? '').trim() : '',
      channel: 'Web',
      status: 'active',
      // Kayıt, rezervasyon başlangıcından geç olamaz.
      createdAt: createdAt && Date.parse(createdAt) < Date.parse(startsAt) ? createdAt : startsAt,
      ...(r.contact_key && { webContactKey: r.contact_key }),
    };
    nextCustomers = [...customers, customer];
  } else {
    nextCustomers = completeCustomer(customers, customer.customerId, r);
  }
  const reservation = {
    reservationId: `RSV-W${shortId(r.reference)}`,
    customerId: customer.customerId,
    ...slot,
    startsAt, endsAt, status, channel: 'Web', idempotencyKey: key,
  };
  return { customers: nextCustomers, reservations: [...reservations, reservation], added: 1, customerId: customer.customerId };
}

/**
 * Rezervasyon formunda verilen kampanya iznini bir kez işler. Aynı kayıt tekrar çekildiğinde
 * ya da kişi izni sonradan değiştirdiyse üzerine yazılmaz; işaretsiz kutu mevcut izni silmez.
 */
function applyWebConsent(r, customer, { Consents, ConsentHistory }) {
  const at = toIso(r.marketing_consent_at);
  const channel = r.channel === 'email' ? 'email' : r.channel === 'phone' ? 'sms' : null;
  if (!at || !channel || !customer || customer.status === 'anonymized') return null;
  const key = `WEB-CONSENT-${r.reference}`;
  if (ConsentHistory.some((h) => h.idempotencyKey === key)) return null;
  const current = Consents.find((c) => c.customerId === customer.customerId && c.consentChannel === channel);
  if (current && Date.parse(current.updatedAt) >= Date.parse(at)) return null;
  return applyConsents({ Consents, ConsentHistory }, customer.customerId, [[channel, true]], { at, key, source: 'Web' });
}

/** Sunucu kayıtlarını mevcut duruma uygular; `patch` yalnızca değişen tabloları içerir. */
export function mergeWebRecords(state, records) {
  let customers = state.Customers;
  let reservations = state.Reservations;
  let consents = { Consents: state.Consents, ConsentHistory: state.ConsentHistory };
  let added = 0;
  for (const r of records) {
    const next = applyOne(r, customers, reservations);
    ({ customers, reservations } = next);
    added += next.added;
    const granted = next.customerId && applyWebConsent(r, customers.find((c) => c.customerId === next.customerId), consents);
    if (granted) consents = { Consents: granted.Consents, ConsentHistory: granted.ConsentHistory };
  }
  const patch = {
    ...(customers !== state.Customers && { Customers: customers }),
    ...(reservations !== state.Reservations && { Reservations: reservations }),
    ...(consents.Consents !== state.Consents && consents),
  };
  return { patch, added };
}

/**
 * Mobil uygulamanın kafe siparişi ve dolap kayıtlarını ekler. Aynı `idempotencyKey` ikinci kez işlenmez
 * (uygulama aynı tarayıcıda doğrudan yazmış olabilir).
 */
export function mergeAppRecords(state, records) {
  let { Customers, Orders, OrderItems, LockerAssignments } = state;
  let added = 0;
  for (const r of records) {
    if (!r?.order || !r.customer || !Array.isArray(r.orderItems) || Orders.some((o) => o.idempotencyKey === r.idempotencyKey)) continue;
    const { contactKeys = [], ...incoming } = r.customer;
    let customer = Customers.find((c) => contactKeys.includes(c.webContactKey))
      ?? findCustomer(Customers, 'email', incoming.email)
      ?? findCustomer(Customers, 'phone', incoming.phone);
    if (!customer) {
      customer = { ...incoming, ...(contactKeys[0] && { webContactKey: contactKeys[0] }) };
      Customers = [...Customers, customer];
    }
    const { customerId } = customer;
    Orders = [...Orders, { ...r.order, customerId }];
    OrderItems = [...OrderItems, ...r.orderItems];
    if (r.lockerAssignment) LockerAssignments = [...LockerAssignments, { ...r.lockerAssignment, customerId }];
    added += 1;
  }
  return { patch: added ? { Customers, Orders, OrderItems, LockerAssignments } : {}, added };
}

/** Sipariş ucu yoksa ya da hata verirse rezervasyon eşitlemesi etkilenmez. */
async function syncAppRecords(store, signal) {
  try {
    const response = await fetch(ORDERS_URL, { credentials: 'include', signal });
    const body = response.ok ? await response.json() : null;
    if (body?.ok !== true || !Array.isArray(body.records)) return;
    const { patch, added } = mergeAppRecords(store.getState(), body.records);
    if (added) store.commit(patch);
  } catch {
    // yerel mod sessizce sürer
  }
}

let current = { ...DISCONNECTED, pendingRefs: [], pendingItems: [], syncing: false, syncedAt: null };
let inFlight = null;

/** Onay bekleyen kayıtlar: en yakın başlangıç üstte. */
const toPendingItem = (r) => ({
  reference: String(r.reference),
  fullName: String(r.full_name ?? 'Web Müşterisi').trim() || 'Web Müşterisi',
  area: String(r.area ?? ''),
  place: String(r.place ?? ''),
  startsAt: toIso(r.starts_at ?? r.startsAt),
  endsAt: toIso(r.ends_at ?? r.endsAt),
  partySize: Number(r.party_size ?? 1),
  channel: String(r.channel ?? ''),
  contactValue: String(r.contact_value ?? ''),
});
const byStart = (a, b) => (Date.parse(a.startsAt) || 0) - (Date.parse(b.startsAt) || 0);
const listeners = new Set();
const publish = (patch) => {
  current = { ...current, ...patch };
  listeners.forEach((l) => l());
};

/** Sunucudan web rezervasyonlarını çekip store'a idempotent işler. Asla hata fırlatmaz. */
export function syncWebReservations(store) {
  if (inFlight) return inFlight;
  inFlight = runSync(store).finally(() => { inFlight = null; });
  return inFlight;
}

async function runSync(store) {
  publish({ syncing: true });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let result = { ...DISCONNECTED, pendingRefs: [], pendingItems: [], added: 0, syncedAt: new Date().toISOString() };
  try {
    const response = await fetch(API_URL, { credentials: 'include', signal: controller.signal });
    const body = response.ok ? await response.json() : null;
    if (body?.ok === true && Array.isArray(body.reservations)) {
      const records = body.reservations.filter((r) => r?.reference);
      const { patch, added } = mergeWebRecords(store.getState(), records);
      if (Object.keys(patch).length) store.commit(patch);
      const days = records.map((r) => toIso(r.starts_at ?? r.startsAt ?? (r.date && `${r.date}T00:00`))?.slice(0, 10)).filter(Boolean).sort();
      result = { connected: true, count: records.length, added, latestDay: days.at(-1) ?? null, syncedAt: result.syncedAt,
        pendingRefs: records.filter((r) => r.status === 'pending').map((r) => String(r.reference)),
        pendingItems: records.filter((r) => r.status === 'pending').map(toPendingItem).sort(byStart) };
      await syncAppRecords(store, controller.signal);
    }
  } catch {
    // Ağ hatası, zaman aşımı ya da bozuk yanıt: yerel mod sessizce sürer.
  } finally {
    clearTimeout(timer);
  }
  publish({ ...result, syncing: false });
  return result;
}

/** CRM'deki kararı web sunucusuna bildirir (`confirm` | `cancel`). Asla hata fırlatmaz. */
export async function transitionWebReservation(reference, action) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${API_URL}/${encodeURIComponent(reference)}/${action}`, { method: 'POST', credentials: 'include', signal: controller.signal });
    const body = response.ok ? await response.json().catch(() => ({})) : null;
    if (!body || body.ok === false) return { ok: false };
    return { ok: true, status: body.status ?? (action === 'confirm' ? 'confirmed' : 'cancelled') };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Ekranlar için canlı durum ve elle yenileme. */
export function useWebSync(store) {
  const status = useSyncExternalStore(subscribe, () => current);
  return { ...status, refresh: () => syncWebReservations(store) };
}

/** Salt okunur anlık durum (React dışı tüketiciler için). */
export const getWebSyncState = () => current;
