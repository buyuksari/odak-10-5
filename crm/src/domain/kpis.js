/**
 * Saf KPI ve grafik hesaplamaları (bkz. docs/kpi-sozlugu.md). Veriyi değiştirmez.
 * Filtre: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', channel: 'all' | CHANNELS }
 * Para kuruş tamsayıdır; hesaplanamayan değer null döner.
 */
import { CAPACITY, DATA_PERIOD, FLOORS } from './constants.js';
import { CATEGORIES, getProduct } from './catalog.js';
import { calcLineTotal, calcOrderNet, safeRatio } from './rules.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TZ = 3 * HOUR;
const RENEWAL_TOLERANCE = 7 * DAY;
const PASSIVE_AFTER = 30 * DAY;
const ENTRY_PRODUCTS = new Set(['PRD-GIR-01', 'PRD-GIR-02']);
const NIGHT_PASS = 'PRD-GIR-02';
const GROUP_ROOM_HOURS = 14; // işletme penceresi 09.00–23.00
const OCCUPYING = new Set(['confirmed', 'completed']);

export const DATA_FIRST_DAY = DATA_PERIOD.start.slice(0, 10);
export const DATA_LAST_DAY = DATA_PERIOD.end.slice(0, 10);
export const NIGHT_SHARE_TARGET = 0.1;

export const PRESETS = Object.freeze([
  { id: 'dec', label: 'Aralık 2026', from: '2026-12-01', to: '2026-12-31' },
  { id: 'nov', label: 'Kasım 2026', from: '2026-11-01', to: '2026-11-30' },
  { id: 'q', label: 'Son 3 Ay', from: '2026-10-01', to: '2026-12-31' },
  { id: 'all', label: 'Tüm Dönem Oca–Ara 2026', from: DATA_FIRST_DAY, to: DATA_LAST_DAY },
]);

// ---- Tarih ------------------------------------------------------------------
const startOf = (day) => Date.parse(`${day}T00:00:00+03:00`);
const dayOf = (ms) => new Date(ms + TZ).toISOString().slice(0, 10);
const hourOf = (ms) => new Date(ms + TZ).getUTCHours();
const isNight = (ms) => hourOf(ms) >= 23 || hourOf(ms) < 7;

function toRange(from, to) {
  const fromMs = startOf(from);
  const endMs = startOf(to) + DAY; // hariç üst sınır
  return { from, to, fromMs, endMs, days: Math.round((endMs - fromMs) / DAY) };
}

/** Seçili aralık + hemen önceki eş uzunluktaki aralık. Veri dışına taşıyorsa previous.covered = false. */
export function resolvePeriods({ from, to }) {
  const current = toRange(from, to);
  const prevFrom = current.fromMs - current.days * DAY;
  const previous = toRange(dayOf(prevFrom), dayOf(current.fromMs - DAY));
  return { current, previous: { ...previous, covered: prevFrom >= startOf(DATA_FIRST_DAY) } };
}

// ---- İndeks (veri başına bir kez) -------------------------------------------
const cache = new WeakMap();

function indexData(data) {
  if (cache.has(data)) return cache.get(data);

  const items = new Map();
  for (const item of data.OrderItems) {
    if (!items.has(item.orderId)) items.set(item.orderId, []);
    items.get(item.orderId).push(item);
  }
  const products = new Map(data.Products.map((p) => [p.id, p]));
  const deposits = new Set(data.Products.filter((p) => p.revenueType === 'deposit').map((p) => p.id));

  const orders = data.Orders.map((order) => {
    const lines = items.get(order.orderId) ?? [];
    const { net } = calcOrderNet(order, lines, deposits);
    return {
      id: order.orderId,
      customerId: order.customerId ?? null,
      channel: order.channel,
      at: Date.parse(order.createdAt),
      valid: order.status === 'completed' || order.status === 'partial_refund',
      net,
      lines: lines.filter((l) => !deposits.has(l.productId)),
    };
  });

  const firstValid = new Map();
  const lastValid = new Map();
  for (const o of orders) {
    if (!o.valid || !o.customerId) continue;
    if (!(firstValid.get(o.customerId) <= o.at)) firstValid.set(o.customerId, o.at);
    if (!(lastValid.get(o.customerId) >= o.at)) lastValid.set(o.customerId, o.at);
  }

  const orderById = new Map(orders.map((o) => [o.id, o]));
  const successors = new Map(
    data.Memberships.filter((m) => m.renewsMembershipId).map((m) => [m.renewsMembershipId, m]),
  );

  const index = { products, orders, orderById, firstValid, lastValid, successors };
  cache.set(data, index);
  return index;
}

/**
 * Siparişin net tutarını satırlara dağıtır (iade, satır tutarıyla orantılı).
 * Kuruş kalanları en büyük küsurdan başlayarak verilir: satır toplamı = sipariş neti.
 */
export function allocateOrderLines(lines, orderNet) {
  const totals = lines.map(calcLineTotal);
  const gross = totals.reduce((a, b) => a + b, 0);
  if (!gross) return lines.map((l) => ({ productId: l.productId, quantity: l.quantity, netKurus: 0 }));
  const raw = totals.map((t) => (t * orderNet) / gross);
  const shares = raw.map(Math.floor);
  let rest = orderNet - shares.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - shares[i], i])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .forEach(([, i]) => {
      if (rest > 0) {
        shares[i] += 1;
        rest -= 1;
      }
    });
  return lines.map((l, i) => ({ productId: l.productId, quantity: l.quantity, netKurus: shares[i] }));
}

const inRange = (ms, range) => ms >= range.fromMs && ms < range.endMs;
const matches = (channel, filter) => filter === 'all' || channel === filter;
const overlap = (startsAt, endsAt, range) =>
  Math.max(0, Math.min(Date.parse(endsAt), range.endMs) - Math.max(Date.parse(startsAt), range.fromMs));

const validOrdersIn = (index, range, channel) =>
  index.orders.filter((o) => o.valid && inRange(o.at, range) && matches(o.channel, channel));

// ---- Abonelik ---------------------------------------------------------------
const endOfMembership = (m) => Date.parse(m.cancelledAt ?? m.endsAt);
const activeAt = (m, ms) => Date.parse(m.startsAt) <= ms && endOfMembership(m) > ms;

/** Zinciri (yenilemeleri) izler; dönem içinde yenilenmeden bittiyse true. */
function lostWithin(membership, successors, range) {
  let current = membership;
  for (;;) {
    const end = endOfMembership(current);
    if (end >= range.endMs) return false;
    const next = successors.get(current.membershipId);
    if (!next || Date.parse(next.startsAt) - end > RENEWAL_TOLERANCE) return true;
    current = next;
  }
}

function subscriptionMetrics(data, index, range, channel) {
  const own = data.Memberships.filter(
    (m) => channel === 'all' || index.orderById.get(m.orderId)?.channel === channel,
  );

  const periodEnd = range.endMs - 1;
  let mrrKurus = 0;
  for (const m of own) {
    if (!index.products.get(m.productId)?.recurring && !getProduct(m.productId)?.recurring) continue;
    if (!activeAt(m, periodEnd)) continue;
    const line = index.orderById.get(m.orderId)?.lines.find((l) => l.productId === m.productId);
    mrrKurus += line ? calcLineTotal(line) : 0;
  }

  const atStart = own.filter((m) => activeAt(m, range.fromMs));
  const lost = atStart.filter((m) => lostWithin(m, index.successors, range)).length;

  return { mrrKurus, churn: ratio(lost, atStart.length) };
}

/** Kanal filtresinden etkilenmez: müşteri bazlı dönem sonu kesiti. */
function passiveRisk(data, index, range) {
  const periodEnd = range.endMs - 1;
  const subscribers = new Set(
    data.Memberships.filter((m) => Date.parse(m.startsAt) <= periodEnd).map((m) => m.customerId),
  );
  const lastBefore = new Map();
  for (const o of index.orders) {
    if (!o.valid || !o.customerId || o.at > periodEnd) continue;
    if (!(lastBefore.get(o.customerId) >= o.at)) lastBefore.set(o.customerId, o.at);
  }
  const base = data.Customers.filter(
    (c) => c.status !== 'anonymized' && Date.parse(c.createdAt) <= periodEnd && !subscribers.has(c.customerId),
  );
  const idle = base.filter(
    (c) => periodEnd - (lastBefore.get(c.customerId) ?? Date.parse(c.createdAt)) > PASSIVE_AFTER,
  );
  return ratio(idle.length, base.length);
}

// ---- KPI --------------------------------------------------------------------
const ratio = (numerator, denominator) => ({ numerator, denominator, value: safeRatio(numerator, denominator) });
const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);

function customersOf(index, orders, range) {
  const counts = new Map();
  for (const o of orders) if (o.customerId) counts.set(o.customerId, (counts.get(o.customerId) ?? 0) + 1);
  const fresh = new Set([...counts.keys()].filter((id) => inRange(index.firstValid.get(id), range)));
  return { counts, fresh };
}

function computeKpis(data, index, range, channel) {
  const orders = validOrdersIn(index, range, channel);
  const { counts, fresh } = customersOf(index, orders, range);
  const netSalesKurus = sum(orders, (o) => o.net);
  const activeCustomers = counts.size;

  const periodEnd = range.endMs - 1;
  const openTickets = data.Tickets.filter(
    (t) => Date.parse(t.openedAt) <= periodEnd && !(t.resolvedAt && Date.parse(t.resolvedAt) <= periodEnd),
  ).length;
  const resolved = data.Tickets.filter((t) => t.resolvedAt && inRange(Date.parse(t.resolvedAt), range));
  const resolutionHours = sum(resolved, (t) => (Date.parse(t.resolvedAt) - Date.parse(t.openedAt)) / HOUR);

  // Gece payı: giriş yapan rezervasyonlar (iptal / gelmedi hariç) + giriş satışları.
  const reservations = data.Reservations.filter((r) => matches(r.channel, channel));
  const entries = [
    ...reservations
      .filter((r) => OCCUPYING.has(r.status) && inRange(Date.parse(r.startsAt), range))
      .map((r) => Date.parse(r.startsAt)),
    ...orders.filter((o) => o.lines.some((l) => ENTRY_PRODUCTS.has(l.productId))).map((o) => o.at),
  ];
  const nightPassKurus = sum(orders, (o) =>
    sum(allocateOrderLines(o.lines, o.net).filter((l) => l.productId === NIGHT_PASS), (l) => l.netKurus));

  const roomHours = sum(
    reservations.filter((r) => r.resourceType === 'grup_odasi' && OCCUPYING.has(r.status)),
    (r) => overlap(r.startsAt, r.endsAt, range),
  ) / HOUR;
  const lockerDays = sum(
    data.LockerAssignments.filter((a) => channel === 'all' || index.orderById.get(a.orderId)?.channel === channel),
    (a) => overlap(a.startsAt, a.endsAt, range),
  ) / DAY;

  // Kafe ek satışı: müşteri-günü bazında.
  const visitDays = new Set();
  const cafeDays = new Set();
  for (const o of orders) {
    if (!o.customerId) continue;
    const key = `${o.customerId}|${dayOf(o.at)}`;
    for (const l of o.lines) {
      if (index.products.get(l.productId)?.category === CATEGORIES.CAFE) cafeDays.add(key);
      else visitDays.add(key);
    }
  }

  const subscriptions = subscriptionMetrics(data, index, range, channel);

  return {
    netSalesKurus,
    validOrderCount: orders.length,
    activeCustomers,
    newCustomers: fresh.size,
    existingCustomers: activeCustomers - fresh.size,
    aovKurus: orders.length ? Math.round(netSalesKurus / orders.length) : null,
    repeatRate: ratio([...counts.values()].filter((n) => n >= 2).length, activeCustomers),
    openTickets,
    avgResolutionHours: safeRatio(resolutionHours, resolved.length),
    resolvedCount: resolved.length,

    mrrKurus: subscriptions.mrrKurus,
    nightShare: ratio(entries.filter(isNight).length, entries.length),
    nightPassKurus,
    groupRoomUtilization: ratio(roomHours, CAPACITY.floor2.groupRooms * GROUP_ROOM_HOURS * range.days),
    lockerUtilization: ratio(lockerDays, CAPACITY.floor3.lockers * range.days),
    cafeAttachRate: ratio([...visitDays].filter((k) => cafeDays.has(k)).length, visitDays.size),
    subscriptionChurnRate: subscriptions.churn,
    passiveRiskRate: passiveRisk(data, index, range),
  };
}

// ---- Kıyas ------------------------------------------------------------------
const PERCENT_KEYS = [
  'netSalesKurus', 'validOrderCount', 'activeCustomers', 'newCustomers', 'aovKurus',
  'openTickets', 'avgResolutionHours', 'mrrKurus',
];
const POINT_KEYS = [
  'repeatRate', 'nightShare', 'groupRoomUtilization', 'lockerUtilization',
  'cafeAttachRate', 'subscriptionChurnRate', 'passiveRiskRate',
];

/** Tutar/adet: % değişim. Oran: yüzde puan farkı. Hesaplanamıyorsa change = null. */
export function compareKpis(current, previous) {
  const out = {};
  for (const key of PERCENT_KEYS) {
    const now = current[key];
    const before = previous?.[key] ?? null;
    const change = now === null || !before ? null : ((now - before) / before) * 100;
    out[key] = { kind: 'percent', change, previous: before };
  }
  for (const key of POINT_KEYS) {
    const now = current[key].value;
    const before = previous?.[key].value ?? null;
    const change = now === null || before === null ? null : (now - before) * 100;
    out[key] = { kind: 'point', change, previous: before };
  }
  return out;
}

// ---- Grafikler --------------------------------------------------------------
function monthlySeries(index, range, channel) {
  const lastMonth = Number(DATA_LAST_DAY.slice(5, 7));
  return Array.from({ length: lastMonth }, (_, i) => {
    const month = `${DATA_FIRST_DAY.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`;
    const fromMs = startOf(`${month}-01`);
    const next = new Date(`${month}-01T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const endMs = startOf(next.toISOString().slice(0, 10));
    const orders = validOrdersIn(index, { fromMs, endMs }, channel);
    return {
      month,
      netSalesKurus: sum(orders, (o) => o.net),
      validOrderCount: orders.length,
      activeCustomers: new Set(orders.map((o) => o.customerId).filter(Boolean)).size,
      selected: fromMs < range.endMs && endMs > range.fromMs,
    };
  });
}

function productBreakdown(index, orders, netSalesKurus) {
  const byProduct = new Map();
  for (const order of orders) {
    for (const line of allocateOrderLines(order.lines, order.net)) {
      const row = byProduct.get(line.productId)
        ?? { productId: line.productId, netKurus: 0, quantity: 0, orderIds: new Set() };
      row.netKurus += line.netKurus;
      row.quantity += line.quantity;
      row.orderIds.add(order.id);
      byProduct.set(line.productId, row);
    }
  }
  const products = [...byProduct.values()].map(({ orderIds, ...row }) => {
    const product = index.products.get(row.productId);
    return {
      ...row,
      name: product?.name ?? row.productId,
      category: product?.category ?? 'Bilinmeyen',
      orderCount: orderIds.size,
      share: safeRatio(row.netKurus, netSalesKurus),
    };
  }).sort((a, b) => b.netKurus - a.netKurus);

  const categories = Object.values(CATEGORIES).map((label) => {
    const rows = products.filter((p) => p.category === label);
    const netKurus = sum(rows, (p) => p.netKurus);
    return { label, netKurus, quantity: sum(rows, (p) => p.quantity), share: safeRatio(netKurus, netSalesKurus) };
  }).sort((a, b) => b.netKurus - a.netKurus);

  return { categories, topProducts: products.slice(0, 5) };
}

function customerSplit(index, orders, range) {
  const { fresh } = customersOf(index, orders, range);
  const net = { fresh: 0, existing: 0, anonymous: 0 };
  for (const o of orders) {
    net[!o.customerId ? 'anonymous' : fresh.has(o.customerId) ? 'fresh' : 'existing'] += o.net;
  }
  return { newNetKurus: net.fresh, existingNetKurus: net.existing, anonymousNetKurus: net.anonymous };
}

/**
 * 24 saatlik giriş/rezervasyon yoğunluğu; gece payı KPI'ı ile aynı kayıtları sayar.
 * floor verilirse yalnız o katın rezervasyonları sayılır (giriş satışlarının katı yoktur).
 */
function densityByHour(data, index, range, channel, floor = 0) {
  const counts = Array.from({ length: 24 }, () => 0);
  for (const r of data.Reservations) {
    if (!OCCUPYING.has(r.status) || !matches(r.channel, channel) || (floor && r.floor !== floor)) continue;
    const at = Date.parse(r.startsAt);
    if (inRange(at, range)) counts[hourOf(at)] += 1;
  }
  if (!floor) {
    for (const o of validOrdersIn(index, range, channel)) {
      if (o.lines.some((l) => ENTRY_PRODUCTS.has(l.productId))) counts[hourOf(o.at)] += 1;
    }
  }
  return counts.map((count, hour) => ({
    hour, label: `${String(hour).padStart(2, '0')}.00`, count, isNight: hour >= 23 || hour < 7,
  }));
}

export function computeHourlyDensity(data, { from, to, channel = 'all', floor = 0 }) {
  return densityByHour(data, indexData(data), toRange(from, to), channel, floor);
}

/** Satış adedine göre ilk ürünler (finans yetkisi olmayan rol için; tutar içermez). */
export function computeTopByQuantity(data, { from, to }, limit = 5) {
  const index = indexData(data);
  const orders = validOrdersIn(index, toRange(from, to), 'all');
  const rows = new Map();
  for (const order of orders) {
    for (const line of order.lines) {
      const row = rows.get(line.productId) ?? { productId: line.productId, quantity: 0, orderIds: new Set() };
      row.quantity += line.quantity;
      row.orderIds.add(order.id);
      rows.set(line.productId, row);
    }
  }
  return [...rows.values()]
    .map(({ productId, quantity, orderIds }) => ({
      productId, quantity, orderCount: orderIds.size, name: index.products.get(productId)?.name ?? productId,
    }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'tr'))
    .slice(0, limit);
}

/** Başlık özet satırı: en yoğun kat ve saat (dolu rezervasyonlar). */
function focusSummary(data, range, channel) {
  const floorHours = new Map();
  const startHours = new Map();
  for (const r of data.Reservations) {
    if (!OCCUPYING.has(r.status) || !matches(r.channel, channel) || !inRange(Date.parse(r.startsAt), range)) continue;
    floorHours.set(r.floor, (floorHours.get(r.floor) ?? 0) + (Date.parse(r.endsAt) - Date.parse(r.startsAt)) / HOUR);
    const hour = hourOf(Date.parse(r.startsAt));
    startHours.set(hour, (startHours.get(hour) ?? 0) + 1);
  }
  const top = (map) => [...map].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? null;
  const floor = top(floorHours);
  const hour = top(startHours);
  return {
    floorName: floor ? FLOORS.find((f) => f.no === floor[0])?.name : null,
    floorShare: floor ? safeRatio(floor[1], sum([...floorHours.values()], (v) => v)) : null,
    peakHour: hour ? hour[0] : null,
    reservationCount: sum([...startHours.values()], (v) => v),
    floorDistribution: [3, 2, 1].map((no) => {
      const hours = floorHours.get(no) ?? 0;
      return {
        floor: no,
        name: FLOORS.find((f) => f.no === no)?.name,
        hours,
        share: safeRatio(hours, sum([...floorHours.values()], (v) => v)),
      };
    }),
  };
}

export function computeDashboard(data, { from, to, channel = 'all' }) {
  const index = indexData(data);
  const periods = resolvePeriods({ from, to });
  const current = computeKpis(data, index, periods.current, channel);
  const previous = periods.previous.covered ? computeKpis(data, index, periods.previous, channel) : null;
  const orders = validOrdersIn(index, periods.current, channel);

  return {
    periods,
    current,
    previous,
    deltas: compareKpis(current, previous),
    monthly: monthlySeries(index, periods.current, channel),
    ...productBreakdown(index, orders, current.netSalesKurus),
    split: customerSplit(index, orders, periods.current),
    focus: {
      ...focusSummary(data, periods.current, channel),
      hourlyDensity: densityByHour(data, index, periods.current, channel),
    },
  };
}
