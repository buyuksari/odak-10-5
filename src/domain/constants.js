export const FLOORS = Object.freeze([
  { no: 1, name: '1. Kat - Sosyal Odak', detail: 'Kafe, konuşmalı masalar ve bahçe', resources: ['masa'] },
  { no: 2, name: '2. Kat - Üretim ve Sınav', detail: 'Yalıtımlı grup odaları, YKS/KPSS deneme oturumları', resources: ['grup_odasi', 'deneme'] },
  { no: 3, name: '3. Kat - Derin Odak', detail: 'Sessiz bireysel masalar, ücretli şifreli dolaplar', resources: ['masa'] },
]);

export const CAPACITY = Object.freeze({
  floor2: Object.freeze({ groupRooms: 4, examSeats: 30 }),
  floor3: Object.freeze({ reservableDesks: 40, lockers: 60 }),
});

const ids = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`);
const RESOURCE_IDS = {
  '1|masa': ids('K1-M', 12),
  '2|grup_odasi': ids('K2-O', CAPACITY.floor2.groupRooms),
  '2|deneme': ids('K2-DNM', CAPACITY.floor2.examSeats),
  '3|masa': ids('K3-M', CAPACITY.floor3.reservableDesks),
};
export const resourceIds = (floor, resourceType) => RESOURCE_IDS[`${floor}|${resourceType}`] ?? [];
export const LOCKER_IDS = Object.freeze(ids('D-', CAPACITY.floor3.lockers));

export const DATA_PERIOD = Object.freeze({
  start: '2026-01-01T00:00:00+03:00',
  end: '2026-10-31T23:59:59+03:00',
  defaultPanelStart: '2026-10-01T00:00:00+03:00',
  defaultPanelEnd: '2026-10-31T23:59:59+03:00',
});

export const CHANNELS = Object.freeze(['Web', 'Resepsiyon', 'Telefon', 'WhatsApp']);
export const CONSENT_CHANNELS = Object.freeze(['sms', 'email', 'phone']);
export const URGENT_SLA_HOURS = 2;
/** Örnek işletme politikası (saat): ilk yanıt / çözüm. */
export const SLA_POLICY = Object.freeze({
  urgent: Object.freeze({ response: URGENT_SLA_HOURS, resolution: 12 }),
  high: Object.freeze({ response: 4, resolution: 24 }),
  normal: Object.freeze({ response: 24, resolution: 72 }),
  low: Object.freeze({ response: 48, resolution: 120 }),
});
