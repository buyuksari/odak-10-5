/**
 * CRM içi merkezi yazma servisi.
 *
 * Her aksiyon: aksiyon(ctx, payload) -> { ok: true, data } | { ok: false, error: { code, message } }
 * ctx: { store, role, idempotencyKey?, now? }
 * - Rol yetkisi denetlenir, idempotencyKey üretilir/doğrulanır (aynı anahtar + aynı içerik = ilk yanıt).
 * - Her başarılı işlem AuditLogs'a tek bir eklemeli kayıt düşer (kişisel veri yazılmaz).
 */
import { validateRecord } from '../domain/schema.js';
import { CATEGORIES } from '../domain/catalog.js';
import { CHANNELS, CONSENT_CHANNELS, DATA_PERIOD, LOCKER_IDS, resourceIds } from '../domain/constants.js';
import { can } from '../domain/roles.js';
import {
  anonymizeCustomer,
  calcLineTotal,
  calcOrderNet,
  findDuplicateCustomer,
  findLockerConflict,
  findReservationConflict,
  formatTL,
  isValidIdempotencyKey,
  normalizeEmail,
  normalizePhone,
  validateReservationSlot,
} from '../domain/rules.js';
import { AUDIENCE_SEGMENTS, campaignAudience } from '../domain/analytics.js';
import { STATUS } from '../domain/schema.js';
import { appNow, toIso } from './clock.js';

export const LOCKER_PRODUCT_ID = 'PRD-ALN-03';
export const INTERACTION_TYPES = Object.freeze(['Görüşme', 'Telefon', 'WhatsApp', 'E-posta', 'Resepsiyon Notu']);
const DAY = 86_400_000;
const RENEW_HORIZON_DAYS = 30;
const processed = new WeakMap(); // store -> Map(idempotencyKey -> { fingerprint, response })

export const newIdempotencyKey = () => `IDM-${crypto.randomUUID()}`;

class ActionError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const stop = (code, message) => {
  throw new ActionError(code, message);
};
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ms = (iso) => Date.parse(iso);
/** Örnek veride uygulama saatinden ileri kayıtlar olabilir; olay, bağlı kaydından önceye tarihlenmez. */
const notBefore = (at, iso) => (iso && ms(iso) > ms(at) ? iso : at);

function execute(ctx, operation, permission, payload, handler) {
  const { store, role, idempotencyKey = newIdempotencyKey(), now = appNow } = ctx;
  const allowed = [permission].flat().some((p) => can(role, p));
  if (!allowed) return fail('FORBIDDEN', `${role} rolünün bu işlem için yetkisi yok`);
  if (!isValidIdempotencyKey(idempotencyKey)) return fail('IDEMPOTENCY_KEY_REQUIRED', 'idempotencyKey zorunlu (en az 8 karakter)');

  if (!processed.has(store)) processed.set(store, new Map());
  const seen = processed.get(store);
  const fingerprint = JSON.stringify([operation, payload]);
  const state = store.getState();
  const used = state.AuditLogs.some((l) => l.idempotencyKey === idempotencyKey);
  const previous = used ? seen.get(idempotencyKey) : null;
  if (previous) {
    return previous.fingerprint === fingerprint
      ? previous.response
      : fail('IDEMPOTENCY_KEY_REUSED', 'Anahtar farklı bir istekte kullanılmış');
  }
  if (used) {
    return fail('IDEMPOTENCY_KEY_REUSED', 'Bu idempotencyKey daha önce kullanıldı');
  }

  try {
    const at = now();
    const { changes, audit, data } = handler(state, at, idempotencyKey);
    for (const [table, rows] of Object.entries(changes)) {
      const before = new Set(state[table]);
      const errors = rows.filter((r) => !before.has(r)).flatMap((r) => validateRecord(table, r));
      if (errors.length) stop('VALIDATION', errors.join(', '));
    }
    const log = Object.freeze({ logId: nextId(state.AuditLogs, 'logId', 'LOG'), actor: role, at, idempotencyKey, ...audit });
    store.commit({ ...changes, AuditLogs: [...state.AuditLogs, log] });
    const response = { ok: true, data };
    seen.set(idempotencyKey, { fingerprint, response });
    return response;
  } catch (error) {
    if (error instanceof ActionError) return fail(error.code, error.message);
    throw error;
  }
}

// ---- Yardımcılar -------------------------------------------------------------
function numberer(rows, key, prefix, width = 5) {
  let max = rows.reduce((m, r) => Math.max(m, Number(/-(\d{1,8})$/.exec(r[key])?.[1] ?? 0)), 0);
  return () => `${prefix}-${String((max += 1)).padStart(width, '0')}`;
}
const nextId = (rows, key, prefix, width) => numberer(rows, key, prefix, width)();
const replace = (rows, key, next) => rows.map((r) => (r[key] === next[key] ? next : r));
const find = (rows, key, value, label) => rows.find((r) => r[key] === value) ?? stop('NOT_FOUND', `${label} bulunamadı`);

function activeCustomer(state, customerId) {
  const customer = find(state.Customers, 'customerId', customerId, 'Müşteri');
  if (customer.status === 'anonymized') stop('ANONYMIZED', 'Anonimleştirilmiş müşteri üzerinde işlem yapılamaz');
  return customer;
}

function customerFields(state, payload, customerId) {
  const fullName = String(payload.fullName ?? '').trim();
  const phone = normalizePhone(payload.phone);
  const email = normalizeEmail(payload.email);
  if (!fullName) stop('VALIDATION', 'Ad zorunlu');
  if (!phone) stop('VALIDATION', 'Geçerli bir telefon gerekli (10 hane)');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) stop('VALIDATION', 'E-posta biçimi geçersiz');
  if (!CHANNELS.includes(payload.channel)) stop('VALIDATION', 'Kanal seçin');
  const duplicate = findDuplicateCustomer({ customerId, phone, email }, state.Customers);
  if (duplicate) stop('DUPLICATE', `Bu telefon veya e-posta zaten kayıtlı: ${duplicate.customerId}`);
  return { fullName, phone, email, channel: payload.channel };
}

/** İzin durumunu günceller ve her değişikliği ConsentHistory'ye ekler. */
export function applyConsents(state, customerId, wanted, { at, key, source }) {
  let { Consents, ConsentHistory } = state;
  const consentId = numberer(Consents, 'consentId', 'CNS');
  const historyId = numberer(ConsentHistory, 'historyId', 'CNH');
  const ids = [];
  for (const [consentChannel, granted] of wanted) {
    const current = Consents.find((c) => c.customerId === customerId && c.consentChannel === consentChannel);
    const changedAt = notBefore(at, current?.updatedAt);
    const next = { consentId: current?.consentId ?? consentId(), customerId, consentChannel, granted, updatedAt: changedAt };
    Consents = current ? replace(Consents, 'consentId', next) : [...Consents, next];
    ConsentHistory = [...ConsentHistory, Object.freeze({
      historyId: historyId(), customerId, consentChannel, granted, source, changedAt,
      idempotencyKey: wanted.length === 1 ? key : `${key}:${consentChannel}`,
    })];
    ids.push(next.consentId);
  }
  return { Consents, ConsentHistory, ids };
}

/** Abonelik durumu değişince müşterinin güncel durumunu hesaplar. */
function statusFromMemberships(customer, memberships, at) {
  if (customer.status === 'anonymized') return customer;
  const own = memberships.filter((m) => m.customerId === customer.customerId);
  if (!own.length) return customer;
  const live = own.some((m) => m.status === 'active' && ms(m.endsAt) > ms(at));
  const status = live ? 'active' : 'churned';
  return status === customer.status ? customer : { ...customer, status };
}

/** Atamayı kapatır; kayıt silinmez. */
const released = (a, at) => ({
  ...a,
  status: 'released',
  endsAt: toIso(Math.max(Math.min(ms(at), ms(a.endsAt)), ms(a.startsAt) + 1000)),
});

/** Üyelikleri ve bağlı dolap atamalarını iptal eder. */
function cancelLinked(state, memberships, at, reason) {
  const ids = new Set(memberships.map((m) => m.membershipId));
  const orderIds = new Set(memberships.filter((m) => m.productId === LOCKER_PRODUCT_ID).map((m) => m.orderId).filter(Boolean));
  const Memberships = state.Memberships.map((m) =>
    ids.has(m.membershipId) ? { ...m, status: 'cancelled', cancelledAt: at, cancelReason: reason } : m);
  const LockerAssignments = state.LockerAssignments.map((a) =>
    orderIds.has(a.orderId) && a.status === 'active' ? released(a, at) : a);
  const customers = new Set(memberships.map((m) => m.customerId));
  const Customers = state.Customers.map((c) => (customers.has(c.customerId) ? statusFromMemberships(c, Memberships, at) : c));
  return { Memberships, LockerAssignments, Customers };
}

/** İstenen dolap (yoksa ilk boş dolap) için atama kaydı üretir. */
function buildAssignment(state, { customerId, orderId, lockerNo, startsAt, endsAt }) {
  const free = (no) => !findLockerConflict({ lockerNo: no, startsAt, endsAt }, state.LockerAssignments);
  if (lockerNo && !LOCKER_IDS.includes(lockerNo)) stop('VALIDATION', 'Geçersiz dolap numarası');
  if (lockerNo && !free(lockerNo)) stop('CONFLICT', `${lockerNo} bu tarihlerde dolu`);
  const chosen = lockerNo ?? LOCKER_IDS.find(free) ?? stop('CONFLICT', 'Boş dolap yok');
  return {
    assignmentId: nextId(state.LockerAssignments, 'assignmentId', 'LCK'),
    customerId, orderId, lockerNo: chosen, startsAt, endsAt, status: 'active',
  };
}

/** Sipariş + kalemler + (üyelik/dolap ürünlerinde) Memberships ve LockerAssignments. */
function buildOrder(state, payload, at, key) {
  const { customerId = null, channel = 'Resepsiyon', items = [], lockerNo } = payload;
  if (customerId) activeCustomer(state, customerId);
  if (!CHANNELS.includes(channel)) stop('VALIDATION', 'Kanal seçin');
  if (!items.length) stop('VALIDATION', 'En az bir ürün kalemi ekleyin');

  const orderId = nextId(state.Orders, 'orderId', 'ORD');
  const itemId = numberer(state.OrderItems, 'orderItemId', 'ITM');
  const productOf = (productId) => find(state.Products, 'id', productId, 'Ürün');
  const lines = items.map(({ productId, quantity, discountKurus = 0 }) => {
    const product = productOf(productId);
    if (!product.active) stop('VALIDATION', `${product.name} satışta değil`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) stop('VALIDATION', 'Adet 1–99 arasında olmalı');
    if (!Number.isInteger(discountKurus) || discountKurus < 0 || discountKurus > quantity * product.priceKurus) {
      stop('VALIDATION', `${product.name}: indirim 0 ile satır tutarı arasında olmalı`);
    }
    if (!customerId && product.category !== CATEGORIES.CAFE) stop('VALIDATION', `${product.name} için kayıtlı müşteri seçin`);
    if (product.membershipDays && quantity !== 1) stop('VALIDATION', `${product.name} adedi 1 olmalı`);
    return { orderItemId: itemId(), orderId, productId, quantity, unitPriceKurus: product.priceKurus, discountKurus };
  });
  if (lines.every((l) => productOf(l.productId).revenueType === 'deposit')) stop('VALIDATION', 'Depozito tek başına satılamaz');
  if (lines.filter((l) => l.productId === LOCKER_PRODUCT_ID).length > 1) stop('VALIDATION', 'Bir siparişte tek dolap satılabilir');

  const order = { orderId, ...(customerId && { customerId }), status: 'completed', channel, createdAt: at, idempotencyKey: key };
  let { Memberships, LockerAssignments } = state;
  const membershipId = numberer(Memberships, 'membershipId', 'MBR');
  const opened = [];
  for (const line of lines) {
    const days = productOf(line.productId).membershipDays;
    if (!days) continue;
    const membership = {
      membershipId: membershipId(), customerId, productId: line.productId, orderId,
      status: 'active', startsAt: at, endsAt: toIso(ms(at) + days * DAY),
    };
    Memberships = [...Memberships, membership];
    opened.push(membership.membershipId);
    if (line.productId === LOCKER_PRODUCT_ID) {
      LockerAssignments = [...LockerAssignments, buildAssignment({ ...state, LockerAssignments },
        { customerId, orderId, lockerNo, startsAt: membership.startsAt, endsAt: membership.endsAt })];
    }
  }
  const Customers = state.Customers.map((c) =>
    c.customerId === customerId && c.status !== 'active' ? { ...c, status: 'active' } : c);
  return {
    orderId,
    opened,
    totalKurus: lines.reduce((s, l) => s + calcLineTotal(l), 0),
    changes: { Orders: [...state.Orders, order], OrderItems: [...state.OrderItems, ...lines], Memberships, LockerAssignments, Customers },
  };
}

function orderAmounts(state, order) {
  const deposits = new Set(state.Products.filter((p) => p.revenueType === 'deposit').map((p) => p.id));
  return calcOrderNet(order, state.OrderItems.filter((i) => i.orderId === order.orderId), deposits);
}
const liveMembershipsOf = (state, orderId) => state.Memberships.filter((m) => m.orderId === orderId && m.status !== 'cancelled');

// ---- Müşteri ------------------------------------------------------------------
export const addCustomer = (ctx, payload) =>
  execute(ctx, 'addCustomer', 'writeOperations', payload, (state, at, key) => {
    const fields = customerFields(state, payload);
    const customerId = nextId(state.Customers, 'customerId', 'CUS', 4);
    const customer = { customerId, ...fields, status: 'active', createdAt: at };
    const wanted = CONSENT_CHANNELS.map((c) => [c, payload.consents?.[c] === true]);
    const { Consents, ConsentHistory } = applyConsents(state, customerId, wanted, { at, key, source: fields.channel });
    return {
      changes: { Customers: [...state.Customers, customer], Consents, ConsentHistory },
      audit: { action: 'create', entity: 'Customers', entityId: customerId },
      data: { customerId },
    };
  });

export const editCustomer = (ctx, payload) =>
  execute(ctx, 'editCustomer', 'writeOperations', payload, (state) => {
    const current = activeCustomer(state, payload.customerId);
    const fields = customerFields(state, payload, current.customerId);
    const changed = Object.keys(fields).filter((k) => fields[k] !== current[k]);
    return {
      changes: { Customers: replace(state.Customers, 'customerId', { ...current, ...fields }) },
      audit: { action: 'update', entity: 'Customers', entityId: current.customerId, details: { fields: changed } },
      data: { customerId: current.customerId },
    };
  });

export const updateCustomerConsent = (ctx, payload) =>
  execute(ctx, 'updateCustomerConsent', 'writeOperations', payload, (state, at, key) => {
    const { customerId, consentChannel, granted, source = 'Resepsiyon' } = payload;
    activeCustomer(state, customerId);
    if (!CONSENT_CHANNELS.includes(consentChannel) || typeof granted !== 'boolean') stop('VALIDATION', 'Kanal ve izin durumu zorunlu');
    const { Consents, ConsentHistory, ids } = applyConsents(state, customerId, [[consentChannel, granted]], { at, key, source });
    return {
      changes: { Consents, ConsentHistory },
      audit: { action: 'consent_update', entity: 'Consents', entityId: ids[0], details: { consentChannel, granted } },
      data: { consentId: ids[0], granted },
    };
  });

export const anonymizeCustomerAction = (ctx, payload) =>
  execute(ctx, 'anonymizeCustomer', 'deleteRecords', payload, (state, at, key) => {
    const current = activeCustomer(state, payload.customerId);
    const open = state.Consents
      .filter((c) => c.customerId === current.customerId && c.granted)
      .map((c) => [c.consentChannel, false]);
    const { Consents, ConsentHistory } = applyConsents(state, current.customerId, open, { at, key: `${key}:anon`, source: 'Resepsiyon' });
    // Serbest metin notlar kişisel veri içerebilir; etkileşim kaydı kalır, not metni silinir.
    const Interactions = state.Interactions.map((x) => {
      if (x.customerId !== current.customerId || !x.note) return x;
      const { note, ...rest } = x;
      return rest;
    });
    return {
      changes: { Customers: replace(state.Customers, 'customerId', anonymizeCustomer(current, at)), Consents, ConsentHistory, Interactions },
      audit: { action: 'anonymize', entity: 'Customers', entityId: current.customerId },
      data: { customerId: current.customerId },
    };
  });

export const addInteraction = (ctx, payload) =>
  execute(ctx, 'addInteraction', 'writeOperations', payload, (state, at) => {
    const { customerId, channel, type } = payload;
    const customer = activeCustomer(state, customerId);
    const note = String(payload.note ?? '').trim();
    if (!CHANNELS.includes(channel)) stop('VALIDATION', 'Kanal seçin');
    if (!INTERACTION_TYPES.includes(type)) stop('VALIDATION', 'Etkileşim türü seçin');
    if (note.length < 3) stop('VALIDATION', 'Not en az 3 karakter olmalı');
    const interaction = {
      interactionId: nextId(state.Interactions, 'interactionId', 'INT'),
      customerId, channel, type, note, occurredAt: notBefore(at, customer.createdAt),
    };
    return {
      changes: { Interactions: [...state.Interactions, interaction] },
      audit: { action: 'add_interaction', entity: 'Interactions', entityId: interaction.interactionId, details: { type, channel } },
      data: { interactionId: interaction.interactionId },
    };
  });

// ---- Rezervasyon & dolap -------------------------------------------------------
export const createReservation = (ctx, payload) =>
  execute(ctx, 'createReservation', 'writeOperations', payload, (state, at, key) => {
    const { customerId, floor, resourceType, resourceId, startsAt, endsAt, channel = 'Resepsiyon' } = payload;
    const customer = activeCustomer(state, customerId);
    const slotError = validateReservationSlot({ floor, resourceType, startsAt, endsAt });
    if (slotError) stop('VALIDATION', slotError);
    if (!resourceIds(floor, resourceType).includes(resourceId)) stop('VALIDATION', 'Bu katta böyle bir kaynak yok');
    if (ms(startsAt) < ms(customer.createdAt)) stop('VALIDATION', 'Başlangıç, müşteri kayıt zamanından önce olamaz');
    if (ms(endsAt) > ms(DATA_PERIOD.end)) stop('VALIDATION', `Rezervasyon ${DATA_PERIOD.end.slice(0, 10).split('-').reverse().join('.')} veri dönemi içinde bitmeli`);

    const reservation = {
      reservationId: nextId(state.Reservations, 'reservationId', 'RSV'),
      customerId, floor, resourceType, resourceId, startsAt, endsAt, status: 'confirmed', channel, idempotencyKey: key,
    };
    const conflict = findReservationConflict(reservation, state.Reservations);
    if (conflict) {
      stop('CONFLICT', `${resourceId} seçilen saatte dolu (${conflict.reservationId}, ${conflict.startsAt.slice(11, 16)}–${conflict.endsAt.slice(11, 16)})`);
    }
    return {
      changes: { Reservations: [...state.Reservations, reservation] },
      audit: { action: 'create', entity: 'Reservations', entityId: reservation.reservationId },
      data: { reservationId: reservation.reservationId },
    };
  });

export const transitionReservation = (ctx, payload) =>
  execute(ctx, 'transitionReservation', 'writeOperations', payload, (state, at) => {
    const current = find(state.Reservations, 'reservationId', payload.reservationId, 'Rezervasyon');
    const { status } = payload;
    if (!['completed', 'no_show', 'cancelled'].includes(status)) stop('VALIDATION', 'Geçersiz durum');
    if (current.status !== 'confirmed') stop('INVALID_STATE', 'Yalnızca onaylı rezervasyon güncellenebilir');
    if (status !== 'cancelled' && ms(current.startsAt) > ms(at)) stop('INVALID_STATE', 'Rezervasyon saati henüz gelmedi');
    return {
      changes: { Reservations: replace(state.Reservations, 'reservationId', { ...current, status }) },
      audit: { action: status, entity: 'Reservations', entityId: current.reservationId, details: { from: current.status, to: status } },
      data: { reservationId: current.reservationId, status },
    };
  });

/** Süren dolap aboneliği boşta ise ücretsiz yeniden atar; yoksa aylık dolap satışı açar. */
export const assignLocker = (ctx, payload) =>
  execute(ctx, 'assignLocker', 'writeOperations', payload, (state, at, key) => {
    const { customerId, lockerNo } = payload;
    activeCustomer(state, customerId);
    if (!LOCKER_IDS.includes(lockerNo)) stop('VALIDATION', 'Geçersiz dolap numarası');
    const paid = state.Memberships.find((m) =>
      m.customerId === customerId && m.productId === LOCKER_PRODUCT_ID && m.status === 'active'
      && ms(m.startsAt) <= ms(at) && ms(m.endsAt) > ms(at)
      && !state.LockerAssignments.some((a) => a.orderId === m.orderId && a.status === 'active'));

    let changes;
    let orderId;
    if (paid) {
      const assignment = buildAssignment(state, { customerId, orderId: paid.orderId, lockerNo, startsAt: at, endsAt: paid.endsAt });
      changes = { LockerAssignments: [...state.LockerAssignments, assignment] };
      orderId = paid.orderId;
    } else {
      const sale = buildOrder(state, { customerId, lockerNo, items: [{ productId: LOCKER_PRODUCT_ID, quantity: 1 }] }, at, key);
      changes = sale.changes;
      orderId = sale.orderId;
    }
    const { assignmentId } = changes.LockerAssignments.at(-1);
    return {
      changes,
      audit: { action: 'assign', entity: 'LockerAssignments', entityId: assignmentId, details: { lockerNo, orderId, newSale: !paid } },
      data: { assignmentId, orderId, newSale: !paid },
    };
  });

export const releaseLocker = (ctx, payload) =>
  execute(ctx, 'releaseLocker', 'writeOperations', payload, (state, at) => {
    const current = find(state.LockerAssignments, 'assignmentId', payload.assignmentId, 'Dolap ataması');
    if (current.status !== 'active') stop('INVALID_STATE', 'Bu atama zaten kapalı');
    return {
      changes: { LockerAssignments: replace(state.LockerAssignments, 'assignmentId', released(current, at)) },
      audit: { action: 'release', entity: 'LockerAssignments', entityId: current.assignmentId, details: { lockerNo: current.lockerNo } },
      data: { assignmentId: current.assignmentId },
    };
  });

// ---- Sipariş, abonelik, katalog -----------------------------------------------
export const createOrder = (ctx, payload) =>
  execute(ctx, 'createOrder', 'writeOperations', payload, (state, at, key) => {
    const { orderId, opened, totalKurus, changes } = buildOrder(state, payload, at, key);
    return {
      changes,
      audit: { action: 'create', entity: 'Orders', entityId: orderId, details: { memberships: opened } },
      data: { orderId, membershipIds: opened, totalKurus },
    };
  });

export const cancelOrder = (ctx, payload) =>
  execute(ctx, 'cancelOrder', 'writeOperations', payload, (state, at) => {
    const order = find(state.Orders, 'orderId', payload.orderId, 'Sipariş');
    if (order.status === 'cancelled') stop('INVALID_STATE', 'Sipariş zaten iptal edilmiş');
    if (order.status === 'refunded') stop('INVALID_STATE', 'İade edilmiş sipariş iptal edilemez');
    if (order.status === 'partial_refund') stop('INVALID_STATE', 'Kısmi iadeli sipariş iptal edilemez; kalan tutarı iade edin');
    const linked = cancelLinked(state, liveMembershipsOf(state, order.orderId), at, 'Sipariş iptali');
    return {
      changes: { Orders: replace(state.Orders, 'orderId', { ...order, status: 'cancelled', cancelledAt: notBefore(at, order.createdAt) }), ...linked },
      audit: { action: 'cancel', entity: 'Orders', entityId: order.orderId, details: { from: order.status } },
      data: { orderId: order.orderId },
    };
  });

/** amountKurus verilmezse kalan tutarın tamamı iade edilir. */
export const refundOrder = (ctx, payload) =>
  execute(ctx, 'refundOrder', 'refundOrders', payload, (state, at) => {
    const { orderId, refundKey } = payload;
    if (!isValidIdempotencyKey(refundKey)) stop('VALIDATION', 'refundKey zorunlu (en az 8 karakter)');
    const order = find(state.Orders, 'orderId', orderId, 'Sipariş');
    if (state.Orders.some((o) => o.refunds?.some((r) => r.refundKey === refundKey))) {
      stop('DUPLICATE', 'Bu iade daha önce işlendi; tekrar düşülmedi');
    }
    if (!['completed', 'partial_refund'].includes(order.status)) stop('INVALID_STATE', 'İptal veya tam iade edilmiş sipariş iade edilemez');
    const { net } = orderAmounts(state, order);
    const amountKurus = payload.amountKurus ?? net;
    if (!Number.isInteger(amountKurus) || amountKurus <= 0 || amountKurus > net) {
      stop('VALIDATION', `İade tutarı 0'dan büyük ve en fazla ${formatTL(net)} olmalı`);
    }
    const full = amountKurus === net;
    const next = {
      ...order,
      status: full ? 'refunded' : 'partial_refund',
      refunds: [...(order.refunds ?? []), { refundKey, amountKurus, at: notBefore(at, order.createdAt) }],
    };
    const linked = full ? cancelLinked(state, liveMembershipsOf(state, orderId), at, 'Tam iade') : {};
    return {
      changes: { Orders: replace(state.Orders, 'orderId', next), ...linked },
      audit: { action: 'refund', entity: 'Orders', entityId: orderId, details: { refundKey, amountKurus } },
      data: { orderId, amountKurus, status: next.status },
    };
  });

export const renewMembership = (ctx, payload) =>
  execute(ctx, 'renewMembership', 'writeOperations', payload, (state, at, key) => {
    const old = find(state.Memberships, 'membershipId', payload.membershipId, 'Abonelik');
    if (old.status === 'cancelled') stop('INVALID_STATE', 'İptal edilmiş abonelik yenilenemez; yeni sipariş açın');
    if (state.Memberships.some((m) => m.renewsMembershipId === old.membershipId && m.status !== 'cancelled')) {
      stop('INVALID_STATE', 'Bu abonelik zaten yenilenmiş');
    }
    activeCustomer(state, old.customerId);
    const product = find(state.Products, 'id', old.productId, 'Ürün');
    const start = Math.max(ms(old.endsAt), ms(at));
    if (start > ms(at) + RENEW_HORIZON_DAYS * DAY) stop('INVALID_STATE', 'Yenileme için henüz erken');
    const startsAt = toIso(start);
    const endsAt = toIso(start + product.membershipDays * DAY);

    const orderId = nextId(state.Orders, 'orderId', 'ORD');
    const order = { orderId, customerId: old.customerId, status: 'completed', channel: 'Resepsiyon', createdAt: at, idempotencyKey: key };
    const line = {
      orderItemId: nextId(state.OrderItems, 'orderItemId', 'ITM'), orderId, productId: product.id,
      quantity: 1, unitPriceKurus: product.priceKurus, discountKurus: 0,
    };
    const membershipId = nextId(state.Memberships, 'membershipId', 'MBR');
    const membership = {
      membershipId, customerId: old.customerId, productId: product.id, orderId,
      status: 'active', startsAt, endsAt, renewsMembershipId: old.membershipId,
    };
    let { LockerAssignments } = state;
    if (product.id === LOCKER_PRODUCT_ID) {
      const last = LockerAssignments.findLast((a) => a.orderId === old.orderId);
      const range = { customerId: old.customerId, orderId, startsAt, endsAt };
      const same = last && !findLockerConflict({ lockerNo: last.lockerNo, startsAt, endsAt }, LockerAssignments);
      LockerAssignments = [...LockerAssignments, buildAssignment(state, { ...range, lockerNo: same ? last.lockerNo : undefined })];
    }
    const Memberships = [...state.Memberships, membership];
    return {
      changes: {
        Orders: [...state.Orders, order],
        OrderItems: [...state.OrderItems, line],
        Memberships,
        LockerAssignments,
        Customers: state.Customers.map((c) => (c.customerId === old.customerId ? statusFromMemberships(c, Memberships, at) : c)),
      },
      audit: { action: 'renew', entity: 'Memberships', entityId: membershipId, details: { renews: old.membershipId, orderId } },
      data: { membershipId, orderId },
    };
  });

export const cancelMembership = (ctx, payload) =>
  execute(ctx, 'cancelMembership', 'writeOperations', payload, (state, at) => {
    const current = find(state.Memberships, 'membershipId', payload.membershipId, 'Abonelik');
    if (current.status !== 'active') stop('INVALID_STATE', 'Yalnızca aktif abonelik iptal edilebilir');
    return {
      changes: cancelLinked(state, [current], at, payload.reason || 'Müşteri talebi'),
      audit: { action: 'cancel', entity: 'Memberships', entityId: current.membershipId },
      data: { membershipId: current.membershipId },
    };
  });

/** Yalnızca katalog fiyatı değişir; OrderItems.unitPriceKurus'a dokunulmaz. */
export const updateProductPrice = (ctx, payload) =>
  execute(ctx, 'updateProductPrice', 'manageSystem', payload, (state) => {
    const product = find(state.Products, 'id', payload.productId, 'Ürün');
    const { priceKurus } = payload;
    if (!Number.isInteger(priceKurus) || priceKurus <= 0) stop('VALIDATION', 'Fiyat sıfırdan büyük olmalı');
    return {
      changes: { Products: replace(state.Products, 'id', { ...product, priceKurus }) },
      audit: { action: 'price_update', entity: 'Products', entityId: product.id, details: { from: product.priceKurus, to: priceKurus } },
      data: { productId: product.id, priceKurus },
    };
  });

// ---- Destek & kampanya ---------------------------------------------------------
const NEXT_TICKET_STATUS = { open: 'in_progress', in_progress: 'resolved', resolved: 'closed' };

export const createTicket = (ctx, payload) =>
  execute(ctx, 'createTicket', ['writeOperations', 'manageSupport'], payload, (state, at) => {
    const { customerId, priority } = payload;
    const subject = String(payload.subject ?? '').trim();
    const customer = activeCustomer(state, customerId);
    if (!subject) stop('VALIDATION', 'Konu zorunlu');
    if (!STATUS.priority.includes(priority)) stop('VALIDATION', 'Öncelik seçin');
    const ticket = {
      ticketId: nextId(state.Tickets, 'ticketId', 'TCK'),
      customerId, subject, priority, status: 'open', openedAt: notBefore(at, customer.createdAt),
    };
    return {
      changes: { Tickets: [...state.Tickets, ticket] },
      audit: { action: 'create', entity: 'Tickets', entityId: ticket.ticketId, details: { priority } },
      data: { ticketId: ticket.ticketId },
    };
  });

/** open -> in_progress -> resolved -> closed. Memnuniyet puanı hiçbir adımda üretilmez. */
export const transitionTicket = (ctx, payload) =>
  execute(ctx, 'transitionTicket', 'manageSupport', payload, (state, at) => {
    const current = find(state.Tickets, 'ticketId', payload.ticketId, 'Destek kaydı');
    const { status } = payload;
    if (NEXT_TICKET_STATUS[current.status] !== status) stop('INVALID_STATE', 'Bu durum geçişi yapılamaz');
    const next = { ...current, status };
    if (current.status === 'open' && !next.firstResponseAt) next.firstResponseAt = notBefore(at, current.openedAt);
    if (status === 'resolved') next.resolvedAt = notBefore(at, next.firstResponseAt ?? current.openedAt);
    return {
      changes: { Tickets: replace(state.Tickets, 'ticketId', next) },
      audit: { action: status, entity: 'Tickets', entityId: current.ticketId, details: { from: current.status, to: status } },
      data: { ticketId: current.ticketId, status },
    };
  });

/** Yalnızca seçili kanalda izni açık, anonim olmayan müşterilere "sent" yazar; gerçek mesaj gönderilmez. */
export const createCampaignSimulation = (ctx, payload) =>
  execute(ctx, 'createCampaignSimulation', 'manageCampaigns', payload, (state, at) => {
    const { consentChannel, segment, budgetKurus } = payload;
    const name = String(payload.name ?? '').trim();
    if (!name) stop('VALIDATION', 'Kampanya adı zorunlu');
    if (!CONSENT_CHANNELS.includes(consentChannel)) stop('VALIDATION', 'İzin kanalı seçin');
    if (!AUDIENCE_SEGMENTS.includes(segment)) stop('VALIDATION', 'Hedef segment seçin');
    if (!Number.isInteger(budgetKurus) || budgetKurus < 0) stop('VALIDATION', 'Bütçe 0 veya daha büyük olmalı');
    const { eligible, excludedNoConsent } = campaignAudience(state, { consentChannel, segment });
    if (!eligible.length) stop('NO_AUDIENCE', 'Bu segmentte seçili kanalda izni açık müşteri yok');

    const campaignId = nextId(state.Campaigns, 'campaignId', 'CMP', 2);
    const campaign = { campaignId, name, consentChannel, segment, status: 'running', startsAt: at, costKurus: budgetKurus };
    const eventId = numberer(state.CampaignEvents, 'eventId', 'EVT');
    const consentAt = new Map(
      state.Consents.filter((c) => c.consentChannel === consentChannel).map((c) => [c.customerId, c.updatedAt]),
    );
    const events = eligible.map((customerId) => ({
      eventId: eventId(), campaignId, customerId, type: 'sent', occurredAt: notBefore(at, consentAt.get(customerId)),
    }));
    return {
      changes: { Campaigns: [...state.Campaigns, campaign], CampaignEvents: [...state.CampaignEvents, ...events] },
      audit: { action: 'simulate', entity: 'Campaigns', entityId: campaignId, details: { targeted: eligible.length, excludedNoConsent } },
      data: { campaignId, targeted: eligible.length, excludedNoConsent },
    };
  });
