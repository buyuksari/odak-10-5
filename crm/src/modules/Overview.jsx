import { useEffect, useId, useMemo, useState } from 'react';
import { ArrowRight, Printer, SearchX, Sparkles } from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { motion } from 'motion/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { Delta, InfoTip, KpiCard } from '../components/KpiCard.jsx';
import BuildingDigitalTwin from '../components/BuildingDigitalTwin.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { useStore } from '../services/useStore.js';
import { store } from '../services/store.js';
import { AREA_LABELS, transitionWebReservation, useWebSync } from '../services/webSync.js';
import { fmtDateTime } from '../components/format.js';
import { can } from '../domain/roles.js';
import { formatTL } from '../domain/rules.js';
import { CHANNELS, LOCKER_IDS, floorLabel } from '../domain/constants.js';
import { CATEGORIES } from '../domain/catalog.js';
import { appNow } from '../services/clock.js';
import { buildOverviewInsight } from '../services/odakAssistant.js';
import {
  computeDashboard, computeHourlyDensity, DATA_FIRST_DAY, DATA_LAST_DAY, NIGHT_SHARE_TARGET, PRESETS,
} from '../domain/kpis.js';

const DEFAULT_FILTER = { preset: PRESETS[0].id, from: PRESETS[0].from, to: PRESETS[0].to, channel: 'all' };

const shortFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('tr-TR', { month: 'short', timeZone: 'UTC' });
const oneDecimal = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });

const day = (iso) => dateFormat.format(new Date(`${iso}T00:00:00Z`));
const shortDay = (iso) => shortFormat.format(new Date(`${iso}T00:00:00Z`));
const monthName = (month) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));
const count = (n) => (n === null || n === undefined ? '—' : n.toLocaleString('tr-TR'));
const percent = (v) => (v === null || v === undefined ? '—' : `%${oneDecimal.format(v * 100)}`);
const hours = (v) => (v === null || v === undefined ? '—' : `${oneDecimal.format(v)} sa`);
const compactTL = (kurus) => (kurus === null || kurus === undefined ? '—' : `₺${compact.format(kurus / 100)}`);
const width = (value, max) => ({ width: `${max ? Math.min(100, Math.max(0, (value / max) * 100)) : 0}%` });

/**
 * finance: yalnızca finans yetkisi olan role gösterilir.
 * ratio: değer { numerator, denominator, value } biçimindedir.
 */
const CORE_KPIS = [
  { key: 'netSalesKurus', tone: 'finance', label: 'Net satış geliri', finance: true, format: formatTL, goodWhen: 'up',
    info: 'Geçerli siparişlerin satır toplamı − iade. İptal ve depozito hariç. Kaynak: Orders, OrderItems.' },
  { key: 'validOrderCount', tone: 'ops', label: 'Geçerli sipariş sayısı', format: count, goodWhen: 'up',
    info: 'Durumu completed veya partial_refund olan siparişler. Kaynak: Orders.' },
  { key: 'activeCustomers', tone: 'customer', label: 'Aktif müşteri', format: count, goodWhen: 'up',
    info: 'Dönemde ≥1 geçerli siparişi olan benzersiz customerId. Anonim kafe satışları sayılmaz.' },
  { key: 'newCustomers', tone: 'customer', label: 'Yeni müşteri', format: count, goodWhen: 'up',
    info: 'Tüm geçmişteki ilk geçerli siparişi seçili döneme düşen aktif müşteri.' },
  { key: 'aovKurus', tone: 'finance', label: 'Ortalama sipariş tutarı', finance: true, format: formatTL, goodWhen: 'up',
    info: 'Ortalama sipariş = Net satış ÷ Geçerli sipariş sayısı.' },
  { key: 'repeatRate', tone: 'customer', label: 'Tekrar satın alma oranı', ratio: true, format: percent, goodWhen: 'up',
    hint: (k) => `${count(k.repeatRate.numerator)} / ${count(k.repeatRate.denominator)} müşteri`,
    info: 'Dönemde ≥2 geçerli siparişi olan müşteri ÷ aktif müşteri.' },
  { key: 'openTickets', tone: 'ops', label: 'Açık destek talebi', format: count, goodWhen: 'down',
    hint: () => 'Dönem sonu kesiti · kanaldan bağımsız',
    info: 'Dönem bitişine kadar açılmış ve o an çözülmemiş (open / in_progress) kayıt. Kaynak: Tickets.' },
  { key: 'avgResolutionHours', tone: 'ops', label: 'Ortalama çözüm süresi', format: hours, goodWhen: 'down',
    hint: (k) => `${count(k.resolvedCount)} çözülen kayıt · kanaldan bağımsız`,
    info: 'Dönemde çözülen (resolvedAt dolu) kayıtlarda ortalama resolvedAt − openedAt. Kaynak: Tickets.' },
];

/** Vitrin kartlarında aylık eğilim çizgisi olan göstergeler (monthly alan adları). */
const TREND_FIELDS = { netSalesKurus: 'netSalesKurus', validOrderCount: 'validOrderCount', activeCustomers: 'activeCustomers' };

const FOCUS_KPIS = {
  mrrKurus: { label: 'Aylık Düzenli Gelir', finance: true, format: formatTL, goodWhen: 'up',
    hint: () => 'Dönem sonu · aylık üyelik + aylık dolap',
    info: 'Dönem sonunda aktif yinelenen üyeliklerin aylık net bedeli. Haftalık/15 günlük paketler ve depozito hariç.' },
  cafeAttachRate: { label: 'Kafe ek satış oranı', ratio: true, format: percent, goodWhen: 'up',
    hint: (k) => `${count(k.cafeAttachRate.numerator)} / ${count(k.cafeAttachRate.denominator)} müşteri-günü`,
    info: 'Kafe ürünü de alınan giriş/oda/üyelik müşteri-günü ÷ tüm giriş/oda/üyelik müşteri-günü.' },
  subscriptionChurnRate: { label: 'Abonelik Kayıp Oranı', ratio: true, format: percent, goodWhen: 'down',
    hint: (k) => `${count(k.subscriptionChurnRate.numerator)} / ${count(k.subscriptionChurnRate.denominator)} abonelik`,
    info: 'Dönem başında aktif aboneliklerden, dönem içinde bitip/iptal edilip 7 günde yenilenmeyenlerin payı.' },
  passiveRiskRate: { label: 'Pasifleşme riski', ratio: true, format: percent, goodWhen: 'down',
    hint: (k) => `${count(k.passiveRiskRate.numerator)} / ${count(k.passiveRiskRate.denominator)} sözleşmesiz · kanaldan bağımsız`,
    info: 'Hiç aboneliği olmayan ve son işlemi 30 günden eski müşteri ÷ aboneliksiz müşteri. Abonelik kayıp oranına eklenmez.' },
  nightShare: { label: 'Gece 23.00–07.00 payı', ratio: true, format: percent, goodWhen: 'up', target: NIGHT_SHARE_TARGET,
    hint: (k, finance) => `${count(k.nightShare.numerator)} / ${count(k.nightShare.denominator)} giriş${finance ? ` · Gece Geçişi neti ${formatTL(k.nightPassKurus)}` : ''}`,
    info: 'Yerel saati 23.00–07.00 olan giriş rezervasyonu ve günlük/gece geçişi satışı ÷ tümü. İptal ve gelmedi hariç.' },
  groupRoomUtilization: { label: `${floorLabel(2)} grup odası doluluğu`, ratio: true, format: percent, goodWhen: 'up',
    hint: (k) => `${count(Math.round(k.groupRoomUtilization.numerator))} / ${count(k.groupRoomUtilization.denominator)} oda-saat`,
    info: 'Dolu oda-saat (confirmed + completed) ÷ (oda sayısı × 14 × gün). İşletme penceresi 09.00–23.00, günde 14 saat. Kaynak: Reservations.' },
  lockerUtilization: { label: `${floorLabel(3)} dolap doluluğu`, ratio: true, format: percent, goodWhen: 'up',
    hint: (k) => `${count(Math.round(k.lockerUtilization.numerator))} / ${count(k.lockerUtilization.denominator)} dolap-gün`,
    info: 'Aktif atama dolap-gün ÷ (toplam dolap × gün). Kaynak: LockerAssignments.' },
};

/** Temel 8 gösterge vitrin + detay kartına bölünür; hiçbiri eksilmez. */
const SHOWCASE = {
  finance: ['netSalesKurus', 'validOrderCount', 'activeCustomers', 'mrrKurus'],
  ops: ['validOrderCount', 'activeCustomers', 'newCustomers', 'openTickets'],
};
const DETAIL = {
  finance: ['newCustomers', 'aovKurus', 'repeatRate', 'openTickets', 'avgResolutionHours'],
  ops: ['repeatRate', 'avgResolutionHours'],
};
const CAPACITY_KEYS = ['lockerUtilization', 'groupRoomUtilization'];
const HEALTH_KEYS = ['subscriptionChurnRate', 'passiveRiskRate', 'cafeAttachRate'];
const ITEMS = { ...Object.fromEntries(CORE_KPIS.map((i) => [i.key, i])), ...FOCUS_KPIS };

/** Renk sıraya değil varlığa bağlıdır. */
const CATEGORY_COLORS = {
  [CATEGORIES.ENTRY]: 'var(--grafik-1)', [CATEGORIES.SPACE]: 'var(--grafik-3)', [CATEGORIES.CAFE]: 'var(--grafik-2)',
};
const FLOOR_COLORS = { 3: 'var(--kat-3)', 2: 'var(--kat-2)', 1: 'var(--kat-1)' };
const NIGHT_COLOR = '#ee5406';

function kpiProps(item, key, { current, previous, deltas }, finance) {
  const value = item.ratio ? current[key].value : current[key];
  const delta = deltas[key];
  return {
    label: item.label,
    value: value === null ? null : item.format(value),
    hint: item.hint?.(current, finance),
    info: item.info,
    delta,
    previousLabel: previous ? (item.format === formatTL ? compactTL : item.format)(delta.previous) : 'veri dışı',
    goodWhen: item.goodWhen,
  };
}

/** Akan sayı için sayısal değer ve Intl biçimi; metin karşılığıyla aynı görünür. */
function flowOf(item, value) {
  if (value === null || value === undefined) return undefined;
  if (item.format === formatTL) return { value: value / 100, format: { style: 'currency', currency: 'TRY' } };
  if (item.format === percent) return { value, format: { style: 'percent', maximumFractionDigits: 1 } };
  return { value };
}

function ShowcaseKpis({ dashboard, finance }) {
  return (
    <div className="grid grid-cols-1 gap-3 @min-[440px]:grid-cols-2 @min-[720px]:grid-cols-4 print:grid-cols-4">
      {SHOWCASE[finance ? 'finance' : 'ops'].map((key, index) => (
        <motion.div key={key} className="grid min-w-0" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: index * 0.035, ease: [0.22, 1, 0.36, 1] }}>
          <KpiCard {...kpiProps(ITEMS[key], key, dashboard, finance)} className="rounded-2xl"
            flow={flowOf(ITEMS[key], ITEMS[key].ratio ? dashboard.current[key].value : dashboard.current[key])}
            trend={TREND_FIELDS[key] && dashboard.monthly.map((m) => m[TREND_FIELDS[key]])} />
        </motion.div>
      ))}
    </div>
  );
}

/** İnce doluluk çubuğu; target verilirse hedef çizgisi çizilir. Değer metni kartta ayrıca yazar. */
function Meter({ value, target }) {
  return (
    <span className="relative my-0.5 block h-2 rounded-full bg-muted" aria-hidden="true">
      <span className="block h-full rounded-full bg-primary" style={width(value ?? 0, 1)} />
      {target !== undefined && <span className="absolute -top-[3px] h-3.5 w-0.5 rounded-full bg-foreground" style={{ left: `${target * 100}%` }} />}
    </span>
  );
}

function TargetBadge({ value, target }) {
  const met = value !== null && value >= target;
  const state = value === null ? '' : met ? ' ✓' : ' · altında';
  return (
    <Badge variant="outline" className={cn('text-[11px]', met && 'border-yesil/40 bg-yesil/10 text-yesil')}>
      Gece Payı {percent(value)} · Hedef ≥{percent(target)}{state}
    </Badge>
  );
}

/** Vitrinde olmayan temel göstergeler + kapasite ve abonelik sağlığı. */
function MetricsCard({ dashboard, finance, lockersFull, onNavigate }) {
  const { current, focus } = dashboard;
  const badges = {
    lockerUtilization: <span className="text-xs text-muted-foreground">Anlık {count(lockersFull)}/{count(LOCKER_IDS.length)}</span>,
  };
  return (
    <Section title="Diğer temel göstergeler & kapasite sağlığı" link={['support', 'Destek']} onNavigate={onNavigate} flush
      note={focus.floorName && `En yoğun: ${focus.floorName} (${percent(focus.floorShare)}) · zirve ${String(focus.peakHour).padStart(2, '0')}.00`}>
      <div className="@container flex flex-1 flex-col gap-px border-t border-border bg-border">
        <div className="flex flex-wrap gap-px">
          {DETAIL[finance ? 'finance' : 'ops'].map((key) => (
            <KpiCard key={key} flat className="flex-[1_1_7.5rem] bg-card"
              {...kpiProps(ITEMS[key], key, dashboard, finance)} />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-px @min-[380px]:grid-cols-2">
          {CAPACITY_KEYS.map((key) => (
            <KpiCard key={key} flat className="bg-card px-5" {...kpiProps(ITEMS[key], key, dashboard, finance)} badge={badges[key]}>
              <Meter value={current[key].value} target={ITEMS[key].target} />
            </KpiCard>
          ))}
        </div>
        <div className="grid flex-1 grid-cols-1 gap-px @min-[380px]:grid-cols-3">
          {HEALTH_KEYS.map((key) => (
            <KpiCard key={key} flat className="bg-card" {...kpiProps(ITEMS[key], key, dashboard, finance)} />
          ))}
        </div>
      </div>
    </Section>
  );
}

const CHIP = 'h-7 gap-1 rounded-full bg-card/60 px-2.5 text-xs font-semibold';

/** AI-Native brifing yüzeyi: sıcak/lacivert cam zemin, vurgu kenarı, canlı nabız, kompakt aksiyon hapları. */
function AmbientStrip({ insight, onNavigate, onOpenAssistant }) {
  return (
    <aside aria-label="Canlı özet"
      className="ok-brief relative flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 overflow-hidden rounded-2xl border border-border py-2 pl-4 pr-2 shadow-xs print:hidden">
      <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-gradient-to-b from-turuncu to-primary/70" />
      <div className="flex min-w-0 flex-[1_1_24rem] items-center gap-3">
        <span className="relative flex size-2 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex size-full rounded-full bg-turuncu/60 motion-safe:animate-pulse" />
          <span className="relative inline-flex size-2 rounded-full bg-turuncu" />
        </span>
        <p role="status" className="min-w-0 text-[13px] font-semibold leading-5 text-foreground">
          <motion.span key={insight.text} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
            {insight.text}
          </motion.span>
        </p>
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
        {onNavigate && insight.actions.map((action) => (
          <Button key={action.screenId} variant="outline" size="sm" className={CHIP} onClick={() => onNavigate(action.screenId, action.focus)}>
            {action.label} <ArrowRight className="size-3" aria-hidden="true" />
          </Button>
        ))}
        {onOpenAssistant && (
          <Button variant="ghost" size="sm" className="h-7 gap-1 rounded-full px-2.5 text-xs font-bold text-(--odak-vurgu-turuncu) hover:bg-turuncu/10" onClick={onOpenAssistant}>
            <Sparkles className="size-3" aria-hidden="true" /> Asistan’a sor
          </Button>
        )}
      </div>
    </aside>
  );
}

/** Onay bekleyen web talepleri: en çok 3 satır, 1 tıkla Onayla / Reddet. 0 bekleyende hiç çizilmez. */
function WebApprovalCard({ web, onNavigate, onOpenApprovals }) {
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState('');
  const items = web.pendingItems;
  if (items.length === 0) return null;
  const decide = async (reference, action) => {
    setBusy(reference);
    setMessage('');
    const res = await transitionWebReservation(reference, action);
    setMessage(res.ok ? (action === 'confirm' ? 'Rezervasyon onaylandı.' : 'Rezervasyon reddedildi.') : 'Web sunucusuna ulaşılamadı; işlem iletilemedi.');
    await web.refresh();
    setBusy(null);
  };
  return (
    <section aria-label="Onay Bekleyen Web Rezervasyonları"
      className="grid gap-2 rounded-2xl border border-turuncu/45 bg-turuncu/6 p-3 print:hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="relative flex size-2 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex size-full rounded-full bg-turuncu/60 motion-safe:animate-ping" />
          <span className="relative inline-flex size-2 rounded-full bg-turuncu" />
        </span>
        <h2 className="mr-auto text-sm! text-foreground">Onay Bekleyen Web Rezervasyonları <span className="font-medium text-muted-foreground">· {items.length}</span></h2>
        {message && <span className="text-xs font-semibold text-muted-foreground" role="status">{message}</span>}
        {items.length > 3 && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => (onOpenApprovals ? onOpenApprovals() : onNavigate?.('floors'))}>
            Tümünü gör ({items.length}) <ArrowRight className="size-3" aria-hidden="true" />
          </Button>
        )}
      </div>
      <ul className="grid gap-1.5">
        {items.slice(0, 3).map((item) => {
          const disabled = busy === item.reference;
          return (
            <li key={item.reference} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-border bg-card px-3 py-2">
              <span className="min-w-0 flex-[1_1_14rem]">
                <strong className="block truncate text-[13px]">{item.fullName}</strong>
                <span className="block truncate text-xs text-muted-foreground tabular-nums">
                  {AREA_LABELS[item.area] ?? item.area}{item.place && ` · ${item.place}`} · {item.partySize} kişi · {fmtDateTime(item.startsAt)}–{item.endsAt?.slice(11, 16)}
                </span>
              </span>
              <span className="ml-auto flex gap-1.5">
                <Button size="sm" className="h-7 px-3 text-xs" disabled={disabled} onClick={() => decide(item.reference, 'confirm')}>Onayla</Button>
                <Button size="sm" variant="outline" className="h-7 px-3 text-xs" disabled={disabled} onClick={() => decide(item.reference, 'cancel')}>Reddet</Button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function HourTip({ active, payload }) {
  const row = active && payload?.[0]?.payload;
  if (!row) return null;
  return (
    <div className="grid gap-0.5 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <span className="font-semibold text-muted-foreground">{row.label} · {row.isNight ? 'Gece' : 'Gündüz'}</span>
      <strong className="text-base font-bold tabular-nums">{count(row.count)} başlangıç</strong>
    </div>
  );
}

/** 24 saatlik rezervasyon ve giriş satışı yoğunluğu; gece saatleri turuncu. */
function HourlyCard({ rows, dashboard, finance, animate, className }) {
  const item = ITEMS.nightShare;
  const props = kpiProps(item, 'nightShare', dashboard, finance);
  const hasData = rows.some((r) => r.count);
  return (
    <Card className={cn('min-w-0 break-inside-avoid gap-2', className)}>
      <CardHeader className="gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm! text-foreground">7/24 saatlik yoğunluk</h2>
          <InfoTip label={item.label} info={item.info} hint={props.hint} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <TargetBadge value={dashboard.current.nightShare.value} target={item.target} />
          <Delta delta={props.delta} previousLabel={props.previousLabel} goodWhen={props.goodWhen} />
        </div>
        <p className="hidden text-[11px] text-muted-foreground print:block">{props.hint}</p>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-2">
        {hasData ? (
          <>
            <div className="relative min-h-40 flex-1">
              <div className="absolute inset-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} title="Saatlik yoğunluk, 00.00–23.00" barCategoryGap={1.5}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="hour" tickFormatter={(h) => String(h).padStart(2, '0')} interval={2} {...AXIS} />
                    <YAxis width={28} allowDecimals={false} domain={[0, 'auto']} {...AXIS} />
                    <Tooltip content={<HourTip />} cursor={{ fill: 'var(--muted)', opacity: 0.5 }} />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]} isAnimationActive={animate} animationDuration={450} animationEasing="ease-out">
                      {rows.map((r) => <Cell key={r.hour} fill={r.isNight ? NIGHT_COLOR : 'var(--grafik-1)'} fillOpacity={r.isNight ? 1 : 0.75} />)}
                    </Bar>
                    <Line type="linear" dataKey="count" stroke="var(--foreground)" strokeOpacity={0.55} strokeWidth={1.5}
                      dot={false} activeDot={false} isAnimationActive={animate} animationDuration={450} animationEasing="ease-out" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
            <ul className="ok-legend text-muted-foreground">
              <li><i style={{ background: NIGHT_COLOR }} aria-hidden="true" />Gece 23.00–07.00</li>
              <li><i style={{ background: 'var(--grafik-1)' }} aria-hidden="true" />Gündüz</li>
            </ul>
            <table className="ok-sr-only">
              <caption>Saatlik yoğunluk</caption>
              <thead><tr><th scope="col">Saat</th><th scope="col">Başlangıç sayısı</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.hour}><th scope="row">{r.label}</th><td>{r.count}</td></tr>)}</tbody>
            </table>
          </>
        ) : (
          <EmptyState icon={SearchX} title="Yoğunluk verisi yok" description="Seçili filtrede giriş veya rezervasyon bulunmuyor." />
        )}
      </CardContent>
    </Card>
  );
}

function SectionHead({ title, link, onNavigate, actions }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 className="mr-auto text-sm! text-foreground">{title}</h2>
      {actions}
      {link && onNavigate && (
        <Button variant="ghost" size="sm" className="-my-1 ml-auto h-7 px-2 text-xs text-muted-foreground print:hidden" onClick={() => onNavigate(link[0])}>
          {link[1]} <ArrowRight className="size-3.5" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

/** flush: içerik kartın kenarlarına kadar uzanır. */
function Section({ title, note, link, onNavigate, actions, flush, className, children }) {
  return (
    <Card className={cn('min-w-0 gap-4 break-inside-avoid overflow-visible', flush && 'overflow-hidden pb-0', className)}>
      <CardHeader className="gap-1">
        <SectionHead title={title} link={link} onNavigate={onNavigate} actions={actions} />
        {note && <p className="text-xs text-muted-foreground print:hidden">{note}</p>}
      </CardHeader>
      {flush ? children : <CardContent className="flex flex-1 flex-col gap-4">{children}</CardContent>}
    </Card>
  );
}

/** Ayın ilk ve son günü (YYYY-MM-DD). */
function monthBounds(month) {
  const [year, number] = month.split('-').map(Number);
  return { from: `${month}-01`, to: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10) };
}

const isOnlyMonth = (filter, { from, to }) => filter.from === from && filter.to === to;

/** Önceki aya göre yüzde değişim; ilk ayda veya önceki ay sıfırsa "—". */
function monthChange(value, previous) {
  if (!previous) return '—';
  const change = Math.round(((value - previous) / previous) * 1000) / 10;
  const arrow = change > 0 ? '▲' : change < 0 ? '▼' : '•';
  return `${arrow} %${oneDecimal.format(Math.abs(change))}`;
}

const AXIS = { tick: { fill: 'var(--muted-foreground)', fontSize: 11 }, tickLine: false, axisLine: false };
const CHART_MARGIN = { top: 8, right: 8, bottom: 0, left: 0 };

/** Ay, tam değer, önceki aya göre değişim ve tıklama ipucu. */
function ChartTip({ active, label, rows, field, format, filter }) {
  const index = rows.findIndex((r) => r.month === label);
  if (!active || index < 0) return null;
  return (
    <div className="grid gap-0.5 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <span className="font-semibold text-muted-foreground">{monthName(label)} 2026</span>
      <strong className="text-base font-bold tabular-nums">{format(rows[index][field])}</strong>
      <span>Önceki aya göre: {monthChange(rows[index][field], rows[index - 1]?.[field])}</span>
      <span className="mt-1 text-[11px] text-muted-foreground">
        {isOnlyMonth(filter, monthBounds(label)) ? 'Tıklayıp filtreyi sıfırla' : 'Tıklayıp filtrele'}
      </span>
    </div>
  );
}

const METRICS = {
  sales: {
    tab: 'Net Satış', type: 'area', title: 'Aylık net satış geliri', field: 'netSalesKurus',
    columnLabel: 'Net satış', format: formatTL, axisFormat: compactTL,
  },
  orders: {
    tab: 'Sipariş', type: 'bar', title: 'Aylık geçerli sipariş', field: 'validOrderCount',
    columnLabel: 'Sipariş', format: count, axisFormat: count,
  },
};

/** Grafikte bir aya tıklamak paneli o takvim ayına filtreler. Net satış sekmesi yalnız finans rolünde. */
function TrendCard({ finance, rows, onNavigate, filter, onPickMonth, animate }) {
  const [tab, setTab] = useState('sales');
  const [showTable, setShowTable] = useState(false);
  const gradientId = useId();
  const active = finance ? tab : 'orders';
  const { type, title, field, format, axisFormat, columnLabel } = METRICS[active];
  const hasData = rows.some((r) => r[field]);
  const Chart = type === 'area' ? AreaChart : BarChart;
  // Ay, tıklamanın yatay konumundan bulunur: Recharts'ın "aktif nokta" durumu tıklama anında
  // henüz güncellenmemiş olabilir (dokunmatik ekran, odak alma).
  const pick = (e) => {
    const plot = e.currentTarget.querySelector('.recharts-cartesian-grid')?.getBoundingClientRect();
    if (!plot?.width) return;
    const ratio = (e.clientX - plot.left) / plot.width;
    if (ratio < -0.03 || ratio > 1.03) return;
    const index = type === 'area' ? Math.round(ratio * (rows.length - 1)) : Math.floor(ratio * rows.length);
    onPickMonth(rows[Math.min(rows.length - 1, Math.max(0, index))].month);
  };
  // Seçili aylar grafikte dolu nokta ile işaretlenir.
  const dot = ({ cx, cy, payload }) => (
    <circle key={payload.month} cx={cx} cy={cy} r={payload.selected ? 4 : 2.5} strokeWidth={2}
      stroke="var(--primary)" fill={payload.selected ? 'var(--primary)' : 'var(--card)'} />
  );
  const toggle = finance && (
    <div className="flex gap-0.5 rounded-lg bg-muted p-0.5 print:hidden" role="group" aria-label="Trend göstergesi">
      {Object.entries(METRICS).map(([id, metric]) => (
        <button key={id} type="button" aria-pressed={id === active} onClick={() => setTab(id)}
          className="relative h-6 cursor-pointer rounded-md px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground aria-pressed:text-foreground">
          {id === active && (
            <motion.span layoutId="trend-mode" transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }} aria-hidden="true"
              className="absolute inset-0 rounded-md bg-card shadow-sm" />
          )}
          <span className="relative">{metric.tab}</span>
        </button>
      ))}
    </div>
  );
  return (
    <Section title={title} note="Bir aya tıklayıp paneli o aya filtreleyin." actions={toggle}
      link={['sales', 'Satış']} onNavigate={onNavigate}>
      {hasData ? (
        <div className="ok-trend-plot relative min-h-56 flex-1 cursor-pointer print:h-[22rem] print:flex-none" onClick={pick}>
          <div className="absolute inset-0">
          <ResponsiveContainer width="100%" height="100%">
            <Chart key={active} data={rows} margin={CHART_MARGIN} title={title}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="month" tickFormatter={monthName} interval="preserveStartEnd" {...AXIS} />
              <YAxis width={52} tickFormatter={axisFormat} allowDecimals={false} {...AXIS} />
              <Tooltip cursor={type === 'area' ? { stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' } : { fill: 'var(--muted)', opacity: 0.5 }}
                content={<ChartTip rows={rows} field={field} format={format} filter={filter} />} />
              {type === 'area' ? (
                <>
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <Area type="monotone" dataKey={field} stroke="var(--primary)" strokeWidth={2} fill={`url(#${gradientId})`}
                    dot={dot} activeDot={{ r: 5 }} isAnimationActive={animate} animationDuration={450} animationEasing="ease-out" />
                </>
              ) : (
                <Bar dataKey={field} radius={[4, 4, 0, 0]} maxBarSize={34} isAnimationActive={animate} animationDuration={450} animationEasing="ease-out">
                  {rows.map((r) => <Cell key={r.month} fill="var(--primary)" fillOpacity={r.selected ? 1 : 0.3} />)}
                </Bar>
              )}
            </Chart>
          </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <EmptyState icon={SearchX} title="Grafik için veri yok" description="Bu kanalda geçerli sipariş bulunmuyor." />
      )}
      <Button variant="link" size="sm" className="h-auto self-start px-0 print:hidden" aria-expanded={showTable} onClick={() => setShowTable((v) => !v)}>
        {showTable ? 'Tabloyu gizle' : 'Tablo olarak göster'}
      </Button>
      {showTable && (
        <DataTable
          caption={title}
          rowKey="month"
          rows={rows}
          columns={[
            // Ay düğmesi: grafikteki tıklamanın klavyeyle karşılığı.
            { key: 'month', label: 'Ay', render: (r) => (
              <button type="button" className="ok-link" aria-pressed={isOnlyMonth(filter, monthBounds(r.month))}
                aria-label={`${monthName(r.month)} 2026 ayına filtrele`} onClick={() => onPickMonth(r.month)}>
                {monthName(r.month)} 2026
              </button>
            ) },
            { key: field, label: columnLabel, align: 'right', render: (r) => format(r[field]) },
            { key: 'selected', label: 'Seçili dönem', render: (r) => (r.selected ? 'Evet' : '—') },
          ]}
        />
      )}
    </Section>
  );
}

function DonutTip({ active, payload }) {
  const row = active && payload?.[0]?.payload;
  if (!row) return null;
  return (
    <div className="grid gap-0.5 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <span className="font-semibold text-muted-foreground">{row.label}</span>
      <strong className="text-base font-bold tabular-nums">{row.text}</strong>
      <span>{percent(row.share)} pay</span>
    </div>
  );
}

/** rows: [{ label, value, share, text, color }]. Açıklama listesi grafiğin tablo karşılığıdır. */
function Donut({ rows, total, totalLabel, label, animate }) {
  const slices = rows.filter((r) => r.value > 0);
  return (
    <>
      <div className="relative">
        <ResponsiveContainer width="100%" height={176}>
          <PieChart title={label}>
            <Pie data={slices} dataKey="value" nameKey="label" innerRadius={58} outerRadius={84}
              startAngle={90} endAngle={-270} stroke="var(--card)" strokeWidth={2} isAnimationActive={animate} animationDuration={450} animationEasing="ease-out">
              {slices.map((r) => <Cell key={r.label} fill={r.color} />)}
            </Pie>
            <Tooltip content={<DonutTip />} wrapperStyle={{ zIndex: 10 }} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <strong className="text-lg font-bold leading-6 tracking-tight tabular-nums">{total}</strong>
          <span className="text-[11px] text-muted-foreground">{totalLabel}</span>
        </div>
      </div>
      <ul className="grid gap-1.5 text-xs">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: r.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-semibold" title={r.label}>{r.label}</span>
            <span className="whitespace-nowrap text-muted-foreground tabular-nums">{r.text}</span>
            <strong className="w-12 text-right tabular-nums">{percent(r.share)}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}

function CategoryCard({ categories, netSalesKurus, onNavigate, animate }) {
  const total = categories.reduce((s, c) => s + c.netKurus, 0);
  return (
    <Section title="Kategori gelir dağılımı" link={['sales', 'Satış']} onNavigate={onNavigate}>
      {total > 0 ? (
        <>
          <Donut animate={animate} label="Ürün kategorilerine göre net gelir" total={compactTL(total)} totalLabel="net gelir"
            rows={categories.map((c) => ({
              label: c.label, value: c.netKurus, share: c.share, text: compactTL(c.netKurus), color: CATEGORY_COLORS[c.label],
            }))} />
          <p className="text-[11.5px] text-muted-foreground">
            {total === netSalesKurus ? 'Toplam = Net satış ✓' : `Toplam ${formatTL(total)} ≠ Net satış ${formatTL(netSalesKurus)}`}
          </p>
        </>
      ) : (
        <EmptyState icon={SearchX} title="Gelir yok" description="Seçili filtrede geçerli sipariş bulunmuyor." />
      )}
    </Section>
  );
}

function FloorCard({ focus, onNavigate, animate }) {
  return (
    <Section title="3 kat rezervasyon dağılımı" note="Paylar rezerve edilen saate göredir." link={['floors', 'Katlar']} onNavigate={onNavigate}>
      {focus.reservationCount > 0 ? (
        <Donut animate={animate} label="Katlara göre rezerve saat dağılımı" total={count(focus.reservationCount)} totalLabel="rezervasyon"
          rows={focus.floorDistribution.map((f) => ({
            label: f.name, value: f.hours, share: f.share, text: `${count(Math.round(f.hours))} sa`, color: FLOOR_COLORS[f.floor],
          }))} />
      ) : (
        <EmptyState icon={SearchX} title="Rezervasyon yok" description="Seçili filtrede rezervasyon bulunmuyor." />
      )}
    </Section>
  );
}

const CONTROL = 'h-9 rounded-lg border border-transparent bg-card px-2.5 py-0 text-[13px] font-semibold text-foreground transition-colors hover:border-input';
const ACTIVE_CONTROL = 'border-turuncu/45 bg-turuncu/6 hover:border-turuncu/60';

/** Yazım sırasında yarım kalan tarihler taslakta tutulur; yalnızca veri aralığındaki değer uygulanır. */
function DateInput({ label, value, onCommit, active }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
      <input
        type="date"
        aria-label={label}
        title={label}
        className={cn(CONTROL, 'w-[8.25rem]', active && ACTIVE_CONTROL)}
        value={draft}
        min={DATA_FIRST_DAY}
        max={DATA_LAST_DAY}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next >= DATA_FIRST_DAY && next <= DATA_LAST_DAY) onCommit(next);
        }}
        onBlur={() => setDraft(value)}
      />
  );
}

function FilterBar({ filter, onChange, previous, summary }) {
  const customDates = filter.from !== DEFAULT_FILTER.from || filter.to !== DEFAULT_FILTER.to;
  const customPeriod = filter.preset !== DEFAULT_FILTER.preset || customDates;
  const setDate = (field, value) => {
    const next = { ...filter, preset: 'custom', [field]: value };
    if (next.from > next.to) next[field === 'from' ? 'to' : 'from'] = value;
    onChange(next);
  };

  return (
    <div role="toolbar" aria-label="Dönem ve kanal filtresi" className="flex min-h-11 min-w-0 max-w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-card/60 p-1 print:hidden">
      <select
        aria-label="Dönem"
        className={cn(CONTROL, 'w-36 max-w-full', customPeriod && ACTIVE_CONTROL)}
        value={filter.preset}
        onChange={(e) => {
          const chosen = PRESETS.find((p) => p.id === e.target.value);
          onChange({ ...filter, preset: e.target.value, ...(chosen && { from: chosen.from, to: chosen.to }) });
        }}
      >
        {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        <option value="custom">Özel</option>
      </select>
      <span className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
        <DateInput label="Başlangıç" active={customDates} value={filter.from} onCommit={(v) => setDate('from', v)} />
        <span className="text-muted-foreground" aria-hidden="true">–</span>
        <DateInput label="Bitiş" active={customDates} value={filter.to} onCommit={(v) => setDate('to', v)} />
      </span>
      <select aria-label="Satış kanalı" className={cn(CONTROL, filter.channel !== 'all' && ACTIVE_CONTROL)} value={filter.channel} onChange={(e) => onChange({ ...filter, channel: e.target.value })}>
        <option value="all">Bütün kanallar</option>
        {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <Button variant="ghost" size="sm" className="h-9 rounded-lg" onClick={() => onChange(DEFAULT_FILTER)}>Sıfırla</Button>
      <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-2 pr-1">
        <p className="text-xs text-muted-foreground" role="status" title={summary}>
          {previous.covered ? `Kıyas: ${shortDay(previous.from)} – ${shortDay(previous.to)}` : 'Kıyas yok (veri aralığı dışı)'}
        </p>
        <Button variant="outline" size="sm" className="h-9 rounded-lg" onClick={() => window.print()}>
          <Printer className="size-3.5" aria-hidden="true" /> PDF / Yazdır
        </Button>
      </div>
    </div>
  );
}

const periodFormat = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Tam bir takvim ayıysa "Aralık 2026", değilse tarih aralığı. */
function periodName({ from, to }) {
  const end = new Date(`${to}T00:00:00Z`);
  const wholeMonth = from === `${to.slice(0, 7)}-01` && new Date(end.getTime() + 86_400_000).getUTCDate() === 1;
  return wholeMonth ? periodFormat.format(end) : `${day(from)} – ${day(to)}`;
}

export default function Overview({ role, onNavigate, animate, onPeriodChange, onOpenAssistant, onOpenApprovals }) {
  const data = useStore();
  const web = useWebSync(store);
  const canApprove = can(role, 'writeOperations');
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const dashboard = useMemo(() => computeDashboard(data, filter), [data, filter]);
  const finance = can(role, 'viewFinance');
  const now = Date.parse(appNow());
  const lockersFull = new Set(data.LockerAssignments
    .filter((a) => a.status === 'active' && Date.parse(a.endsAt) > now).map((a) => a.lockerNo)).size;
  const hourly = useMemo(() => computeHourlyDensity(data, filter), [data, filter]);
  const name = periodName(filter);
  const insight = buildOverviewInsight({ dashboard, data, role, now: appNow() });

  // Sol paneldeki bina nabzı seçili dönemi izler; panelden çıkınca varsayılana döner.
  useEffect(() => {
    onPeriodChange?.({ from: filter.from, to: filter.to, channel: filter.channel, label: name });
    return () => onPeriodChange?.(null);
  }, [filter.from, filter.to, filter.channel, name, onPeriodChange]);

  const { current, periods, categories, monthly, focus } = dashboard;
  const { current: range, previous } = periods;
  const pickMonth = (month) => {
    const bounds = monthBounds(month);
    setFilter((f) => {
      if (isOnlyMonth(f, bounds)) return DEFAULT_FILTER;
      const preset = isOnlyMonth(DEFAULT_FILTER, bounds) ? DEFAULT_FILTER.preset : 'custom';
      return { ...f, ...bounds, preset };
    });
  };
  const channelLabel = filter.channel === 'all' ? 'Bütün kanallar' : filter.channel;
  const empty = !current.validOrderCount && !focus.reservationCount;

  const summary = `${day(range.from)} – ${day(range.to)} (${range.days} gün) · ${channelLabel} | Karşılaştırma: önceki ${previous.days} gün, ${day(previous.from)} – ${day(previous.to)}${previous.covered ? '' : ' (veri aralığı dışında, kıyas yok)'}`;

  return (
    <div className="@container flex min-w-0 max-w-full flex-col gap-4" data-report="overview">
      <div className="hidden items-center gap-3 print:flex">
        <img src={`${import.meta.env.BASE_URL}odak-logo.png`} alt="Odak 10,5 Kütüphane & Kafe" className="h-12 w-auto object-contain" />
        <div className="min-w-0">
          <p className="text-xl font-bold"><span className="font-marka">Odak 10,5</span> · Yönetici Raporu · {periodName(range).toLocaleUpperCase('tr-TR')}</p>
          <p className="text-xs">{summary}</p>
        </div>
      </div>

      <FilterBar filter={filter} onChange={setFilter} previous={previous} summary={summary} />
      {empty ? (
        <Card>
          <EmptyState
            icon={SearchX}
            title="Bu filtrede kayıt yok"
            description="Seçili tarih aralığı ve kanalda geçerli sipariş veya rezervasyon bulunamadı."
            action={<Button onClick={() => setFilter(DEFAULT_FILTER)}>Filtreleri sıfırla</Button>}
          />
        </Card>
      ) : (
        <>
          {canApprove && <WebApprovalCard web={web} onNavigate={onNavigate} onOpenApprovals={onOpenApprovals} />}
          <AmbientStrip insight={insight} onNavigate={onNavigate} onOpenAssistant={onOpenAssistant} />

          <ShowcaseKpis dashboard={dashboard} finance={finance} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] print:grid-cols-1">
            <BuildingDigitalTwin distribution={focus.floorDistribution} periodName={name} onNavigate={onNavigate} />
            <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:flex xl:flex-col print:grid print:grid-cols-2">
              {finance
                ? <CategoryCard animate={animate} categories={categories} netSalesKurus={current.netSalesKurus} onNavigate={onNavigate} />
                : <FloorCard animate={animate} focus={focus} onNavigate={onNavigate} />}
              <HourlyCard className="xl:flex-1" rows={hourly} dashboard={dashboard} finance={finance} animate={animate} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] print:grid-cols-1">
            <TrendCard animate={animate} finance={finance} rows={monthly} onNavigate={onNavigate} filter={filter} onPickMonth={pickMonth} />
            <MetricsCard dashboard={dashboard} finance={finance} lockersFull={lockersFull} onNavigate={onNavigate} />
          </div>
        </>
      )}
    </div>
  );
}
