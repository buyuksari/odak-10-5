/**
 * 16 veri kalitesi testi + kısa veri profili. Saf fonksiyonlar: veriyi değiştirmez.
 * Her sonuç: { id, name, status: 'PASS'|'FAIL', expected, actual, sample }
 */
import { SCHEMA, validateRecord } from './schema.js';
import { DATA_PERIOD } from './constants.js';
import { getProduct } from './catalog.js';
import { calcLineTotal, calcOrderNet, formatTL, isVoidAssignment, normalizeEmail, normalizePhone, safeRatio } from './rules.js';
import { DEFAULT_SEED, generateDataset } from '../data/generator.js';

const START = Date.parse(DATA_PERIOD.start);
const END = Date.parse(DATA_PERIOD.end);
const OFFSET_FORMAT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+03:00$|^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const MAX_TERM = 30 * 86_400_000;
/** Süren sözleşme dönem sonunu aşabilir; erken yenileme en çok bir dönem ileride başlar. */
const HORIZON = {
  'Memberships.startsAt': MAX_TERM,
  'LockerAssignments.startsAt': MAX_TERM,
  'Memberships.endsAt': 2 * MAX_TERM,
  'LockerAssignments.endsAt': 2 * MAX_TERM,
};

const t = (value) => Date.parse(value);
const rowsOf = (data, table) => data[table] ?? [];
const groupBy = (rows, key) => {
  const map = new Map();
  for (const row of rows) {
    const k = key(row);
    if (map.has(k)) map.get(k).push(row);
    else map.set(k, [row]);
  }
  return map;
};
const duplicates = (values) => {
  const seen = new Set();
  return values.filter((v) => (seen.has(v) ? true : (seen.add(v), false)));
};
const depositIds = (data) => new Set(rowsOf(data, 'Products').filter((p) => p.revenueType === 'deposit').map((p) => p.id));

function orderNets(data) {
  const items = groupBy(rowsOf(data, 'OrderItems'), (i) => i.orderId);
  const deposits = depositIds(data);
  return rowsOf(data, 'Orders').map((order) => {
    const lines = items.get(order.orderId) ?? [];
    let amounts = null;
    try {
      amounts = calcOrderNet(order, lines, deposits);
    } catch {
      // Geçersiz tutar/adet: 8. ve 9. testler yakalar.
    }
    return { order, lines, amounts };
  });
}

/** Aynı anahtarda zaman aralığı çakışan kayıt kimlikleri. Uç uca aralıklar serbest. */
function overlaps(rows, key, id) {
  const found = [];
  for (const group of groupBy(rows, key).values()) {
    let busyUntil = -Infinity;
    for (const row of [...group].sort((a, b) => t(a.startsAt) - t(b.startsAt))) {
      if (t(row.startsAt) < busyUntil) found.push(row[id]);
      busyUntil = Math.max(busyUntil, t(row.endsAt));
    }
  }
  return found;
}

/** İhlal listesinden sonuç üretir. */
const check = (violations, expected, actual, passSample, extraOk = true) => ({
  ok: violations.length === 0 && extraOk,
  expected,
  actual: actual ?? `${violations.length} ihlal`,
  sample: violations.length ? violations.slice(0, 3).join(' · ') : passSample,
});

const TESTS = [
  ['Müşteri hacmi ve kimlik bütünlüğü', (data) => {
    const customers = rowsOf(data, 'Customers');
    const bad = customers.filter((c) => {
      if (c.status === 'anonymized') return false;
      if (String(c.customerId ?? '').startsWith('CUS-W')) return !(String(c.fullName ?? '').trim().length >= 2);
      return !(String(c.fullName ?? '').trim().split(/\s+/).length >= 2 && /^500000\d{4}$/.test(c.phone)
        && /^[a-z0-9._-]+@ornek\.invalid$/.test(c.email));
    }).map((c) => c.customerId);
    return check(bad, '≥800 müşteri, geçerli kimlik ve iletişim', `${customers.length.toLocaleString('tr-TR')} müşteri, ${bad.length.toLocaleString('tr-TR')} geçersiz`,
      customers[0]?.fullName, customers.length >= 800);
  }],
  ['Sipariş ve rezervasyon hacmi', (data) => {
    const o = rowsOf(data, 'Orders').length;
    const r = rowsOf(data, 'Reservations').length;
    const ok = o >= 2250 && o <= 2750 && r >= 1080 && r <= 1320;
    return { ok, expected: 'Sipariş 2.250–2.750, rezervasyon 1.080–1.320', actual: `${o.toLocaleString('tr-TR')} sipariş, ${r.toLocaleString('tr-TR')} rezervasyon`, sample: '—' };
  }],
  ['14 tabloda kayıt benzersizliği', (data) => {
    const tables = Object.keys(SCHEMA);
    const bad = tables.flatMap((name) => duplicates(rowsOf(data, name).map((r) => r[SCHEMA[name].pk])).map((v) => `${name}:${v}`));
    const empty = tables.filter((name) => !rowsOf(data, name).length).map((name) => `${name} boş`);
    return check([...empty, ...bad], '14 dolu tablo, tekrar eden kayıt = 0', `${tables.length - empty.length} dolu tablo, ${bad.length} tekrar`, 'ORD-00001');
  }],
  ['Şema uyumu', (data) => {
    const bad = Object.keys(SCHEMA).flatMap((name) => rowsOf(data, name).flatMap((r) => validateRecord(name, r)));
    return check(bad, 'Şema hatası = 0', `${bad.length} hata`, 'Tüm kayıtlar geçerli');
  }],
  ['İlişkisel bağ bütünlüğü', (data) => {
    const keys = Object.fromEntries(Object.entries(SCHEMA).map(([name, def]) => [name, new Set(rowsOf(data, name).map((r) => r[def.pk]))]));
    let links = 0;
    const bad = [];
    for (const [name, def] of Object.entries(SCHEMA)) {
      for (const [field, spec] of Object.entries(def.fields)) {
        if (!spec.ref) continue;
        for (const row of rowsOf(data, name)) {
          if (!row[field]) continue;
          links += 1;
          if (!keys[spec.ref].has(row[field])) bad.push(`${name}.${field}=${row[field]}`);
        }
      }
    }
    // AuditLogs mantıksal bağ: entity + entityId
    for (const log of rowsOf(data, 'AuditLogs')) {
      links += 1;
      if (!keys[log.entity]?.has(log.entityId)) bad.push(`${log.logId}→${log.entity}:${log.entityId}`);
    }
    return check(bad, 'Kopuk referans = 0', `${links.toLocaleString('tr-TR')} bağ, ${bad.length.toLocaleString('tr-TR')} kopuk`, 'Sipariş kalemleri → Siparişler');
  }],
  ['Tarih biçimi ve dönem sınırı', (data) => {
    const bad = [];
    let count = 0;
    const inspect = (label, value, upper) => {
      if (!value) return;
      count += 1;
      if (!OFFSET_FORMAT.test(value) || !(t(value) >= START && t(value) <= upper)) bad.push(`${label}=${value}`);
    };
    for (const [name, def] of Object.entries(SCHEMA)) {
      const fields = Object.entries(def.fields).filter(([, s]) => s.type === 'datetime').map(([f]) => f);
      for (const row of rowsOf(data, name)) {
        for (const f of fields) inspect(`${name}.${f}`, row[f], END + (HORIZON[`${name}.${f}`] ?? 0));
        for (const r of row.refunds ?? []) inspect('Orders.refunds.at', r.at, END);
      }
    }
    return check(bad, '01.01–31.12.2026 (+03:00); abonelik/dolap başlangıcı en çok +30, bitişi +60 gün', `${count.toLocaleString('tr-TR')} tarih, ${bad.length.toLocaleString('tr-TR')} ihlal`, DATA_PERIOD.start);
  }],
  ['Kronolojik sıra', (data) => {
    const born = new Map(rowsOf(data, 'Customers').map((c) => [c.customerId, t(c.createdAt)]));
    const bad = [];
    const after = (id, row, field) => {
      if (row.customerId && t(row[field]) < born.get(row.customerId)) bad.push(`${id} müşteri kaydından önce`);
    };
    rowsOf(data, 'Orders').forEach((o) => {
      after(o.orderId, o, 'createdAt');
      if (o.cancelledAt && t(o.cancelledAt) < t(o.createdAt)) bad.push(`${o.orderId} iptal < oluşturma`);
      if (o.refunds?.some((r) => t(r.at) < t(o.createdAt))) bad.push(`${o.orderId} iade < oluşturma`);
    });
    for (const [table, id] of [['Reservations', 'reservationId'], ['Memberships', 'membershipId'], ['LockerAssignments', 'assignmentId']]) {
      rowsOf(data, table).forEach((r) => {
        after(r[id], r, 'startsAt');
        if (t(r.endsAt) <= t(r.startsAt)) bad.push(`${r[id]} endsAt ≤ startsAt`);
      });
    }
    rowsOf(data, 'Tickets').forEach((x) => {
      after(x.ticketId, x, 'openedAt');
      if (x.firstResponseAt && t(x.firstResponseAt) < t(x.openedAt)) bad.push(`${x.ticketId} yanıt < açılış`);
      if (x.resolvedAt && t(x.resolvedAt) < t(x.openedAt)) bad.push(`${x.ticketId} çözüm < açılış`);
    });
    rowsOf(data, 'Interactions').forEach((x) => after(x.interactionId, x, 'occurredAt'));
    rowsOf(data, 'CampaignEvents').forEach((x) => after(x.eventId, x, 'occurredAt'));
    return check(bad, 'Sıra ihlali = 0', null, 'Bitiş > başlangıç, çözüm ≥ açılış');
  }],
  ['Negatif miktar / geçersiz fiyat / negatif net yok', (data) => {
    const price = (v) => Number.isInteger(v) && v > 0;
    const bad = [
      ...rowsOf(data, 'Products').filter((p) => !price(p.priceKurus)).map((p) => p.id),
      ...rowsOf(data, 'OrderItems').filter((i) => !(Number.isInteger(i.quantity) && i.quantity > 0 && price(i.unitPriceKurus)
        && Number.isInteger(i.discountKurus) && i.discountKurus >= 0 && i.discountKurus <= i.quantity * i.unitPriceKurus)).map((i) => i.orderItemId),
      ...rowsOf(data, 'Campaigns').filter((c) => c.costKurus < 0).map((c) => c.campaignId),
      ...orderNets(data).filter((x) => !x.amounts || x.amounts.net < 0
        || x.order.refunds?.some((r) => !price(r.amountKurus))).map((x) => x.order.orderId),
    ];
    return check(bad, 'İhlal = 0', null, 'Tutarlar kuruş tamsayı');
  }],
  ['Sipariş kalemi ve net tutar aritmetiği', (data) => {
    const bad = [];
    for (const { order, lines, amounts } of orderNets(data)) {
      const id = order.orderId;
      if (!lines.length || !amounts) {
        bad.push(`${id} geçerli kalem yok`);
        continue;
      }
      const sales = lines.filter((l) => getProduct(l.productId)?.revenueType !== 'deposit');
      const gross = sales.reduce((s, l) => s + calcLineTotal(l), 0);
      const refunded = (order.refunds ?? []).reduce((s, r) => s + r.amountKurus, 0);
      const expected = {
        completed: { net: gross, valid: refunded === 0 },
        cancelled: { net: 0, valid: refunded === 0 && Boolean(order.cancelledAt) },
        refunded: { net: 0, valid: refunded === gross },
        partial_refund: { net: gross - refunded, valid: refunded > 0 && refunded < gross },
      }[order.status];
      if (!sales.length) bad.push(`${id} yalnızca depozito`);
      else if (!expected?.valid || amounts.net !== expected.net || amounts.gross !== gross) bad.push(`${id} (${order.status})`);
    }
    const withDeposit = rowsOf(data, 'OrderItems').filter((i) => depositIds(data).has(i.productId)).length;
    return check(bad, 'İptal/iade/depozito kurallarıyla uyumlu; ≥1 depozito örneği', `${bad.length} ihlal, ${withDeposit} depozito satırı`,
      'net = satır toplamı − iade', withDeposit > 0);
  }],
  ['İptal oranı ve ortalama sipariş', (data) => {
    const nets = orderNets(data);
    const rate = safeRatio(nets.filter((x) => x.order.status === 'cancelled').length, nets.length);
    const valid = nets.filter((x) => !['cancelled', 'refunded'].includes(x.order.status));
    const aov = safeRatio(valid.reduce((s, x) => s + (x.amounts?.net ?? 0), 0), valid.length);
    const ok = rate !== null && rate >= 0.03 && rate <= 0.06 && aov !== null && aov >= 5000 && aov <= 200000;
    return {
      ok,
      expected: 'İptal %3–6; Ort. sipariş 50–2.000 TL',
      actual: rate === null || aov === null ? '—' : `İptal %${(rate * 100).toFixed(1).replace('.', ',')}; Ort. sipariş ${formatTL(Math.round(aov))}`,
      sample: `${valid.length} geçerli sipariş`,
    };
  }],
  ['Tekil iletişim (çift telefon / e-posta)', (data) => {
    const customers = rowsOf(data, 'Customers');
    const bad = [
      ...duplicates(customers.map((c) => normalizePhone(c.phone)).filter(Boolean)),
      ...duplicates(customers.map((c) => normalizeEmail(c.email)).filter(Boolean)),
    ];
    return check(bad, 'Çift kayıt = 0', `${bad.length} çift`, 'Telefon 10 haneye, e-posta küçük harfe indirgenir');
  }],
  ['İşlem anahtarı benzersizliği', (data) => {
    const keys = (tables) => tables.flatMap((name) => rowsOf(data, name).map((r) => r.idempotencyKey));
    // AuditLogs kaynak işlemin anahtarını taşır; kendi içinde ayrıca denetlenir.
    const source = keys(['Orders', 'Reservations', 'ConsentHistory']);
    const logs = keys(['AuditLogs']).filter(Boolean);
    const bad = [...duplicates(source), ...duplicates(logs), ...source.filter((k) => !k).map(() => 'boş anahtar')];
    return check(bad, 'Tekrar veya boş anahtar = 0', `${(source.length + logs.length).toLocaleString('tr-TR')} anahtar, ${bad.length.toLocaleString('tr-TR')} ihlal`, source[0]);
  }],
  ['Rezervasyon saat çakışması', (data) => {
    const blocking = rowsOf(data, 'Reservations').filter((r) => r.status === 'confirmed' || r.status === 'completed');
    const bad = overlaps(blocking, (r) => `${r.floor}|${r.resourceId}`, 'reservationId');
    return check(bad, 'Aynı kat + kaynakta çakışma = 0', `${bad.length} çakışma`, `${blocking.length} dolu kayıt tarandı`);
  }],
  ['Şifreli dolap tarih çakışması', (data) => {
    const rows = rowsOf(data, 'LockerAssignments');
    const bad = overlaps(rows.filter((r) => !isVoidAssignment(r)), (r) => r.lockerNo, 'assignmentId');
    return check(bad, 'Aynı dolapta çakışma = 0', `${bad.length} çakışma`, `${rows.length} atama tarandı`);
  }],
  ['KVKK ve memnuniyet kuralı', (data) => {
    const history = groupBy(
      [...rowsOf(data, 'ConsentHistory')].sort((a, b) => t(a.changedAt) - t(b.changedAt)),
      (h) => `${h.customerId}|${h.consentChannel}`,
    );
    const channel = new Map(rowsOf(data, 'Campaigns').map((c) => [c.campaignId, c.consentChannel]));
    const sent = rowsOf(data, 'CampaignEvents').filter((e) => e.type === 'sent');
    const unpermitted = sent.filter((e) => {
      const state = history.get(`${e.customerId}|${channel.get(e.campaignId)}`)?.findLast((h) => t(h.changedAt) <= t(e.occurredAt));
      return !state?.granted;
    }).map((e) => `${e.eventId} izinsiz gönderim`);
    const unlogged = rowsOf(data, 'Consents').filter((c) => {
      const last = history.get(`${c.customerId}|${c.consentChannel}`)?.at(-1);
      return !last || last.granted !== c.granted;
    }).map((c) => `${c.consentId} tarihçesiz`);
    const closedAfterResolve = new Set(rowsOf(data, 'AuditLogs')
      .filter((l) => l.entity === 'Tickets' && l.details?.from === 'resolved' && l.details?.to === 'closed').map((l) => l.entityId));
    const invented = rowsOf(data, 'Tickets').filter((x) => x.satisfactionScore !== undefined && x.satisfactionScore !== null
      && !((x.status === 'resolved' || closedAfterResolve.has(x.ticketId)) && x.resolvedAt && x.satisfactionScore >= 1 && x.satisfactionScore <= 5)).map((x) => `${x.ticketId} geçersiz puan`);
    return check([...unpermitted, ...unlogged, ...invented], 'İzinsiz gönderim = 0; her izin tarihçede; uydurma puan yok',
      `${sent.length.toLocaleString('tr-TR')} gönderim: ${unpermitted.length} izinsiz, ${unlogged.length} tarihçesiz, ${invented.length} geçersiz puan`,
      sent[0]?.eventId ?? '—', sent.length > 0);
  }],
  ['Veri tutarlılığı kontrolü', () => {
    const first = generateDataset(DEFAULT_SEED);
    const second = generateDataset(DEFAULT_SEED);
    const bad = Object.keys(SCHEMA).filter((name) => JSON.stringify(first[name]) !== JSON.stringify(second[name]));
    return check(bad, 'İki üretim birebir özdeş', `${bad.length} farklı tablo`, 'Doğrulandı');
  }],
];

export function runDataQuality(data) {
  return TESTS.map(([name, run], index) => {
    const { ok, expected, actual, sample } = run(data);
    return { id: index + 1, name, status: ok ? 'PASS' : 'FAIL', expected, actual, sample: sample ?? '—' };
  });
}

const count = (rows, key) => [...groupBy(rows, key)].map(([label, group]) => ({ label, count: group.length }));

export function buildDataProfile(data) {
  const category = new Map(rowsOf(data, 'Products').map((p) => [p.id, p.category]));
  return {
    tables: Object.keys(SCHEMA).map((label) => ({ label, count: rowsOf(data, label).length })),
    monthlyOrders: count(rowsOf(data, 'Orders'), (o) => o.createdAt.slice(0, 7)).sort((a, b) => a.label.localeCompare(b.label)),
    orderStatus: count(rowsOf(data, 'Orders'), (o) => o.status),
    reservationStatus: count(rowsOf(data, 'Reservations'), (r) => r.status),
    categories: count(rowsOf(data, 'OrderItems'), (i) => category.get(i.productId) ?? 'Bilinmeyen'),
  };
}
