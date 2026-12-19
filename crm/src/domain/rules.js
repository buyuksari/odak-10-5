/** Saf iş kuralları: yan etkisizdir, veriyi değiştirmez. */
import { can } from './roles.js';
import { isIsoDateTime } from './schema.js';
import { FLOORS, URGENT_SLA_HOURS } from './constants.js';

// ---- Para -----------------------------------------------------------------
const TL = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });

export function formatTL(kurus) {
  if (!Number.isInteger(kurus)) return '—';
  return TL.format(kurus / 100);
}

/** Sıfıra bölme korumalı oran; hesaplanamıyorsa null. */
export const safeRatio = (numerator, denominator) => (denominator ? numerator / denominator : null);

// ---- Sipariş tutarı -------------------------------------------------------
export function calcLineTotal({ quantity, unitPriceKurus, discountKurus = 0 }) {
  if (![quantity, unitPriceKurus, discountKurus].every(Number.isInteger)) {
    throw new TypeError('Tutarlar ve adet tamsayı olmalı');
  }
  if (quantity < 0 || unitPriceKurus < 0 || discountKurus < 0) throw new RangeError('Negatif değer olamaz');
  return Math.max(0, quantity * unitPriceKurus - discountKurus);
}

/** Aynı refundKey yalnızca bir kez sayılır. */
function sumRefunds(refunds = []) {
  const unique = new Map(refunds.map((r) => [r.refundKey, r.amountKurus]));
  return [...unique.values()].reduce((a, b) => a + b, 0);
}

/**
 * gross: indirim sonrası sipariş tutarı
 * cancelled: iptal edilen tutar (net satışa hiç katılmaz, ayrıca iade düşülmez)
 * refunded: düşülen iade
 * net: net gelir
 * items içindeki depozito satırları gelir sayılmaz (depositIds).
 */
export function calcOrderNet(order, items, depositIds = new Set()) {
  const lines = items.filter((i) => i.orderId === order.orderId && !depositIds.has(i.productId));
  const gross = lines.reduce((sum, i) => sum + calcLineTotal(i), 0);

  if (order.status === 'cancelled') return { gross, cancelled: gross, refunded: 0, net: 0 };

  let refunded = 0;
  if (order.status === 'refunded') refunded = gross;
  else if (order.status === 'partial_refund') refunded = Math.min(gross, sumRefunds(order.refunds));

  return { gross, cancelled: 0, refunded, net: gross - refunded };
}

// ---- PII maskeleme & KVKK --------------------------------------------------
export function maskPhone(phone) {
  const digits = normalizePhone(phone);
  return digits ? `0${digits[0]}** *** ** ${digits.slice(-2)}` : '—';
}

export function maskEmail(email) {
  if (!email || !email.includes('@')) return '—';
  return `${email[0]}***@***`;
}

export const maskName = (name) =>
  String(name ?? '').split(/\s+/).filter(Boolean).map((p) => `${p[0]}***`).join(' ') || '—';

/** Yönetici dışındaki (ve tanımsız) roller telefon/e-postayı maskeli görür. */
export function maskCustomerForRole(customer, role) {
  if (can(role, 'viewUnmaskedPii') && customer.status !== 'anonymized') return { ...customer };
  return {
    ...customer,
    phone: maskPhone(customer.phone),
    email: maskEmail(customer.email),
  };
}

/** Silme yerine anonimleştirme: kişisel alanlar kalıcı maskelenir, kimlik (FK) korunur. */
export function anonymizeCustomer(customer, at) {
  return {
    ...customer,
    fullName: maskName(customer.fullName),
    phone: '',
    email: '',
    status: 'anonymized',
    anonymizedAt: at,
  };
}

export const hasConsent = (consents, customerId, consentChannel) =>
  consents.some((c) => c.customerId === customerId && c.consentChannel === consentChannel && c.granted === true);

/** Kampanya yalnızca ilgili kanalda izni açık, anonim olmayan müşterilere hedeflenir. */
export const eligibleForCampaign = (customers, consents, consentChannel) =>
  customers.filter((c) => c.status !== 'anonymized' && hasConsent(consents, c.customerId, consentChannel));

// ---- Dedup -----------------------------------------------------------------
/** Türkiye numarasını 10 haneye indirger (5XXXXXXXXX); geçersizse ''. */
export function normalizePhone(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '').replace(/^(0090|90|0)/, '');
  return digits.length === 10 ? digits : '';
}

export const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase();

export function findDuplicateCustomer(candidate, customers) {
  const phone = normalizePhone(candidate.phone);
  const email = normalizeEmail(candidate.email);
  return (
    customers.find(
      (c) =>
        c.customerId !== candidate.customerId &&
        ((phone && normalizePhone(c.phone) === phone) || (email && normalizeEmail(c.email) === email)),
    ) ?? null
  );
}

// ---- Rezervasyon -----------------------------------------------------------
const BLOCKING = new Set(['confirmed', 'completed']);

export function validateReservationSlot({ floor, resourceType, startsAt, endsAt }) {
  if (!isIsoDateTime(startsAt) || !isIsoDateTime(endsAt)) return 'Tarihler offset içeren ISO 8601 olmalı';
  if (Date.parse(endsAt) <= Date.parse(startsAt)) return 'Bitiş, başlangıçtan sonra olmalı';
  if (!FLOORS.find((f) => f.no === floor)?.resources.includes(resourceType)) return 'Bu katta bu kaynak türü yok';
  return null;
}

/** Aynı kaynakta saat çakışan rezervasyonu döndürür. Uç uca saatler çakışma sayılmaz. */
export function findReservationConflict(candidate, reservations) {
  const start = Date.parse(candidate.startsAt);
  const end = Date.parse(candidate.endsAt);
  return (
    reservations.find(
      (r) =>
        r.reservationId !== candidate.reservationId &&
        r.floor === candidate.floor &&
        r.resourceId === candidate.resourceId &&
        BLOCKING.has(r.status) &&
        start < Date.parse(r.endsAt) &&
        Date.parse(r.startsAt) < end,
    ) ?? null
  );
}

// ---- Dolap ------------------------------------------------------------------
/** Başlamadan kapatılan atama izi (dolabı meşgul etmez). */
export const isVoidAssignment = (a) => a.status === 'released' && Date.parse(a.endsAt) - Date.parse(a.startsAt) <= 1000;

export const findLockerConflict = (candidate, assignments) =>
  assignments.find(
    (a) =>
      a.lockerNo === candidate.lockerNo &&
      !isVoidAssignment(a) &&
      Date.parse(candidate.startsAt) < Date.parse(a.endsAt) &&
      Date.parse(a.startsAt) < Date.parse(candidate.endsAt),
  ) ?? null;

// ---- Idempotency -----------------------------------------------------------
export const isValidIdempotencyKey = (key) => typeof key === 'string' && key.trim().length >= 8;

export function assertUniqueIdempotencyKey(key, usedKeys) {
  if (!isValidIdempotencyKey(key)) throw new Error('idempotencyKey zorunlu (en az 8 karakter)');
  if (usedKeys.has(key)) throw new Error('Bu idempotencyKey daha önce kullanıldı');
}

// ---- Destek SLA ------------------------------------------------------------
/** Yalnızca acil kayıtlar için: ilk yanıt 2 saat içinde mi? Diğerlerinde null. */
export function isUrgentSlaBreached(ticket, now) {
  if (ticket.priority !== 'urgent') return null;
  const answeredAt = ticket.firstResponseAt ?? now;
  return Date.parse(answeredAt) - Date.parse(ticket.openedAt) > URGENT_SLA_HOURS * 3600_000;
}
