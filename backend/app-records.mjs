// POST /api/orders ve /api/lockers: mobil uygulama kaydını doğrulayıp veritabanına yazar.
// Fiyatlar istemciden alınmaz; CRM kataloğundan yeniden hesaplanır.
import { CATALOG } from '../crm/src/domain/catalog.js';

const PRICES = new Map(CATALOG.map((p) => [p.id, p.priceKurus]));
const CAFE = /^PRD-KAF-0[1-9]$/;
const LOCKER = 'PRD-ALN-03';
const id = (prefix, value) => new RegExp(`^${prefix}-[A-Z0-9]{4,12}$`).test(value);
const int = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const text = (value, max) => String(value ?? '').trim().slice(0, max);

const reply = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});

/** İstanbul ofsetli ISO metni; okunamayan ya da aralık dışı değer null. */
function iso(value, minMs, maxMs) {
  const ms = Date.parse(value);
  return ms >= minMs && ms <= maxMs ? new Date(ms + 3 * 3600000).toISOString().slice(0, 19) + '+03:00' : null;
}

/** İstemci kaydını yalnız bilinen alanlarla yeniden kurar; geçersizse null. */
export function cleanRecord(kind, input, now = Date.now()) {
  const day = 86400000;
  const recordId = input?.id;
  const orderId = input?.order?.orderId;
  const customer = input?.customer;
  const createdAt = iso(input?.createdAt, now - 30 * day, now + 300000);
  const fullName = text(customer?.fullName, 80);
  const phone = text(customer?.phone, 20).replace(/\D/g, '').slice(-10);
  const email = text(customer?.email, 254).toLowerCase();
  if (!id('ORD', orderId) || !id(kind === 'locker' ? 'LCK' : 'ORD', recordId) || (kind === 'order' && recordId !== orderId) ||
      input.idempotencyKey !== 'APP-' + recordId || !id('CUS', customer?.customerId) || !createdAt || !fullName ||
      (phone && phone.length !== 10) || (!phone && !email) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return null;

  const items = input.orderItems;
  if (!Array.isArray(items) || !int(items.length, 1, 30)) return null;
  const orderItems = [];
  for (const item of items) {
    const known = kind === 'locker' ? item?.productId === LOCKER : CAFE.test(item?.productId);
    if (!known || !id('OIT', item.orderItemId) || !int(item.quantity, 1, kind === 'locker' ? 12 : 60)) return null;
    const unitPriceKurus = PRICES.get(item.productId);
    const gross = unitPriceKurus * item.quantity;
    orderItems.push({ orderItemId: item.orderItemId, orderId, productId: item.productId, quantity: item.quantity,
      unitPriceKurus, discountKurus: int(item.discountKurus, 0, gross) ? item.discountKurus : 0 });
  }

  const record = {
    type: kind, id: recordId, idempotencyKey: 'APP-' + recordId, createdAt,
    customer: { customerId: customer.customerId, fullName, phone, email, channel: 'Web', status: 'active', createdAt },
    order: { orderId, customerId: customer.customerId, status: 'completed', channel: 'Web', createdAt, refunds: [], idempotencyKey: 'APP-' + recordId },
    orderItems,
  };
  if (kind === 'locker') {
    const locker = input.lockerAssignment;
    const endsAt = iso(locker?.endsAt, Date.parse(createdAt) + day, Date.parse(createdAt) + 400 * day);
    if (orderItems.length !== 1 || locker?.assignmentId !== recordId || !/^D-(0[1-9]|[1-5]\d|60)$/.test(locker.lockerNo) || !endsAt) return null;
    record.lockerAssignment = { assignmentId: recordId, customerId: customer.customerId, orderId, lockerNo: locker.lockerNo,
      startsAt: createdAt, endsAt, status: 'active' };
  }
  return record;
}

export function createAppRecords({ db, origin, rateLimit }) {
  return async function appRecords(request, { ip } = {}) {
    const url = new URL(request.url);
    const kind = url.pathname === '/api/lockers' ? 'locker' : 'order';
    if (request.method !== 'POST') return reply({ ok: false, error: 'method' }, 405);
    if (request.headers.get('origin') !== origin) return reply({ ok: false, error: 'forbidden' }, 403);
    try {
      await rateLimit(ip);
      const raw = await request.text();
      if (raw.length > 16000) return reply({ ok: false, error: 'too_large' }, 413);
      let input;
      try { input = JSON.parse(raw); } catch { return reply({ ok: false, error: 'invalid_body' }, 400); }
      const record = cleanRecord(kind, input);
      if (!record) return reply({ ok: false, error: 'invalid_body' }, 400);
      const { rows } = await db.query('select odak.app_submit_record($1, $2, $3) as saved',
        [record.idempotencyKey, kind, JSON.stringify(record)]);
      return rows[0]?.saved ? reply({ ok: true, id: record.id }, 201) : reply({ ok: false, error: 'daily_limit' }, 429);
    } catch (error) {
      if (error?.status === 429) return reply({ ok: false, error: 'throttled' }, 429, error.headers);
      console.error('app_record_error', { code: error?.code });
      return reply({ ok: false, error: 'unavailable' }, 503);
    }
  };
}
