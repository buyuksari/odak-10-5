/**
 * Odak Asistanı: deterministik ve salt okunur CRM yardımcı motoru.
 * Yerel yanıtlarda her sayı verilen `data` üzerinden domain fonksiyonlarıyla hesaplanır.
 *
 * Sözleşme (ileride bir backend LLM aynı imzayla bağlanabilir):
 *   buildShiftBriefing({ data, role, now })          -> [{ label, value, tone, action: { screenId, focus? } }]
 *   suggestedQuestions(role)                         -> string[4]
 *   buildOverviewInsight({ dashboard, data, role, now }) -> { text, actions: [{ label, screenId, focus? }] }
 *   buildCustomerInsight({ customer, rfm, orders, consents, locker, role, now, data? })
 *     -> { text, badge: { label, tone: 'good' | 'warn' | 'neutral' } }
 *     data verilmezse kampanya geçmişi canlı store'dan okunur.
 *   answerAssistantQuery({ question, data, role, now })
 *     -> { title, summary, metrics?: [{ label, value }], items?: [{ label, detail? }],
 *          actions?: [{ label, screenId, focus? }], restricted?: boolean, suggestions?: string[] }
 * tone: 'ok' | 'info' | 'warn' | 'alert'. now: offset içeren ISO 8601.
 * Rol yetkisi ve KVKK kuralları burada uygulanır; arayüz yanıtı olduğu gibi gösterir.
 */
import { campaignAudience, computeRfm, computeSupport, RFM_SEGMENTS, ticketCategory, ticketSla } from '../domain/analytics.js';
import { computeDashboard, DATA_FIRST_DAY, DATA_LAST_DAY, NIGHT_SHARE_TARGET, PRESETS } from '../domain/kpis.js';
import { CAPACITY, FLOORS, LOCKER_IDS, resourceIds } from '../domain/constants.js';
import { formatTL, maskCustomerForRole } from '../domain/rules.js';
import { can, ROLES, screenAccess } from '../domain/roles.js';
import { store } from './store.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SOON = 7 * DAY;

const STATUS_LABELS = { active: 'Aktif', passive_risk: 'Pasifleşme riski', churned: 'Abonelik kaybı', anonymized: 'Anonim' };
const PRIORITY_LABELS = { urgent: 'Acil', high: 'Yüksek', normal: 'Normal', low: 'Düşük' };
const SCREEN_LABELS = {
  overview: 'Yönetici Paneli', customers: 'Müşteriler', floors: 'Katlar & Dolaplar',
  sales: 'Satış & Üyelikler', support: 'Destek & Şikâyetler', marketing: 'Pazarlama & Analitik',
};
const CHANNEL_LABELS = { sms: 'SMS', email: 'E-posta', phone: 'Telefon' };

// ---- Biçim ------------------------------------------------------------------
const num = (value) => value.toLocaleString('tr-TR');
const percent = (value) => (value === null ? '—' : `%${(value * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`);
const dayLabel = (iso) => new Date(Date.parse(iso) + 3 * HOUR).toISOString().slice(0, 10).split('-').reverse().join('.');

/** Büyük/küçük harf ve Türkçe karakter duyarsız karşılaştırma metni. */
const fold = (text) => String(text ?? '').toLocaleLowerCase('tr')
  .replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c])
  .replace(/['’"?!,;()]/g, ' ').replace(/\s+/g, ' ').trim();

/** Rolün açamadığı ekrana aksiyon üretilmez. */
const actionsFor = (role, ...list) => list
  .filter(([screenId]) => screenAccess(role, screenId))
  .map(([screenId, label = `${SCREEN_LABELS[screenId]} ekranını aç`, focus]) => ({ screenId, label, ...(focus && { focus }) }));

const restricted = (role, subject) => ({
  title: 'Yetki gerekli',
  summary: `${role} rolü ${subject} bilgisini görüntüleyemez. Yetkili bir rol ile tekrar sorabilirsiniz.`,
  restricted: true,
});

// ---- Canlı kesitler ---------------------------------------------------------
const endingSoon = (rows, now) => {
  const at = Date.parse(now);
  return rows
    .filter((r) => r.status === 'active' && Date.parse(r.endsAt) > at && Date.parse(r.endsAt) <= at + SOON)
    .sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt));
};

const occupiedNow = (rows, at) => rows.filter((r) => Date.parse(r.startsAt) <= at && Date.parse(r.endsAt) > at);

/** Şu anda boş kaynaklar (onaylı ve tamamlanan rezervasyonlar doluluk sayılır). */
function freeResources(data, now, floor, type) {
  const rows = data.Reservations.filter((r) => r.floor === floor && r.resourceType === type && (r.status === 'confirmed' || r.status === 'completed'));
  const taken = new Set(occupiedNow(rows, Date.parse(now)).map((r) => r.resourceId));
  return resourceIds(floor, type).filter((id) => !taken.has(id));
}

function lockerState(data, now) {
  const at = Date.parse(now);
  const full = new Set(data.LockerAssignments.filter((a) => a.status === 'active' && Date.parse(a.endsAt) > at).map((a) => a.lockerNo)).size;
  return { full, free: LOCKER_IDS.length - full, ending: endingSoon(data.LockerAssignments, now) };
}

function openTickets(data, now) {
  return data.Tickets
    .filter((t) => t.status === 'open' || t.status === 'in_progress')
    .map((t) => ({ ...t, sla: ticketSla(t, now) }))
    .sort((a, b) => Number(b.sla.breached) - Number(a.sla.breached)
      || Number(b.priority === 'urgent') - Number(a.priority === 'urgent')
      || Date.parse(a.openedAt) - Date.parse(b.openedAt));
}

const segmentIds = (data, names) => computeRfm(data).customers.filter((c) => names.includes(c.segment)).map((c) => c.customerId);
const RISK_SEGMENTS = ['Risk altında', 'Kaybetmemeliyiz'];
const groupFocus = (label, ids) => ({ label, ids, at: Date.now() });

/** SMS veya e-posta izni açık, anonim olmayan müşteriler. */
const reachableIds = (data) => [...new Set(['sms', 'email']
  .flatMap((consentChannel) => campaignAudience(data, { consentChannel, segment: 'Tüm müşteriler' }).eligible))];

// ---- Vardiya brifingi -------------------------------------------------------
export function buildShiftBriefing({ data, role, now }) {
  if (role === ROLES.MARKETING) {
    const risk = segmentIds(data, RISK_SEGMENTS);
    const running = data.Campaigns.filter((c) => c.status === 'running').length;
    return [
      { label: 'Risk altında + Kaybetmemeliyiz', value: num(risk.length), tone: risk.length ? 'warn' : 'ok', action: { screenId: 'customers', focus: groupFocus('Risk altında + Kaybetmemeliyiz', risk) } },
      { label: 'SMS/E-posta izinli müşteri', value: num(reachableIds(data).length), tone: 'info', action: { screenId: 'marketing' } },
      { label: 'Aktif kampanya', value: num(running), tone: running ? 'ok' : 'info', action: { screenId: 'marketing' } },
    ];
  }
  if (role === ROLES.SUPPORT) {
    const open = openTickets(data, now);
    const breached = open.filter((t) => t.sla.breached).length;
    const urgent = open.filter((t) => t.priority === 'urgent').length;
    const rooms = freeResources(data, now, 2, 'grup_odasi').length;
    const tables = freeResources(data, now, 1, 'masa').length;
    return [
      { label: 'Açık talep', value: num(open.length), tone: open.length ? 'info' : 'ok', action: { screenId: 'support' } },
      { label: 'Süre aşımı', value: num(breached), tone: breached ? 'alert' : 'ok', action: { screenId: 'support' } },
      { label: 'Acil talep', value: num(urgent), tone: urgent ? 'alert' : 'ok', action: { screenId: 'support' } },
      { label: 'Şu an boş grup odası', value: `${rooms} / ${CAPACITY.floor2.groupRooms}`, tone: rooms ? 'ok' : 'info', action: { screenId: 'floors' } },
      { label: 'Boş dolap', value: num(lockerState(data, now).free), tone: 'info', action: { screenId: 'floors' } },
      { label: 'Boş konuşmalı masa', value: num(tables), tone: tables ? 'ok' : 'info', action: { screenId: 'floors' } },
    ];
  }
  if (!screenAccess(role, 'floors')) return [];
  const lockers = lockerState(data, now).ending.length;
  const memberships = endingSoon(data.Memberships, now).length;
  const tickets = openTickets(data, now).filter((t) => t.sla.breached || t.priority === 'urgent');
  const rooms = freeResources(data, now, 2, 'grup_odasi').length;
  return [
    { label: '7 günde bitecek dolap', value: num(lockers), tone: lockers ? 'warn' : 'ok', action: { screenId: 'floors' } },
    { label: '7 günde bitecek abonelik', value: num(memberships), tone: memberships ? 'warn' : 'ok', action: { screenId: 'sales' } },
    { label: 'Süre aşımı / acil talep', value: num(tickets.length), tone: tickets.length ? 'alert' : 'ok', action: { screenId: 'support' } },
    { label: 'Şu an boş grup odası', value: `${rooms} / ${CAPACITY.floor2.groupRooms}`, tone: rooms ? 'ok' : 'info', action: { screenId: 'floors' } },
  ];
}

// ---- Ambient içgörüler ------------------------------------------------------
/** ▲ %43,9 · ▼ %4 · kıyas dönemi yoksa boş metin. */
const trend = (change) => (change === null ? '' : `${change > 0 ? '▲' : change < 0 ? '▼' : '•'} %${Math.abs(change).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`);

/** Tam takvim ayı "Aralık 2026", hazır dönem adı veya tarih aralığı. */
function rangeLabel({ from, to }) {
  const nextDay = new Date(Date.parse(`${to}T00:00:00Z`) + DAY).getUTCDate();
  if (from === `${to.slice(0, 7)}-01` && nextDay === 1) return `${MONTH_LABELS[Number(to.slice(5, 7)) - 1]} ${to.slice(0, 4)}`;
  const preset = PRESETS.find((p) => p.from === from && p.to === to);
  return preset?.label ?? [from, to].map((d) => d.split('-').reverse().join('.')).join(' – ');
}

function nightPhrase({ value }) {
  if (value === null) return 'gece girişi yok';
  const state = value > NIGHT_SHARE_TARGET ? 'hedef üstü' : value === NIGHT_SHARE_TARGET ? 'hedefte' : 'hedef altı';
  return `gece payı ${percent(value)} (${state})`;
}

/** Yönetici Paneli şeridi. Dönem rakamları `dashboard`dan, bekleyen işler şu anki kayıtlardan gelir. */
export function buildOverviewInsight({ dashboard, data, role, now }) {
  const actions = (...list) => list
    .filter(([screenId]) => screenAccess(role, screenId))
    .map(([screenId, label]) => ({ screenId, label }));

  if (!screenAccess(role, 'overview')) {
    if (!screenAccess(role, 'marketing')) return { text: '', actions: [] };
    const risk = segmentIds(data, RISK_SEGMENTS).length;
    return {
      text: `${num(risk)} öğrenci risk segmentinde; SMS/E-posta izinli kitle ${num(reachableIds(data).length)} kişi.`,
      actions: actions(['marketing', 'Pazarlama']),
    };
  }

  const { current, deltas, periods } = dashboard;
  const finance = can(role, 'viewFinance');
  const open = openTickets(data, now);
  const breached = open.filter((t) => t.sla.breached).length;
  const tickets = `${num(open.length)} açık talep${breached ? ` (${num(breached)} süre aşımı)` : ''}`;

  const [metric, change, amount] = finance
    ? ['net satış', deltas.netSalesKurus.change, formatTL(current.netSalesKurus)]
    : ['geçerli sipariş', deltas.validOrderCount.change, num(current.validOrderCount)];
  const sales = `${metric} ${change === null ? `${amount} (kıyas yok)` : trend(change)}`;

  const pending = finance
    ? `${tickets}, ${num(lockerState(data, now).ending.length)} dolap yenilemesi bekliyor`
    : `${tickets}, ${num(freeResources(data, now, 2, 'grup_odasi').length)}/${CAPACITY.floor2.groupRooms} grup odası boş`;

  return {
    text: `${rangeLabel(periods.current)}: ${sales}, ${nightPhrase(current.nightShare)}; ${pending}.`,
    actions: actions(['support', 'Destek talepleri'], ['floors', finance ? 'Dolaplar' : 'Grup odaları']),
  };
}

const CONSENT_ORDER = ['sms', 'email', 'phone'];

const WINBACK_WINDOW = 60 * DAY;
const WINBACK_SEGMENTS = [...RISK_SEGMENTS, 'Uyumak üzere', 'Uykuda', 'Pasifleşme riski', 'Abonelik kaybı'];

/** Müşteriye son 60 günde gönderilmiş geri dönüş temalı kampanyanın en yeni gönderim zamanı; yoksa null. */
function recentWinback(data, customerId, at) {
  const winback = new Set(data.Campaigns
    .filter((c) => WINBACK_SEGMENTS.includes(c.segment) || /geri (don|gel|kazan)/.test(fold(c.name)))
    .map((c) => c.campaignId));
  const times = data.CampaignEvents
    .filter((e) => e.customerId === customerId && e.type === 'sent' && winback.has(e.campaignId))
    .map((e) => Date.parse(e.occurredAt))
    .filter((time) => time <= at && at - time <= WINBACK_WINDOW);
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

/** 360° profil için durum + önerilen sonraki adım. Tutar içermez; yalnız izinli kanal önerilir. */
export function buildCustomerInsight({ customer, rfm, orders, consents, locker, role, now, data = store.getState() }) {
  if (customer.status === 'anonymized') {
    return {
      text: 'KVKK gereği anonimleştirildi: kişisel alanlar maskeli, geçmiş kayıtlar korunuyor.',
      badge: { label: 'Anonim', tone: 'neutral' },
    };
  }
  const at = Date.parse(now);
  const channels = CONSENT_ORDER
    .filter((channel) => consents.some((c) => c.consentChannel === channel && c.granted))
    .map((channel) => CHANNEL_LABELS[channel]);
  const badge = channels.length
    ? { label: `${channels.join(' · ')} izinli`, tone: 'good' }
    : { label: 'İletişim izni yok', tone: 'warn' };

  const last = Math.max(0, ...orders
    .filter(({ order }) => order.status === 'completed' || order.status === 'partial_refund')
    .map(({ order }) => Date.parse(order.createdAt))
    .filter((time) => time <= at));
  const days = last ? Math.floor((at - last) / DAY) : null;
  const recency = days === null ? 'Henüz geçerli sipariş yok' : days === 0 ? 'Bugün sipariş verdi'
    : days <= 30 ? `Son sipariş ${num(days)} gün önce` : `${num(days)} gündür sipariş yok`;
  const lead = channels.length ? `${recency} · ${channels[0]} izni açık` : `${recency} · açık izin yok`;
  const campaigns = can(role, 'manageCampaigns');

  /** İzin yoksa mesaj önerilmez; izin yazabilen rol izni yüz yüze isteyebilir. */
  const reach = (offer) => {
    if (!channels.length) return `${lead}: mesaj göndermeyin, ${can(role, 'writeOperations') ? 'ziyarette izin isteyin' : 'kampanyaya eklemeyin'}.`;
    return `${lead}: ${offer}.`;
  };
  const state = (text) => ({ text, badge });

  const lockerLeft = locker ? Math.ceil((Date.parse(locker.endsAt) - at) / DAY) : null;
  if (lockerLeft !== null && lockerLeft > 0 && lockerLeft <= SOON / DAY) {
    return state(`${locker.lockerNo} dolabı ${num(lockerLeft)} gün içinde bitiyor: ${channels.length ? `${channels[0]} ile` : 'ziyarette yüz yüze'} yenileme hatırlatın.`);
  }
  /** Aynı teklif yinelenmez; sıradaki adım yalnız izinli kanalla ya da yüz yüze önerilir. */
  const sentAt = recentWinback(data, customer.customerId, at);
  const followUp = () => {
    let step = 'aynı kampanyayı yinelemeyin, yanıtı izleyin';
    if (can(role, 'writeOperations')) {
      const phone = consents.some((c) => c.consentChannel === 'phone' && c.granted);
      step = !channels.length ? 'mesaj göndermeyin, ziyarette izin isteyin'
        : phone ? 'birebir resepsiyon/telefon takibi önerilir' : 'resepsiyonda birebir takip önerilir (telefon izni yok)';
    }
    return state(`Son 60 günde geri dönüş kampanyası gönderildi (${dayLabel(sentAt)}) · ${step}.`);
  };
  const lapsed = customer.status === 'churned' || customer.status === 'passive_risk'
    || (days !== null && days > 30) || RISK_SEGMENTS.includes(rfm?.segment) || rfm?.segment === 'Uykuda';
  if (lapsed && sentAt) return followUp();
  if (customer.status === 'churned') return state(reach(campaigns ? 'yeniden üyelik kampanyası uygun' : 'yeniden üyelik teklifi uygun'));
  if (customer.status === 'passive_risk' || (days !== null && days > 30) || RISK_SEGMENTS.includes(rfm?.segment)) {
    return state(reach(campaigns ? 'geri dönüş kahvesi kampanyası uygun' : 'geri dönüş kahvesi teklifi uygun'));
  }
  if (days === null) return state(reach('ilk ziyaret daveti uygun'));
  const next = ['Şampiyonlar', 'Sadık müşteriler'].includes(rfm?.segment) ? 'teşekkür ikramı yerinde olur' : 'sonraki ziyarette kafe ürünü önerin';
  return state(`Aktif · son sipariş ${days === 0 ? 'bugün' : `${num(days)} gün önce`}${rfm ? ` · ${rfm.segment}` : ''}: ${next}.`);
}

/** Varsayılan panel ayının ciro sorusu ("Aralık cirosu ne?"). */
export const REVENUE_QUESTION = `${PRESETS[0].label.split(' ')[0]} cirosu ne?`;

const SUGGESTIONS = {
  [ROLES.ADMIN]: ['Vardiya özeti', REVENUE_QUESTION, 'Kaç dolap boş?', 'Süre aşımı olan talep var mı?'],
  [ROLES.OPS]: ['Vardiya özeti', 'Boş grup odası var mı?', 'Biten dolaplar hangileri?', 'Acil talep var mı?'],
  [ROLES.SUPPORT]: ['Vardiya özeti', 'Süre aşımı olan talep var mı?', 'Acil talep var mı?', 'Kaç dolap boş?'],
  [ROLES.MARKETING]: ['Risk altında kaç öğrenci var?', 'SMS izni kaç kişide açık?', 'Şampiyonlar segmenti', 'Abonelik kaybı ile pasifleşme farkı nedir?'],
};
export const suggestedQuestions = (role) => [...(SUGGESTIONS[role] ?? SUGGESTIONS[ROLES.MARKETING])];

// ---- Niyet yanıtları --------------------------------------------------------
function briefingAnswer({ data, role, now }) {
  const cards = buildShiftBriefing({ data, role, now });
  return {
    title: 'Vardiya özeti',
    summary: `${dayLabel(now)} itibarıyla ${role} için öne çıkanlar.`,
    metrics: cards.map(({ label, value }) => ({ label, value })),
    actions: actionsFor(role, ...[...new Set(cards.map((c) => c.action.screenId))].map((id) => [id])),
  };
}

function floorsAnswer({ data, role, now, text }) {
  if (!screenAccess(role, 'floors')) return restricted(role, 'kat ve oda doluluğu');
  const rooms = freeResources(data, now, 2, 'grup_odasi');
  const exam = freeResources(data, now, 2, 'deneme').length;
  const social = freeResources(data, now, 1, 'masa').length;
  const deep = freeResources(data, now, 3, 'masa').length;
  // Kullanıcının söylediği kat → iç numara: zemin/bahçe/kafe = 1, "1. kat" = 2, "2. kat" = 3.
  const spoken = text.match(/\b([12]) ?\.? ?kat/)?.[1];
  const floor = spoken ? Number(spoken) + 1 : /\bzemin|bahce|\bkafe/.test(text) ? 1 : 0;
  const rows = [
    { floor: 1, label: FLOORS[0].name, detail: `${social} / ${resourceIds(1, 'masa').length} konuşmalı masa boş` },
    { floor: 2, label: FLOORS[1].name, detail: `Boş grup odaları: ${rooms.join(', ') || 'yok'} · ${exam} / ${resourceIds(2, 'deneme').length} deneme koltuğu boş` },
    { floor: 3, label: FLOORS[2].name, detail: `${deep} / ${resourceIds(3, 'masa').length} sessiz masa boş · ${lockerState(data, now).free} boş dolap` },
  ];
  return {
    title: floor ? rows[floor - 1].label : 'Kat ve oda durumu',
    summary: floor && floor !== 2
      ? `Şu an: ${rows[floor - 1].detail}.`
      : rooms.length ? `Şu an 1. kattaki grup odalarından ${rooms.length} tanesi boş: ${rooms.join(', ')}.` : 'Şu an 1. kattaki grup odalarının hepsi dolu.',
    metrics: [{ label: 'Boş grup odası', value: `${rooms.length} / ${CAPACITY.floor2.groupRooms}` }],
    items: rows.filter((r) => !floor || r.floor === floor).map(({ label, detail }) => ({ label, detail })),
    actions: actionsFor(role, ['floors']),
  };
}

function lockersAnswer({ data, role, now }) {
  if (!screenAccess(role, 'floors')) return restricted(role, 'dolap doluluğu');
  const { full, free, ending } = lockerState(data, now);
  return {
    title: 'Şifreli dolaplar',
    summary: `2. kattaki ${LOCKER_IDS.length} dolap: ${full} dolu, ${free} boş. ${ending.length ? `7 gün içinde bitecek: ${ending.map((a) => a.lockerNo).join(', ')}.` : '7 gün içinde biten dolap yok.'}`,
    metrics: [{ label: 'Dolu', value: num(full) }, { label: 'Boş', value: num(free) }, { label: '7 günde bitecek', value: num(ending.length) }],
    items: ending.map((a) => ({ label: a.lockerNo, detail: `Bitiş ${dayLabel(a.endsAt)}` })),
    actions: actionsFor(role, ['floors']),
  };
}

const MONTHS = ['ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik'];
const MONTH_LABELS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** Sorudaki dönem; veri aralığı dışındaysa null. */
function periodFrom(text, now) {
  const year = text.match(/\b20\d\d\b/)?.[0];
  if (year && year !== DATA_LAST_DAY.slice(0, 4)) return null;
  const today = now.slice(0, 10);
  const shift = (days) => new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);
  const monthRange = (index) => {
    const month = String(index + 1).padStart(2, '0');
    const from = `${DATA_LAST_DAY.slice(0, 4)}-${month}-01`;
    if (from > DATA_LAST_DAY) return null;
    const last = new Date(Date.UTC(Number(DATA_LAST_DAY.slice(0, 4)), index + 1, 0)).getUTCDate();
    return { from, to: `${from.slice(0, 8)}${last}`, label: `${MONTH_LABELS[index]} ${DATA_LAST_DAY.slice(0, 4)}` };
  };
  const named = MONTHS.findIndex((m) => new RegExp(`\\b${m}(?![a-z]*tesi)`).test(text));
  if (named >= 0) return monthRange(named);
  if (/\bbugun/.test(text)) return { from: today, to: today, label: `Bugün (${dayLabel(now)})` };
  if (/\bdun\b|\bdunku/.test(text)) return { from: shift(1), to: shift(1), label: 'Dün' };
  if (/\bhafta/.test(text)) return { from: shift(6), to: today, label: 'Son 7 gün' };
  if (/\bbu ay/.test(text)) return monthRange(Number(today.slice(5, 7)) - 1);
  if (/gecen ay|onceki ay/.test(text)) return monthRange(Number(today.slice(5, 7)) - 2);
  if (/(son|3) ?(3|uc) ay|ceyrek/.test(text)) return PRESETS.find((p) => p.id === 'q');
  if (/tum donem|toplam|bu yil|yillik|yilbasi/.test(text)) return { from: DATA_FIRST_DAY, to: DATA_LAST_DAY, label: PRESETS.find((p) => p.id === 'all').label };
  return monthRange(Number(today.slice(5, 7)) - 1);
}

const NO_PERIOD = {
  title: 'Bu dönem için veri yok',
  summary: `Veri dönemi ${dayLabel(`${DATA_FIRST_DAY}T00:00:00+03:00`)} – ${dayLabel(`${DATA_LAST_DAY}T00:00:00+03:00`)}. Bu aralıktan bir ay sorabilirsiniz.`,
};

function financeAnswer({ data, role, now, text }) {
  if (!can(role, 'viewFinance')) return restricted(role, 'finans (ciro, düzenli gelir, ortalama sipariş)');
  const period = periodFrom(text, now);
  if (!period) return NO_PERIOD;
  const { current, deltas } = computeDashboard(data, { from: period.from, to: period.to });
  const change = deltas.netSalesKurus.change;
  const net = formatTL(current.netSalesKurus);
  const aov = current.aovKurus === null ? '—' : formatTL(current.aovKurus);
  let summary = `${period.label} net satış ${net}.`;
  if (/\bmrr\b|yinelenen|duzenli/.test(text)) summary = `${period.label} dönem sonu aylık düzenli gelir ${formatTL(current.mrrKurus)}.`;
  else if (/\baov\b|ortalama/.test(text)) summary = `${period.label} ortalama sipariş tutarı ${aov}.`;
  if (change !== null) summary += ` Net satış önceki eş döneme göre ${change >= 0 ? '+' : ''}${change.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}%.`;
  return {
    title: `Finans özeti · ${period.label}`,
    summary,
    metrics: [
      { label: 'Net satış', value: net },
      { label: 'Düzenli gelir', value: formatTL(current.mrrKurus) },
      { label: 'Ort. sipariş', value: aov },
      { label: 'Geçerli sipariş', value: num(current.validOrderCount) },
    ],
    actions: actionsFor(role, ['overview']),
  };
}

/** Finans yetkisi olmayan roller için tutar içermeyen adet sıralaması. */
function quantityRanking(data, { from, to }) {
  const fromMs = Date.parse(`${from}T00:00:00+03:00`);
  const endMs = Date.parse(`${to}T00:00:00+03:00`) + DAY;
  const orders = new Set(data.Orders
    .filter((o) => (o.status === 'completed' || o.status === 'partial_refund') && Date.parse(o.createdAt) >= fromMs && Date.parse(o.createdAt) < endMs)
    .map((o) => o.orderId));
  const products = new Map(data.Products.map((p) => [p.id, p]));
  const totals = new Map();
  for (const item of data.OrderItems) {
    if (!orders.has(item.orderId) || products.get(item.productId)?.revenueType === 'deposit') continue;
    totals.set(item.productId, (totals.get(item.productId) ?? 0) + item.quantity);
  }
  return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([id, quantity]) => ({ name: products.get(id)?.name ?? id, quantity }));
}

function productsAnswer({ data, role, now, text }) {
  if (!screenAccess(role, 'sales')) return restricted(role, 'satış ve ürün');
  const period = periodFrom(text, now);
  if (!period) return NO_PERIOD;
  const dashboard = computeDashboard(data, { from: period.from, to: period.to });
  const finance = can(role, 'viewFinance');
  const top = finance ? dashboard.topProducts : quantityRanking(data, period);
  const attach = dashboard.current.cafeAttachRate;
  return {
    title: `En çok satanlar · ${period.label}`,
    summary: top.length
      ? `${finance ? 'Net gelire' : 'Satış adedine'} göre ilk sırada ${top[0].name}. Kafe ek satış oranı ${percent(attach.value)}.`
      : 'Bu dönemde geçerli satış yok.',
    metrics: [{ label: 'Kafe ek satışı', value: percent(attach.value) }, { label: 'Kafeli ziyaret günü', value: `${num(attach.numerator)} / ${num(attach.denominator)}` }],
    items: top.map((p, i) => ({ label: `${i + 1}. ${p.name}`, detail: `${num(p.quantity)} adet${finance ? ` · ${formatTL(p.netKurus)}` : ''}` })),
    actions: actionsFor(role, ['sales']),
  };
}

function nightAnswer({ data, role, now, text }) {
  if (!screenAccess(role, 'overview')) return restricted(role, 'gece kullanımı');
  const period = periodFrom(text.replace(/7 ?\/ ?24/g, ''), now);
  if (!period) return NO_PERIOD;
  const night = computeDashboard(data, { from: period.from, to: period.to }).current.nightShare;
  const target = percent(NIGHT_SHARE_TARGET);
  const met = night.value !== null && night.value >= NIGHT_SHARE_TARGET;
  return {
    title: `Gece 23.00–07.00 payı · ${period.label}`,
    summary: night.value === null
      ? 'Bu dönemde giriş kaydı yok; oran hesaplanamıyor.'
      : `Girişlerin ${percent(night.value)} kadarı gece. Hedef ≥${target}: ${met ? 'karşılanıyor' : 'henüz karşılanmıyor'}.`,
    metrics: [
      { label: 'Gece payı', value: percent(night.value) },
      { label: 'Gece / toplam giriş', value: `${num(night.numerator)} / ${num(night.denominator)}` },
      { label: `Hedef ≥${target}`, value: night.value === null ? '—' : met ? 'Tamam' : 'Altında' },
    ],
    actions: actionsFor(role, ['overview']),
  };
}

/** ID ('CUS-0001', 'musteri 42', '0042') veya ad ile müşteri. Referans yoksa null. */
function customerReference(data, text) {
  const match = text.match(/\bcus[- ]?0*(\d{1,6})\b/) ?? text.match(/\bmusteri[- ]?0*(\d{1,6})\b(?! ?(gun|kisi))/)
    ?? text.match(/(?<![\d.,-])\b0(\d{3})\b(?![.:]\d)/);
  if (match) {
    const id = `CUS-${String(Number(match[1])).padStart(4, '0')}`;
    return { id, customer: data.Customers.find((c) => c.customerId === id) ?? null };
  }
  const customer = data.Customers
    .filter((c) => fold(c.fullName).includes(' ') && ` ${text} `.includes(` ${fold(c.fullName)} `))
    .sort((a, b) => b.fullName.length - a.fullName.length)[0];
  return customer ? { id: customer.customerId, customer } : null;
}

function customerAnswer({ data, role, now }, { id, customer }) {
  if (!screenAccess(role, 'customers')) return restricted(role, 'müşteri kartı');
  if (!customer) return { title: 'Müşteri bulunamadı', summary: `${id} numaralı bir kayıt yok.`, actions: actionsFor(role, ['customers']) };
  const c = maskCustomerForRole(customer, role);
  const at = Date.parse(now);
  const products = new Map(data.Products.map((p) => [p.id, p.name]));
  const own = (rows) => rows.filter((r) => r.customerId === c.customerId && r.status === 'active' && Date.parse(r.endsAt) > at);
  const memberships = own(data.Memberships).filter((m) => Date.parse(m.startsAt) <= at);
  const lockers = own(data.LockerAssignments);
  const rfm = computeRfm(data).byId.get(c.customerId);
  return {
    title: `${c.fullName} · ${c.customerId}`,
    summary: `Durum: ${STATUS_LABELS[c.status] ?? c.status}.`,
    metrics: [
      { label: 'Durum', value: STATUS_LABELS[c.status] ?? c.status },
      { label: 'RFM segmenti', value: rfm?.segment ?? 'Alım yok' },
    ],
    items: [
      { label: 'Aktif abonelik', detail: memberships.map((m) => `${products.get(m.productId) ?? m.productId} (bitiş ${dayLabel(m.endsAt)})`).join(', ') || 'Yok' },
      { label: 'Dolap', detail: lockers.map((a) => `${a.lockerNo} (bitiş ${dayLabel(a.endsAt)})`).join(', ') || 'Yok' },
      { label: 'Telefon', detail: c.phone || '—' },
      { label: 'E-posta', detail: c.email || '—' },
    ],
    actions: actionsFor(role, ['customers', '360° Profili Aç', { customerId: c.customerId, at: Date.now() }]),
  };
}

function supportAnswer({ data, role, now, text }) {
  if (!screenAccess(role, 'support')) return restricted(role, 'destek ve şikâyet');
  const open = openTickets(data, now);
  const breached = open.filter((t) => t.sla.breached);
  const urgent = open.filter((t) => t.priority === 'urgent');
  const noise = open.filter((t) => ticketCategory(t.subject) === 'Akustik & Gürültü');
  const stats = computeSupport(data, now);
  const [title, rows] = /gurultu|akustik/.test(text) ? ['Açık gürültü şikâyetleri', noise]
    : /\bsla\b|ihlal|gecik|sure asimi|hizmet suresi/.test(text) ? ['Süre aşımı olan açık talepler', breached]
      : /\bacil/.test(text) ? ['Acil açık talepler', urgent]
        : ['Açık destek talepleri', open];
  return {
    title,
    summary: `${num(rows.length)} kayıt. Toplam ${num(open.length)} açık talepten ${num(breached.length)} tanesi süre aşımında, ${num(urgent.length)} tanesi acil.${rows.length > 5 ? ' İlk 5 kayıt listelendi.' : ''}`,
    metrics: [
      { label: 'Açık', value: num(open.length) },
      { label: 'Süre aşımı', value: num(breached.length) },
      { label: 'Acil', value: num(urgent.length) },
      { label: 'Acil 2 saat uyumu', value: percent(stats.urgentCompliance.value) },
    ],
    items: rows.slice(0, 5).map((t) => ({
      label: `${t.ticketId} · ${t.subject}`,
      detail: `${PRIORITY_LABELS[t.priority]} · açılış ${dayLabel(t.openedAt)}${t.sla.breached ? ' · süre aşımı' : ''}`,
    })),
    actions: actionsFor(role, ['support']),
  };
}

const segmentMentioned = (text) => [
  ['kaybetmemel', 'Kaybetmemeliyiz'], ['potansiyel', 'Potansiyel sadıklar'], ['sadik', 'Sadık müşteriler'], ['sampiyon', 'Şampiyonlar'],
  ['risk altin', 'Risk altında'], ['riskli', 'Risk altında'], ['ilgi bekl', 'İlgi bekliyor'], ['uyumak uzere', 'Uyumak üzere'],
  ['uykuda', 'Uykuda'], ['umut vad', 'Umut vadeden'], ['yeni musteriler', 'Yeni müşteriler'],
].filter(([stem]) => text.includes(stem)).map(([, name]) => name);

function marketingAnswer({ data, role, text }) {
  if (!screenAccess(role, 'marketing')) return restricted(role, 'RFM segmenti ve kampanya kitlesi');
  const names = segmentMentioned(text);
  const consentChannel = /\bsms\b/.test(text) ? 'sms' : /e-? ?posta|e-?mail|\bmail/.test(text) ? 'email' : null;
  const channels = consentChannel ? [consentChannel] : ['sms', 'email'];
  const marketingAction = ['marketing'];

  if (names.length) {
    const ids = segmentIds(data, names);
    const members = new Set(ids);
    const granted = channels.map((channel) => ({
      channel,
      count: names.reduce((sum, segment) => sum + campaignAudience(data, { consentChannel: channel, segment }).eligible.filter((id) => members.has(id)).length, 0),
    }));
    const label = names.join(' + ');
    return {
      title: `RFM · ${label}`,
      summary: `${label} segmentinde ${num(ids.length)} öğrenci var (yıl başından bu yana). Kampanya yalnız izinli kanala gönderilebilir.`,
      metrics: [{ label: 'Segment', value: num(ids.length) }, ...granted.map((g) => ({ label: `${CHANNEL_LABELS[g.channel]} izinli`, value: num(g.count) }))],
      actions: actionsFor(role, ['customers', 'Segmenti Müşteriler’de aç', groupFocus(label, ids)], marketingAction),
    };
  }

  const wantsConsent = consentChannel || /izin|izni|kvkk|kitle/.test(text);
  const audiences = ['sms', 'email', 'phone'].map((channel) => ({
    channel, count: campaignAudience(data, { consentChannel: channel, segment: 'Tüm müşteriler' }).eligible.length,
  }));
  if (wantsConsent) {
    const shown = consentChannel ? audiences.filter((a) => a.channel === consentChannel) : audiences;
    return {
      title: 'KVKK izinli kitle',
      summary: consentChannel
        ? `${CHANNEL_LABELS[consentChannel]} izni açık ${num(shown[0].count)} müşteri var.`
        : `SMS veya e-posta izni açık ${num(reachableIds(data).length)} müşteri var.`,
      metrics: shown.map((a) => ({ label: `${CHANNEL_LABELS[a.channel]} izinli`, value: num(a.count) })),
      actions: actionsFor(role, marketingAction),
    };
  }
  const rfm = computeRfm(data);
  return {
    title: 'RFM segmentleri',
    summary: `${num(rfm.customers.length)} müşteri segmentlendi; ${num(rfm.noPurchaseCustomers.length)} müşterinin dönemde alımı yok.`,
    items: RFM_SEGMENTS.map((s) => ({ label: s.name, detail: `${num(rfm.segments.find((x) => x.name === s.name).count)} müşteri` })),
    actions: actionsFor(role, marketingAction),
  };
}

// ---- İş kuralları sözlüğü ---------------------------------------------------
const HELP = [
  {
    test: (t) => /churn|pasifles|abonelik kaybi|kayip/.test(t) && /fark|nedir|ne demek|nasil|neden|churn.*pasif|pasif.*churn/.test(t),
    title: 'Abonelik kaybı ve pasifleşme riski',
    summary: 'Abonelik kaybı (gerçek kayıp): aboneliğin iptal edilmesi veya 7 gün içinde yenilenmemesidir. Pasifleşme riski: hiç aboneliği olmayan günlük/kafe müşterisinin 30 günden uzun süre gelmemesidir. İkisi ayrı ölçülür.',
  },
  {
    test: (t) => /depozito/.test(t),
    title: 'Depozito neden gelir değil?',
    summary: 'Kurucu Üyelik Depozitosu iade edilebilecek bir yükümlülüktür, henüz kazanılmış bir satış değildir. Bu nedenle net satış, düzenli gelir ve ürün sıralamasına katılmaz.',
  },
  {
    test: (t) => /anonimles|anonim|unutulma|musteri.*sil/.test(t),
    title: 'KVKK anonimleştirme',
    summary: 'Kayıt silinmez: ad maskelenir, telefon ve e-posta temizlenir, müşteri ID korunur. Böylece geçmiş sipariş ve finans kayıtları bozulmaz. Bu işlem yalnızca Yönetici tarafından yapılabilir.',
  },
  {
    test: (t) => /grup odasi|oda dolulug/.test(t) && /hesapla|formul|nasil (olculur|bulunur)/.test(t),
    title: 'Grup odası doluluğu',
    summary: `Onaylı ve tamamlanan rezervasyon saatleri ÷ (${CAPACITY.floor2.groupRooms} oda × 14 saat (09.00–23.00) × dönemdeki gün sayısı).`,
  },
];

const fallback = (role) => ({
  isFallback: true,
  title: 'Bunu yanıtlayamıyorum',
  summary: 'Yalnızca CRM verisinden hesaplayabildiğim konuları yanıtlarım: vardiya özeti, kat ve dolaplar, finans, ürünler, gece payı, müşteri kartı, destek, RFM/KVKK ve iş kuralları. Şunlardan birini deneyebilirsiniz:',
  suggestions: suggestedQuestions(role),
});

export function answerAssistantQuery({ question, data, role, now }) {
  const text = fold(question);
  const context = { data, role, now, text };

  const reference = customerReference(data, text);
  if (reference) return customerAnswer(context, reference);

  const help = HELP.find((h) => h.test(text));
  if (help) return { title: help.title, summary: help.summary };

  const ticketWords = /sikayet|talep|talebi|\bsla\b|destek|gurultu|akustik|ariza|ticket/.test(text);
  if (/vardiya|brifing|gunluk ozet|gun ozeti|acil ne var|bugun ne var/.test(text) || (/bugun.*(acil|ozet)/.test(text) && !ticketWords)) {
    return briefingAnswer(context);
  }
  if (/en cok (satan|satilan)|cok satan|ek satis|populer urun|urun.*satis|kafe.*(satis|urun)/.test(text)) return productsAnswer(context);
  if (/\bgece|7 ?\/ ?24|\b23[.:]00/.test(text)) return nightAnswer(context);
  if (ticketWords || /\bacil/.test(text)) return supportAnswer(context);
  if (/dolap|dolab/.test(text)) return lockersAnswer(context);
  if (/\brfm\b|segment|\bsms\b|e-? ?posta|e-?mail|\bizin|\bizni|kvkk|kitle|kampanya/.test(text) || segmentMentioned(text).length) {
    return marketingAnswer(context);
  }
  if (/ciro|satis|gelir|\bmrr\b|\baov\b|ortalama siparis|kazanc|hasilat/.test(text)) return financeAnswer(context);
  if (/\boda(\b|si|lar|m)|\bkat(\b|lar|ta\b)|\bmasa|deneme|\b[12] ?\.? ?kat|\bzemin|bahce|\bkafe/.test(text)) return floorsAnswer(context);
  return fallback(role);
}

// ---- Canlı yapay zekâ (Gemini) ----------------------------------------------
const FLOOR_CODES = { 3: 'K2', 2: 'K1', 1: 'ZK' };

/**
 * Gemini'ye gidecek KVKK güvenli özet. Müşteri adı, telefon veya e-posta İÇERMEZ;
 * finans ve pazarlama bölümleri yalnız rolün yetkisi varsa eklenir.
 */
export function buildAiContext({ data, role, now, webSync = null }) {
  const period = PRESETS[0];
  const today = String(now).slice(0, 10);
  const webFallbackCount = data.Reservations.filter((r) => String(r.reservationId ?? '').startsWith('RSV-W')).length;
  const webRezervasyonlari = webSync
    ? {
      bagli: Boolean(webSync.connected),
      toplamKayit: webSync.connected ? webSync.count : webFallbackCount,
      onayBekleyen: Array.isArray(webSync.pendingRefs) ? webSync.pendingRefs.length : 0,
      // Yalnız alan bazlı anonim adetler; ad, iletişim ve referans eklenmez.
      onayBekleyenAlanlar: (Array.isArray(webSync.pendingItems) ? webSync.pendingItems : [])
        .reduce((acc, item) => { const area = String(item?.area ?? ''); if (area) acc[area] = (acc[area] ?? 0) + 1; return acc; }, {}),
    }
    : { bagli: false, toplamKayit: webFallbackCount, onayBekleyen: 0 };
  const dashboard = computeDashboard(data, { from: period.from, to: period.to });
  const open = openTickets(data, now);
  const lockers = lockerState(data, now);
  const context = {
    rol: role,
    tarih: String(now).slice(0, 10),
    toplamMusteri: data.Customers.filter((c) => c.status !== 'anonymized').length,
    bosGrupOdasi: freeResources(data, now, 2, 'grup_odasi').length,
    toplamGrupOdasi: CAPACITY.floor2.groupRooms,
    doluDolap: lockers.full,
    toplamDolap: LOCKER_IDS.length,
    yediGundeBitecekDolap: lockers.ending.length,
    yediGundeBitecekAbonelik: endingSoon(data.Memberships, now).length,
    bugunkuRezervasyon: data.Reservations.filter((r) => String(r.startsAt ?? '').slice(0, 10) === today && r.status !== 'cancelled').length,
    webRezervasyonlari,
    acikDestek: open.length,
    sureAsimiTalep: open.filter((t) => t.sla.breached).length,
    acilTalep: open.filter((t) => t.priority === 'urgent').length,
    katDolulukPaylari: Object.fromEntries(dashboard.focus.floorDistribution
      .map((f) => [FLOOR_CODES[f.floor], f.share === null ? null : Number((f.share * 100).toFixed(1))])),
  };
  if (can(role, 'viewFinance')) {
    const { current } = dashboard;
    context.finans = {
      donem: period.label,
      netSatis: formatTL(current.netSalesKurus),
      aylikDuzenliGelir: formatTL(current.mrrKurus),
      ortalamaSiparis: current.aovKurus === null ? null : formatTL(current.aovKurus),
      abonelikKayipOrani: percent(current.subscriptionChurnRate.value),
      gecePayi: percent(current.nightShare.value),
      kafeEkSatisOrani: percent(current.cafeAttachRate.value),
      enCokSatan5Urun: (dashboard.topProducts ?? []).slice(0, 5).map((p) => p.name ?? p.label),
    };
  }
  if (screenAccess(role, 'marketing')) {
    const audience = (consentChannel) => campaignAudience(data, { consentChannel, segment: 'Tüm müşteriler' }).eligible.length;
    context.pazarlama = {
      segmentSayilari: Object.fromEntries(computeRfm(data).segments.map((g) => [g.name, g.count])),
      aktifKampanya: data.Campaigns.filter((c) => c.status === 'running').length,
      smsIzinli: audience('sms'),
      epostaIzinli: audience('email'),
    };
  }
  return context;
}

const OPEN_ENDED = /oneri|onerir|\boner\b|strateji|yorumla|ozetle|nasil artir|nasil dusur|nasil doldur|nasil iyilestir|kampanya fikri|ne yapmali|ne yapabiliriz|neye oncelik|oncelik|aksiyon|neden|taktik|planla|analiz et|web rezervasyon|onay bekleyen/i;
const LOCAL_ONLY = /vardiya|brifing/;

/** Serbest veya açık uçlu sorular canlı yapay zekâya gider; kesin sayısal ve yetki reddi yanıtları yerelde kalır. */
export function shouldUseAi(question, localAnswer, data) {
  if (localAnswer?.restricted) return false;
  const text = fold(question);
  if (LOCAL_ONLY.test(text)) return false;
  if (data && customerReference(data, text)) return false;
  return localAnswer?.isFallback === true || OPEN_ENDED.test(text);
}

/** Canlı CRM köprüsünden Gemini yanıtı ister; hata durumunda null döner, asla fırlatmaz. */
export async function askRemoteAssistant({ question, data, role, now, history = [], webSync = null }) {
  try {
    const res = await fetch('../api/crm/assistant', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, context: buildAiContext({ data, role, now, webSync }), history }),
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok || !body.reply) return null;
    return { title: 'Değerlendirme', summary: body.reply, ai: true };
  } catch {
    return null;
  }
}
