/**
 * Web sitesi entegrasyon adaptörü (Kanal: Web).
 *
 * Kullanım:
 *   const crm = createCrmAdapter(store);
 *   const res = await crm.createCustomer({ fullName, phone, email }, { idempotencyKey });
 *
 * Yanıt: { ok: true, data } | { ok: false, error: { code, message } }
 * Aynı anahtar + aynı içerik tekrar gelirse ilk yanıt döner (yeni kayıt açılmaz).
 * Not: Tarayıcı tarafı iskelettir; kimlik doğrulama ve yetki kontrolü sunucuda yapılmalıdır.
 */
import { validateRecord } from '../domain/schema.js';
import { CONSENT_CHANNELS } from '../domain/constants.js';
import {
  findDuplicateCustomer,
  findReservationConflict,
  isValidIdempotencyKey,
  normalizeEmail,
  normalizePhone,
  validateReservationSlot,
} from '../domain/rules.js';
import { DATA_PERIOD, resourceIds } from '../domain/constants.js';
import { appNow } from './clock.js';

const CHANNEL = 'Web';
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (data) => ({ ok: true, data });
const newId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

export function createCrmAdapter(store, { now = appNow } = {}) {
  const processed = new Map(); // idempotencyKey -> { fingerprint, response }

  const audit = (action, entity, entityId, idempotencyKey) => [
    ...store.getState().AuditLogs,
    Object.freeze({ logId: newId('LOG'), actor: CHANNEL, action, entity, entityId, at: now(), idempotencyKey }),
  ];

  async function write(operation, payload, { idempotencyKey } = {}, handler) {
    if (!isValidIdempotencyKey(idempotencyKey)) {
      return fail('IDEMPOTENCY_KEY_REQUIRED', 'idempotencyKey zorunlu (en az 8 karakter)');
    }
    const fingerprint = JSON.stringify([operation, payload]);
    const used = store.getState().AuditLogs.some((l) => l.idempotencyKey === idempotencyKey);
    const previous = processed.get(idempotencyKey);
    if (!previous && used) return fail('IDEMPOTENCY_KEY_REUSED', 'Bu idempotencyKey daha önce işlendi');
    if (previous) {
      return previous.fingerprint === fingerprint
        ? previous.response
        : fail('IDEMPOTENCY_KEY_REUSED', 'Anahtar farklı bir istekte kullanılmış');
    }
    const response = handler();
    if (response.ok) processed.set(idempotencyKey, { fingerprint, response });
    return response;
  }

  const customerExists = (customerId) =>
    store.getState().Customers.some((c) => c.customerId === customerId && c.status !== 'anonymized');

  return {
    createCustomer(payload, options) {
      return write('createCustomer', payload, options, () => {
        const phone = normalizePhone(payload.phone);
        if (!phone) return fail('VALIDATION', 'Geçerli bir telefon gerekli');
        const customer = {
          customerId: newId('CUS'),
          fullName: String(payload.fullName ?? '').trim(),
          phone,
          email: normalizeEmail(payload.email),
          channel: CHANNEL,
          status: 'active',
          createdAt: now(),
        };
        const errors = validateRecord('Customers', customer);
        if (errors.length) return fail('VALIDATION', errors.join(', '));

        const { Customers } = store.getState();
        const duplicate = findDuplicateCustomer(customer, Customers);
        // Mevcut kaydın kişisel verisi web'e döndürülmez, yalnızca kimliği.
        if (duplicate) return ok({ customerId: duplicate.customerId, duplicate: true });

        store.commit({
          Customers: [...Customers, customer],
          AuditLogs: audit('create', 'Customers', customer.customerId, options.idempotencyKey),
        });
        return ok({ customerId: customer.customerId, duplicate: false });
      });
    },

    createReservation(payload, options) {
      return write('createReservation', payload, options, () => {
        if (!customerExists(payload.customerId)) return fail('NOT_FOUND', 'Müşteri bulunamadı');
        const reservation = {
          reservationId: newId('RSV'),
          customerId: payload.customerId,
          floor: payload.floor,
          resourceType: payload.resourceType,
          resourceId: payload.resourceId,
          startsAt: payload.startsAt,
          endsAt: payload.endsAt,
          status: 'confirmed',
          channel: CHANNEL,
          idempotencyKey: options.idempotencyKey,
        };
        const errors = validateRecord('Reservations', reservation);
        const slotError = errors.length ? errors.join(', ') : validateReservationSlot(reservation);
        if (slotError) return fail('VALIDATION', slotError);

        const { Reservations, Customers } = store.getState();
        const owner = Customers.find((c) => c.customerId === reservation.customerId);
        if (!resourceIds(reservation.floor, reservation.resourceType).includes(reservation.resourceId)) {
          return fail('VALIDATION', 'Bu katta böyle bir kaynak yok');
        }
        if (Date.parse(reservation.startsAt) < Date.parse(owner.createdAt)
          || Date.parse(reservation.endsAt) > Date.parse(DATA_PERIOD.end)) {
          return fail('VALIDATION', `Saat, kayıt zamanı ile ${DATA_PERIOD.end.slice(0, 10).split('-').reverse().join('.')} arasında olmalı`);
        }
        if (findReservationConflict(reservation, Reservations)) {
          return fail('CONFLICT', 'Seçilen saat aralığı dolu');
        }
        store.commit({
          Reservations: [...Reservations, reservation],
          AuditLogs: audit('create', 'Reservations', reservation.reservationId, options.idempotencyKey),
        });
        return ok({ reservationId: reservation.reservationId });
      });
    },

    updateConsent(payload, options) {
      return write('updateConsent', payload, options, () => {
        const { customerId, consentChannel, granted } = payload;
        if (!customerExists(customerId)) return fail('NOT_FOUND', 'Müşteri bulunamadı');
        if (!CONSENT_CHANNELS.includes(consentChannel) || typeof granted !== 'boolean') {
          return fail('VALIDATION', 'consentChannel ve granted (true/false) zorunlu');
        }
        const { Consents, ConsentHistory } = store.getState();
        let at = now();
        const current = Consents.find((c) => c.customerId === customerId && c.consentChannel === consentChannel);
        if (current && Date.parse(current.updatedAt) > Date.parse(at)) at = current.updatedAt;
        const next = { consentId: current?.consentId ?? newId('CNS'), customerId, consentChannel, granted, updatedAt: at };

        store.commit({
          Consents: current ? Consents.map((c) => (c === current ? next : c)) : [...Consents, next],
          ConsentHistory: [
            ...ConsentHistory,
            Object.freeze({
              historyId: newId('CNH'), customerId, consentChannel, granted,
              source: CHANNEL, changedAt: at, idempotencyKey: options.idempotencyKey,
            }),
          ],
          AuditLogs: audit('consent_update', 'Consents', next.consentId, options.idempotencyKey),
        });
        return ok({ consentId: next.consentId, granted });
      });
    },
  };
}
