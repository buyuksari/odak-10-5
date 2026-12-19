/**
 * Deterministik sentetik veri üretici. Math.random / Date.now kullanılmaz:
 * aynı seed her zaman birebir aynı veri setini üretir.
 */
import { CATALOG, getProduct } from '../domain/catalog.js';
import { CAPACITY, CONSENT_CHANNELS, DATA_PERIOD, resourceIds, URGENT_SLA_HOURS } from '../domain/constants.js';
import { ROLES } from '../domain/roles.js';
import { calcLineTotal } from '../domain/rules.js';

export const DEFAULT_SEED = 20261231;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const TZ = 3 * HOUR;
const START = Date.parse(DATA_PERIOD.start);
const END = Date.parse(DATA_PERIOD.end);
/** Canlı an: uygulama saatiyle aynı. Satış, etkileşim ve destek kayıtları bu andan sonraya düşmez. */
const NOW = Date.parse('2026-12-31T12:00:00+03:00');
const LIVE_DAY = Date.parse('2026-12-31T00:00:00+03:00');
const LAST_MONTH_FROM = Date.parse('2026-12-01T00:00:00+03:00');
const AUTUMN_FROM = Date.parse('2026-09-01T00:00:00+03:00');
const CONFIRMED_FROM = Date.parse('2026-12-28T00:00:00+03:00');
const PASSIVE_CUTOFF = Date.parse('2026-11-25T00:00:00+03:00');
/** Sınav dönemleri (Ocak, Mayıs, Haziran, Kasım, Aralık) daha yoğun. */
const MONTH_WEIGHT = [1.25, 0.85, 0.9, 1, 1.35, 1.45, 0.7, 0.75, 1.05, 1.2, 1.35, 1.45];
const EXAM_MONTHS = [0, 4, 5, 10, 11];
/** Giriş, oda ve üyelik satışlarına kafe ürünü eklenme olasılığı. */
const CAFE_ADDON = 0.31;
/** Müşteri karması (toplam 800). */
const SEGMENT_MIX = { one_off: 120, regular: 500, loyal: 90, passive: 90 };

/** 31.12 canlı gün planı: [kaynak sırası, başlangıç saati, bitiş saati]. */
const span = (numbers, from, to) => numbers.map((n) => [n, from, to]);
const LIVE_PLAN = [
  { floor: 3, resourceType: 'masa', slots: [
    // 12.00'de dolu 17 sessiz masa; K2-M01 gece testi için boş.
    ...span([2, 5, 9, 14, 21], 9, 13), ...span([3, 7, 11, 18], 10, 14), ...span([12, 16, 25, 29], 11, 15),
    ...span([23, 31, 34, 38], 8, 14),
    ...span([4, 8, 15], 8, 11), ...span([6, 10, 19, 27], 14, 18), ...span([13, 22], 18, 22),
  ] },
  // 8 oda bloğu; 12.00'de K1-O01 ve K1-O03 dolu, K1-O02 ve K1-O04 boş.
  { floor: 2, resourceType: 'grup_odasi', slots: [
    [1, 11, 13], [1, 15, 17], [2, 9, 11], [2, 14, 16], [3, 10, 13], [3, 18, 20], [4, 13, 15], [4, 19, 21],
  ] },
  { floor: 2, resourceType: 'deneme', slots: span([1, 2, 3, 5, 6, 8, 9, 11, 12, 14, 17, 20, 23, 26], 10, 13) },
  { floor: 1, resourceType: 'masa', slots: [
    ...span([1, 4, 7], 10, 13), ...span([2, 9], 11, 14), ...span([3, 5], 14, 17), ...span([6], 9, 11),
  ] },
];

const iso = (ms) => `${new Date(ms + TZ).toISOString().slice(0, 19)}+03:00`;
const local = (ms) => new Date(ms + TZ); // getUTC* ile yerel saat okunur
const pad = (n, w = 2) => String(n).padStart(w, '0');
const clampEnd = (ms) => Math.min(ms, NOW);

// Kurgusal ad-soyad havuzu. Uzunluklar (40, 41) aralarında asaldır: ilk 1.640 sırada çift tekrar etmez.
const FIRST_NAMES = [
  'Defne', 'Zeynep', 'Elif', 'Ecrin', 'Azra', 'Nehir', 'Ela', 'İrem', 'Sude', 'Ceren',
  'Melis', 'Büşra', 'İlayda', 'Yağmur', 'Simge', 'Beyza', 'Gizem', 'Damla', 'Ece', 'Şevval',
  'Yusuf', 'Eymen', 'Emir', 'Kerem', 'Mert', 'Arda', 'Berk', 'Efe', 'Kaan', 'Onur',
  'Burak', 'Oğuz', 'Çağan', 'Barış', 'Umut', 'Ege', 'Alp', 'Tuna', 'Deniz', 'Furkan',
];
const LAST_NAMES = [
  'Yılmaz', 'Kaya', 'Demir', 'Çelik', 'Şahin', 'Yıldız', 'Yıldırım', 'Öztürk', 'Aydın', 'Özdemir',
  'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Kara', 'Koç', 'Kurt', 'Özkan', 'Şimşek',
  'Polat', 'Korkmaz', 'Çakır', 'Erdoğan', 'Acar', 'Güneş', 'Aktaş', 'Güler', 'Yalçın', 'Bulut',
  'Keskin', 'Ünal', 'Turan', 'Gül', 'Işık', 'Kaplan', 'Avcı', 'Sarı', 'Tekin', 'Taş',
  'Köse',
];
const ASCII = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

/** Sıra numarasından deterministik sentetik kimlik; PRNG akışını kullanmaz. */
export function syntheticIdentity(sequence) {
  const i = sequence - 1;
  const n = String(sequence).padStart(4, '0');
  const fullName = `${FIRST_NAMES[(i * 7 + 3) % FIRST_NAMES.length]} ${LAST_NAMES[(i * 13 + 5) % LAST_NAMES.length]}`;
  const slug = fullName.toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (ch) => ASCII[ch]).replaceAll(' ', '.');
  // 500 öneki gerçek operatöre ait değildir
  return { fullName, phone: `500000${n}`, email: `${slug}${n}@ornek.invalid` };
}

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
    ...Object.entries(SEGMENT_MIX).flatMap(([name, size]) => Array(size).fill(name)),
  ]);
  const people = segments
    .map((segment) => {
      const latest = { one_off: END - 2 * DAY, regular: END - 30 * DAY, loyal: END - 90 * DAY, passive: PASSIVE_CUTOFF - 40 * DAY }[segment];
      // Sadık ve düzenli müşterilerin bir bölümü yıl başından beri kayıtlı.
      const createdAt = segment !== 'one_off' && rnd.chance(0.45) ? timeBetween(START, START + 45 * DAY, 0) : timeBetween(START, latest, 0.05);
      const lastActive = segment === 'passive' ? Math.min(createdAt + rnd.int(20, 120) * DAY, PASSIVE_CUTOFF) : NOW;
      return { segment, createdAt, lastActive };
    })
    .sort((a, b) => a.createdAt - b.createdAt);
  people.forEach((p, i) => {
    const n = pad(i + 1, 4);
    p.record = {
      customerId: `CUS-${n}`,
      ...syntheticIdentity(i + 1),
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
  const CAFE = CATALOG.filter((p) => p.id.startsWith('PRD-KAF')).map((p) => p.id);
  const cafeLine = () => line(rnd.pick(CAFE));
  const addon = () => (rnd.chance(CAFE_ADDON) ? [cafeLine()] : []);
  const saleTotal = (order) =>
    order.lines.filter((l) => getProduct(l.productId).revenueType !== 'deposit').reduce((s, l) => s + calcLineTotal(l), 0);
  const refund = (order, amountKurus, at) => {
    order.refunds.push({ amountKurus, at: clampEnd(at) });
  };

  // ---- Abonelikler ve dolaplar ---------------------------------------------
  const memberships = [];
  const assignments = [];
  let founders = 0;

  function addPeriod(person, productId, start, previous, cancelAt = null) {
    const end = start + getProduct(productId).membershipDays * DAY;
    const lines = [line(productId)];
    if (productId === 'PRD-GIR-04' && !previous && founders < 45 && start < Date.parse('2026-04-01T00:00:00+03:00')) {
      lines.push(line('PRD-GIR-06'));
      founders += 1;
    }
    const order = addOrder(person, start, [...lines, ...addon()]);
    const membership = {
      person, productId, order, previous, start, end, cancelledAt: cancelAt,
      status: cancelAt ? 'cancelled' : end > NOW ? 'active' : 'expired',
    };
    memberships.push(membership);
    return membership;
  }

  function subscribe(person, productId, firstStart, renewChance) {
    const days = getProduct(productId).membershipDays;
    let start = firstStart;
    let previous = null;
    while (start <= NOW) {
      const end = start + days * DAY;
      const cancelAt = start + rnd.int(3, days - 2) * DAY;
      const cancelled = cancelAt <= NOW && rnd.chance(0.03);
      previous = addPeriod(person, productId, start, previous, cancelled ? cancelAt : null);
      if (cancelled) {
        if (rnd.chance(0.5)) {
          previous.order.status = 'partial_refund';
          refund(previous.order, Math.round((calcLineTotal(previous.order.lines[0]) * (end - cancelAt)) / (end - start)), cancelAt);
        }
        return;
      }
      if (!rnd.chance(renewChance)) return;
      start = end;
    }
  }

  /** Kesintisiz aylık dolap zinciri; son dönem lastStart'ta başlar. */
  function lockerChain(person, lockerNo, lastStart, periods) {
    const month = getProduct('PRD-ALN-03').membershipDays * DAY;
    let previous = null;
    for (let k = periods - 1; k >= 0; k -= 1) {
      const start = lastStart - k * month;
      if (start < person.createdAt) continue;
      previous = addPeriod(person, 'PRD-ALN-03', start, previous);
      assignments.push({
        person, order: previous.order, start, end: previous.end, lockerNo: `D-${pad(lockerNo)}`,
        status: previous.end > NOW ? 'active' : 'expired',
      });
    }
  }

  bySegment('loyal').forEach((p, i) => {
    const first = timeBetween(p.createdAt, p.createdAt + 25 * DAY);
    const weekly = i % 7 === 0;
    subscribe(p, weekly ? 'PRD-GIR-03' : 'PRD-GIR-04', first, weekly ? 0.92 : 0.97);
  });

  // Canlı anda 31 dolu dolap: 6'sı 7 gün içinde biter. Ayrıca sona ermiş 14 geçmiş zincir.
  const lockerPeople = rnd.shuffle(people.filter((p) => ['loyal', 'regular'].includes(p.segment)
    && p.createdAt < NOW - 90 * DAY));
  const lockerNumbers = rnd.shuffle(Array.from({ length: CAPACITY.floor3.lockers }, (_, i) => i + 1));
  for (let i = 0; i < 45; i += 1) {
    const live = i < 31;
    const remaining = !live ? -rnd.int(9, 150) : i < 6 ? rnd.int(2, 6) : rnd.int(9, 29);
    lockerChain(lockerPeople[i], lockerNumbers[i], NOW + (remaining - 30) * DAY - rnd.int(1, 3) * HOUR, rnd.int(2, 7));
  }

  rnd.shuffle(bySegment('regular')).slice(0, 100).forEach((p) => {
    const windows = DAYS.filter((d) => d.at >= p.createdAt && d.at < LIVE_DAY && EXAM_MONTHS.includes(local(d.at).getUTCMonth()));
    if (windows.length) subscribe(p, 'PRD-GIR-05', rnd.pick(windows).at + rnd.int(8, 20) * HOUR, 0.15);
  });

  // Sonbaharda aylık üyeliğe geçen 12 düzenli müşteri.
  rnd.shuffle(bySegment('regular').filter((p) => p.createdAt < AUTUMN_FROM && !memberships.some((m) => m.person === p)))
    .slice(0, 12)
    .forEach((p) => subscribe(p, 'PRD-GIR-04', timeBetween(AUTUMN_FROM, LAST_MONTH_FROM), 0.97));

  // ---- Rezervasyonlar ------------------------------------------------------
  const reservations = [];
  const booked = new Map(); // "kat|kaynak" -> [[başlangıç, bitiş]]
  const members = bySegment('regular', 'loyal');
  const weekendDays = DAYS.filter((d) => [0, 6].includes(local(d.at).getUTCDay()) && d.at < LIVE_DAY);

  function reserve(person, { floor, resourceType }, resourceId, start, end, status) {
    const key = `${floor}|${resourceId}`;
    booked.set(key, [...(booked.get(key) ?? []), [start, end]]);
    const createdAt = clampEnd(Math.max(person.createdAt + MIN, start - rnd.int(1, 48) * HOUR));
    let order = null;
    if (resourceType !== 'masa') {
      const productLine = resourceType === 'deneme' ? line('PRD-ALN-04') : line('PRD-ALN-01', (end - start) / HOUR);
      order = addOrder(person, createdAt, [productLine, ...addon()], status === 'cancelled' ? { status: 'cancelled' } : {});
    }
    reservations.push({
      person, order, createdAt, start, end, status, resourceId, floor, resourceType,
      channel: rnd.pick(['Web', 'Web', 'Resepsiyon', 'Telefon', 'WhatsApp']),
    });
  }

  // Canlı gün elle planlanır; rastgele rezervasyonlar 31.12'ye taşmaz.
  const todays = rnd.shuffle(members.filter((p) => p.createdAt < LAST_MONTH_FROM));
  let guest = 0;
  for (const plan of LIVE_PLAN) {
    for (const [n, from, to] of plan.slots) {
      reserve(todays[guest++], plan, resourceIds(plan.floor, plan.resourceType)[n - 1],
        LIVE_DAY + from * HOUR, LIVE_DAY + to * HOUR, 'confirmed');
    }
  }

  const kinds = [
    { floor: 3, resourceType: 'masa', total: 630, hours: [2, 4] },
    { floor: 2, resourceType: 'grup_odasi', total: 210, hours: [1, 3] },
    { floor: 2, resourceType: 'deneme', total: 220 },
    { floor: 1, resourceType: 'masa', total: 200, hours: [2, 5] },
  ];
  for (const kind of kinds) {
    let made = reservations.filter((r) => r.floor === kind.floor && r.resourceType === kind.resourceType).length;
    while (made < kind.total) {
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
        start = Math.floor(timeBetween(person.createdAt + 2 * HOUR, LIVE_DAY - 5 * HOUR, 0.17) / HOUR) * HOUR;
        hours = rnd.int(...kind.hours);
      }
      const end = start + hours * HOUR;
      if (start < person.createdAt || end > LIVE_DAY) continue;
      const resourceId = rnd.pick(resourceIds(kind.floor, kind.resourceType));
      if ((booked.get(`${kind.floor}|${resourceId}`) ?? []).some(([s, e]) => start < e && s < end)) continue;

      const roll = rnd.next();
      const status = roll < 0.1 ? 'cancelled' : start >= CONFIRMED_FROM ? 'confirmed' : roll < 0.17 ? 'no_show' : 'completed';
      reserve(person, kind, resourceId, start, end, status);
      made += 1;
    }
  }

  // ---- Günlük satışlar (toplam ~2.600 siparişe tamamlanır) ------------------
  const standalone = [];
  function dailySale(person, at) {
    const lines = [];
    const hour = local(at).getUTCHours();
    const roll = rnd.next();
    if (person && roll < 0.45) lines.push(line(hour >= 23 || hour < 7 ? 'PRD-GIR-02' : 'PRD-GIR-01', 1, rnd.chance(0.1) ? 0.1 : 0));
    else if (person && roll < 0.49) lines.push(line(rnd.pick(['PRD-ALN-02', 'PRD-ALN-05'])));
    const cafeCount = lines.length ? (rnd.chance(CAFE_ADDON) ? 1 : 0) : rnd.int(1, 3);
    rnd.shuffle(CAFE).slice(0, cafeCount).forEach((id) => lines.push(line(id, rnd.chance(0.15) ? 2 : 1)));
    standalone.push(addOrder(person, at, lines));
  }
  const saleFor = (p, until = NOW) => dailySale(p, p.segment === 'one_off'
    ? timeBetween(p.createdAt, p.createdAt + 2 * DAY)
    : timeBetween(p.createdAt, Math.min(p.lastActive, until)));

  const ordered = new Set(orders.map((o) => o.person));
  people.filter((p) => !ordered.has(p)).forEach((p) => saleFor(p));
  // Aboneliği olmayan düzenli müşterilerin çoğu Aralık'ta da uğramıştır.
  bySegment('regular').filter((p) => !memberships.some((m) => m.person === p) && rnd.chance(0.72))
    .forEach((p) => dailySale(p, timeBetween(Math.max(p.createdAt, LAST_MONTH_FROM), NOW)));
  const repeaters = [...bySegment('regular'), ...bySegment('regular'), ...bySegment('loyal'), ...bySegment('passive')];
  while (orders.length < 2600) {
    if (rnd.chance(0.07)) dailySale(null, timeBetween(START, NOW));
    else saleFor(rnd.pick(repeaters), LAST_MONTH_FROM);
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
      if (rnd.chance(0.04) && person.createdAt < NOW - 10 * DAY) {
        changes.push({ person, channel, granted: !granted, at: timeBetween(person.createdAt + DAY, NOW) });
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
    ['Ekim Kurucu Üye Daveti', 'email', 'Sadık', '10-12', 'completed', 110000],
    ['Vize Haftası Gece Daveti', 'sms', 'Gece kullanıcıları', '11-09', 'completed', 210000],
    ['Final Zirvesi Kampı', 'email', 'Sınav adayları', '12-07', 'running', 260000],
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
  applyChangesUntil(NOW);

  // ---- Etkileşimler ve destek ----------------------------------------------
  const interactions = Array.from({ length: 200 }, () => {
    const person = rnd.pick(people);
    const type = rnd.pick(['Bilgi talebi', 'Tur / ziyaret', 'Üyelik görüşmesi', 'Geri bildirim', 'Hatırlatma araması']);
    return { person, type, channel: rnd.pick(['Web', 'Resepsiyon', 'Telefon', 'WhatsApp']), at: timeBetween(person.createdAt + MIN, NOW, 0.05) };
  });

  const SUBJECTS = [
    'Gürültü: sessiz katta konuşma', 'Gürültü: grup odasından ses geliyor', 'Wi-Fi bağlantısı kopuyor',
    'Wi-Fi hızı düşük', 'Dolap şifresi açılmıyor', 'Dolap kapağı arızalı', 'Kafe siparişi gecikti', 'Kafe ürünü hatalı geldi',
  ];
  // Çözülen 107 talep (27'si acil, 5'inde ilk yanıt geç): ortalama çözüm ~11 saat.
  const sla = URGENT_SLA_HOURS * 60;
  const tickets = Array.from({ length: 107 }, (_, i) => {
    const person = rnd.pick(members.filter((p) => p.createdAt < NOW - 20 * DAY));
    const urgent = i < 27;
    const openedAt = timeBetween(person.createdAt + MIN, NOW - 7 * DAY);
    const responseMin = urgent ? (i % 6 === 0 ? rnd.int(sla + 10, sla + 120) : rnd.int(5, sla - 5)) : rnd.int(15, 180);
    const status = rnd.chance(0.65) ? 'resolved' : 'closed';
    const firstResponseAt = openedAt + responseMin * MIN;
    const resolvedAt = Math.max(firstResponseAt + 30 * MIN, openedAt + rnd.int(3, 19) * HOUR);
    // Puan yalnızca anketi yanıtlayan "çözüldü" kayıtlarında; kapalı kayıtlarda asla yok.
    const satisfactionScore = status === 'resolved' && rnd.chance(0.4) ? rnd.int(2, 5) : null;
    return {
      person, subject: rnd.pick(SUBJECTS), status, openedAt, firstResponseAt, resolvedAt, satisfactionScore,
      priority: urgent ? 'urgent' : rnd.pick(['low', 'normal', 'normal', 'high']),
    };
  });
  // Açık 13 talep: [öncelik, canlı andan kaç saat önce, ilk yanıt dakikası | null]. İlk üçü SLA dışı.
  const OPEN = [
    ['urgent', 20, 200], ['high', 50, 120], ['normal', 100, 180],
    ['urgent', 1, 20], ['urgent', 5, 40], ['high', 2, 30], ['high', 9, 60], ['normal', 3, null], ['normal', 7, null],
    ['normal', 12, 120], ['normal', 18, 300], ['low', 4, null], ['low', 15, null],
  ];
  for (const [priority, age, responseMin] of OPEN) {
    const openedAt = NOW - age * HOUR;
    tickets.push({
      person: rnd.pick(members.filter((p) => p.createdAt < openedAt)),
      subject: rnd.pick(SUBJECTS), priority, status: responseMin === null ? 'open' : 'in_progress', openedAt,
      firstResponseAt: responseMin === null ? null : openedAt + responseMin * MIN,
      resolvedAt: null, satisfactionScore: null,
    });
  }

  // ---- Müşteri durumu ------------------------------------------------------
  for (const person of people) {
    const own = memberships.filter((m) => m.person === person);
    if (own.length) {
      const lastEnd = Math.max(...own.map((m) => m.cancelledAt ?? m.end));
      if (lastEnd < NOW - 7 * DAY) person.record.status = 'churned';
    } else {
      const last = Math.max(...orders.filter((o) => o.person === person && o.status !== 'cancelled').map((o) => o.at), person.createdAt);
      if (last < NOW - 30 * DAY) person.record.status = 'passive_risk';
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
