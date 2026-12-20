/**
 * İlişkisel veri modeli. Her tablo: pk, fields {type, required, ref, values}.
 * Tipler: string | int | bool | datetime (ISO 8601, offset zorunlu) | array | object
 * Para alanları "Kurus" ekiyle biter ve tamsayıdır.
 */
import { CHANNELS, CONSENT_CHANNELS } from './constants.js';

const f = (type, opts = {}) => ({ type, required: false, ...opts });
const req = (type, opts = {}) => f(type, { ...opts, required: true });
const fk = (table, opts = {}) => req('string', { ...opts, ref: table });
const optFk = (table) => f('string', { ref: table });
const oneOf = (values, opts = {}) => req('string', { ...opts, values });

export const STATUS = Object.freeze({
  customer: ['active', 'passive_risk', 'churned', 'anonymized'],
  order: ['completed', 'cancelled', 'refunded', 'partial_refund'],
  membership: ['active', 'expired', 'cancelled'],
  reservation: ['confirmed', 'completed', 'cancelled', 'no_show'],
  resourceType: ['masa', 'grup_odasi', 'deneme'],
  locker: ['active', 'released', 'expired'],
  ticket: ['open', 'in_progress', 'resolved', 'closed'],
  priority: ['low', 'normal', 'high', 'urgent'],
  campaign: ['draft', 'scheduled', 'running', 'completed', 'cancelled'],
  campaignEvent: ['targeted', 'sent', 'opened', 'clicked', 'converted', 'opted_out'],
});

export const SCHEMA = Object.freeze({
  Customers: {
    pk: 'customerId',
    fields: {
      customerId: req('string'),
      fullName: req('string'),
      phone: req('string', { optionalWhenAnonymized: true }),
      email: f('string'),
      channel: oneOf(CHANNELS),
      status: oneOf(STATUS.customer),
      createdAt: req('datetime'),
      anonymizedAt: f('datetime'),
    },
  },
  Products: {
    pk: 'id',
    fields: {
      id: req('string'),
      name: req('string'),
      category: req('string'),
      priceKurus: req('int'),
      revenueType: oneOf(['sale', 'deposit']),
      active: req('bool'),
    },
  },
  Orders: {
    pk: 'orderId',
    fields: {
      orderId: req('string'),
      customerId: optFk('Customers'), // anonim kafe satışı olabilir
      status: oneOf(STATUS.order),
      channel: oneOf(CHANNELS),
      createdAt: req('datetime'),
      refunds: f('array'), // [{ refundKey, amountKurus, at }], append-only
      cancelledAt: f('datetime'),
      idempotencyKey: req('string'),
    },
  },
  OrderItems: {
    pk: 'orderItemId',
    fields: {
      orderItemId: req('string'),
      orderId: fk('Orders'),
      productId: fk('Products'),
      quantity: req('int'),
      unitPriceKurus: req('int'), // satış anındaki birim fiyat
      discountKurus: req('int'), // satır toplamına uygulanan indirim
    },
  },
  Memberships: {
    pk: 'membershipId',
    fields: {
      membershipId: req('string'),
      customerId: fk('Customers'),
      productId: fk('Products'),
      orderId: optFk('Orders'),
      status: oneOf(STATUS.membership),
      startsAt: req('datetime'),
      endsAt: req('datetime'),
      renewsMembershipId: optFk('Memberships'),
      cancelledAt: f('datetime'),
      cancelReason: f('string'),
    },
  },
  Reservations: {
    pk: 'reservationId',
    fields: {
      reservationId: req('string'),
      customerId: fk('Customers'),
      orderId: optFk('Orders'),
      floor: req('int', { values: [1, 2, 3] }),
      resourceType: oneOf(STATUS.resourceType),
      resourceId: req('string'),
      startsAt: req('datetime'),
      endsAt: req('datetime'),
      status: oneOf(STATUS.reservation),
      channel: oneOf(CHANNELS),
      idempotencyKey: req('string'),
    },
  },
  LockerAssignments: {
    pk: 'assignmentId',
    fields: {
      assignmentId: req('string'),
      customerId: fk('Customers'),
      orderId: optFk('Orders'),
      lockerNo: req('string'),
      startsAt: req('datetime'),
      endsAt: req('datetime'),
      status: oneOf(STATUS.locker),
    },
  },
  Interactions: {
    pk: 'interactionId',
    fields: {
      interactionId: req('string'),
      customerId: fk('Customers'),
      channel: oneOf(CHANNELS),
      type: req('string'),
      note: f('string'),
      occurredAt: req('datetime'),
    },
  },
  Tickets: {
    pk: 'ticketId',
    fields: {
      ticketId: req('string'),
      customerId: optFk('Customers'),
      subject: req('string'),
      priority: oneOf(STATUS.priority),
      status: oneOf(STATUS.ticket),
      openedAt: req('datetime'),
      firstResponseAt: f('datetime'),
      resolvedAt: f('datetime'),
      satisfactionScore: f('int'), // yalnızca müşteri verdiyse; türetilmez
    },
  },
  Campaigns: {
    pk: 'campaignId',
    fields: {
      campaignId: req('string'),
      name: req('string'),
      consentChannel: oneOf(CONSENT_CHANNELS),
      segment: req('string'),
      status: oneOf(STATUS.campaign),
      startsAt: req('datetime'),
      endsAt: f('datetime'),
      costKurus: f('int'),
    },
  },
  CampaignEvents: {
    pk: 'eventId',
    fields: {
      eventId: req('string'),
      campaignId: fk('Campaigns'),
      customerId: fk('Customers'),
      type: oneOf(STATUS.campaignEvent),
      orderId: optFk('Orders'), // dönüşümde
      occurredAt: req('datetime'),
    },
  },
  Consents: {
    pk: 'consentId', // (customerId, consentChannel) tekildir
    fields: {
      consentId: req('string'),
      customerId: fk('Customers'),
      consentChannel: oneOf(CONSENT_CHANNELS),
      granted: req('bool'),
      updatedAt: req('datetime'),
    },
  },
  ConsentHistory: {
    pk: 'historyId',
    appendOnly: true,
    fields: {
      historyId: req('string'),
      customerId: fk('Customers'),
      consentChannel: oneOf(CONSENT_CHANNELS),
      granted: req('bool'),
      source: oneOf(CHANNELS),
      changedAt: req('datetime'),
      idempotencyKey: req('string'),
    },
  },
  AuditLogs: {
    pk: 'logId',
    appendOnly: true,
    fields: {
      logId: req('string'),
      actor: req('string'), // rol adı veya 'Web'
      action: req('string'),
      entity: req('string'),
      entityId: req('string'),
      at: req('datetime'),
      details: f('object'),
      idempotencyKey: f('string'),
    },
  },
});

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
export const isIsoDateTime = (v) => typeof v === 'string' && ISO_WITH_OFFSET.test(v) && !Number.isNaN(Date.parse(v));

const TYPE_CHECKS = {
  string: (v) => typeof v === 'string',
  int: Number.isInteger,
  bool: (v) => typeof v === 'boolean',
  datetime: isIsoDateTime,
  array: Array.isArray,
  object: (v) => typeof v === 'object' && !Array.isArray(v),
};

/** Kaydı şemaya göre doğrular; hata mesajlarını döndürür (boş dizi = geçerli). */
export function validateRecord(table, record) {
  const def = SCHEMA[table];
  if (!def) return [`Bilinmeyen tablo: ${table}`];
  const errors = [];
  // Canlı web müşterisi iptal/süre dolumu sonrası gizlilik gereği iletişimsiz gelebilir; telefon bu kayıtlarda her zaman opsiyoneldir.
  const emailWebCustomer = table === 'Customers' && String(record.customerId ?? '').startsWith('CUS-W');
  for (const [name, field] of Object.entries(def.fields)) {
    const value = record[name];
    if (value === undefined || value === null || value === '') {
      if (name === 'phone' && emailWebCustomer) continue;
      if (field.required && !(field.optionalWhenAnonymized && record.status === 'anonymized')) errors.push(`${table}.${name} zorunlu`);
      continue;
    }
    if (!TYPE_CHECKS[field.type](value)) errors.push(`${table}.${name} tipi ${field.type} olmalı`);
    else if (field.values && !field.values.includes(value)) errors.push(`${table}.${name} geçersiz değer: ${value}`);
  }
  return errors;
}
