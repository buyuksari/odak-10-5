/**
 * Deterministik sentetik veri üretici. Math.random / Date.now kullanılmaz:
 * aynı seed her zaman birebir aynı veri setini üretir.
 */
import { CATALOG, getProduct } from '../domain/catalog.js';
import { CAPACITY, CONSENT_CHANNELS, DATA_PERIOD, URGENT_SLA_HOURS } from '../domain/constants.js';
import { ROLES } from '../domain/roles.js';
import { calcLineTotal } from '../domain/rules.js';

export const DEFAULT_SEED = 20261120;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const TZ = 3 * HOUR;
const START = Date.parse(DATA_PERIOD.start);
const END = Date.parse(DATA_PERIOD.end);
const CONFIRMED_FROM = Date.parse('2026-10-27T00:00:00+03:00');
const PASSIVE_CUTOFF = Date.parse('2026-09-25T00:00:00+03:00');
/** Sınav dönemleri (Ocak, Mayıs, Haziran, Ekim) daha yoğun. */
const MONTH_WEIGHT = [1.35, 0.85, 0.9, 1, 1.4, 1.45, 0.7, 0.75, 1, 1.35];
const EXAM_MONTHS = [0, 4, 5, 9];

const iso = (ms) => `${new Date(ms + TZ).toISOString().slice(0, 19)}+03:00`;
const local = (ms) => new Date(ms + TZ); // getUTC* ile yerel saat okunur
const pad = (n, w = 2) => String(n).padStart(w, '0');
const clampEnd = (ms) => Math.min(ms, END);

/** mulberry32 */
function createRandom(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const chance = (p) => next() < p;
  const shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { next, int, pick, chance, shuffle };
}

const DAYS = [];
for (let t = START; t < END; t += DAY) DAYS.push({ at: t, weight: MONTH_WEIGHT[local(t).getUTCMonth()] });

export function generateDataset(seed = DEFAULT_SEED) {
  const rnd = createRandom(seed);

  /** Ay ağırlıklı gün + gerçekçi saat; nightShare kadarı 23.00-07.00. */
  function timeBetween(from, to, nightShare = 0.15) {
    const lo = Math.max(START, from);
    const hi = Math.max(lo, clampEnd(to));
    const days = DAYS.filter((d) => d.at + DAY > lo && d.at <= hi);
    let roll = rnd.next() * days.reduce((s, d) => s + d.weight, 0);
    const day = days.find((d) => (roll -= d.weight) < 0) ?? days.at(-1);
    const hour = rnd.chance(nightShare) ? (23 + rnd.int(0, 7)) % 24 : rnd.int(7, 22);
    const at = day.at + hour * HOUR + rnd.int(0, 59) * MIN;
    if (at >= lo && at <= hi) return at;
    return lo + Math.floor(rnd.next() * (hi - lo));
  }

  // ---- Müşteriler ----------------------------------------------------------
  const segments = rnd.shuffle([
    ...Array(230).fill('one_off'), ...Array(310).fill('regular'),
    ...Array(120).fill('loyal'), ...Array(140).fill('passive'),
  ]);
  const people = segments
    .map((segment) => {
      const latest = { one_off: END - 2 * DAY, regular: END - 30 * DAY, loyal: END - 90 * DAY, passive: PASSIVE_CUTOFF - 40 * DAY }[segment];
      // Sadık ve düzenli müşterilerin bir bölümü yıl başından beri kayıtlı.
      const createdAt = segment !== 'one_off' && rnd.chance(0.3) ? timeBetween(START, START + 45 * DAY, 0) : timeBetween(START, latest, 0.05);
      const lastActive = segment === 'passive' ? Math.min(createdAt + rnd.int(20, 120) * DAY, PASSIVE_CUTOFF) : END;
      return { segment, createdAt, lastActive };
    })
    .sort((a, b) => a.createdAt - b.createdAt);
  people.forEach((p, i) => {
    const n = pad(i + 1, 4);
    p.record = {
      customerId: `CUS-${n}`,
      fullName: `Müşteri ${n}`,
      phone: `500000${n}`, // 500 öneki gerçek operatöre ait değildir
      email: `musteri${n}@ornek.invalid`,
      channel: rnd.pick(['Web', 'Web', 'Resepsiyon', 'Resepsiyon', 'Resepsiyon', 'Telefon', 'WhatsApp']),
      status: 'active',
      createdAt: iso(p.createdAt),
    };
  });
  const bySegment = (...names) => people.filter((p) => names.includes(p.segment));

  // ---- Sipariş yardımcıları ------------------------------------------------
  const orders = [];
  const line = (productId, quantity = 1, discountRate = 0) => {
    const unitPriceKurus = getProduct(productId).priceKurus;
    return { productId, quantity, unitPriceKurus, discountKurus: Math.round(quantity * unitPriceKurus * discountRate) };
  };
  const addOrder = (person, at, lines, extra = {}) => {
    const order = {
      person, at, lines, status: 'completed', refunds: [],
      channel: person ? rnd.pick([person.record.channel, 'Resepsiyon', 'Resepsiyon']) : 'Resepsiyon',
      ...extra,
    };
    orders.push(order);
    return order;
  };
  const saleTotal = (order) =>
    order.lines.filter((l) => getProduct(l.productId).revenueType !== 'deposit').reduce((s, l) => s + calcLineTotal(l), 0);
  const refund = (order, amountKurus, at) => {
    order.refunds.push({ amountKurus, at: clampEnd(at) });
  };

  // ---- Abonelikler ve dolaplar ---------------------------------------------
  const memberships = [];
  const assignments = [];
  const lockerFreeAt = new Array(CAPACITY.floor3.lockers).fill(START);
  let founders = 0;

  function subscribe(person, productId, firstStart, { renewChance, lockers = false }) {
    const days = getProduct(productId).membershipDays;
    let start = firstStart;
    let previous = null;
    let lockerIndex = -1;
    if (lockers) {
      lockerIndex = lockerFreeAt.findIndex((free) => free <= start);
      if (lockerIndex < 0) return;
    }
    while (start <= END) {
      const end = start + days * DAY;
      const lines = [line(productId)];
      if (productId === 'PRD-GIR-04' && !previous && founders < 45 && start < Date.parse('2026-04-01T00:00:00+03:00')) {
        lines.push(line('PRD-GIR-06'));
        founders += 1;
      }
      const order = addOrder(person, start, lines);
      const cancelAt = start + rnd.int(3, days - 2) * DAY;
      const cancelled = cancelAt <= END && rnd.chance(0.03);
      const membership = {
        person, productId, order, previous, start, end,
        cancelledAt: cancelled ? cancelAt : null,
        status: cancelled ? 'cancelled' : end > END ? 'active' : 'expired',
      };
      memberships.push(membership);
      if (lockers) {
        const until = cancelled ? cancelAt : end;
        assignments.push({
          person, order, start, end: until,
          lockerNo: `D-${pad(lockerIndex + 1)}`,
          status: cancelled ? 'released' : end > END ? 'active' : 'expired',
        });
        lockerFreeAt[lockerIndex] = until;
      }
      if (cancelled) {
        if (rnd.chance(0.5)) {
          order.status = 'partial_refund';
          refund(order, Math.round((saleTotal(order) * (end - cancelAt)) / (end - start)), cancelAt);
        }
        return;
      }
      if (!rnd.chance(renewChance)) return;
      previous = membership;
      start = end;
    }
  }

  bySegment('loyal').forEach((p, i) => {
    const first = timeBetween(p.createdAt, p.createdAt + 25 * DAY);
    const productId = i % 7 === 0 ? 'PRD-GIR-03' : 'PRD-GIR-04';
    subscribe(p, productId, first, { renewChance: productId === 'PRD-GIR-03' ? 0.9 : 0.93 });
    if (i % 5 < 2) subscribe(p, 'PRD-ALN-03', first + rnd.int(1, 20) * HOUR, { renewChance: 0.94, lockers: true });
  });
  rnd.shuffle(bySegment('regular')).slice(0, 100).forEach((p) => {
    const windows = DAYS.filter((d) => d.at >= p.createdAt && EXAM_MONTHS.includes(local(d.at).getUTCMonth()));
    if (windows.length) subscribe(p, 'PRD-GIR-05', rnd.pick(windows).at + rnd.int(8, 20) * HOUR, { renewChance: 0.15 });
  });

  // ---- Rezervasyonlar ------------------------------------------------------
  const reservations = [];
  const booked = new Map(); // "kat|kaynak" -> [[başlangıç, bitiş]]
  const members = bySegment('regular', 'loyal');
  const weekendDays = DAYS.filter((d) => [0, 6].includes(local(d.at).getUTCDay()));
  const kinds = [
    { floor: 3, resourceType: 'masa', count: 780, ids: CAPACITY.floor3.reservableDesks, prefix: 'K3-M' },
    { floor: 2, resourceType: 'grup_odasi', count: 210, ids: CAPACITY.floor2.groupRooms, prefix: 'K2-O' },
    { floor: 2, resourceType: 'deneme', count: 220, ids: CAPACITY.floor2.examSeats, prefix: 'K2-DNM' },
  ];
  for (const kind of kinds) {
    let made = 0;
    while (made < kind.count) {
      const person = rnd.pick(members);
      let start;
      let hours;
      if (kind.resourceType === 'deneme') {
        const sessions = weekendDays.filter((d) => d.at > person.createdAt);
        if (!sessions.length) continue;
        const weighted = sessions.flatMap((d) => Array(Math.round(d.weight * 4)).fill(d.at));
        start = rnd.pick(weighted) + rnd.pick([10, 14]) * HOUR;
        hours = 3;
      } else {
        start = Math.floor(timeBetween(person.createdAt + 2 * HOUR, END - 6 * HOUR, 0.17) / HOUR) * HOUR;
        hours = kind.resourceType === 'masa' ? rnd.int(2, 5) : rnd.int(1, 3);
      }
      const end = start + hours * HOUR;
      if (start < person.createdAt || end > END) continue;
      const resourceId = `${kind.prefix}${pad(rnd.int(1, kind.ids))}`;
      const key = `${kind.floor}|${resourceId}`;
      const slots = booked.get(key) ?? [];
      if (slots.some(([s, e]) => start < e && s < end)) continue;
      booked.set(key, [...slots, [start, end]]);

      const roll = rnd.next();
      const status = roll < 0.1 ? 'cancelled' : start >= CONFIRMED_FROM ? 'confirmed' : roll < 0.17 ? 'no_show' : 'completed';
      const createdAt = Math.max(person.createdAt + MIN, start - rnd.int(1, 48) * HOUR);
      let order = null;
      if (kind.resourceType !== 'masa') {
        const productLine = kind.resourceType === 'deneme' ? line('PRD-ALN-04') : line('PRD-ALN-01', hours);
        order = addOrder(person, createdAt, [productLine], status === 'cancelled' ? { status: 'cancelled' } : {});
      }
      reservations.push({
        person, order, createdAt, start, end, status, resourceId,
        floor: kind.floor, resourceType: kind.resourceType,
        channel: rnd.pick(['Web', 'Web', 'Resepsiyon', 'Telefon', 'WhatsApp']),
      });
      made += 1;
    }
  }

  // ---- Günlük satışlar (toplam ~2.500 siparişe tamamlanır) ------------------
  const CAFE = CATALOG.filter((p) => p.id.startsWith('PRD-KAF')).map((p) => p.id);
  const standalone = [];
  function dailySale(person, at) {
    const lines = [];
    const hour = local(at).getUTCHours();
    const roll = rnd.next();
    if (person && roll < 0.45) lines.push(line(hour >= 23 || hour < 7 ? 'PRD-GIR-02' : 'PRD-GIR-01', 1, rnd.chance(0.1) ? 0.1 : 0));
    else if (person && roll < 0.49) lines.push(line(rnd.pick(['PRD-ALN-02', 'PRD-ALN-05'])));
    const cafeCount = lines.length ? (rnd.chance(0.35) ? 1 : 0) : rnd.int(1, 3);
    rnd.shuffle(CAFE).slice(0, cafeCount).forEach((id) => lines.push(line(id, rnd.chance(0.15) ? 2 : 1)));
    standalone.push(addOrder(person, at, lines));
  }
  const saleFor = (p) => dailySale(p, p.segment === 'one_off'
    ? timeBetween(p.createdAt, p.createdAt + 2 * DAY)
    : timeBetween(p.createdAt, p.lastActive));

  const ordered = new Set(orders.map((o) => o.person));
  people.filter((p) => !ordered.has(p)).forEach(saleFor);
  // Düzenli müşterilerin çoğu son 30 günde de uğramıştır.
  bySegment('regular').filter(() => rnd.chance(0.5))
    .forEach((p) => dailySale(p, timeBetween(Math.max(p.createdAt, END - 29 * DAY), END)));
  const repeaters = [...bySegment('regular'), ...bySegment('regular'), ...bySegment('loyal'), ...bySegment('passive')];
  while (orders.length < 2500) {
    if (rnd.chance(0.07)) dailySale(null, timeBetween(START, END));
    else saleFor(rnd.pick(repeaters));
  }

  // ---- İptal ve iadeler ----------------------------------------------------
  const share = (ratio) => Math.round(orders.length * ratio);
  const pool = rnd.shuffle(standalone);
  let cancelledCount = orders.filter((o) => o.status === 'cancelled').length;
  while (cancelledCount < share(0.042)) {
    pool.pop().status = 'cancelled';
    cancelledCount += 1;
  }
  for (let i = 0; i < share(0.012); i += 1) {
    const order = pool.pop();
    order.status = 'refunded';
    refund(order, saleTotal(order), order.at + rnd.int(1, 48) * HOUR);
  }
  for (let i = 0; i < share(0.015); i += 1) {
    const order = pool.pop();
    order.status = 'partial_refund';
    refund(order, Math.round(saleTotal(order) * (0.2 + rnd.next() * 0.3)), order.at + rnd.int(1, 48) * HOUR);
  }

  // ---- İzinler (append-only tarihçe) ---------------------------------------
  const history = [];
  const consentState = new Map(); // "müşteri|kanal" -> son tarihçe kaydı
  const setConsent = (person, consentChannel, granted, at, source) => {
    const entry = { person, consentChannel, granted, at, source };
    history.push(entry);
    consentState.set(`${person.record.customerId}|${consentChannel}`, entry);
  };
  const changes = [];
  for (const person of people) {
    for (const channel of CONSENT_CHANNELS) {
      const granted = rnd.chance({ sms: 0.62, email: 0.55, phone: 0.3 }[channel]);
      setConsent(person, channel, granted, person.createdAt, person.record.channel);
      if (rnd.chance(0.04) && person.createdAt < END - 10 * DAY) {
        changes.push({ person, channel, granted: !granted, at: timeBetween(person.createdAt + DAY, END) });
      }
    }
  }

  // ---- Kampanyalar ---------------------------------------------------------
  const campaignDefs = [
    ['Yeni Yıl Sınav Kampı', 'sms', 'Sınav adayları', '01-08', 'completed', 250000],
    ['Bahar Odak Haftası', 'email', 'Düzenli', '03-10', 'completed', 90000],
    ['YKS Deneme Maratonu', 'sms', 'Sınav adayları', '05-04', 'completed', 320000],
    ['Haziran Gece Çalışması', 'email', 'Gece kullanıcıları', '06-02', 'completed', 140000],
    ['Geri Dön Kahvesi', 'sms', 'Pasifleşme riski', '09-07', 'completed', 180000],
    ['Ekim Kurucu Üye Daveti', 'email', 'Sadık', '10-12', 'running', 110000],
  ];
  const campaigns = [];
  const events = [];
  changes.sort((a, b) => a.at - b.at);
  const applyChangesUntil = (at) => {
    while (changes.length && changes[0].at <= at) {
      const c = changes.shift();
      setConsent(c.person, c.channel, c.granted, c.at, 'Web');
    }
  };
  const audience = {
    'Sınav adayları': () => true,
    'Düzenli': (p) => p.segment === 'regular',
    'Gece kullanıcıları': () => true,
    'Pasifleşme riski': (p) => p.segment === 'passive',
    'Sadık': (p) => p.segment === 'loyal',
  };
  for (const [name, consentChannel, segment, day, status, costKurus] of campaignDefs) {
    const startsAt = Date.parse(`2026-${day}T10:00:00+03:00`);
    applyChangesUntil(startsAt);
    const campaign = { name, consentChannel, segment, status, costKurus, startsAt, endsAt: status === 'running' ? null : startsAt + 14 * DAY };
    campaigns.push(campaign);
    const targets = rnd
      .shuffle(people.filter((p) => p.createdAt < startsAt && audience[segment](p)
        && consentState.get(`${p.record.customerId}|${consentChannel}`).granted))
      .slice(0, 90);
    for (const person of targets) {
      const event = (type, at, order = null) => events.push({ campaign, person, type, at, order });
      const sentAt = startsAt + rnd.int(0, 90) * MIN;
      event('sent', sentAt);
      if (!rnd.chance(0.55)) continue;
      const openedAt = sentAt + rnd.int(1, 40) * HOUR;
      event('opened', openedAt);
      if (rnd.chance(0.03) && !changes.some((c) => c.person === person && c.channel === consentChannel)) {
        event('opted_out', openedAt + HOUR);
        changes.push({ person, channel: consentChannel, granted: false, at: openedAt + HOUR });
        changes.sort((a, b) => a.at - b.at);
        continue;
      }
      if (!rnd.chance(0.4)) continue;
      const clickedAt = openedAt + rnd.int(1, 30) * MIN;
      event('clicked', clickedAt);
      const order = orders.find((o) => o.person === person && o.status === 'completed'
        && o.at > clickedAt && o.at <= startsAt + 14 * DAY);
      if (order) event('converted', order.at, order);
    }
  }
  applyChangesUntil(END);

  // ---- Etkileşimler ve destek ----------------------------------------------
  const interactions = Array.from({ length: 200 }, () => {
    const person = rnd.pick(people);
    const type = rnd.pick(['Bilgi talebi', 'Tur / ziyaret', 'Üyelik görüşmesi', 'Geri bildirim', 'Hatırlatma araması']);
    return { person, type, channel: rnd.pick(['Web', 'Resepsiyon', 'Telefon', 'WhatsApp']), at: timeBetween(person.createdAt + MIN, END, 0.05) };
  });

  const SUBJECTS = [
    'Gürültü: sessiz katta konuşma', 'Gürültü: grup odasından ses geliyor', 'Wi-Fi bağlantısı kopuyor',
    'Wi-Fi hızı düşük', 'Dolap şifresi açılmıyor', 'Dolap kapağı arızalı', 'Kafe siparişi gecikti', 'Kafe ürünü hatalı geldi',
  ];
  const tickets = Array.from({ length: 120 }, (_, i) => {
    const person = rnd.pick(members);
    const urgent = i < 30;
    const unresolved = i % 8 === 0;
    const openedAt = unresolved
      ? timeBetween(Math.max(person.createdAt + MIN, END - 12 * DAY), END - 8 * HOUR)
      : timeBetween(person.createdAt + MIN, END - 7 * DAY);
    const sla = URGENT_SLA_HOURS * 60;
    const responseMin = urgent ? (i % 3 === 0 ? rnd.int(sla + 10, sla + 240) : rnd.int(5, sla - 5)) : rnd.int(15, 600);
    const status = unresolved ? (i % 16 === 0 ? 'open' : 'in_progress') : rnd.chance(0.65) ? 'resolved' : 'closed';
    const firstResponseAt = status === 'open' ? null : openedAt + responseMin * MIN;
    const resolvedAt = unresolved ? null : firstResponseAt + rnd.int(1, 72) * HOUR;
    // Puan yalnızca anketi yanıtlayan "çözüldü" kayıtlarında; kapalı kayıtlarda asla yok.
    const satisfactionScore = status === 'resolved' && rnd.chance(0.4) ? rnd.int(2, 5) : null;
    return {
      person, subject: rnd.pick(SUBJECTS), status, openedAt, firstResponseAt, resolvedAt, satisfactionScore,
      priority: urgent ? 'urgent' : rnd.pick(['low', 'normal', 'normal', 'high']),
    };
  });

  // ---- Müşteri durumu ------------------------------------------------------
  for (const person of people) {
    const own = memberships.filter((m) => m.person === person);
    if (own.length) {
      const lastEnd = Math.max(...own.map((m) => m.cancelledAt ?? m.end));
      if (lastEnd < END - 7 * DAY) person.record.status = 'churned';
    } else {
      const last = Math.max(...orders.filter((o) => o.person === person && o.status !== 'cancelled').map((o) => o.at), person.createdAt);
      if (last < END - 30 * DAY) person.record.status = 'passive_risk';
    }
  }

  // ---- Kimlik atama ve tablolar --------------------------------------------
  const number = (rows, key, prefix, width = 5) => rows.forEach((r, i) => { r[key] = `${prefix}-${pad(i + 1, width)}`; });
  const byTime = (key) => (a, b) => a[key] - b[key];
  number(orders.sort(byTime('at')), 'id', 'ORD');
  number(memberships.sort(byTime('start')), 'id', 'MBR');
  number(reservations.sort(byTime('start')), 'id', 'RSV');
  number(assignments.sort(byTime('start')), 'id', 'LCK');
  number(interactions.sort(byTime('at')), 'id', 'INT');
  number(tickets.sort(byTime('openedAt')), 'id', 'TCK');
  number(campaigns, 'id', 'CMP', 2);
  number(events.sort(byTime('at')), 'id', 'EVT');
  number(history.sort(byTime('at')), 'id', 'CNH');

  const optional = (entries) => Object.fromEntries(Object.entries(entries).filter(([, v]) => v !== null && v !== undefined));
  const cid = (person) => person?.record.customerId;

  let itemNo = 0;
  const OrderItems = orders.flatMap((o) => o.lines.map((l) => ({ orderItemId: `ITM-${pad(++itemNo, 5)}`, orderId: o.id, ...l })));
  const Orders = orders.map((o) => optional({
    orderId: o.id,
    customerId: cid(o.person),
    status: o.status,
    channel: o.channel,
    createdAt: iso(o.at),
    refunds: o.refunds.length ? o.refunds.map((r, i) => ({ refundKey: `REF-${o.id}-${i + 1}`, amountKurus: r.amountKurus, at: iso(r.at) })) : null,
    cancelledAt: o.status === 'cancelled' ? iso(clampEnd(o.at + 10 * MIN)) : null,
    idempotencyKey: `IDM-${o.id}`,
  }));

  const consentIds = new Map();
  for (const person of people) {
    for (const channel of CONSENT_CHANNELS) consentIds.set(`${cid(person)}|${channel}`, `CNS-${pad(consentIds.size + 1, 5)}`);
  }
  const Consents = [...consentIds].map(([key, consentId]) => {
    const last = consentState.get(key);
    return { consentId, customerId: cid(last.person), consentChannel: last.consentChannel, granted: last.granted, updatedAt: iso(last.at) };
  });

  // ---- Örnek denetim kayıtları ---------------------------------------------
  const logs = [];
  const log = (at, actor, action, entity, entityId, idempotencyKey) => logs.push({ at, actor, action, entity, entityId, idempotencyKey });
  const staff = (channel) => (channel === 'Web' ? 'Web' : ROLES.OPS);
  people.filter((_, i) => i % 8 === 0).forEach((p) => log(p.createdAt, staff(p.record.channel), 'create', 'Customers', cid(p), `IDM-${cid(p)}`));
  history.filter((h) => h.at > h.person.createdAt).forEach((h) =>
    log(h.at, h.source === 'Web' ? 'Web' : ROLES.OPS, 'consent_update', 'Consents', consentIds.get(`${cid(h.person)}|${h.consentChannel}`), `IDM-${h.id}`));
  orders.filter((o) => o.status !== 'completed').forEach((o) =>
    log(o.status === 'cancelled' ? clampEnd(o.at + 10 * MIN) : o.refunds[0].at, ROLES.OPS, o.status === 'cancelled' ? 'cancel' : 'refund', 'Orders', o.id, `IDM-LOG-${o.id}`));
  campaigns.forEach((c) => log(c.startsAt, ROLES.MARKETING, 'launch', 'Campaigns', c.id, `IDM-${c.id}`));
  number(logs.sort(byTime('at')), 'id', 'LOG');

  return {
    Customers: people.map((p) => p.record),
    Products: CATALOG.map((p) => ({ ...p })),
    Orders,
    OrderItems,
    Memberships: memberships.map((m) => optional({
      membershipId: m.id, customerId: cid(m.person), productId: m.productId, orderId: m.order.id,
      status: m.status, startsAt: iso(m.start), endsAt: iso(m.end), renewsMembershipId: m.previous?.id,
      cancelledAt: m.cancelledAt ? iso(m.cancelledAt) : null,
      cancelReason: m.cancelledAt ? 'Müşteri talebi' : null,
    })),
    Reservations: reservations.map((r) => optional({
      reservationId: r.id, customerId: cid(r.person), orderId: r.order?.id, floor: r.floor,
      resourceType: r.resourceType, resourceId: r.resourceId, startsAt: iso(r.start), endsAt: iso(r.end),
      status: r.status, channel: r.channel, idempotencyKey: `IDM-${r.id}`,
    })),
    LockerAssignments: assignments.map((a) => ({
      assignmentId: a.id, customerId: cid(a.person), orderId: a.order.id, lockerNo: a.lockerNo,
      startsAt: iso(a.start), endsAt: iso(a.end), status: a.status,
    })),
    Interactions: interactions.map((x) => ({
      interactionId: x.id, customerId: cid(x.person), channel: x.channel, type: x.type, occurredAt: iso(x.at),
    })),
    Tickets: tickets.map((t) => optional({
      ticketId: t.id, customerId: cid(t.person), subject: t.subject, priority: t.priority, status: t.status,
      openedAt: iso(t.openedAt),
      firstResponseAt: t.firstResponseAt ? iso(t.firstResponseAt) : null,
      resolvedAt: t.resolvedAt ? iso(t.resolvedAt) : null,
      satisfactionScore: t.satisfactionScore,
    })),
    Campaigns: campaigns.map((c) => optional({
      campaignId: c.id, name: c.name, consentChannel: c.consentChannel, segment: c.segment, status: c.status,
      startsAt: iso(c.startsAt), endsAt: c.endsAt ? iso(c.endsAt) : null, costKurus: c.costKurus,
    })),
    CampaignEvents: events.map((e) => optional({
      eventId: e.id, campaignId: e.campaign.id, customerId: cid(e.person), type: e.type,
      orderId: e.order?.id, occurredAt: iso(e.at),
    })),
    Consents,
    ConsentHistory: history.map((h) => Object.freeze({
      historyId: h.id, customerId: cid(h.person), consentChannel: h.consentChannel, granted: h.granted,
      source: h.source, changedAt: iso(h.at), idempotencyKey: `IDM-${h.id}`,
    })),
    AuditLogs: logs.map((l) => Object.freeze({
      logId: l.id, actor: l.actor, action: l.action, entity: l.entity, entityId: l.entityId,
      at: iso(l.at), idempotencyKey: l.idempotencyKey,
    })),
  };
}
