/** Müşteri 360° ve dışa aktarma için saf fonksiyonlar. */
import { floorLabel } from './constants.js';
import { calcOrderNet, maskCustomerForRole } from './rules.js';

const CAMPAIGN_EVENT_LABELS = {
  targeted: 'Hedeflendi', sent: 'Gönderildi', opened: 'Açıldı', clicked: 'Tıklandı', converted: 'Dönüştü', opted_out: 'Vazgeçti',
};

const own = (rows, customerId) => rows.filter((r) => r.customerId === customerId);

export function customerOrders(data, customerId) {
  const deposits = new Set(data.Products.filter((p) => p.revenueType === 'deposit').map((p) => p.id));
  return own(data.Orders, customerId).map((order) => {
    const lines = data.OrderItems.filter((i) => i.orderId === order.orderId);
    return { order, lines, ...calcOrderNet(order, lines, deposits) };
  });
}

/** Yalnızca verilen müşteriye ait olaylar, yeniden eskiye. */
export function buildCustomerTimeline(data, customerId) {
  if (!customerId) return [];
  const product = new Map(data.Products.map((p) => [p.id, p.name]));
  const campaign = new Map(data.Campaigns.map((c) => [c.campaignId, c.name]));
  const events = [];
  const add = (id, at, type, title, status, amountKurus) =>
    events.push({ id, at, type, title, status, amountKurus, customerId });

  for (const { order, lines, net } of customerOrders(data, customerId)) {
    add(order.orderId, order.createdAt, 'Sipariş',
      lines.map((l) => `${l.quantity}× ${product.get(l.productId) ?? l.productId}`).join(', '), order.status, net);
  }
  for (const m of own(data.Memberships, customerId)) {
    add(m.membershipId, m.startsAt, 'Abonelik',
      `${product.get(m.productId) ?? m.productId}${m.renewsMembershipId ? ' (yenileme)' : ''}`, m.status);
    if (m.cancelledAt) add(`${m.membershipId}-X`, m.cancelledAt, 'Abonelik', `İptal: ${m.cancelReason ?? '—'}`, 'cancelled');
  }
  for (const r of own(data.Reservations, customerId)) add(r.reservationId, r.startsAt, 'Rezervasyon', `${floorLabel(r.floor)} · ${r.resourceId}`, r.status);
  for (const a of own(data.LockerAssignments, customerId)) add(a.assignmentId, a.startsAt, 'Dolap', `Şifreli dolap ${a.lockerNo}`, a.status);
  for (const x of own(data.Interactions, customerId)) add(x.interactionId, x.occurredAt, 'Etkileşim', `${x.type} · ${x.channel}`);
  for (const t of own(data.Tickets, customerId)) add(t.ticketId, t.openedAt, 'Destek', t.subject, t.status);
  for (const e of own(data.CampaignEvents, customerId)) add(e.eventId, e.occurredAt, 'Kampanya', `${campaign.get(e.campaignId) ?? e.campaignId} · ${CAMPAIGN_EVENT_LABELS[e.type] ?? e.type}`);

  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Excel için ; ayraçlı CSV. Telefon/e-posta role göre maskelenir; formül enjeksiyonu engellenir. */
export function buildCustomersCsv(customers, role) {
  const cell = (value) => {
    const text = String(value ?? '');
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  const header = ['Müşteri ID', 'Ad', 'Telefon', 'E-posta', 'Kanal', 'Durum', 'Kayıt tarihi'];
  const rows = customers.map((raw) => {
    const c = maskCustomerForRole(raw, role);
    return [c.customerId, c.fullName, c.phone, c.email, c.channel, c.status, c.createdAt];
  });
  return [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n');
}
