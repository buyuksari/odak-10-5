/**
 * Saf analitik motoru: RFM, kohort, kampanya ve destek/SLA hesapları. Veriyi değiştirmez.
 * Geçerli sipariş: completed | partial_refund (iptal ve tam iade hariç); depozito tutara girmez.
 * RFM kural tabanlı davranışsal segmentasyondur, tahmin modeli değildir.
 */
import { CONSENT_CHANNELS, DATA_PERIOD, SLA_POLICY } from './constants.js';
import { calcOrderNet, safeRatio } from './rules.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TZ = 3 * HOUR;

const localDay = (iso) => new Date(Date.parse(iso) + TZ).toISOString().slice(0, 10);
const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);

const orderCache = new WeakMap(); // data -> geçerli siparişler
function validOrders(data) {
  if (orderCache.has(data)) return orderCache.get(data);
  const items = new Map();
  for (const item of data.OrderItems) {
    if (!items.has(item.orderId)) items.set(item.orderId, []);
    items.get(item.orderId).push(item);
  }
  const deposits = new Set(data.Products.filter((p) => p.revenueType === 'deposit').map((p) => p.id));
  const orders = data.Orders
    .filter((o) => o.status === 'completed' || o.status === 'partial_refund')
    .map((o) => {
      const lines = items.get(o.orderId) ?? [];
      return {
        orderId: o.orderId,
        customerId: o.customerId ?? null,
        at: Date.parse(o.createdAt),
        month: localDay(o.createdAt).slice(0, 7),
        day: localDay(o.createdAt),
        net: calcOrderNet(o, lines, deposits).net,
        discount: sum(lines, (l) => l.discountKurus),
      };
    });
  orderCache.set(data, orders);
  return orders;
}

// ---- RFM ---------------------------------------------------------------------
export const RFM_PERIODS = Object.freeze([
  { id: 'ytd', label: 'Yılbaşından', from: DATA_PERIOD.start.slice(0, 10), to: DATA_PERIOD.end.slice(0, 10) },
  { id: '6m', label: 'Son 6 Ay', from: '2026-07-01', to: '2026-12-31' },
  { id: '3m', label: 'Son 3 Ay', from: '2026-10-01', to: '2026-12-31' },
]);

/** R: son alışverişten bu yana tam gün (üst sınır dahil). */
export const R_RULES = Object.freeze([
  { score: 5, maxDays: 7, label: '0–7 gün' },
  { score: 4, maxDays: 21, label: '8–21 gün' },
  { score: 3, maxDays: 45, label: '22–45 gün' },
  { score: 2, maxDays: 75, label: '46–75 gün' },
  { score: 1, maxDays: Infinity, label: '76+ gün' },
]);
export const F_RULE_LABEL = 'F = dönemdeki geçerli sipariş adedi (5 ve üzeri = 5)';
export const M_RULES = Object.freeze([
  { score: 1, maxKurus: 15000, label: '≤150 TL' },
  { score: 2, maxKurus: 40000, label: '150–400 TL' },
  { score: 3, maxKurus: 100000, label: '400–1.000 TL' },
  { score: 4, maxKurus: 250000, label: '1.000–2.500 TL' },
  { score: 5, maxKurus: Infinity, label: '2.500 TL üzeri' },
]);

const range = (name, r, f) => Object.freeze({ name, r, f });
/** r ve f: [en düşük, en yüksek] puan; 25 hücrenin tamamını çakışmasız kaplar. */
export const RFM_SEGMENTS = Object.freeze([
  range('Kaybetmemeliyiz', [1, 2], [5, 5]),
  range('Sadık müşteriler', [3, 4], [4, 5]),
  range('Şampiyonlar', [5, 5], [4, 5]),
  range('Risk altında', [1, 2], [3, 4]),
  range('İlgi bekliyor', [3, 3], [3, 3]),
  range('Potansiyel sadıklar', [4, 5], [2, 3]),
  range('Uykuda', [1, 2], [1, 2]),
  range('Uyumak üzere', [3, 3], [1, 2]),
  range('Umut vadeden', [4, 4], [1, 1]),
  range('Yeni müşteriler', [5, 5], [1, 1]),
]);

const between = (v, [min, max]) => v >= min && v <= max;
export const segmentFor = (r, f) => RFM_SEGMENTS.find((s) => between(r, s.r) && between(f, s.f)).name;

const rfmCache = new WeakMap();

export function computeRfm(data, { from, to } = RFM_PERIODS[0]) {
  if (!rfmCache.has(data)) rfmCache.set(data, new Map());
  const cacheKey = `${from}|${to}`;
  const cached = rfmCache.get(data).get(cacheKey);
  if (cached) return cached;

  const reference = `${to}T23:59:59+03:00`;
  const start = Date.parse(`${from}T00:00:00+03:00`);
  const end = Date.parse(reference);
  const totals = new Map();
  for (const o of validOrders(data)) {
    if (!o.customerId || o.at < start || o.at > end) continue;
    const t = totals.get(o.customerId) ?? { frequency: 0, monetaryKurus: 0, last: 0 };
    t.frequency += 1;
    t.monetaryKurus += o.net;
    t.last = Math.max(t.last, o.at);
    totals.set(o.customerId, t);
  }

  const customers = [];
  const noPurchaseCustomers = [];
  for (const c of data.Customers) {
    if (c.status === 'anonymized') continue;
    const t = totals.get(c.customerId);
    if (!t) {
      noPurchaseCustomers.push(c.customerId);
      continue;
    }
    const days = Math.floor((end - t.last) / DAY);
    const r = R_RULES.find((x) => days <= x.maxDays).score;
    const f = Math.min(t.frequency, 5);
    const m = M_RULES.find((x) => t.monetaryKurus <= x.maxKurus).score;
    customers.push({
      customerId: c.customerId, days, frequency: t.frequency, monetaryKurus: t.monetaryKurus, r, f, m, segment: segmentFor(r, f),
    });
  }

  const result = {
    reference,
    customers,
    byId: new Map(customers.map((c) => [c.customerId, c])),
    noPurchaseCustomers,
    netKurus: sum(customers, (c) => c.monetaryKurus),
    segments: RFM_SEGMENTS.map((s) => ({ ...s, count: customers.filter((c) => c.segment === s.name).length })),
  };
  rfmCache.get(data).set(cacheKey, result);
  return result;
}

// ---- Kohort ------------------------------------------------------------------
export const COHORT_MONTHS = Object.freeze(
  Array.from({ length: Number(DATA_PERIOD.end.slice(5, 7)) }, (_, i) => `${DATA_PERIOD.end.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`),
);

export function computeCohorts(data) {
  const months = new Map(); // customerId -> alışveriş yapılan ay indeksleri
  for (const o of validOrders(data)) {
    const index = COHORT_MONTHS.indexOf(o.month);
    if (!o.customerId || index < 0) continue;
    if (!months.has(o.customerId)) months.set(o.customerId, new Set());
    months.get(o.customerId).add(index);
  }
  const members = COHORT_MONTHS.map(() => []);
  for (const set of months.values()) members[Math.min(...set)].push(set);

  return COHORT_MONTHS.map((month, start) => ({
    month,
    size: members[start].length,
    cells: COHORT_MONTHS.map((_, offset) => {
      if (start + offset >= COHORT_MONTHS.length) return { offset, state: 'unobserved' };
      const count = members[start].filter((set) => set.has(start + offset)).length;
      return { offset, state: 'observed', count, rate: safeRatio(count, members[start].length) ?? 0 };
    }),
  }));
}

// ---- Kampanya ----------------------------------------------------------------
export const STATUS_AUDIENCES = Object.freeze({ Aktif: 'active', 'Pasifleşme riski': 'passive_risk', 'Abonelik kaybı': 'churned' });
export const AUDIENCE_SEGMENTS = Object.freeze([
  'Tüm müşteriler', ...RFM_SEGMENTS.map((s) => s.name), ...Object.keys(STATUS_AUDIENCES),
]);

/** Segmentteki izinli (hedeflenebilir) müşteriler ve izni olmadığı için elenen sayısı. */
export function campaignAudience(data, { consentChannel, segment }) {
  if (!CONSENT_CHANNELS.includes(consentChannel) || !AUDIENCE_SEGMENTS.includes(segment)) {
    return { eligible: [], excludedNoConsent: 0 };
  }
  const alive = data.Customers.filter((c) => c.status !== 'anonymized');
  let members = alive;
  if (STATUS_AUDIENCES[segment]) members = alive.filter((c) => c.status === STATUS_AUDIENCES[segment]);
  else if (segment !== 'Tüm müşteriler') {
    const { byId } = computeRfm(data);
    members = alive.filter((c) => byId.get(c.customerId)?.segment === segment);
  }
  const granted = new Set(
    data.Consents.filter((c) => c.consentChannel === consentChannel && c.granted === true).map((c) => c.customerId),
  );
  const eligible = members.filter((c) => granted.has(c.customerId)).map((c) => c.customerId);
  return { eligible, excludedNoConsent: members.length - eligible.length };
}

const performance = (totals) => ({
  ...totals,
  conversion: { numerator: totals.converted, denominator: totals.sent, value: safeRatio(totals.converted, totals.sent) },
  costPerConversion: totals.converted ? Math.round(totals.totalCostKurus / totals.converted) : null,
});
const METRICS = ['sent', 'engaged', 'converted', 'optedOut', 'netKurus', 'budgetKurus', 'discountKurus', 'totalCostKurus'];
const aggregate = (rows) => performance(Object.fromEntries(METRICS.map((key) => [key, sum(rows, (r) => r[key])])));

export function computeCampaigns(data) {
  const orders = new Map(validOrders(data).map((o) => [o.orderId, o]));
  const campaigns = data.Campaigns.map((c) => {
    const events = data.CampaignEvents.filter((e) => e.campaignId === c.campaignId);
    const unique = (types, valid = () => true) =>
      new Set(events.filter((e) => types.includes(e.type) && valid(e)).map((e) => e.customerId));
    const sent = unique(['sent']);
    const reached = (e) => sent.has(e.customerId);
    const conversions = events.filter((e) => e.type === 'converted' && reached(e) && orders.has(e.orderId));
    const converted = [...new Set(conversions.map((e) => e.orderId))].map((id) => orders.get(id));
    const budgetKurus = c.costKurus ?? 0;
    const discountKurus = sum(converted, (o) => o.discount);
    return {
      campaignId: c.campaignId, name: c.name, consentChannel: c.consentChannel, segment: c.segment, status: c.status,
      startsAt: c.startsAt,
      ...performance({
        sent: sent.size,
        engaged: unique(['opened', 'clicked'], reached).size,
        converted: new Set(conversions.map((e) => e.customerId)).size,
        optedOut: unique(['opted_out'], reached).size,
        netKurus: sum(converted, (o) => o.net),
        budgetKurus,
        discountKurus,
        totalCostKurus: budgetKurus + discountKurus,
      }),
    };
  });
  const channels = CONSENT_CHANNELS.map((channel) => {
    const rows = campaigns.filter((c) => c.consentChannel === channel);
    return { channel, campaignCount: rows.length, ...aggregate(rows) };
  });
  return { campaigns, channels, totals: { campaignCount: campaigns.length, ...aggregate(campaigns) } };
}

// ---- Destek & SLA ------------------------------------------------------------
export const TICKET_CATEGORIES = Object.freeze([
  { name: 'Akustik & Gürültü', prefix: 'Gürültü' },
  { name: 'Wi-Fi & İnternet', prefix: 'Wi-Fi' },
  { name: 'Dolap & Erişim', prefix: 'Dolap' },
  { name: 'Kafe & Servis', prefix: 'Kafe' },
  { name: 'Diğer', prefix: null },
]);
export const ticketCategory = (subject) =>
  (TICKET_CATEGORIES.find((c) => c.prefix && subject.startsWith(c.prefix)) ?? TICKET_CATEGORIES.at(-1)).name;

const isOpen = (t) => t.status === 'open' || t.status === 'in_progress';

/** Yanıt/çözüm süreleri (saat) ve politika ihlali; bekleyen kayıtta süre `now`a göre ölçülür. */
export function ticketSla(ticket, now) {
  const policy = SLA_POLICY[ticket.priority];
  const opened = Date.parse(ticket.openedAt);
  const hoursTo = (iso) => (Date.parse(iso) - opened) / HOUR;
  const responseHours = ticket.firstResponseAt ? hoursTo(ticket.firstResponseAt) : null;
  const resolutionHours = ticket.resolvedAt ? hoursTo(ticket.resolvedAt) : null;
  const responseBreached = (responseHours ?? hoursTo(now)) > policy.response;
  const resolutionBreached = (resolutionHours ?? hoursTo(now)) > policy.resolution;
  return { responseHours, resolutionHours, responseBreached, resolutionBreached, breached: responseBreached || resolutionBreached };
}

export function computeSupport(data, now) {
  const tickets = data.Tickets;
  const urgent = tickets.filter((t) => t.priority === 'urgent')
    .map((t) => ({ t, sla: ticketSla(t, now) }))
    .filter(({ t, sla }) => t.firstResponseAt || sla.responseBreached);
  const met = urgent.filter(({ sla }) => !sla.responseBreached).length;

  // Ziyaret: müşteri-günü (geçerli sipariş veya tamamlanan rezervasyon); kayıtsız satış ayrı ziyarettir.
  const visits = new Set();
  for (const o of validOrders(data)) visits.add(o.customerId ? `${o.customerId}|${o.day}` : o.orderId);
  for (const r of data.Reservations) if (r.status === 'completed') visits.add(`${r.customerId}|${localDay(r.startsAt)}`);
  const noise = tickets.filter((t) => ticketCategory(t.subject) === TICKET_CATEGORIES[0].name).length;

  const categories = TICKET_CATEGORIES.map(({ name }) => {
    const rows = tickets.filter((t) => ticketCategory(t.subject) === name);
    return { name, count: rows.length, share: safeRatio(rows.length, tickets.length), open: rows.filter(isOpen).length };
  });

  return {
    urgentCompliance: { numerator: met, denominator: urgent.length, value: safeRatio(met, urgent.length) },
    noisePerThousand: { numerator: noise, denominator: visits.size, value: visits.size ? (noise / visits.size) * 1000 : null },
    categories,
  };
}
