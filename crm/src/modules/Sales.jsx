import { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Coffee, Plus, Trash2 } from 'lucide-react';
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import AnimatedNumber from '../components/AnimatedNumber.jsx';
import { CustomerAvatar } from '../components/CustomerAvatar.jsx';
import { CustomerPicker } from '../components/CustomerPicker.jsx';
import { DataTable } from '../components/DataTable.jsx';
import EChart from '../components/EChart.jsx';
import { Modal } from '../components/Modal.jsx';
import { SearchFilterBar } from '../components/SearchFilterBar.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { fmtDate, fmtDateTime, lower, parseTL } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import {
  cancelMembership, cancelOrder, createOrder, newIdempotencyKey, refundOrder, renewMembership, updateProductPrice,
} from '../services/crmActions.js';
import { CATEGORIES, getProduct } from '../domain/catalog.js';
import { CHANNELS } from '../domain/constants.js';
import { can, screenAccess } from '../domain/roles.js';
import { calcLineTotal, calcOrderNet, formatTL, safeRatio } from '../domain/rules.js';
import { computeDashboard, computeTopByQuantity, PRESETS } from '../domain/kpis.js';

const ORDER_STATUS = { completed: 'Tamamlandı', cancelled: 'İptal', refunded: 'İade edildi', partial_refund: 'Kısmi iade' };
const MEMBERSHIP_STATUS = { active: 'Aktif', expired: 'Süresi doldu', cancelled: 'İptal' };
const PANEL = PRESETS[0];
const ACCENT = 'bg-(--odak-bakir) text-white hover:bg-(--odak-bakir)/90';
/** Hızlı satış çipleri: katalog ID'siyle eşleşir; listede olmayan ürün gösterilmez. */
const QUICK_SALES = [
  ['PRD-KAF-01', 'Filtre Kahve'],
  ['PRD-GIR-01', 'Günlük Giriş'],
  ['PRD-GIR-07', 'Giriş + Çay'],
  ['PRD-GIR-08', 'Giriş + Filtre Kahve'],
  ['PRD-GIR-09', 'Giriş + Özel Kahve'],
  ['PRD-GIR-02', 'Gece Geçişi'],
  ['PRD-ALN-01', 'Grup Odası'],
  ['PRD-GIR-04', 'Aylık Üyelik'],
];

const usePanelKpis = (data) => useMemo(() => computeDashboard(data, { from: PANEL.from, to: PANEL.to }).current, [data]);
const depositIdsOf = (products) => new Set(products.filter((p) => p.revenueType === 'deposit').map((p) => p.id));

/** Kayıtlı müşteri adı 360° çekmecesini açar; yetki yoksa düz metin kalır. */
function CustomerLink({ customerId, role, onNavigate, children }) {
  if (!customerId || !onNavigate || !screenAccess(role, 'customers')) return children;
  return (
    <button type="button" className="ok-link" onClick={() => onNavigate('customers', { customerId, at: Date.now() })}>{children}</button>
  );
}

/** Tablo hücresi: avatar + müşteri adı; kayıtsız satışta nötr kafe ikonu. */
function CustomerCell({ customerId, name, role, onNavigate }) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      {customerId
        ? <CustomerAvatar id={customerId} name={name ?? ''} />
        : <span className="ok-avatar" aria-hidden="true"><Coffee className="size-3.5" /></span>}
      <CustomerLink customerId={customerId} role={role} onNavigate={onNavigate}>{name}</CustomerLink>
    </span>
  );
}

function Summary({ role }) {
  const data = useStore();
  const current = usePanelKpis(data);
  const month = data.Orders.filter((o) => o.createdAt.slice(0, 7) === PANEL.from.slice(0, 7));
  const money = (kurus) => ({ value: Number.isInteger(kurus) ? kurus / 100 : null, format: { style: 'currency', currency: 'TRY' } });
  const finance = can(role, 'viewFinance');
  const stats = [
    ['Geçerli sipariş', { value: current.validOrderCount }],
    ['İptal edilen', { value: month.filter((o) => o.status === 'cancelled').length }],
    ['Aktif abonelik', { value: data.Memberships.filter((m) => m.status === 'active').length }],
    ...(finance
      ? [['Net satış', money(current.netSalesKurus), true], ['Ortalama sipariş', money(current.aovKurus)], ['Aylık Düzenli Gelir', money(current.mrrKurus), true]]
      : []),
  ];
  // Tek birleşik metrik şeridi: hücreler arası 1px ayırıcı (gap-px + bg-border), her kırılımda tutarlı.
  return (
    <dl className={cn('m-0 grid gap-px overflow-hidden rounded-2xl border border-border bg-border shadow-xs',
      finance ? 'grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6' : 'grid-cols-3')}>
      {stats.map(([label, number, key]) => (
        <div key={label} className="grid min-w-0 content-between gap-1 bg-card px-4 py-3.5">
          <dt className="truncate text-xs font-medium text-muted-foreground" title={label}>{label}</dt>
          <dd className={cn('m-0 truncate tabular-nums tracking-tight', key ? 'text-xl font-extrabold text-foreground sm:text-2xl' : 'text-lg font-bold text-foreground/90 sm:text-xl')}>
            <AnimatedNumber {...number} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Oturum başındaki sipariş kümesi; ekranlar arası gezinmede sıfırlanmaz. */
let sessionBaseline = null;
const FEED_LIMITS = [5, 10];

/** Canlı akış: bu oturumda kesilenler en üstte, ardından en yeni siparişler. */
function RecentOrdersFeed({ role, onNavigate, onShowAll }) {
  const data = useStore();
  if (!sessionBaseline) sessionBaseline = new Set(data.Orders.map((o) => o.orderId));
  const baseline = useRef(sessionBaseline);
  const [limit, setLimit] = useState(5);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const names = useMemo(() => new Map(data.Customers.map((c) => [c.customerId, c.fullName])), [data.Customers]);
  const productNames = useMemo(() => new Map(data.Products.map((p) => [p.id, p.name])), [data.Products]);
  const itemsByOrder = useMemo(() => {
    const map = new Map();
    for (const item of data.OrderItems) {
      if (!map.has(item.orderId)) map.set(item.orderId, []);
      map.get(item.orderId).push(item);
    }
    return map;
  }, [data.OrderItems]);
  const deposits = useMemo(() => depositIdsOf(data.Products), [data.Products]);
  const isNew = (o) => !baseline.current.has(o.orderId);
  const newCount = data.Orders.filter(isNew).length;
  const rows = data.Orders.map((o, i) => ({ o, i }))
    .sort((a, b) => (Number(isNew(b.o)) - Number(isNew(a.o))) || (Date.parse(b.o.createdAt) - Date.parse(a.o.createdAt)) || (b.i - a.i))
    .slice(0, limit).map((x) => x.o);
  const nameOf = (o) => (o.customerId ? names.get(o.customerId) : 'Kayıtsız kafe satışı');
  const productsOf = (o) => {
    const lines = itemsByOrder.get(o.orderId) ?? [];
    if (!lines.length) return '—';
    const first = productNames.get(lines[0].productId) ?? lines[0].productId;
    return lines.length > 1 ? `${first} +${lines.length - 1} ürün` : first;
  };

  return (
    <section className="ok-card gap-2.5 py-3" aria-label="Son siparişler akışı">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-yesil/60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2 rounded-full bg-yesil" />
          </span>
          <h2 className="text-sm!">Son Siparişler Akışı</h2>
          {newCount > 0 && (
            <span className="whitespace-nowrap rounded-full border border-yesil/40 bg-yesil/12 px-2 text-xs font-bold leading-5 text-(--odak-vurgu-yesil)">+{newCount} yeni</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-0.5 rounded-lg bg-foreground/6 p-0.5" role="group" aria-label="Gösterilecek kayıt sayısı">
            {FEED_LIMITS.map((n) => (
              <button key={n} type="button" aria-pressed={limit === n} onClick={() => setLimit(n)}
                className="h-7 cursor-pointer rounded-md px-2.5 text-xs font-semibold text-muted-foreground aria-pressed:bg-card aria-pressed:font-bold aria-pressed:text-foreground aria-pressed:shadow-sm dark:aria-pressed:bg-white/12">
                Son {n}
              </button>
            ))}
          </div>
          {can(role, 'writeOperations') && (
            <Button size="sm" className={cn('h-7 px-2 text-xs', ACCENT)} onClick={() => { setMessage(''); setCreating(true); }}>
              <Plus className="size-3.5" aria-hidden="true" />Yeni sipariş
            </Button>
          )}
          <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={onShowAll}>
            Tüm siparişler <ArrowDown className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[760px] border-collapse text-xs">
          <caption className="ok-sr-only">Son siparişler</caption>
          <thead>
            <tr className="bg-foreground/[0.04] text-left text-muted-foreground">
              <th scope="col" className="px-3 py-1.5 font-semibold">Sipariş No</th>
              <th scope="col" className="px-3 py-1.5 font-semibold">Müşteri</th>
              <th scope="col" className="px-3 py-1.5 font-semibold">Ürünler</th>
              <th scope="col" className="px-3 py-1.5 font-semibold">Kanal</th>
              <th scope="col" className="px-3 py-1.5 text-right font-semibold">Tutar</th>
              <th scope="col" className="px-3 py-1.5 font-semibold">Durum</th>
              <th scope="col" className="px-3 py-1.5 font-semibold">Zaman</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const fresh = isNew(o);
              const { net } = calcOrderNet(o, itemsByOrder.get(o.orderId) ?? [], deposits);
              return (
                <tr key={o.orderId} className={cn('border-t border-border', fresh && 'bg-yesil/8')}>
                  <td className="whitespace-nowrap px-3 py-1.5">
                    <span className="flex items-center gap-1.5">
                      <button type="button" className="ok-link" onClick={() => setSelected(o.orderId)}>{o.orderId}</button>
                      {fresh && <span className="rounded-full bg-yesil px-1.5 text-[10.5px] font-bold leading-4 text-white">Yeni</span>}
                    </span>
                  </td>
                  <td className="px-3 py-1.5"><CustomerCell customerId={o.customerId} name={nameOf(o)} role={role} onNavigate={onNavigate} /></td>
                  <td className="whitespace-nowrap px-3 py-1.5">{productsOf(o)}</td>
                  <td className="whitespace-nowrap px-3 py-1.5">{o.channel}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums">{formatTL(net)}</td>
                  <td className="px-3 py-1.5"><StatusBadge status={o.status} /></td>
                  <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">{fmtDateTime(o.createdAt)}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-center text-muted-foreground">Henüz sipariş yok.</td></tr>}
          </tbody>
        </table>
      </div>
      <Modal wide open={creating} title="Yeni sipariş" onClose={() => setCreating(false)}>
        {creating && <OrderForm role={role} onCancel={() => setCreating(false)} onDone={(text) => { setCreating(false); setMessage(text); }} />}
      </Modal>
      <Modal wide open={Boolean(selected)} title={`Sipariş ${selected ?? ''}`} onClose={() => setSelected(null)}>
        {selected && <OrderDetail key={selected} orderId={selected} role={role} onNavigate={onNavigate} />}
      </Modal>
    </section>
  );
}

const monthShort = new Intl.DateTimeFormat('tr-TR', { month: 'short', timeZone: 'UTC' });

/** Veri döneminin her ayı için ay sonu kesiti. Düzenli gelir yalnız finans yetkisinde hesaplanır. */
function monthEnds(data, finance) {
  const year = Number(PANEL.from.slice(0, 4));
  const recurring = new Set(data.Memberships.map((m) => m.productId)
    .filter((id) => data.Products.find((p) => p.id === id)?.recurring || getProduct(id)?.recurring));
  return Array.from({ length: Number(PANEL.to.slice(5, 7)) }, (_, i) => {
    const mm = String(i + 1).padStart(2, '0');
    const lastDay = new Date(Date.UTC(year, i + 1, 0)).getUTCDate();
    const end = Date.parse(`${year}-${mm}-${lastDay}T23:59:59.999+03:00`);
    return {
      month: monthShort.format(new Date(Date.UTC(year, i, 1))),
      active: data.Memberships.filter((m) => recurring.has(m.productId)
        && Date.parse(m.startsAt) <= end && Date.parse(m.cancelledAt ?? m.endsAt) > end).length,
      mrrKurus: finance ? computeDashboard(data, { from: `${year}-${mm}-01`, to: `${year}-${mm}-${lastDay}` }).current.mrrKurus : null,
    };
  });
}

/** Düzenli gelir ve adet ayrı panellerdedir (ortak ay ekseni); iki ölçek tek eksene bindirilmez. */
function trendOption(rows, finance) {
  const panels = [
    ...(finance ? [{ name: 'Düzenli Gelir', data: rows.map((r) => r.mrrKurus / 100), format: (v) => `₺${compact.format(v)}` }] : []),
    { name: 'Aktif abonelik', data: rows.map((r) => r.active), format: (v) => v.toLocaleString('tr-TR') },
  ];
  const grids = finance ? [{ top: 26, height: 130 }, { top: 196, height: 74 }] : [{ top: 26, bottom: 26 }];
  return {
    grid: grids.map((g) => ({ ...g, left: 48, right: 14 })),
    xAxis: panels.map((_, i) => ({
      type: 'category', gridIndex: i, boundaryGap: false, data: rows.map((r) => r.month),
      axisLabel: { show: i === panels.length - 1, interval: 0, fontSize: 10.5 },
    })),
    yAxis: panels.map((p, i) => ({
      type: 'value', gridIndex: i, splitNumber: finance && i ? 2 : 3, minInterval: 1,
      // Panel başlığı eksen adıdır: paylaşılan sarmalayıcıda title bileşeni yok.
      name: finance && i === 0 ? 'Düzenli Gelir (TL)' : 'Aktif abonelik (adet)', nameGap: 10,
      nameTextStyle: { align: 'left', padding: [0, 0, 0, -44], fontSize: 11, fontWeight: 700 },
      axisLabel: { fontSize: 11, formatter: p.format },
    })),
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    tooltip: {
      trigger: 'axis', confine: true,
      formatter: (points) => {
        const r = rows[points[0].dataIndex];
        return [`${r.month} sonu`, finance ? `Düzenli gelir <strong>${formatTL(r.mrrKurus)}</strong>` : null,
          `<strong>${r.active.toLocaleString('tr-TR')}</strong> aktif abonelik`].filter(Boolean).join('<br/>');
      },
    },
    series: panels.map((p, i) => ({
      name: p.name, type: 'line', xAxisIndex: i, yAxisIndex: i, data: p.data,
      symbol: 'circle', symbolSize: 6, lineStyle: { width: 2.5 }, areaStyle: { opacity: 0.14 },
    })),
  };
}

function SubscriptionTrend({ finance, animate }) {
  const data = useStore();
  const rows = useMemo(() => monthEnds(data, finance), [data, finance]);
  const option = useMemo(() => trendOption(rows, finance), [rows, finance]);
  const year = PANEL.from.slice(0, 4);
  const title = finance ? 'Aylık Abonelik & Düzenli Gelir Trendi' : 'Aylık Abonelik Trendi';
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader>
        <h2 className="text-sm!">{title}</h2>
        <p className="text-xs text-muted-foreground">Oca–Ara {year} · her ay sonunda süren yinelenen (aylık) abonelikler</p>
      </CardHeader>
      <CardContent>
        <EChart option={option} height={finance ? 296 : 220} animate={animate} label={`${title}, Oca–Ara ${year}`} />
        <table className="ok-sr-only">
          <caption>{title}</caption>
          <thead><tr><th scope="col">Ay</th><th scope="col">Aktif abonelik</th>{finance && <th scope="col">Düzenli Gelir</th>}</tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.month}><th scope="row">{r.month}</th><td>{r.active}</td>{finance && <td>{formatTL(r.mrrKurus)}</td>}</tr>)}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

const compact = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });
const percent = (v) => (v === null ? '—' : `%${(v * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`);

function ProductTip({ active, payload, finance }) {
  const row = active && payload?.[0]?.payload;
  if (!row) return null;
  return (
    <div className="grid max-w-60 gap-0.5 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <span className="font-semibold text-muted-foreground">{row.name}</span>
      <strong className="text-base font-bold tabular-nums">{finance ? formatTL(row.netKurus) : `${row.quantity.toLocaleString('tr-TR')} adet`}</strong>
      <span>{finance ? `${row.quantity.toLocaleString('tr-TR')} adet · ` : ''}{row.orderCount.toLocaleString('tr-TR')} sipariş</span>
    </div>
  );
}

/** Finans yetkisi yoksa sıralama ve değerler satış adedidir; tutar gösterilmez. */
function TopProducts({ finance, rows, animate }) {
  const field = finance ? 'netKurus' : 'quantity';
  const label = (v) => (finance ? `₺${compact.format(v / 100)}` : v.toLocaleString('tr-TR'));
  const title = `En çok satan 5 ürün · ${finance ? 'net satış' : 'satış adedi'}`;
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader><h2 className="text-sm!">{title}</h2></CardHeader>
      <CardContent>
        {rows.length ? (
          <ResponsiveContainer width="100%" height={264}>
            <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }} title={title}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="name" width={132} tickLine={false} axisLine={false} tick={{ fill: 'var(--foreground)', fontSize: 11.5 }} />
              <Tooltip content={<ProductTip finance={finance} />} cursor={{ fill: 'var(--muted)', opacity: 0.5 }} />
              <Bar dataKey={field} fill="var(--grafik-1)" radius={[0, 4, 4, 0]} barSize={22} isAnimationActive={animate} animationDuration={450} animationEasing="ease-out">
                <LabelList dataKey={field} position="right" formatter={label} fill="var(--foreground)" fontSize={12} fontWeight={700} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">Bu dönemde ürün satışı yok.</p>
        )}
      </CardContent>
    </Card>
  );
}

/** Yatay yığılmış bar + sayılı açıklama (kimlik yalnızca renge bağlı değil). */
function Stacked({ title, parts, format }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div className="grid gap-1.5">
      <h3 className="text-xs! text-muted-foreground">{title}</h3>
      {total ? (
        <>
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {parts.filter((p) => p.value > 0).map((p) => (
              <span key={p.label} className={cn('min-w-[3px] basis-0', p.tone)} style={{ flexGrow: p.value }} title={`${p.label}: ${format(p.value)}`} />
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {parts.map((p) => (
              <li key={p.label} className="flex items-center gap-1.5">
                <span className={cn('size-2 rounded-full', p.tone)} aria-hidden="true" />
                {p.label}: <strong className="tabular-nums">{format(p.value)}</strong> ({percent(safeRatio(p.value, total))})
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Veri yok</p>
      )}
    </div>
  );
}

const NEW_TONE = 'bg-(--grafik-2)';
const EXISTING_TONE = 'bg-(--grafik-1)';

function CustomerEconomy({ role, finance, dashboard, onNavigate }) {
  const { current, split } = dashboard;
  const rates = [
    ['Kafe ek satış oranı', current.cafeAttachRate, 'müşteri-günü'],
    ['Abonelik Kayıp Oranı', current.subscriptionChurnRate, 'abonelik'],
    ['Pasifleşme riski', current.passiveRiskRate, 'sözleşmesiz müşteri'],
  ];
  return (
    <Card className="min-w-0 gap-4">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm!">Yeni & mevcut müşteriler, abonelik ekonomisi</h2>
        {onNavigate && screenAccess(role, 'customers') && (
          <Button variant="ghost" size="sm" className="-my-1 h-7 px-2 text-xs text-muted-foreground" onClick={() => onNavigate('customers')}>
            Müşteriler <ArrowRight className="size-3.5" aria-hidden="true" />
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <Stacked title={`Alıcılar: ${current.activeCustomers.toLocaleString('tr-TR')} aktif müşteri`} format={(v) => v.toLocaleString('tr-TR')}
          parts={[
            { label: 'Yeni', value: current.newCustomers, tone: NEW_TONE },
            { label: 'Mevcut', value: current.existingCustomers, tone: EXISTING_TONE },
          ]} />
        {finance && (
          <Stacked title="Net satış payı" format={formatTL}
            parts={[
              { label: 'Yeni', value: split.newNetKurus, tone: NEW_TONE },
              { label: 'Mevcut', value: split.existingNetKurus, tone: EXISTING_TONE },
              { label: 'Kayıtsız kafe', value: split.anonymousNetKurus, tone: 'bg-muted-foreground/50' },
            ]} />
        )}
        <ul className="mt-auto flex flex-wrap gap-2 border-t border-border pt-3">
          {rates.map(([label, rate, unit]) => (
            <li key={label}>
              <Badge variant="secondary" className="gap-1.5 text-xs" title={`${rate.numerator} / ${rate.denominator} ${unit}`}>
                {label} <strong className="tabular-nums">{percent(rate.value)}</strong>
              </Badge>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Insights({ role, onNavigate, animate }) {
  const data = useStore();
  const finance = can(role, 'viewFinance');
  const dashboard = useMemo(() => computeDashboard(data, { from: PANEL.from, to: PANEL.to }), [data]);
  const top = useMemo(
    () => (finance ? dashboard.topProducts : computeTopByQuantity(data, PANEL)),
    [data, dashboard, finance],
  );
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="min-w-0 lg:col-span-2"><SubscriptionTrend finance={finance} animate={animate} /></div>
      <TopProducts finance={finance} rows={top} animate={animate} />
      <CustomerEconomy role={role} finance={finance} dashboard={dashboard} onNavigate={onNavigate} />
    </div>
  );
}

/** Kritik işlem: ilk tık yalnız satır içi onayı açar. Odak güvenli seçenekte (Vazgeç) başlar; Esc onayı kapatır. */
function ConfirmButton({ children, onConfirm, ...props }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button {...props} onClick={() => setAsking(true)}>{children}</Button>;
  return (
    <span className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`${children} onayı`}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAsking(false); } }}>
      <strong className="text-[13px]">Emin misiniz?</strong>
      <Button size="sm" className={ACCENT} aria-label={`Evet, ${children}`} onClick={() => { setAsking(false); onConfirm(); }}>Evet</Button>
      <Button size="sm" variant="outline" autoFocus onClick={() => setAsking(false)}>Vazgeç</Button>
    </span>
  );
}

function OrderForm({ role, onDone, onCancel }) {
  const { Customers, Products } = useStore();
  const { run, notice, clear } = useAction(role);
  const [key] = useState(newIdempotencyKey);
  const [customerId, setCustomerId] = useState('');
  const [channel, setChannel] = useState('Resepsiyon');
  const [lines, setLines] = useState([{ id: 1, productId: '', quantity: '1', discount: '' }]);
  const available = Products.filter((p) => p.active && (customerId || p.category === CATEGORIES.CAFE));
  const productOf = (line) => available.find((p) => p.id === line.productId);
  const change = (id, patch) => { clear(); setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l))); };

  const items = lines.map((l) => ({
    productId: l.productId,
    quantity: Number(l.quantity),
    discountKurus: l.discount.trim() ? parseTL(l.discount) ?? -1 : 0,
  }));
  const total = lines.reduce((sum, l, i) => {
    const product = productOf(l);
    const { quantity, discountKurus } = items[i];
    return product && Number.isInteger(quantity) && quantity > 0 && discountKurus >= 0
      ? sum + calcLineTotal({ quantity, unitPriceKurus: product.priceKurus, discountKurus }) : sum;
  }, 0);

  const quickAdd = (productId) => {
    clear();
    const same = lines.find((l) => l.productId === productId);
    const empty = lines.find((l) => !productOf(l));
    if (same) change(same.id, { quantity: String(Math.min(99, (Number(same.quantity) || 0) + 1)) });
    else if (empty) change(empty.id, { productId, quantity: '1' });
    else setLines([...lines, { id: lines.at(-1).id + 1, productId, quantity: '1', discount: '' }]);
  };

  const submit = (e) => {
    e.preventDefault();
    const response = run(createOrder, { customerId: customerId || null, channel, items }, 'Sipariş oluşturuldu', key);
    if (response.ok) onDone(`Sipariş oluşturuldu: ${response.data.orderId} · ${formatTL(response.data.totalKurus)}`);
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      <div className="grid gap-1.5" role="group" aria-label="Hızlı satış">
        <span className="text-xs font-medium text-muted-foreground">Hızlı satış</span>
        <div className="flex flex-wrap gap-2">
          {QUICK_SALES.filter(([id]) => Products.some((p) => p.id === id && p.active)).map(([id, label]) => {
            const enabled = available.some((p) => p.id === id);
            return (
              <Button key={id} variant="outline" size="sm" className="rounded-full disabled:pointer-events-auto disabled:cursor-default" disabled={!enabled}
                title={enabled ? `${label}: sepete ekle` : 'Kayıtsız satışta yalnız kafe ürünleri eklenir; önce müşteri seçin.'} onClick={() => quickAdd(id)}>
                <Plus className="size-3.5" aria-hidden="true" />{label}
              </Button>
            );
          })}
        </div>
      </div>
      <CustomerPicker customers={Customers} value={customerId} emptyLabel="Kayıtsız kafe satışı"
        onChange={(id) => { clear(); setCustomerId(id); }} />
      <label className="ok-field">Kanal
        <select value={channel} onChange={(e) => setChannel(e.target.value)}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      {lines.map((l) => (
        <div key={l.id} className="ok-order-line">
          <label className="ok-field">Ürün
            <select value={productOf(l) ? l.productId : ''} onChange={(e) => change(l.id, { productId: e.target.value })}>
              <option value="">Ürün seçin</option>
              {available.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatTL(p.priceKurus)}</option>)}
            </select>
          </label>
          <label className="ok-field">Adet<input type="number" min="1" max="99" value={l.quantity} onChange={(e) => change(l.id, { quantity: e.target.value })} /></label>
          <label className="ok-field">İndirim (TL)<input inputMode="decimal" value={l.discount} onChange={(e) => change(l.id, { discount: e.target.value })} /></label>
          <Button variant="ghost" size="icon" className="mb-0.5" aria-label="Kalemi sil" disabled={lines.length === 1}
            onClick={() => setLines(lines.filter((x) => x.id !== l.id))}><Trash2 className="size-4" aria-hidden="true" /></Button>
        </div>
      ))}
      <div>
        <Button variant="outline" size="sm" onClick={() => setLines([...lines, { id: lines.at(-1).id + 1, productId: '', quantity: '1', discount: '' }])}>
          Kalem ekle
        </Button>
      </div>
      <p className="ok-lead">Toplam: {formatTL(total)}</p>
      {notice}
      <div className="ok-actions">
        <Button type="submit" disabled={!lines.every(productOf)}>Siparişi kaydet</Button>
        <Button variant="outline" onClick={onCancel}>Vazgeç</Button>
      </div>
    </form>
  );
}

function OrderDetail({ orderId, role, onNavigate }) {
  const data = useStore();
  const { run, notice, clear } = useAction(role);
  const [amount, setAmount] = useState('');
  // Her başarılı iadede yenilenir: çift tıklama aynı refundKey ile gider.
  const [refundKey, setRefundKey] = useState(newIdempotencyKey);
  const order = data.Orders.find((o) => o.orderId === orderId);
  if (!order) return null;
  const lines = data.OrderItems.filter((i) => i.orderId === orderId);
  const deposits = depositIdsOf(data.Products);
  const { gross, refunded, net } = calcOrderNet(order, lines, deposits);
  const canRefund = can(role, 'refundOrders');
  const open = ['completed', 'partial_refund'].includes(order.status) && net > 0;
  const customer = data.Customers.find((c) => c.customerId === order.customerId);

  const refund = (amountKurus) => {
    const response = run(refundOrder, { orderId, refundKey, amountKurus }, 'İade işlendi');
    if (response.ok) { setRefundKey(newIdempotencyKey()); setAmount(''); }
  };

  return (
    <div className="ok-form">
      <dl className="ok-dl">
        <dt>Durum</dt><dd><StatusBadge status={order.status} /></dd>
        <dt>Müşteri</dt>
        <dd>{customer
          ? <><CustomerLink customerId={customer.customerId} role={role} onNavigate={onNavigate}>{customer.fullName}</CustomerLink> · {customer.customerId}</>
          : 'Kayıtsız kafe satışı'}</dd>
        <dt>Tarih / kanal</dt><dd>{fmtDateTime(order.createdAt)} · {order.channel}</dd>
        <dt>Satış tutarı</dt><dd>{formatTL(gross)}</dd>
        <dt>İade</dt><dd>{formatTL(refunded)}</dd>
        <dt>Net</dt><dd>{formatTL(net)}</dd>
      </dl>
      <DataTable caption="Sipariş kalemleri" rows={lines} rowKey="orderItemId" columns={[
        { key: 'productId', label: 'Ürün', render: (l) => `${data.Products.find((p) => p.id === l.productId)?.name ?? l.productId}${deposits.has(l.productId) ? ' (depozito)' : ''}` },
        { key: 'quantity', label: 'Adet', align: 'right' },
        { key: 'unitPriceKurus', label: 'Satış anı birim', align: 'right', render: (l) => formatTL(l.unitPriceKurus) },
        { key: 'discountKurus', label: 'İndirim', align: 'right', render: (l) => formatTL(l.discountKurus) },
        { key: 'total', label: 'Tutar', align: 'right', render: (l) => formatTL(calcLineTotal(l)) },
      ]} />
      {order.refunds?.length > 0 && (
        <ul className="ok-muted">{order.refunds.map((r) => <li key={r.refundKey}>{fmtDateTime(r.at)} · iade {formatTL(r.amountKurus)}</li>)}</ul>
      )}
      {notice}
      {open && (
        <>
          {canRefund ? (
            <div className="ok-field-pair">
              <label className="ok-field">Kısmi iade (TL)
                <input inputMode="decimal" value={amount} onChange={(e) => { clear(); setAmount(e.target.value); }} />
              </label>
              <div className="ok-actions">
                <Button disabled={!amount.trim()} onClick={() => refund(parseTL(amount) ?? -1)}>Kısmi İade</Button>
                <ConfirmButton className={ACCENT} onConfirm={() => refund(undefined)}>Tam İade</ConfirmButton>
              </div>
            </div>
          ) : <p className="ok-muted">İade yetkisi İşletme Yöneticisi'ndedir.</p>}
          <div>
            <ConfirmButton variant="outline" disabled={order.status !== 'completed'}
              onConfirm={() => run(cancelOrder, { orderId }, 'Sipariş iptal edildi')}>İptal Et</ConfirmButton>
          </div>
          <p className="ok-muted">
            {order.status === 'completed'
              ? (canRefund ? 'İptal ve tam iade, bağlı abonelik ve dolabı da kapatır.' : 'İptal, bağlı abonelik ve dolabı da kapatır.')
              : 'Kısmi iadeli sipariş iptal edilemez; kalan tutar için Tam İade kullanın.'}
          </p>
        </>
      )}
    </div>
  );
}

function Orders({ role, onNavigate }) {
  const data = useStore();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState('');

  const names = useMemo(() => new Map(data.Customers.map((c) => [c.customerId, c.fullName])), [data.Customers]);
  const amounts = useMemo(() => {
    const items = new Map();
    for (const item of data.OrderItems) {
      if (!items.has(item.orderId)) items.set(item.orderId, []);
      items.get(item.orderId).push(item);
    }
    const deposits = depositIdsOf(data.Products);
    return new Map(data.Orders.map((o) => [o.orderId, calcOrderNet(o, items.get(o.orderId) ?? [], deposits).net]));
  }, [data.Orders, data.OrderItems, data.Products]);
  const sorted = useMemo(() => [...data.Orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [data.Orders]);

  const q = lower(query);
  const nameOf = (o) => (o.customerId ? names.get(o.customerId) : 'Kayıtsız kafe satışı');
  const rows = sorted.filter((o) => (!status || o.status === status) && (!channel || o.channel === channel)
    && (lower(o.orderId).includes(q) || lower(nameOf(o)).includes(q) || lower(o.customerId).includes(q)));

  return (
    <section className="ok-card">
      <SearchFilterBar query={query} onQueryChange={setQuery} placeholder="Sipariş no veya müşteri ara"
        filters={[
          { id: 'status', label: 'Durum', value: status, options: Object.entries(ORDER_STATUS), onChange: setStatus },
          { id: 'channel', label: 'Kanal', value: channel, options: CHANNELS, onChange: setChannel },
        ]}
        count={`${rows.length.toLocaleString('tr-TR')} sipariş`}
        onReset={query || status || channel ? () => { setQuery(''); setStatus(''); setChannel(''); } : undefined}
        actions={(
          <Button onClick={() => { setMessage(''); setCreating(true); }}>
            <Plus className="size-3.5" aria-hidden="true" /> Yeni sipariş
          </Button>
        )} />
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      <DataTable resetKey={`${query}|${status}|${channel}`} caption="Siparişler" rows={rows} rowKey="orderId" emptyTitle="Eşleşen sipariş yok" emptyText="Aramayı veya filtreleri değiştirin."
        columns={[
          { key: 'orderId', label: 'Sipariş', sortable: true, render: (o) => <button type="button" className="ok-link" onClick={() => setSelected(o.orderId)}>{o.orderId}</button> },
          { key: 'createdAt', label: 'Tarih', sortValue: (o) => Date.parse(o.createdAt), render: (o) => fmtDateTime(o.createdAt) },
          { key: 'customerId', label: 'Müşteri', sortValue: nameOf, render: (o) => <CustomerCell customerId={o.customerId} name={nameOf(o)} role={role} onNavigate={onNavigate} /> },
          { key: 'channel', label: 'Kanal', sortable: true },
          { key: 'net', label: 'Net', align: 'right', sortValue: (o) => amounts.get(o.orderId), render: (o) => formatTL(amounts.get(o.orderId)) },
          { key: 'status', label: 'Durum', sortValue: (o) => ORDER_STATUS[o.status], render: (o) => <StatusBadge status={o.status} /> },
        ]} />
      <Modal wide open={creating} title="Yeni sipariş" onClose={() => setCreating(false)}>
        {creating && <OrderForm role={role} onCancel={() => setCreating(false)} onDone={(text) => { setCreating(false); setMessage(text); }} />}
      </Modal>
      <Modal wide open={Boolean(selected)} title={`Sipariş ${selected ?? ''}`} onClose={() => setSelected(null)}>
        {selected && <OrderDetail key={selected} orderId={selected} role={role} onNavigate={onNavigate} />}
      </Modal>
    </section>
  );
}

function Subscriptions({ role, onNavigate }) {
  const data = useStore();
  const { run, notice } = useAction(role);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const { subscriptionChurnRate: churn, mrrKurus } = usePanelKpis(data);
  const names = new Map(data.Customers.map((c) => [c.customerId, c.fullName]));
  const products = new Map(data.Products.map((p) => [p.id, p.name]));
  const renewed = new Set(data.Memberships.filter((m) => m.renewsMembershipId && m.status !== 'cancelled').map((m) => m.renewsMembershipId));
  const q = lower(query);
  const rows = data.Memberships.filter((m) => (!status || m.status === status)
    && (lower(m.membershipId).includes(q) || lower(names.get(m.customerId)).includes(q) || lower(m.customerId).includes(q)))
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  return (
    <section className="ok-card ok-dense">
      <ul className="flex flex-wrap gap-2" aria-label="Abonelik göstergeleri">
        <li>
          <Badge variant="secondary" className="gap-1.5 text-xs">
            {PANEL.label} abonelik kayıp oranı <strong className="tabular-nums">{percent(churn.value)} ({churn.numerator}/{churn.denominator})</strong>
          </Badge>
        </li>
        {can(role, 'viewFinance') && (
          <li><Badge variant="secondary" className="gap-1.5 text-xs">Aylık Düzenli Gelir <strong className="tabular-nums">{formatTL(mrrKurus)}</strong></Badge></li>
        )}
      </ul>
      <SearchFilterBar query={query} onQueryChange={setQuery} placeholder="Abonelik no veya müşteri ara"
        filters={[{ id: 'status', label: 'Durum', value: status, options: Object.entries(MEMBERSHIP_STATUS), onChange: setStatus }]}
        count={`${rows.length.toLocaleString('tr-TR')} abonelik`}
        onReset={query || status ? () => { setQuery(''); setStatus(''); } : undefined} />
      {notice}
      <DataTable resetKey={`${query}|${status}`} caption="Abonelikler" rows={rows} rowKey="membershipId" emptyTitle="Abonelik yok" emptyText="Aramayı veya filtreyi değiştirin."
        columns={[
          { key: 'membershipId', label: 'Abonelik', sortable: true },
          { key: 'customerId', label: 'Müşteri', sortValue: (m) => names.get(m.customerId), render: (m) => <CustomerCell customerId={m.customerId} name={names.get(m.customerId)} role={role} onNavigate={onNavigate} /> },
          { key: 'productId', label: 'Ürün', sortValue: (m) => products.get(m.productId), render: (m) => products.get(m.productId) },
          { key: 'startsAt', label: 'Başlangıç', sortValue: (m) => Date.parse(m.startsAt), render: (m) => fmtDate(m.startsAt) },
          { key: 'endsAt', label: 'Bitiş', sortValue: (m) => Date.parse(m.endsAt), render: (m) => fmtDate(m.endsAt) },
          { key: 'status', label: 'Durum', sortValue: (m) => MEMBERSHIP_STATUS[m.status], render: (m) => <StatusBadge status={m.status} /> },
          {
            key: 'actions', label: 'İşlem', render: (m) => (
              <span className="flex items-center gap-1.5">
                {m.status !== 'cancelled' && !renewed.has(m.membershipId) && (
                  <Button size="sm"
                    onClick={() => run(renewMembership, { membershipId: m.membershipId }, `${m.membershipId} yenilendi`)}>Yenile</Button>
                )}
                {m.status === 'active' && (
                  <Button variant="outline" size="sm"
                    onClick={() => run(cancelMembership, { membershipId: m.membershipId }, `${m.membershipId} iptal edildi`)}>İptal Et</Button>
                )}
                {renewed.has(m.membershipId) && <small>Yenilendi</small>}
              </span>
            ),
          },
        ]} />
    </section>
  );
}

function PriceForm({ product, role, onDone }) {
  const { OrderItems } = useStore();
  const { run, notice, clear } = useAction(role);
  const [price, setPrice] = useState(String(product.priceKurus / 100).replace('.', ','));
  const sold = OrderItems.filter((i) => i.productId === product.id).length;
  const submit = (e) => {
    e.preventDefault();
    const response = run(updateProductPrice, { productId: product.id, priceKurus: parseTL(price) ?? -1 }, 'Fiyat güncellendi');
    if (response.ok) onDone(`${product.name}: yeni fiyat ${formatTL(response.data.priceKurus)}. Geçmiş ${sold} satış kalemi değişmedi.`);
  };
  return (
    <form className="ok-form" onSubmit={submit}>
      <label className="ok-field">Yeni fiyat (TL)<input required inputMode="decimal" value={price} onChange={(e) => { clear(); setPrice(e.target.value); }} /></label>
      <p className="ok-muted">Geçmiş {sold} satış kalemi satış anındaki birim fiyatı korur; yalnızca yeni siparişler etkilenir.</p>
      {notice}
      <div><Button type="submit">Fiyatı güncelle</Button></div>
    </form>
  );
}

function Catalog({ role }) {
  const { Products } = useStore();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');

  const q = lower(query);
  const rows = Products.filter((p) => (!category || p.category === category) && lower(p.name).includes(q));
  const columns = [
    { key: 'name', label: 'Ürün', sortable: true },
    { key: 'id', label: 'Kod' },
    { key: 'category', label: 'Kategori', sortable: true },
    { key: 'revenueType', label: 'Muhasebe', render: (p) => (p.revenueType === 'deposit' ? 'Depozito (gelir sayılmaz)' : 'Satış geliri') },
    { key: 'priceKurus', label: 'Fiyat', align: 'right', sortValue: (p) => p.priceKurus, render: (p) => formatTL(p.priceKurus) },
    ...(can(role, 'manageSystem')
      ? [{ key: 'edit', label: 'İşlem', render: (p) => <Button variant="outline" size="sm" onClick={() => { setMessage(''); setSelected(p); }}>Fiyat güncelle</Button> }]
      : []),
  ];

  return (
    <section className="ok-card">
      <h2>Ürün kataloğu ({rows.length}/{Products.length})</h2>
      <SearchFilterBar query={query} onQueryChange={setQuery} placeholder="Ürün ara"
        filters={[{ id: 'category', label: 'Kategori', value: category, options: Object.values(CATEGORIES), onChange: setCategory }]}
        onReset={query || category ? () => { setQuery(''); setCategory(''); } : undefined} />
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      <DataTable resetKey={`${query}|${category}`} caption="Ürün kataloğu" columns={columns} rows={rows} rowKey="id" emptyTitle="Eşleşen ürün yok" emptyText="Aramayı veya kategori filtresini değiştirin." />
      <Modal open={Boolean(selected)} title={selected?.name ?? ''} onClose={() => setSelected(null)}>
        {selected && <PriceForm product={selected} role={role} onDone={(text) => { setSelected(null); setMessage(text); }} />}
      </Modal>
    </section>
  );
}

export default function Sales({ role, onNavigate, animate }) {
  const [tab, setTab] = useState('daily');
  const listRef = useRef(null);
  const showAll = () => {
    setTab('daily');
    setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  return (
    <div className="ok-stack">
      <p className="text-sm text-muted-foreground">Kafe, geçiş, özel alan ve abonelik satışları · {PANEL.label} özeti.</p>
      <Summary role={role} />
      <RecentOrdersFeed role={role} onNavigate={onNavigate} onShowAll={showAll} />
      <Insights role={role} onNavigate={onNavigate} animate={animate} />
      <div ref={listRef} className="scroll-mt-4" />
      <Tabs label="Satış ve üyelik" value={tab} onValueChange={setTab} tabs={[
        { id: 'daily', label: 'Günlük İşlemler & Siparişler', content: <Orders role={role} onNavigate={onNavigate} /> },
        { id: 'subs', label: can(role, 'viewFinance') ? 'Abonelikler ve Düzenli Gelir' : 'Abonelikler', content: <Subscriptions role={role} onNavigate={onNavigate} /> },
        { id: 'catalog', label: 'Ürün Kataloğu', content: <Catalog role={role} /> },
      ]} />
    </div>
  );
}
