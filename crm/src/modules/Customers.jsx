import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Download, Pencil, Plus, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { CustomerAvatar } from '../components/CustomerAvatar.jsx';
import { DataTable } from '../components/DataTable.jsx';
import EChart from '../components/EChart.jsx';
import { Modal } from '../components/Modal.jsx';
import { SearchFilterBar } from '../components/SearchFilterBar.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { fmtDate, fmtDateTime, lower } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import { syntheticIdentity } from '../data/generator.js';
import { INTERACTION_TYPES, LOCKER_PRODUCT_ID, addCustomer, addInteraction, anonymizeCustomerAction, editCustomer, newIdempotencyKey, updateCustomerConsent } from '../services/crmActions.js';
import { appNow } from '../services/clock.js';
import { buildCustomerInsight } from '../services/odakAssistant.js';
import { buildCustomerTimeline, buildCustomersCsv, customerOrders } from '../domain/customer360.js';
import { can } from '../domain/roles.js';
import { computeRfm } from '../domain/analytics.js';
import { formatTL, maskCustomerForRole } from '../domain/rules.js';
import { CHANNELS, CONSENT_CHANNELS, DATA_PERIOD } from '../domain/constants.js';
import { CATEGORIES } from '../domain/catalog.js';

const CONSENT_LABELS = { sms: 'SMS', email: 'E-posta', phone: 'Telefon' };
/** Durum sütunu görünen etikete göre sıralanır. */
const STATUS_SORT = { active: 'Aktif', passive_risk: 'Pasifleşme riski', churned: 'Kayıp', anonymized: 'Anonim' };
const ACCENT = 'bg-(--odak-bakir) text-white hover:bg-(--odak-bakir)/90';
const SECTION = 'grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border border-border bg-card p-4 shadow-xs';
const TAB_PANEL = 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 pt-3 sm:px-6';
const CARDS = [
  { id: '', label: 'Tümü', test: () => true },
  { id: 'active', label: 'Aktif', test: (c) => c.status === 'active' },
  { id: 'passive_risk', label: 'Pasifleşme riski', test: (c) => c.status === 'passive_risk' },
  { id: 'churned', label: 'Abonelik kaybı', test: (c) => c.status === 'churned' },
  { id: 'anonymized', label: 'Anonimleştirilmiş', test: (c) => c.status === 'anonymized' },
  { id: 'none', label: 'Henüz işlem yok', test: (c, busy) => !busy.has(c.customerId) },
];

// ---- Görsel kokpit ------------------------------------------------------------
const FLOW_CHANNELS = ['Resepsiyon', 'Web', 'Telefon', 'WhatsApp'];
const NO_ACTIVITY = 'Henüz İşlem Yok';
const STAGES = [CATEGORIES.ENTRY, CATEGORIES.SPACE, CATEGORIES.CAFE, NO_ACTIVITY];
const FLOW_STATUSES = [
  { id: 'active', name: 'Aktif' },
  { id: 'passive_risk', name: 'Pasifleşme Riski' },
  { id: 'churned', name: 'Abonelik Kaybı' },
];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const count = (n) => n.toLocaleString('tr-TR');

const localDay = (iso) => new Date(Date.parse(iso) + 3 * 3_600_000).toISOString().slice(0, 10);
const isValidOrder = (o) => o.status === 'completed' || o.status === 'partial_refund';
const isValidReservation = (r) => r.status === 'completed' || r.status === 'confirmed';

/**
 * Müşteri başına ilk deneyim kategorisi: en eski geçerli sipariş veya rezervasyon; geçerlisi yoksa en eski kayıt.
 * "Henüz İşlem Yok", üstteki aynı adlı kartla birebir aynı kümedir.
 */
function firstStages(data) {
  const category = new Map(data.Products.map((p) => [p.id, p.category]));
  const deposits = new Set(data.Products.filter((p) => p.revenueType === 'deposit').map((p) => p.id));
  const lines = new Map();
  for (const item of data.OrderItems) {
    if (deposits.has(item.productId)) continue;
    if (!lines.has(item.orderId)) lines.set(item.orderId, []);
    lines.get(item.orderId).push(category.get(item.productId));
  }
  const first = new Map();
  const offer = (customerId, at, valid, stage) => {
    if (!customerId) return;
    const rank = [valid ? 0 : 1, Date.parse(at)];
    const held = first.get(customerId);
    if (!held || rank[0] < held.rank[0] || (rank[0] === held.rank[0] && rank[1] < held.rank[1])) first.set(customerId, { rank, stage });
  };
  // Aynı siparişte birden çok kategori varsa giriş, sonra özel alan, sonra kafe sayılır.
  const main = (list = []) => STAGES.find((c) => list.includes(c)) ?? CATEGORIES.ENTRY;
  for (const o of data.Orders) offer(o.customerId, o.createdAt, isValidOrder(o), main(lines.get(o.orderId)));
  for (const r of data.Reservations) offer(r.customerId, r.startsAt, isValidReservation(r), r.resourceType === 'masa' ? CATEGORIES.ENTRY : CATEGORIES.SPACE);
  for (const m of data.Memberships) offer(m.customerId, m.startsAt, false, category.get(m.productId) ?? CATEGORIES.ENTRY);
  return new Map(data.Customers.map((c) => [c.customerId, first.get(c.customerId)?.stage ?? NO_ACTIVITY]));
}

/** Gün -> geçerli sipariş + rezervasyon adedi. */
function dailyActivity(data) {
  const days = new Map();
  const add = (iso) => { const day = localDay(iso); days.set(day, (days.get(day) ?? 0) + 1); };
  for (const o of data.Orders) if (isValidOrder(o)) add(o.createdAt);
  for (const r of data.Reservations) if (isValidReservation(r)) add(r.startsAt);
  const out = [];
  const end = Date.parse(`${DATA_PERIOD.end.slice(0, 10)}T00:00:00Z`);
  for (let t = Date.parse(`${DATA_PERIOD.start.slice(0, 10)}T00:00:00Z`); t <= end; t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    out.push([day, days.get(day) ?? 0]);
  }
  return out;
}

/** Canvas CSS değişkeni okuyamaz; seri renkleri temaya göre burada seçilir. */
const subscribeTheme = (notify) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ['data-odak-theme'] });
  return () => observer.disconnect();
};
const useDark = () => useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.odakTheme === 'dark');
const subscribeNarrow = (notify) => {
  const media = window.matchMedia('(max-width: 600px)');
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia('(max-width: 600px)').matches);

/** picked: seçili düğüm adları; aynı sütundaki diğerleri soluklaşır. */
function sankeyOption(customers, stages, picked, dark, narrow) {
  const ink = dark ? '#f4f7fb' : '#18222f';
  const columns = [FLOW_CHANNELS, STAGES, FLOW_STATUSES.map((x) => x.name)];
  const colors = dark
    ? ['#4a90d9', '#7fb2e8', '#3d7fc0', '#2b6cb0', '#34b388', '#d9c9a0', '#ff8a4c', '#5b6b80', '#34b388', '#ff8a4c', '#e0605a']
    : ['#0f3d6e', '#22588f', '#3b6c9e', '#5f87ad', '#1f5a48', '#8a7650', '#ee5406', '#8b94a1', '#1f5a48', '#ee5406', '#8f2f12'];
  const statusName = new Map(FLOW_STATUSES.map((x) => [x.id, x.name]));
  const links = new Map();
  const totals = new Map();
  const add = (source, target) => links.set(`${source}|${target}`, (links.get(`${source}|${target}`) ?? 0) + 1);
  for (const c of customers) {
    const status = statusName.get(c.status);
    if (!status) continue;
    const path = [c.channel, stages.get(c.customerId), status];
    path.forEach((name) => totals.set(name, (totals.get(name) ?? 0) + 1));
    add(path[0], path[1]);
    add(path[1], path[2]);
  }
  const names = columns.flat();
  const nodes = columns.flatMap((column, depth) => {
    const chosen = column.find((name) => picked.includes(name));
    return column.filter((name) => totals.has(name)).map((name) => ({
      name,
      depth,
      itemStyle: {
        color: colors[names.indexOf(name)],
        opacity: chosen && chosen !== name ? 0.3 : 1,
        ...(chosen === name && { borderColor: ink, borderWidth: 2 }),
      },
      label: {
        position: depth === 2 ? 'left' : 'right',
        fontWeight: chosen === name ? 800 : 600,
      },
    }));
  });
  return {
    tooltip: {
      confine: true,
      formatter: (p) => (p.dataType === 'edge'
        ? `${p.data.source} → ${p.data.target}<br/><strong>${count(p.data.value)}</strong> müşteri`
        : `${p.name}<br/><strong>${count(p.value)}</strong> müşteri`),
    },
    series: [{
      type: 'sankey', top: 8, bottom: 8, left: 2, right: 2,
      data: nodes,
      links: [...links].map(([key, value]) => { const [source, target] = key.split('|'); return { source, target, value }; }),
      layoutIterations: 0, nodeWidth: narrow ? 8 : 12, nodeGap: narrow ? 16 : 18, draggable: false,
      emphasis: { focus: 'adjacency' },
      lineStyle: { color: 'gradient', opacity: dark ? 0.32 : 0.26, curveness: 0.5 },
      label: {
        color: ink, fontSize: narrow ? 10 : 12, lineHeight: narrow ? 13 : 15,
        width: narrow ? 70 : 130, overflow: 'break',
        textBorderColor: dark ? '#0e1d33' : '#faf7f0', textBorderWidth: 3,
        formatter: (p) => `${p.name}\n${count(p.value)}`,
      },
    }],
  };
}

/** Yıl iki yarım takvim olarak çizilir: hücreler dar sütunda da okunur kalır. */
function calendarOption(days, dark, narrow) {
  const values = days.map(([, n]) => n).sort((a, b) => a - b);
  const cut = (q) => values[Math.floor((values.length - 1) * q)];
  const scale = dark ? ['#1b2a45', '#234a78', '#2f6fb0', '#62a0dd', '#c2ddfa'] : ['#e9e0c9', '#bccbd9', '#7d9fc0', '#3d6a99', '#0f3d6e'];
  const edges = [...new Set([cut(0.2), cut(0.45), cut(0.7), cut(0.88)])];
  const pieces = scale.slice(0, edges.length + 1).map((color, i) => ({
    color, ...(i > 0 && { gt: edges[i - 1] }), ...(i < edges.length && { lte: edges[i] }),
  }));
  const year = DATA_PERIOD.start.slice(0, 4);
  const halves = [[`${year}-01-01`, `${year}-06-30`], [`${year}-07-01`, DATA_PERIOD.end.slice(0, 10)]];
  const cell = narrow ? 15 : 19;
  return {
    tooltip: {
      confine: true,
      formatter: ({ value: [day, n] }) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}<br/><strong>${count(n)}</strong> aktivite`,
    },
    visualMap: {
      type: 'piecewise', orient: 'horizontal', left: 'center', bottom: 0, pieces, showLabel: false,
      itemWidth: 14, itemHeight: 14, itemGap: 4, text: ['Yoğun', 'Sakin'],
    },
    calendar: halves.map((range, i) => ({
      range, top: 24 + i * (cell * 7 + 34), left: 30, right: 4, cellSize: ['auto', cell],
      splitLine: { show: false },
      itemStyle: { color: 'transparent', borderWidth: 2, borderColor: dark ? '#0e1d33' : '#faf7f0' },
      yearLabel: { show: false },
      monthLabel: { nameMap: MONTHS.map((m) => m.slice(0, 3)), margin: 6 },
      dayLabel: { firstDay: 1, nameMap: ['', 'Pzt', '', 'Çar', '', 'Cum', ''], fontSize: 10, margin: 6 },
    })),
    series: halves.map(([from, to], i) => ({
      type: 'heatmap', coordinateSystem: 'calendar', calendarIndex: i,
      data: days.filter(([day]) => day >= from && day <= to),
      emphasis: { itemStyle: { borderColor: dark ? '#f4f7fb' : '#18222f', borderWidth: 1.5 } },
    })),
  };
}

/** Seçili müşterinin ay ay işlem yoğunluğu; tutar yalnız finans yetkisinde hesaplanır. */
function MonthlyActivity({ orders, reservations, finance, animate }) {
  const option = useMemo(() => {
    const months = Array.from({ length: Number(DATA_PERIOD.end.slice(5, 7)) }, (_, i) => ({
      key: `${DATA_PERIOD.end.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`, total: 0, net: 0,
    }));
    const byKey = new Map(months.map((m) => [m.key, m]));
    const add = (iso, net = 0) => {
      const month = byKey.get(localDay(iso).slice(0, 7));
      if (month) { month.total += 1; month.net += net; }
    };
    for (const o of orders) if (isValidOrder(o.order)) add(o.order.createdAt, finance ? o.net : 0);
    for (const r of reservations) if (isValidReservation(r)) add(r.startsAt);
    return {
      tooltip: {
        trigger: 'axis', confine: true, axisPointer: { type: 'shadow' },
        formatter: ([p]) => {
          const m = months[p.dataIndex];
          return [`${MONTHS[p.dataIndex]} ${m.key.slice(0, 4)}`, `<strong>${m.total}</strong> işlem`,
            finance ? `Net harcama ${formatTL(m.net)}` : null].filter(Boolean).join('<br/>');
        },
      },
      grid: { left: 28, right: 4, top: 10, bottom: 22 },
      xAxis: { type: 'category', data: months.map((_, i) => MONTHS[i].slice(0, 3)), axisLabel: { interval: 0, fontSize: 11 } },
      yAxis: { type: 'value', minInterval: 1, splitNumber: 3 },
      series: [{ type: 'bar', data: months.map((m) => m.total), barMaxWidth: 22, itemStyle: { borderRadius: [4, 4, 0, 0] } }],
    };
  }, [orders, reservations, finance]);
  const year = DATA_PERIOD.end.slice(0, 4);
  return (
    <section className={SECTION}>
      <h3>Aylık aktivite · Oca–Ara {year}</h3>
      <EChart option={option} height={120} animate={animate} label={`Oca–Ara ${year} aylık sipariş ve rezervasyon adedi`} />
    </section>
  );
}

/** Sentetik veri kuralı: yeni kayıt için kurgusal değerler önerilir. */
function suggestion(customers) {
  const next = Math.max(0, ...customers.map((c) => Number(/^CUS-(\d+)$/.exec(c.customerId)?.[1] ?? 0))) + 1;
  return { ...syntheticIdentity(next), channel: 'Resepsiyon' };
}

/** Düzenleme formunun başlangıç değerleri; maskeli rolde iletişim alanları boş gelir. */
function editValues(raw, role) {
  const masked = !can(role, 'viewUnmaskedPii');
  return {
    customerId: raw.customerId, fullName: raw.fullName, channel: raw.channel,
    phone: masked ? '' : raw.phone, email: masked ? '' : raw.email ?? '',
    ...(masked && { current: { phone: raw.phone, email: raw.email ?? '' } }),
  };
}

function CustomerForm({ initial, role, onDone, onCancel }) {
  const [form, setForm] = useState(initial);
  const [key] = useState(newIdempotencyKey);
  const { run, notice } = useAction(role);
  const editing = Boolean(initial.customerId);
  // Maskeli rollerde boş bırakılan telefon/e-posta mevcut değeri korur.
  const masked = editing && !can(role, 'viewUnmaskedPii');
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const payload = masked
      ? { ...form, phone: form.phone || initial.current.phone, email: form.email || initial.current.email }
      : form;
    const { current, ...clean } = payload;
    // Anahtar form açılışında üretilir: çift gönderim ikinci kayıt açmaz, reddedilen istek düzeltilip yeniden gönderilebilir.
    const response = run(editing ? editCustomer : addCustomer, clean, 'Kaydedildi', key);
    if (response.ok) onDone(response.data.customerId, editing ? 'Müşteri güncellendi' : 'Müşteri eklendi');
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      {!editing && <p className="ok-muted">Alanlar kurgusal örnekle dolu gelir; gerçek kişisel veri girmeyin.</p>}
      <label className="ok-field">Ad<input required autoFocus value={form.fullName} onChange={set('fullName')} /></label>
      <label className="ok-field">Telefon
        <input required={!masked} value={form.phone} onChange={set('phone')} placeholder={masked ? 'Değiştirmemek için boş bırakın' : ''} />
      </label>
      <label className="ok-field">E-posta
        <input value={form.email} onChange={set('email')} placeholder={masked ? 'Değiştirmemek için boş bırakın' : ''} />
      </label>
      <label className="ok-field">Kanal
        <select value={form.channel} onChange={set('channel')}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      {notice}
      <div className="ok-actions">
        <Button type="submit">Kaydet</Button>
        <Button variant="outline" onClick={onCancel}>Vazgeç</Button>
      </div>
    </form>
  );
}

function InteractionForm({ customerId, role, onSaved }) {
  const empty = { type: INTERACTION_TYPES[0], channel: 'Resepsiyon', note: '' };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [key, setKey] = useState(newIdempotencyKey);
  const { run, notice, clear } = useAction(role);
  const set = (name) => (e) => { clear(); setForm({ ...form, [name]: e.target.value }); };

  const submit = (e) => {
    e.preventDefault();
    const response = run(addInteraction, { customerId, ...form }, 'Not zaman çizelgesine eklendi', key);
    if (!response.ok) return;
    setForm(empty);
    setKey(newIdempotencyKey());
    setOpen(false);
    onSaved(response.data.interactionId);
  };

  return (
    <div className="ok-form">
      <div>
        <Button variant="outline" size="sm" aria-expanded={open}
          onClick={() => { clear(); setOpen((v) => !v); }}><Plus className="size-3.5" aria-hidden="true" /> Etkileşim / Not Ekle</Button>
      </div>
      {open && (
        <form className="ok-form rounded-lg border border-border/70 bg-background/50 p-3" onSubmit={submit}>
          <div className="ok-field-pair">
            <label className="ok-field">Tür
              <select value={form.type} onChange={set('type')}>{INTERACTION_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
            </label>
            <label className="ok-field">Kanal
              <select value={form.channel} onChange={set('channel')}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
          </div>
          <label className="ok-field">Not
            <textarea required minLength={3} maxLength={500} rows={3} value={form.note} onChange={set('note')}
              placeholder="Kişisel veri yazmayın" />
          </label>
          <div><Button type="submit" size="sm">Notu kaydet</Button></div>
        </form>
      )}
      {notice}
    </div>
  );
}

function Profile({ customerId, role, readOnly, animate }) {
  const data = useStore();
  const { run, notice } = useAction(role);
  const [confirming, setConfirming] = useState(false);
  const [addedId, setAddedId] = useState(null);
  const [tab, setTab] = useState('overview');
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState('');
  const editButton = useRef(null);
  const wasEditing = useRef(false);
  // Düzenlemeden dönüldüğünde klavye odağı "Düzenle" düğmesine geri gelir.
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  const raw = data.Customers.find((c) => c.customerId === customerId);
  const timeline = useMemo(() => buildCustomerTimeline(data, customerId), [data, customerId]);
  const orders = useMemo(() => customerOrders(data, customerId), [data, customerId]);
  const reservations = useMemo(() => data.Reservations.filter((r) => r.customerId === customerId), [data, customerId]);
  if (!raw) return null;

  const customer = maskCustomerForRole(raw, role);
  const rfm = computeRfm(data).byId.get(customerId);
  const anonymized = raw.status === 'anonymized';
  const finance = can(role, 'viewFinance');
  const canWrite = !readOnly && can(role, 'writeOperations') && !anonymized;
  const valid = orders.filter((o) => ['completed', 'partial_refund'].includes(o.order.status));
  const now = Date.parse(appNow());
  const active = data.Memberships.filter((m) => m.customerId === customerId && m.status === 'active' && Date.parse(m.endsAt) > now);
  const locker = data.LockerAssignments.find((a) => a.customerId === customerId && a.status === 'active' && Date.parse(a.endsAt) > now);
  const last = timeline.find((e) => Date.parse(e.at) <= now);
  const names = active.map((m) => data.Products.find((p) => p.id === m.productId)?.name)
    .filter((_, i) => active[i].productId !== LOCKER_PRODUCT_ID);
  const history = data.ConsentHistory.filter((h) => h.customerId === customerId)
    .sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt));
  // Yeni eklenen not, ileri tarihli kayıtlar olsa da en üstte görünür.
  const ordered = [...timeline].sort((a, b) => (b.id === addedId) - (a.id === addedId));
  // Serbest metin not yalnız operasyon yetkisi olan rollere gösterilir.
  const notes = new Map(can(role, 'writeOperations') ? data.Interactions.map((x) => [x.interactionId, x.note]) : []);
  const granted = (channel) => data.Consents.some((c) => c.customerId === customerId && c.consentChannel === channel && c.granted);

  const insight = buildCustomerInsight({
    customer: raw, rfm, orders, locker, role, now: appNow(),
    consents: data.Consents.filter((c) => c.customerId === customerId),
  });

  const stats = [
    ['Geçerli sipariş', valid.length],
    ...(finance ? [['Net harcama', formatTL(orders.reduce((s, o) => s + o.net, 0))]] : []),
    ['Aktif abonelik', names.length, names.join(', ') || 'Yok'],
    ['Dolap', locker?.lockerNo ?? '—'],
    ['Son işlem', fmtDate(last?.at)],
  ];

  if (editing && canWrite) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <header className="mb-5 flex items-center gap-3 border-b border-border pb-4 pr-10">
          <CustomerAvatar id={customerId} name={raw.fullName} size="lg" />
          <div className="min-w-0">
            <SheetTitle asChild><h2 className="text-xl!">Müşteriyi düzenle</h2></SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">{raw.fullName} · {customerId}</SheetDescription>
          </div>
        </header>
        <CustomerForm initial={editValues(raw, role)} role={role} onCancel={() => setEditing(false)}
          onDone={(_, text) => { setSaved(text); setEditing(false); }} />
      </div>
    );
  }

  return (
    <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
      <div className="grid shrink-0 gap-3 border-b border-border px-4 pb-3 pt-4 sm:px-6">
        <header className="flex items-start gap-3">
          <CustomerAvatar id={customerId} name={raw.fullName} size="lg" />
          <div className="grid min-w-0 flex-1 gap-1.5">
            <div className="pr-10">
              <SheetTitle asChild><h2 className="break-words text-xl!">{raw.fullName}</h2></SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">360° Profil · {customer.customerId} · {customer.channel}</SheetDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={raw.status} />
              {!anonymized && (
                <span className="ok-badge is-info" title="Yılbaşından 31.12.2026'ya kural tabanlı RFM">
                  {rfm ? `${rfm.segment} · R${rfm.r} F${rfm.f} M${rfm.m}` : 'RFM: dönemde alım yok'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-[13px]">
                <div className="flex gap-1.5"><dt className="text-muted-foreground">Telefon</dt><dd className="tabular-nums">{customer.phone || '—'}</dd></div>
                <div className="flex min-w-0 gap-1.5"><dt className="text-muted-foreground">E-posta</dt><dd className="break-all">{customer.email || '—'}</dd></div>
              </dl>
              {canWrite && (
                <Button ref={editButton} variant="outline" size="sm" onClick={() => { setSaved(''); setEditing(true); }}>
                  <Pencil className="size-3.5" aria-hidden="true" /> Düzenle
                </Button>
              )}
            </div>
          </div>
        </header>
        {saved && <p className="ok-note is-success" role="status">{saved}</p>}
        <div role="status" className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-turuncu/30 bg-turuncu/6 px-3 py-1.5">
          <Sparkles className="size-3.5 shrink-0 text-turuncu" aria-hidden="true" />
          <p className="min-w-0 flex-[1_1_16rem] text-[12.5px] font-semibold leading-5">{insight.text}</p>
          <span className={`ok-badge is-${insight.badge.tone}`}>{insight.badge.label}</span>
        </div>
        <TabsList aria-label="Profil bölümleri" className="grid w-full grid-cols-2 border border-border/70">
          <TabsTrigger value="overview">Genel & Aktivite</TabsTrigger>
          <TabsTrigger value="consent">KVKK & İzinler</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="overview" className={TAB_PANEL}>
        <div className="ok-stack gap-3!">
          <div className={cn('grid grid-cols-3 gap-2', stats.length === 5 ? 'sm:grid-cols-5' : 'sm:grid-cols-4')}>
            {stats.map(([label, value, hint]) => (
              <div key={label} className="grid min-w-0 content-start gap-0.5 rounded-lg border border-border bg-card px-3 py-2">
                <span className="text-[11.5px] font-medium leading-4 text-muted-foreground">{label}</span>
                <strong className="break-words text-[15px] tabular-nums">{value}</strong>
                {hint && <small className="leading-4 text-muted-foreground">{hint}</small>}
              </div>
            ))}
          </div>

          <MonthlyActivity orders={orders} reservations={reservations} finance={finance} animate={animate} />

          <section className={SECTION}>
            <h3>360° zaman çizelgesi ({timeline.length})</h3>
            {canWrite && <InteractionForm customerId={customerId} role={role} onSaved={setAddedId} />}
            {timeline.length ? (
              <ol className="ok-timeline max-h-none! overflow-visible!">
                {ordered.map((e) => (
                  <li key={`${e.type}-${e.id}`}>
                    <span className="text-xs tabular-nums text-muted-foreground">{fmtDateTime(e.at)}</span>
                    <span><strong>{e.type}</strong> · {e.title}{finance && e.amountKurus !== undefined ? ` · ${formatTL(e.amountKurus)}` : ''}
                      {notes.get(e.id) && <small className="ok-note-text">{notes.get(e.id)}</small>}
                    </span>
                    {e.status ? <StatusBadge status={e.status} /> : <span />}
                  </li>
                ))}
              </ol>
            ) : <p className="ok-muted">Henüz işlem yok.</p>}
          </section>
        </div>
      </TabsContent>

      <TabsContent value="consent" className={TAB_PANEL}>
        <div className="ok-stack gap-3!">
          <section className={SECTION}>
            <h3>İletişim izinleri</h3>
            <div className="ok-switches">
              {CONSENT_CHANNELS.map((channel) => (
                <label key={channel} className="ok-switch">
                  <input type="checkbox" role="switch" checked={granted(channel)} disabled={!canWrite}
                    onChange={(e) => run(updateCustomerConsent, { customerId, consentChannel: channel, granted: e.target.checked },
                      `${CONSENT_LABELS[channel]} izni güncellendi`)}
                    className="peer relative h-5! w-9! shrink-0 cursor-pointer appearance-none rounded-full bg-foreground/20 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform checked:bg-(--odak-vurgu-yesil) checked:after:translate-x-4 disabled:cursor-default disabled:opacity-50" />
                  {CONSENT_LABELS[channel]}
                </label>
              ))}
            </div>
            {notice}
          </section>

          <section className={SECTION}>
            <h3>İzin tarihçesi ({history.length})</h3>
            {history.length ? (
              <ol className="ok-timeline max-h-none! overflow-visible!" aria-label="İzin tarihçesi">
                {history.map((h) => (
                  <li key={h.historyId}>
                    <span>{fmtDateTime(h.changedAt)}</span>
                    <span>{CONSENT_LABELS[h.consentChannel]} · {h.source}</span>
                    <span className={`ok-badge is-${h.granted ? 'good' : 'neutral'}`}>{h.granted ? 'İzin verildi' : 'İzin yok'}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="ok-muted">Henüz izin kaydı yok.</p>}
          </section>

          {can(role, 'deleteRecords') && !anonymized && (confirming ? (
            <div className="ok-actions" role="alert">
              <strong>Kişisel veriler kalıcı olarak maskelenecek. Bu işlem geri alınamaz.</strong>
              <Button size="sm" className={ACCENT} onClick={() => {
                run(anonymizeCustomerAction, { customerId }, 'Müşteri anonimleştirildi');
                setConfirming(false);
              }}>Evet, anonimleştir</Button>
              <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>Vazgeç</Button>
            </div>
          ) : (
            <div><Button variant="outline" size="sm" onClick={() => setConfirming(true)}>KVKK Anonimleştir</Button></div>
          ))}
        </div>
      </TabsContent>
    </Tabs>
  );
}

export default function Customers({ role, readOnly, focus, animate }) {
  const data = useStore();
  const { Customers: customers } = data;
  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState('');
  const [card, setCard] = useState('');
  const [stage, setStage] = useState('');
  const dark = useDark();
  const narrow = useNarrow();
  const [selected, setSelected] = useState(focus?.customerId ?? null);
  const [group, setGroup] = useState(focus?.ids ? { label: focus.label, ids: new Set(focus.ids) } : null);
  const [form, setForm] = useState(null);
  // Kapanış animasyonu boyunca çekmece son müşteriyi göstermeye devam eder.
  const [shownId, setShownId] = useState(selected);
  if (selected && selected !== shownId) setShownId(selected);
  const [message, setMessage] = useState('');
  const canWrite = !readOnly && can(role, 'writeOperations');

  // Ekran açıkken hızlı aramadan gelen yeni hedef.
  useEffect(() => {
    if (!focus?.customerId) return;
    setForm(null);
    setSelected(focus.customerId);
  }, [focus]);

  const busy = useMemo(
    () => new Set([...data.Orders, ...data.Memberships, ...data.Reservations].map((r) => r.customerId)),
    [data],
  );
  const q = lower(query);
  const test = CARDS.find((c) => c.id === card).test;
  const stages = useMemo(() => firstStages(data), [data]);
  const days = useMemo(() => dailyActivity(data), [data]);
  const statusName = FLOW_STATUSES.find((x) => x.id === card)?.name;
  const flow = useMemo(
    () => sankeyOption(customers, stages, [channel, stage, statusName].filter(Boolean), dark, narrow),
    [customers, stages, channel, stage, statusName, dark, narrow],
  );
  const calendar = useMemo(() => calendarOption(days, dark, narrow), [days, dark, narrow]);
  // Aynı düğüme ikinci tıklama filtreyi kaldırır.
  const pickNode = ({ dataType, name }) => {
    if (dataType !== 'node') return;
    const status = FLOW_STATUSES.find((x) => x.name === name);
    if (status) setCard((current) => (current === status.id ? '' : status.id));
    else if (STAGES.includes(name)) setStage((current) => (current === name ? '' : name));
    else setChannel((current) => (current === name ? '' : name));
  };
  const chips = [
    group && { key: 'group', text: `${group.label} · ${group.ids.size} müşteri`, clear: () => setGroup(null) },
    channel && { key: 'channel', text: `Kanal: ${channel}`, clear: () => setChannel('') },
    stage && { key: 'stage', text: `İlk deneyim: ${stage}`, clear: () => setStage('') },
    card && { key: 'card', text: `Durum: ${CARDS.find((c) => c.id === card).label}`, clear: () => setCard('') },
  ].filter(Boolean);
  const filtered = customers.filter((c) => test(c, busy) && (!group || group.ids.has(c.customerId)) && (!channel || c.channel === channel)
    && (!stage || stages.get(c.customerId) === stage)
    && (lower(c.fullName).includes(q) || lower(c.customerId).includes(q)));
  const rows = filtered
    .map((c, i) => [c, i])
    .sort(([a, ia], [b, ib]) => {
      const wa = a.customerId.startsWith('CUS-W') ? 1 : 0;
      const wb = b.customerId.startsWith('CUS-W') ? 1 : 0;
      if (wa !== wb) return wb - wa;
      return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')) || ib - ia;
    })
    .map(([c]) => c)
    .map((c) => maskCustomerForRole(c, role));

  const columns = [
    { key: 'fullName', label: 'Müşteri', sortable: true, sortValue: (r) => r.fullName, render: (r) => (
      <span className="flex items-center gap-2.5 whitespace-nowrap">
        <CustomerAvatar id={r.customerId} name={r.fullName} />
        <button type="button" className="ok-link" onClick={() => setSelected(r.customerId)}>{r.fullName}</button>
        {r.customerId.startsWith('CUS-W') && (
          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Canlı Web</span>
        )}
      </span>
    ) },
    { key: 'customerId', label: 'ID', sortable: true },
    { key: 'phone', label: 'Telefon', render: (r) => r.phone || '—' },
    { key: 'email', label: 'E-posta', render: (r) => r.email || '—' },
    { key: 'channel', label: 'Kanal', sortable: true },
    { key: 'status', label: 'Durum', sortable: true, sortValue: (r) => STATUS_SORT[r.status], render: (r) => <StatusBadge status={r.status} /> },
  ];

  const dirty = Boolean(query || chips.length);
  const resetFilters = () => { setQuery(''); setChannel(''); setStage(''); setCard(''); setGroup(null); };

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([`\uFEFF${buildCustomersCsv(filtered, role)}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'odak-musteriler.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="ok-stack">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Üye ve ziyaretçi listesi, durum filtreleri ve 360° profil.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportCsv}><Download className="size-3.5" aria-hidden="true" /> CSV dışa aktar ({filtered.length})</Button>
          {canWrite && (
            <Button onClick={() => setForm(suggestion(customers))}><Plus className="size-3.5" aria-hidden="true" /> Yeni müşteri</Button>
          )}
        </div>
      </div>
      {readOnly && <p className="ok-note">Salt okunur görünüm: telefon ve e-posta maskelidir.</p>}
      <div role="group" aria-label="Durum süzgeci"
        className="ok-rail-scroll -mx-1 flex gap-0.5 overflow-x-auto rounded-xl border border-border bg-card/70 p-1 sm:mx-0 sm:flex-wrap sm:overflow-visible">
        {CARDS.map((c) => {
          const active = card === c.id;
          return (
            <button key={c.id} type="button" aria-pressed={active} onClick={() => setCard(c.id)}
              className={cn('inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors',
                active ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:bg-foreground/6 hover:text-foreground')}>
              {c.label}
              <span className={cn('min-w-6 rounded-full px-1.5 text-center text-[11.5px] font-bold leading-5 tabular-nums',
                active ? 'bg-turuncu text-white' : 'bg-foreground/8 text-foreground/80')}>
                {customers.filter((x) => c.test(x, busy)).length.toLocaleString('tr-TR')}
              </span>
            </button>
          );
        })}
      </div>
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      {/* Satır hep yer tutar: filtre eklenince grafikler aşağı kaymasın. */}
      <div className="ok-actions min-h-8" role="group" aria-label="Etkin filtreler">
        {chips.map((chip) => (
          <button key={chip.key} type="button" onClick={chip.clear} aria-label={`${chip.text} filtresini kaldır`}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-turuncu/50 bg-turuncu/10 py-1 pl-3 pr-2 text-left text-[12.5px] font-bold hover:bg-turuncu/20">
            {chip.text}<X className="size-3.5 shrink-0" aria-hidden="true" />
          </button>
        ))}
        <span className="text-xs text-muted-foreground" role="status">
          {chips.length ? `${count(filtered.length)} müşteri listeleniyor` : 'Yolculuk grafiğindeki bir düğüme tıklayarak listeyi süzebilirsiniz.'}
        </span>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="ok-card content-start">
          <h2>Müşteri yolculuğu</h2>
          <p className="text-xs leading-5 text-muted-foreground">Edinim kanalı, ilk deneyim ve güncel durum. Anonim kayıtlar dahil değildir.</p>
          <EChart option={flow} height={narrow ? 400 : 420} animate={animate} onChartClick={pickNode}
            label="Edinim kanalından ilk deneyime ve güncel duruma müşteri akışı. Kanal ve ilk deneyim süzgeçleri listede, durum süzgeci üstteki kartlarda da bulunur." />
        </section>
        <section className="ok-card content-start">
          <h2>Günlük aktivite</h2>
          <p className="text-xs leading-5 text-muted-foreground">Her gün için geçerli sipariş ve rezervasyon toplamı, {count(days.length)} gün.</p>
          <EChart option={calendar} height={narrow ? 340 : 396} animate={animate}
            label={`Günlük aktivite takvimi. ${MONTHS.slice(0, Number(DATA_PERIOD.end.slice(5, 7))).map((m, i) => `${m} ${days.filter(([d]) => Number(d.slice(5, 7)) === i + 1).reduce((t, [, n]) => t + n, 0)}`).join(', ')}.`} />
        </section>
      </div>
      <section className="ok-card">
        <SearchFilterBar query={query} onQueryChange={setQuery} placeholder="Ad veya müşteri ID ara"
          count={`${filtered.length.toLocaleString('tr-TR')} müşteri`} onReset={dirty ? resetFilters : undefined}
          filters={[
            { id: 'channel', label: 'Kanal', value: channel, options: CHANNELS, onChange: setChannel },
            { id: 'stage', label: 'İlk deneyim', value: stage, options: STAGES, onChange: setStage },
          ]} />
        <DataTable resetKey={`${query}|${channel}|${card}|${stage}`} caption="Müşteri listesi" columns={columns} rows={rows} rowKey="customerId"
          emptyTitle="Eşleşen müşteri yok" emptyText="Aramayı veya filtreleri değiştirin." />
      </section>

      <Sheet open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent side="right" className="w-full overflow-hidden sm:max-w-[min(42rem,calc(100vw-1.5rem))]">
          {/* Portal body altında açılır; .odak-crm stilleri ve tema için sarmalanır. */}
          {shownId && (
            <div className="odak-crm odak-inline" data-theme={document.documentElement.dataset.odakTheme}>
              <div className="flex min-h-0 flex-1 flex-col">
                <Profile key={shownId} customerId={shownId} role={role} readOnly={readOnly} animate={animate} />
                <SheetClose className="absolute right-4 top-4 cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Kapat">
                  <X className="size-4" aria-hidden="true" />
                </SheetClose>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Modal open={Boolean(form)} title="Yeni müşteri" onClose={() => setForm(null)}>
        {form && canWrite && (
          <CustomerForm initial={form} role={role} onCancel={() => setForm(null)}
            onDone={(id, text) => { setForm(null); setMessage(`${text}: ${id}`); setSelected(id); }} />
        )}
      </Modal>
    </div>
  );
}
