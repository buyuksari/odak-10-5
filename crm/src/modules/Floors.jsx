import { Component, Suspense, lazy, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowDown, Check, Coffee, Globe, Headphones, Lock, LockOpen, Plus, RefreshCw, Users, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import AnimatedNumber from '../components/AnimatedNumber.jsx';
import { CustomerAvatar } from '../components/CustomerAvatar.jsx';
import { CustomerPicker } from '../components/CustomerPicker.jsx';
import ResourceSeatMap, { resourceZone, useBusyResources } from '../components/ResourceSeatMap.jsx';
import { DataTable } from '../components/DataTable.jsx';
import EChart from '../components/EChart.jsx';
import { Modal } from '../components/Modal.jsx';
import { SearchFilterBar } from '../components/SearchFilterBar.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { fmtDate, fmtDateTime, lower } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import { store } from '../services/store.js';
import { transitionWebReservation, useWebSync } from '../services/webSync.js';
import { assignLocker, createReservation, newIdempotencyKey, releaseLocker, transitionReservation } from '../services/crmActions.js';
import { appNow } from '../services/clock.js';
import { maskCustomerForRole } from '../domain/rules.js';
import { can, screenAccess } from '../domain/roles.js';
import { CHANNELS, DATA_PERIOD, FLOORS, LOCKER_IDS, floorLabel, floorTitle, resourceIds } from '../domain/constants.js';
import { STATUS } from '../domain/schema.js';
import { computeHourlyDensity } from '../domain/kpis.js';

const Building3DScene = lazy(() => import('../components/Building3DScene.jsx'));

const hasWebGL = (() => {
  let result;
  return () => {
    if (result === undefined) {
      const gl = document.createElement('canvas').getContext('webgl2');
      result = Boolean(gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return result;
  };
})();

/** 3D parçası indirilemez ya da çizilemezse yalnız kat kartları kalır. */
class SceneBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch() { this.props.onError(); }

  render() { return this.state.failed ? null : this.props.children; }
}

const FLOOR_ICONS = { 3: Headphones, 2: Users, 1: Coffee };
const TYPE_LABELS = { masa: 'Masa', grup_odasi: 'Grup odası', deneme: 'Deneme' };
const STATUS_LABELS = { confirmed: 'Onaylı', completed: 'Tamamlandı', cancelled: 'İptal', no_show: 'Gelmedi' };
const HOUR = 3_600_000;
const ENDING_SOON = 7 * 24 * HOUR;
const STRIP_START = 8;
const STRIP_HOURS = Array.from({ length: 24 - STRIP_START }, (_, i) => STRIP_START + i);
const hh = (hour) => `${String(hour).padStart(2, '0')}:00`;

const ACCENT = 'bg-(--odak-bakir) text-white hover:bg-(--odak-bakir)/90';
const COMPACT = 'h-7 px-2 text-xs';
/** Site geneli kat renkleri (--kat-*) ve her iki temada okunan vurgu metni. */
const FLOOR_TONES = {
  3: '[--kat:var(--kat-3)] [--kat-metin:var(--odak-grafik)]',
  2: '[--kat:var(--kat-2)] [--kat-metin:var(--odak-vurgu-yesil)]',
  1: '[--kat:var(--kat-1)] [--kat-metin:var(--odak-vurgu-turuncu)]',
};
const BLOCK_TONES = { confirmed: 'bg-(--odak-dugme)', completed: 'bg-(--odak-yesil)' };

/** Kayıtlı müşteri adı 360° çekmecesini açar; yetki yoksa düz metin kalır. */
function CustomerLink({ customerId, role, onNavigate, children }) {
  if (!customerId || !onNavigate || !screenAccess(role, 'customers')) return children;
  return (
    <button type="button" className="ok-link" onClick={() => onNavigate('customers', { customerId, at: Date.now() })}>{children}</button>
  );
}

const activeAssignments = (rows, now) => rows.filter((a) => a.status === 'active' && Date.parse(a.endsAt) > now);

/** Seçili günde kattaki onaylı + tamamlanan rezervasyonların özeti. */
function floorSummary(floor, reservations, day) {
  const rows = reservations.filter((r) => r.floor === floor.no && r.startsAt.startsWith(day) && ['confirmed', 'completed'].includes(r.status));
  const capacity = floor.resources.reduce((s, t) => s + resourceIds(floor.no, t).length, 0);
  const hours = rows.reduce((s, r) => s + (Date.parse(r.endsAt) - Date.parse(r.startsAt)) / HOUR, 0);
  return { rows, capacity, used: new Set(rows.map((r) => r.resourceId)).size, rate: (hours / (capacity * 24)) * 100 };
}

const webRefOf = (r) => (r.idempotencyKey?.startsWith('WEB-') ? r.idempotencyKey.slice(4) : null);
const FEED_LIMITS = [5, 10];

/** Canlı akış: onay bekleyen web talepleri, diğer web kayıtları, sonra en yeni CRM rezervasyonları. */
function RecentReservationsFeed({ role, onNavigate, onShowAll }) {
  const { Reservations, Customers } = useStore();
  const canWrite = can(role, 'writeOperations');
  const web = useWebSync(store);
  const { run } = useAction(role);
  const [limit, setLimit] = useState(5);
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState('');
  const names = new Map(Customers.map((c) => [c.customerId, c.fullName]));
  const pending = (r) => Boolean(webRefOf(r) && web.pendingRefs.includes(webRefOf(r)));
  const isWeb = (r) => r.reservationId.startsWith('RSV-W');
  const tier = (r) => (pending(r) ? 0 : isWeb(r) ? 1 : 2);
  const rows = Reservations.map((r, i) => ({ r, i }))
    .sort((a, b) => (tier(a.r) - tier(b.r)) || (Date.parse(b.r.startsAt) - Date.parse(a.r.startsAt)) || (b.i - a.i))
    .slice(0, limit).map((x) => x.r);

  const decide = async (r, action) => {
    const ref = webRefOf(r);
    setBusy(r.reservationId);
    setMessage('');
    try {
      if (action === 'cancel') run(transitionReservation, { reservationId: r.reservationId, status: 'cancelled' }, 'İptal edildi');
      const res = await transitionWebReservation(ref, action);
      setMessage(res.ok ? (action === 'confirm' ? 'Web rezervasyonu onaylandı' : 'Web rezervasyonu reddedildi') : 'Web sunucusuna ulaşılamadı; işlem iletilemedi.');
      web.refresh();
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="ok-card min-w-0 max-w-full gap-2.5 py-3 print:hidden" aria-label="Son gelen rezervasyonlar">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-yesil/60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2 rounded-full bg-yesil" />
          </span>
          <h2 className="text-sm!">Son Gelen Rezervasyonlar</h2>
          {web.pendingRefs.length > 0 && (
            <span className="whitespace-nowrap rounded-full border border-turuncu/50 bg-turuncu/12 px-2 text-xs font-bold leading-5 text-[#c24100] dark:text-turuncu">
              {web.pendingRefs.length} onay bekliyor
            </span>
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
          <Button variant="outline" size="sm" className={COMPACT} onClick={onShowAll}>
            Tüm rezervasyonlar <ArrowDown className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[640px] border-collapse text-xs">
          <caption className="ok-sr-only">Son gelen rezervasyonlar</caption>
          <thead>
            <tr className="bg-foreground/[0.04] text-left text-muted-foreground">
              <th scope="col" className="px-3 py-1.5 font-semibold">Müşteri</th>
              <th scope="col" className="px-3 py-1.5 font-semibold">Alan / Masa</th>
              <th scope="col" className="px-3 py-1.5 font-semibold">Zaman</th>
              <th scope="col" className="px-3 py-1.5 font-semibold">Durum / İşlem</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const waiting = pending(r);
              const locked = busy === r.reservationId;
              return (
                <tr key={r.reservationId} className={cn('border-t border-border', waiting && 'bg-turuncu/6')}>
                  <td className="px-3 py-1.5">
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <CustomerAvatar id={r.customerId} name={names.get(r.customerId) ?? ''} />
                      <CustomerLink customerId={r.customerId} role={role} onNavigate={onNavigate}>{names.get(r.customerId)}</CustomerLink>
                      {isWeb(r) && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-yesil/40 bg-yesil/12 px-1.5 text-[10.5px] font-bold leading-4 text-(--odak-vurgu-yesil)">
                          <Globe className="size-3" aria-hidden="true" />Canlı Web
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-1.5">{`${floorLabel(r.floor)} · ${r.resourceId}`}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">{`${fmtDateTime(r.startsAt)}–${r.endsAt.slice(11, 16)}`}</td>
                  <td className="px-3 py-1.5">
                    {waiting ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-turuncu/50 bg-turuncu/12 px-2 font-bold leading-5 text-[#c24100] dark:text-turuncu">
                          <span className="size-1.5 rounded-full bg-turuncu" aria-hidden="true" />Yeni · Onay Bekliyor
                        </span>
                        {canWrite && (
                          <>
                            <Button size="sm" className={cn(COMPACT, ACCENT)} disabled={locked} onClick={() => decide(r, 'confirm')}>
                              <Check className="size-3.5" aria-hidden="true" />Onayla
                            </Button>
                            <Button size="sm" variant="outline" className={COMPACT} disabled={locked} onClick={() => decide(r, 'cancel')}>
                              <X className="size-3.5" aria-hidden="true" />Reddet
                            </Button>
                          </>
                        )}
                      </span>
                    ) : <StatusBadge status={r.status} />}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-center text-muted-foreground">Henüz rezervasyon yok.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Building({ day, selected, onSelect, onPickResource }) {
  const { Reservations, LockerAssignments, Customers } = useStore();
  const [failed, setFailed] = useState(false);
  const show3d = !failed && hasWebGL();
  const now = appNow();
  const nowMs = Date.parse(now);
  const activeLockers = activeAssignments(LockerAssignments, nowMs);
  const lockers = new Set(activeLockers.map((a) => a.lockerNo));
  const endingLockers = new Set(activeLockers.filter((a) => Date.parse(a.endsAt) - nowMs <= ENDING_SOON).map((a) => a.lockerNo));
  const today = day === now.slice(0, 10);
  const when = today ? 'şu an' : 'gün boyu';
  // Bugün için anlık, başka bir gün için gün boyu doluluk; 3D ve kartlar aynı kümeyi kullanır.
  const floors = [...FLOORS].reverse().map((floor) => {
    const s = floorSummary(floor, Reservations, day);
    const taken = new Set(s.rows
      .filter((r) => !today || (Date.parse(r.startsAt) <= nowMs && Date.parse(r.endsAt) > nowMs))
      .map((r) => r.resourceId));
    return { ...floor, ...s, taken, rateText: s.rate.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) };
  });
  const taken = new Set(floors.flatMap((f) => [...f.taken]));
  const busyDetails = new Map();
  const names = new Map(Customers.map((c) => [c.customerId, c.fullName]));
  floors.forEach((f) => f.rows.forEach((r) => {
    if (!taken.has(r.resourceId) || busyDetails.has(r.resourceId)) return;
    if (today && !(Date.parse(r.startsAt) <= nowMs && Date.parse(r.endsAt) > nowMs)) return;
    busyDetails.set(r.resourceId, { name: names.get(r.customerId) ?? r.customerId, range: `${r.startsAt.slice(11, 16)}–${r.endsAt.slice(11, 16)}` });
  }));
  const current = floors.find((f) => f.no === selected);

  return (
    <div className={cn('grid gap-3', show3d && 'xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] print:grid-cols-1')}>
      {show3d && (
        <Card className="min-w-0 gap-3 py-4 print:hidden">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 px-4">
            <h2 className="text-sm!">Canlı 3D kat görünümü</h2>
            <Badge variant="outline">{fmtDate(`${day}T12:00:00+03:00`)} · {when}</Badge>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col px-4">
            <SceneBoundary onError={() => setFailed(true)}>
              <Suspense fallback={<p className="grid h-[300px] place-items-center text-sm text-muted-foreground md:h-[380px] xl:h-auto xl:min-h-[380px] xl:flex-1" role="status">3D görünüm yükleniyor…</p>}>
                <Building3DScene className="h-[300px] md:h-[380px] xl:h-auto xl:min-h-[380px] xl:flex-1"
                  viewMode={selected || 'all'} onSelectFloor={(next) => onSelect(next === 'all' ? 0 : next)}
                  onPickResource={onPickResource}
                  onError={() => setFailed(true)} live={{ taken, lockers, endingLockers, busyDetails }}
                  distribution={floors.map((f) => ({ no: f.no, title: f.name.replace(' - ', ' · ').replace(' ve ', ' & '), shareText: `%${f.rateText}` }))}
                  label={`Odak 10,5 binasının 3D maketi: ${current ? current.name : 'üç kat'}. Sürükleyerek döndürün.`} />
              </Suspense>
            </SceneBoundary>
          </CardContent>
        </Card>
      )}
      <ol className="grid h-full min-w-0 grid-rows-3 gap-2" aria-label="Kat kartları">
        {floors.map((floor) => {
          const free = (type) => resourceIds(floor.no, type).filter((id) => !floor.taken.has(id));
          const freeRooms = free('grup_odasi');
          const side = {
            3: [LOCKER_IDS.length - lockers.size, `boş dolap · ${lockers.size} dolu`],
            2: [freeRooms.length, `${when} boş grup odası`, freeRooms.join(', ') || 'yok'],
            1: [free('masa').length, `${when} boş konuşmalı masa`],
          }[floor.no];
          const Icon = FLOOR_ICONS[floor.no];
          return (
            <li key={floor.no} className="min-h-0">
              <button type="button" aria-pressed={selected === floor.no} onClick={() => onSelect(selected === floor.no ? 0 : floor.no)}
                className={cn('ok-press-soft grid h-full w-full grid-cols-[62px_minmax(0,1fr)] overflow-hidden rounded-xl border border-border bg-card text-left shadow-xs hover:border-(--kat-metin) sm:grid-cols-[62px_minmax(0,1fr)_184px]',
                  'aria-pressed:border-(--kat-metin) aria-pressed:bg-(--kat-metin)/8 aria-pressed:ring-1 aria-pressed:ring-(--kat-metin)', FLOOR_TONES[floor.no])}>
                <span className="row-span-2 grid place-content-center justify-items-center gap-1 bg-(--kat) text-white dark:text-[#070f1d] sm:row-span-1" aria-hidden="true">
                  <Icon className="size-6" />
                  <span className="rounded-full bg-white/22 px-2 py-px text-[10.5px] font-bold leading-4 tracking-wide tabular-nums dark:bg-black/15">{floor.code}</span>
                </span>
                <span className="grid min-w-0 content-center gap-1.5 px-4 py-3">
                  <h2>{floor.name}</h2>
                  <span className="text-xs text-muted-foreground">{floor.detail}{floor.no === 2 && ' · 30 kişilik deneme'}</span>
                  <span className="block h-1.5 max-w-md overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                    <i className="block h-full rounded-full bg-(--kat)" style={{ width: `${Math.min(100, floor.rate)}%` }} />
                  </span>
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs tabular-nums">
                    <strong className="whitespace-nowrap text-[13px]">Doluluk %{floor.rateText}</strong>
                    <span className="whitespace-nowrap text-muted-foreground">{floor.used}/{floor.capacity} kaynak</span>
                    <span className="whitespace-nowrap text-muted-foreground">{floor.rows.length} aktif rezervasyon</span>
                  </span>
                </span>
                <span className="grid min-w-0 content-center border-t border-border px-4 py-3 text-xs text-muted-foreground sm:border-l sm:border-t-0">
                  <strong className="text-2xl leading-8 tabular-nums text-(--kat-metin)">{side[0]}</strong>
                  <span>{side[1]}</span>
                  {side[2] && <span className="tabular-nums">{side[2]}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Canvas CSS değişkeni okuyamaz; kat renkleri temaya göre burada seçilir (odak-theme.css --kat-* ile aynı). */
const subscribeTheme = (notify) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ['data-odak-theme'] });
  return () => observer.disconnect();
};
const useDark = () => useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.odakTheme === 'dark');

const NIGHT_COLOR = '#ee5406';
/** [gündüz teması, gece teması]. Zemin Kat turuncusu gece dilimlerinden ayrışsın diye gündüzde yarı saydam. */
const DAY_COLORS = {
  0: ['#0f3d6e', '#4a90d9'],
  1: ['rgba(238, 84, 6, 0.45)', 'rgba(238, 84, 6, 0.5)'],
  2: ['#1f5a48', '#34b388'],
  3: ['#0f3d6e', '#60a5fa'],
};
const AXIS = { tick: { fill: 'var(--muted-foreground)', fontSize: 11 }, tickLine: false, axisLine: false };
const monthTitle = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const DENSITY_TITLE = '24 Saatlik Yoğunluk (00.00–23.00)';
const VIEWS = [['clock', 'Saat Kadranı'], ['bars', 'Sütun']];

function HourTip({ active, payload }) {
  const row = active && payload?.[0]?.payload;
  if (!row) return null;
  return (
    <div className="grid gap-0.5 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <span className="font-semibold text-muted-foreground">{row.label} · {row.isNight ? 'Gece' : 'Gündüz'}</span>
      <strong className="text-base font-bold tabular-nums">{row.count.toLocaleString('tr-TR')} başlangıç</strong>
    </div>
  );
}

/** 00.00 tepede, saat yönünde 24 dilim; arkadaki iz gece saatlerini boşken de gösterir. */
function clockOption(rows, dayColor, dark) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const series = { type: 'bar', coordinateSystem: 'polar', barCategoryGap: '10%', barGap: '-100%' };
  return {
    polar: { radius: ['32%', '82%'] },
    angleAxis: {
      type: 'category', data: rows.map((r) => r.label.slice(0, 2)), startAngle: 97.5,
      axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false },
      axisLabel: {
        interval: 0, margin: 6, fontSize: 11,
        formatter: (v) => (Number(v) % 6 ? v : `{main|${v}}`),
        rich: { main: { fontSize: 13, fontWeight: 800, color: dark ? '#f4f7fb' : '#18222f' } },
      },
    },
    radiusAxis: { type: 'value', max, axisLine: { show: false }, axisLabel: { show: false }, splitLine: { show: false } },
    tooltip: {
      trigger: 'item', confine: true,
      formatter: ({ dataIndex }) => {
        const r = rows[dataIndex];
        return `${r.label} · ${r.isNight ? 'Gece' : 'Gündüz'}<br/><strong>${r.count.toLocaleString('tr-TR')}</strong> başlangıç`;
      },
    },
    series: [
      {
        ...series, silent: true, animation: false,
        data: rows.map((r) => ({
          value: max,
          itemStyle: { color: r.isNight ? 'rgba(238, 84, 6, 0.16)' : dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(24, 34, 47, 0.05)' },
        })),
      },
      {
        ...series, z: 3,
        data: rows.map((r) => ({
          value: r.count,
          itemStyle: {
            color: r.isNight ? NIGHT_COLOR : dayColor, borderRadius: 3,
            ...(r.isNight && dark ? { shadowBlur: 10, shadowColor: 'rgba(238, 84, 6, 0.7)' } : {}),
          },
        })),
      },
    ],
  };
}

/** Seçili ayın saatlik yoğunluğu; bina kesitinde seçilen kata göre süzülür. */
function DensityChart({ day, floor, animate }) {
  const data = useStore();
  const dark = useDark();
  const [view, setView] = useState('clock');
  const [year, month] = day.split('-').map(Number);
  const rows = computeHourlyDensity(data, {
    from: `${day.slice(0, 7)}-01`, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10), floor,
  });
  const total = rows.reduce((s, r) => s + r.count, 0);
  const night = rows.reduce((s, r) => s + (r.isNight ? r.count : 0), 0);
  const peak = rows.reduce((best, r) => (r.count > best.count ? r : best), rows[0]);
  const scope = floor ? FLOORS.find((f) => f.no === floor).name : 'Tüm katlar';
  const dayColor = DAY_COLORS[floor][dark ? 1 : 0];

  return (
    <Card className="min-w-0 gap-3">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="text-sm!">{DENSITY_TITLE}</h2>
          <p className="text-xs text-muted-foreground">
            {monthTitle.format(new Date(Date.UTC(year, month - 1, 1)))} · {scope} · {floor ? 'rezervasyon başlangıçları' : 'rezervasyon ve giriş satışları'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {total > 0 && (
            <>
              <Badge variant="outline">Zirve saat {peak.label}</Badge>
              <Badge variant="outline">Gece payı %{((night / total) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</Badge>
            </>
          )}
          <div className="flex gap-0.5 rounded-lg bg-foreground/6 p-0.5" role="group" aria-label="Grafik görünümü">
            {VIEWS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
                className="h-7 rounded-md px-2.5 text-xs font-semibold text-muted-foreground aria-pressed:bg-card aria-pressed:font-bold aria-pressed:text-foreground aria-pressed:shadow-sm dark:aria-pressed:bg-white/12">
                {label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {total > 0 ? (
          <>
            {view === 'clock' ? (
              <div className="relative mx-auto w-full max-w-md">
                <EChart option={clockOption(rows, dayColor, dark)} height={360} animate={animate} label={`${DENSITY_TITLE} saat kadranı, ${scope}`} />
                <div className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center text-center" aria-hidden="true">
                  <strong className="text-2xl leading-7 tabular-nums"><AnimatedNumber value={total} /></strong>
                  <span className="text-[11px] text-muted-foreground">başlangıç</span>
                </div>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={208}>
                <BarChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} title={`${DENSITY_TITLE}, ${scope}`} barCategoryGap={2}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={8} {...AXIS} />
                  <YAxis width={32} allowDecimals={false} {...AXIS} />
                  <Tooltip content={<HourTip />} cursor={{ fill: 'var(--muted)', opacity: 0.5 }} />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={animate} animationDuration={450} animationEasing="ease-out">
                    {rows.map((r) => <Cell key={r.hour} fill={r.isNight ? NIGHT_COLOR : dayColor} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
            <ul className="ok-legend justify-center">
              <li><i style={{ background: NIGHT_COLOR }} aria-hidden="true" />Gece 23.00–07.00</li>
              <li><i style={{ background: dayColor }} aria-hidden="true" />Gündüz 07.00–23.00</li>
            </ul>
            <table className="ok-sr-only">
              <caption>{DENSITY_TITLE}, {scope}</caption>
              <thead><tr><th scope="col">Saat</th><th scope="col">Başlangıç sayısı</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.hour}><th scope="row">{r.label}</th><td>{r.count}</td></tr>)}</tbody>
            </table>
          </>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">Bu ay ve katta kayıt yok.</p>
        )}
      </CardContent>
    </Card>
  );
}

/** 1. Kat (floor 2) grup odaları: seçili günün 08.00–24.00 doluluk şeridi. */
function RoomStrip({ role, day, onPick }) {
  const { Reservations: rows, Customers } = useStore();
  const names = new Map(Customers.map((c) => [c.customerId, c.fullName]));
  const writable = can(role, 'writeOperations');
  const from = Date.parse(`${day}T${hh(STRIP_START)}:00+03:00`);
  const span = STRIP_HOURS.length * HOUR;
  const taken = rows.filter((r) => r.floor === 2 && r.resourceType === 'grup_odasi' && ['confirmed', 'completed'].includes(r.status));
  const visible = taken.filter((r) => Date.parse(r.startsAt) < from + span && Date.parse(r.endsAt) > from);
  const early = taken.filter((r) => r.startsAt.startsWith(day) && Date.parse(r.startsAt) < from).length;

  return (
    <section className="ok-card">
      <div className="ok-section-head">
        <h2>Grup odaları saat şeridi · {fmtDate(`${day}T12:00:00+03:00`)}</h2>
        <ul className="ok-legend">
          <li><i className={BLOCK_TONES.confirmed} aria-hidden="true" />Onaylı</li>
          <li><i className={BLOCK_TONES.completed} aria-hidden="true" />Tamamlandı</li>
        </ul>
      </div>
      <p className="ok-muted">
        {writable ? 'Boş bir saate tıklayarak rezervasyon açın.' : 'Salt okunur görünüm.'}
        {early > 0 && ` ${early} rezervasyon ${hh(STRIP_START)} öncesinde başlıyor; tam saati aşağıdaki tabloda.`}
      </p>
      <div className="overflow-x-auto">
        <div className="grid min-w-[880px] gap-1.5 pb-1">
          <div className="grid grid-cols-[72px_minmax(0,1fr)]" aria-hidden="true">
            <span className="sticky left-0 z-[1] bg-card" />
            <div className="grid grid-cols-16">
              {STRIP_HOURS.map((h) => <span key={h} className="text-[11px] tabular-nums text-muted-foreground">{hh(h)}</span>)}
            </div>
          </div>
          {resourceIds(2, 'grup_odasi').map((room) => {
            const own = visible.filter((r) => r.resourceId === room);
            return (
              <div key={room} className="grid grid-cols-[72px_minmax(0,1fr)]">
                <strong className="sticky left-0 z-[1] flex items-center bg-card text-xs">{room}</strong>
                <div className="relative grid grid-cols-16 overflow-hidden rounded-md border border-foreground/15">
                  {STRIP_HOURS.map((h, i) => {
                    const start = from + i * HOUR;
                    const busy = own.some((r) => Date.parse(r.startsAt) < start + HOUR && Date.parse(r.endsAt) > start);
                    return (
                      <button key={h} type="button" disabled={busy || !writable}
                        className="h-11 border-l border-foreground/10 transition-colors first:border-l-0 enabled:hover:bg-turuncu/20 focus-visible:bg-turuncu/20 disabled:cursor-default"
                        aria-label={`${room} ${hh(h)} ${busy ? 'dolu' : 'boş'}`}
                        onClick={() => onPick({ floor: 2, resourceType: 'grup_odasi', resourceId: room, from: hh(h), to: h + 2 >= 24 ? '23:59' : hh(h + 2) })} />
                    );
                  })}
                  {own.map((r) => {
                    const start = Math.max(Date.parse(r.startsAt), from);
                    const end = Math.min(Date.parse(r.endsAt), from + span);
                    const time = `${r.startsAt.slice(11, 16)}–${r.endsAt.slice(11, 16)}`;
                    const text = `${names.get(r.customerId)} · ${time} · ${STATUS_LABELS[r.status]}`;
                    return (
                      <div key={r.reservationId} title={text} aria-label={text} role="img"
                        className={cn('absolute inset-y-0.5 grid content-center overflow-hidden whitespace-nowrap rounded-[5px] border border-card px-1.5 text-[11px] font-bold leading-4 text-white', BLOCK_TONES[r.status])}
                        style={{ left: `${((start - from) / span) * 100}%`, width: `${((end - start) / span) * 100}%` }}>
                        <span className="truncate">{names.get(r.customerId)}</span>
                        <small className="truncate text-[11px]! font-medium">{time}</small>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

const FLOOR_PILLS = [[3, '2. Kat · Derin Odak'], [2, '1. Kat · Üretim & Sınav'], [1, 'Zemin · Kafe & Bahçe']];
const DURATIONS = [1, 2, 3, 4];
const PILL = 'h-8 rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground enabled:hover:border-(--odak-bakir) aria-pressed:border-(--odak-bakir) aria-pressed:bg-(--odak-bakir) aria-pressed:text-white';

/** Başlangıca n saat ekler; gün sonunu (23:59) aşmaz. */
const plusHours = (from, n) => {
  const [h, m] = from.split(':').map(Number);
  const total = h * 60 + m + n * 60;
  return total >= 1440 ? '23:59' : `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

function ReservationForm({ role, day, floor: initialFloor, preset, onDone, onCancel }) {
  const { Customers } = useStore();
  const { run, notice, clear } = useAction(role);
  const [key] = useState(newIdempotencyKey);
  const floor0 = initialFloor || 3;
  const [form, setForm] = useState({
    customerId: '', floor: floor0, resourceType: FLOORS.find((f) => f.no === floor0).resources[0],
    resourceId: '', day, from: '14:00', to: '16:00', channel: 'Resepsiyon', ...preset,
  });
  const set = (patch) => { clear(); setForm({ ...form, ...patch }); };
  const customer = Customers.find((c) => c.customerId === form.customerId);
  // Müşteri kaydından önceye rezervasyon yazılamaz: müşteri seçilince gün ve saat, kayıt anından sonraya kaydırılır.
  const chooseCustomer = (customerId) => {
    const c = Customers.find((x) => x.customerId === customerId);
    const patch = { customerId };
    if (c && Date.parse(`${form.day}T${form.from}:00+03:00`) < Date.parse(c.createdAt)) {
      const hour = Number(c.createdAt.slice(11, 13)) + 1;
      const nextDay = hour > 21;
      const day = nextDay ? new Date(Date.parse(`${c.createdAt.slice(0, 10)}T12:00:00+03:00`) + 24 * HOUR).toISOString().slice(0, 10) : c.createdAt.slice(0, 10);
      const from = nextDay ? '09:00' : `${String(hour).padStart(2, '0')}:00`;
      const span = Math.max(1, Math.round((Number(form.to.slice(0, 2)) - Number(form.from.slice(0, 2))) || 1));
      Object.assign(patch, { day, from, to: plusHours(from, span), resourceId: '' });
    }
    set(patch);
  };
  const beforeSignup = Boolean(customer) && Date.parse(`${form.day}T${form.from}:00+03:00`) < Date.parse(customer.createdAt);
  const floor = FLOORS.find((f) => f.no === form.floor);
  const ids = resourceIds(form.floor, form.resourceType);
  const busy = useBusyResources(form.day, form.from, form.to);
  const validRange = Boolean(form.from && form.to && form.from < form.to);
  // Dolu ya da bu kata ait olmayan seçim sayılmaz.
  const resourceId = ids.includes(form.resourceId) && !busy.has(form.resourceId) ? form.resourceId : '';

  const minutes = validRange ? (Number(form.to.slice(0, 2)) * 60 + Number(form.to.slice(3)) - Number(form.from.slice(0, 2)) * 60 - Number(form.from.slice(3))) : 0;
  const hours = Number((minutes / 60).toFixed(1)).toLocaleString('tr-TR');
  const summary = `Seçili: ${floorTitle(form.floor)} · ${resourceId ? `${resourceZone(resourceId)} · ${resourceId}` : 'kaynak seçilmedi'} · ${form.day.split('-').reverse().join('.')} ${form.from}–${form.to}${validRange ? ` (${hours} sa)` : ''}`;

  const submit = (e) => {
    e.preventDefault();
    if (!resourceId || !validRange) return;
    const { from, to, day: date, ...rest } = form;
    const response = run(createReservation, {
      ...rest, resourceId, startsAt: `${date}T${from}:00+03:00`, endsAt: `${date}T${to}:00+03:00`,
    }, 'Rezervasyon oluşturuldu', key);
    if (response.ok) onDone(`Rezervasyon oluşturuldu: ${response.data.reservationId}`);
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      <CustomerPicker customers={Customers} value={form.customerId} onChange={chooseCustomer} />
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Kat">
        {FLOOR_PILLS.map(([no, label]) => (
          <button key={no} type="button" className={PILL} aria-pressed={form.floor === no}
            onClick={() => set({ floor: no, resourceType: FLOORS.find((f) => f.no === no).resources[0], resourceId: '' })}>{label}</button>
        ))}
        {floor.resources.length > 1 && (
          <span className="ml-1 flex flex-wrap items-center gap-1.5 border-l border-border pl-2.5" role="group" aria-label="Kaynak türü">
            {floor.resources.map((t) => (
              <button key={t} type="button" className={PILL} aria-pressed={form.resourceType === t}
                onClick={() => set({ resourceType: t, resourceId: '' })}>{TYPE_LABELS[t]} ({resourceIds(form.floor, t).length})</button>
            ))}
          </span>
        )}
      </div>
      <div className="ok-field-pair">
        <label className="ok-field">Gün
          <input type="date" required min={(customer?.createdAt ?? DATA_PERIOD.start).slice(0, 10)} max={DATA_PERIOD.end.slice(0, 10)}
            value={form.day} onChange={(e) => set({ day: e.target.value })} />
        </label>
        <label className="ok-field">Başlangıç<input type="time" required value={form.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="ok-field">Bitiş<input type="time" required value={form.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="ok-field">Kanal
          <select value={form.channel} onChange={(e) => set({ channel: e.target.value })}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Hızlı süre">
        <span className="text-xs font-bold">Süre</span>
        {DURATIONS.map((n) => (
          <button key={n} type="button" className={PILL} disabled={!form.from} aria-pressed={form.to === plusHours(form.from, n)}
            onClick={() => set({ to: plusHours(form.from, n) })}>{n} sa</button>
        ))}
      </div>
      <ResourceSeatMap floor={form.floor} resourceType={form.resourceType} day={form.day} from={form.from} to={form.to}
        value={resourceId} onChange={(id) => set({ resourceId: id })} />
      <p className="ok-muted">Ücretli oda/deneme satışı Satış &amp; Üyelikler ekranından girilir.</p>
      {beforeSignup && (
        <p className="ok-muted" role="status">
          {customer.fullName} {fmtDateTime(customer.createdAt)} tarihinde kayıt oldu; rezervasyon bu andan sonra başlamalı.
        </p>
      )}
      {notice}
      <p className="rounded-lg bg-foreground/[0.05] px-3 py-1.5 text-xs font-semibold" role="status" aria-live="polite">{summary}</p>
      <div className="ok-actions">
        <Button type="submit" disabled={!form.customerId || !resourceId || !validRange || beforeSignup}>Rezervasyonu oluştur</Button>
        <Button variant="outline" onClick={onCancel}>Vazgeç</Button>
      </div>
    </form>
  );
}

function Reservations({ role, day, floor, onFloor, onNavigate, request, onRequestHandled }) {
  const canWrite = can(role, 'writeOperations');
  const { Reservations: rows, Customers } = useStore();
  const { run, notice, clear } = useAction(role);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [onlyDay, setOnlyDay] = useState(true);
  const [creating, setCreating] = useState(null); // null | ön-dolu alanlar
  const [message, setMessage] = useState('');
  const names = new Map(Customers.map((c) => [c.customerId, c.fullName]));
  const now = Date.parse(appNow());
  const webSync = useWebSync(store);
  const webRef = (r) => (r.idempotencyKey?.startsWith('WEB-') ? r.idempotencyKey.slice(4) : null);

  const confirmWeb = async (ref) => {
    clear();
    const res = await transitionWebReservation(ref, 'confirm');
    if (res.ok) {
      setMessage('Web rezervasyonu onaylandı');
      webSync.refresh();
    } else {
      setMessage('Web sunucusuna ulaşılamadı; onay iletilemedi.');
    }
  };

  // 3D maketten gelen "bu kaynağı rezerve et" isteği.
  useEffect(() => {
    if (!request) return;
    clear();
    setMessage('');
    setCreating(request);
    onRequestHandled();
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  const isPendingWeb = (r) => Boolean(webRef(r) && webSync.pendingRefs.includes(webRef(r)));

  const q = lower(query);
  const filtered = rows
    .filter((r) => (!floor || r.floor === floor) && (!type || r.resourceType === type) && (!status || r.status === status)
      && (!onlyDay || isPendingWeb(r) || r.startsAt.startsWith(day))
      && (lower(r.reservationId).includes(q) || lower(names.get(r.customerId)).includes(q) || lower(r.resourceId).includes(q)))
    .sort((a, b) => (Number(isPendingWeb(b)) - Number(isPendingWeb(a))) || (Date.parse(b.startsAt) - Date.parse(a.startsAt)));

  const move = (r, next, label) => {
    setMessage('');
    const linked = next === 'cancelled' && r.orderId ? ` · Bağlı sipariş ${r.orderId}: iade gerekiyorsa Satış ekranından yapın.` : '';
    const response = run(transitionReservation, { reservationId: r.reservationId, status: next }, `${r.reservationId}: ${label}${linked}`);
    const ref = webRef(r);
    if (next === 'cancelled' && ref && response?.ok !== false) {
      transitionWebReservation(ref, 'cancel').then(() => webSync.refresh());
    }
  };

  const dirty = Boolean(query || floor || type || status || !onlyDay);
  const resetFilters = () => { setQuery(''); onFloor(0); setType(''); setStatus(''); setOnlyDay(true); };

  const columns = [
    { key: 'reservationId', label: 'No' },
    { key: 'customerId', label: 'Müşteri', sortValue: (r) => names.get(r.customerId), render: (r) => (
      <span className="flex items-center gap-2">
        <CustomerAvatar id={r.customerId} name={names.get(r.customerId) ?? ''} />
        <CustomerLink customerId={r.customerId} role={role} onNavigate={onNavigate}>{names.get(r.customerId)}</CustomerLink>
      </span>
    ) },
    { key: 'resourceId', label: 'Kaynak', sortValue: (r) => `${r.floor} · ${r.resourceId}`, render: (r) => `${floorLabel(r.floor)} · ${r.resourceId}` },
    { key: 'startsAt', label: 'Zaman', sortValue: (r) => Date.parse(r.startsAt), render: (r) => `${fmtDateTime(r.startsAt)}–${r.endsAt.slice(11, 16)}` },
    { key: 'status', label: 'Durum', sortValue: (r) => (isPendingWeb(r) ? 'Onay Bekliyor' : STATUS_LABELS[r.status]), render: (r) => (isPendingWeb(r)
      ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-turuncu/50 bg-turuncu/12 px-2 text-xs font-bold leading-5 text-[#c24100] dark:text-turuncu">
        <span className="size-1.5 rounded-full bg-turuncu" aria-hidden="true" />Onay Bekliyor
      </span>
      : <StatusBadge status={r.status} />) },
    {
      key: 'actions', label: 'İşlem', render: (r) => {
        if (!canWrite || r.status !== 'confirmed') return '—';
        const early = Date.parse(r.startsAt) > now;
        const hint = early ? 'Rezervasyon saati henüz gelmedi' : undefined;
        return (
          <span className="flex items-center gap-1" title={hint}>
            {isPendingWeb(r) && (
              <Button size="sm" className={cn(COMPACT, ACCENT)} title="Web rezervasyonunu sunucuda onayla" onClick={() => confirmWeb(webRef(r))}>Web Onayla</Button>
            )}
            <Button size="sm" className={COMPACT} disabled={early} onClick={() => move(r, 'completed', 'tamamlandı')}>Tamamla</Button>
            <Button size="sm" className={cn(COMPACT, ACCENT)} disabled={early} onClick={() => move(r, 'no_show', 'gelmedi olarak işaretlendi')}>Gelmedi</Button>
            <Button variant="outline" size="sm" className={COMPACT} onClick={() => move(r, 'cancelled', 'iptal edildi')}>İptal Et</Button>
          </span>
        );
      },
    },
  ];

  return (
    <>
    <RoomStrip role={role} day={day} onPick={(preset) => { clear(); setMessage(''); setCreating(preset); }} />
    <section className="ok-card ok-dense">
      <SearchFilterBar query={query} onQueryChange={setQuery} placeholder="No veya müşteri ara"
        filters={[
          { id: 'floor', label: 'Kat', value: floor || '', options: FLOORS.map((f) => [f.no, floorTitle(f.no)]), onChange: (v) => onFloor(Number(v)) },
          { id: 'type', label: 'Kaynak', value: type, options: STATUS.resourceType.map((t) => [t, TYPE_LABELS[t]]), onChange: setType },
          { id: 'status', label: 'Durum', value: status, options: STATUS.reservation.map((s) => [s, STATUS_LABELS[s]]), onChange: setStatus },
        ]}
        extra={<label className="ok-switch whitespace-nowrap"><input type="checkbox" checked={onlyDay} onChange={(e) => setOnlyDay(e.target.checked)} />Yalnız seçili gün</label>}
        compactReset onReset={dirty ? resetFilters : undefined}
        actions={canWrite ? (
          <Button onClick={() => { clear(); setMessage(''); setCreating({}); }}>
            <Plus className="size-3.5" aria-hidden="true" /> Yeni rezervasyon
          </Button>
        ) : undefined} />
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      {!creating && notice}
      <DataTable resetKey={`${query}|${floor}|${type}|${status}|${onlyDay}|${day}`} caption="Rezervasyonlar" columns={columns} rows={filtered} rowKey="reservationId"
        emptyTitle="Eşleşen rezervasyon yok" emptyText="Günü veya filtreleri değiştirin." />
      <Modal wide open={Boolean(creating)} title="Yeni rezervasyon" onClose={() => setCreating(null)}>
        {creating && <ReservationForm role={role} day={day} floor={floor} preset={creating} onCancel={() => setCreating(null)} onDone={(text) => { setCreating(null); setMessage(text); }} />}
      </Modal>
    </section>
    </>
  );
}

function Lockers({ role, onNavigate }) {
  const canWrite = can(role, 'writeOperations');
  const { LockerAssignments, Customers } = useStore();
  const { run, notice, clear } = useAction(role);
  const [selected, setSelected] = useState(null);
  const [customerId, setCustomerId] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);
  const now = Date.parse(appNow());
  const byLocker = new Map(activeAssignments(LockerAssignments, now).map((a) => [a.lockerNo, a]));
  const current = selected && byLocker.get(selected);
  const holder = current && maskCustomerForRole(Customers.find((c) => c.customerId === current.customerId), role);

  const endingSoon = (a) => Date.parse(a.endsAt) - now <= ENDING_SOON;
  const counters = [
    ['Dolu', byLocker.size, 'bg-(--odak-vurgu-yesil)'],
    ['Boş', LOCKER_IDS.length - byLocker.size, 'border border-(--odak-vurgu-yesil)'],
    ['7 günde bitiyor', [...byLocker.values()].filter(endingSoon).length, 'bg-turuncu'],
  ];

  const open = (no) => { clear(); setConfirming(false); setCustomerId(''); setKey(newIdempotencyKey()); setSelected(no); };

  return (
    <section className="ok-card">
      <h2>Şifreli dolap haritası · {LOCKER_IDS.length} dolap</h2>
      <dl className="grid grid-cols-3 gap-2 sm:gap-3">
        {counters.map(([label, value, dot]) => (
          <div key={label} className="flex min-w-0 flex-col justify-between gap-1 rounded-xl border border-border px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className={cn('size-2 shrink-0 rounded-full', dot)} aria-hidden="true" />{label}
            </dt>
            <dd className="text-2xl font-bold leading-8 tabular-nums"><AnimatedNumber value={value} /></dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(72px,1fr))] gap-2">
        {LOCKER_IDS.map((no) => {
          const a = byLocker.get(no);
          const ending = a && endingSoon(a);
          const tone = !a ? 'border-foreground/15 bg-transparent text-muted-foreground hover:border-(--odak-vurgu-yesil)'
            : ending ? 'border-turuncu bg-turuncu/12 text-foreground'
              : 'border-transparent bg-[#18222f] text-[#f4f7fb] dark:border-white/10 dark:bg-[#1d2d48]';
          const led = !a ? 'border border-(--odak-vurgu-yesil)'
            : ending ? 'bg-turuncu shadow-[0_0_8px_1px_#ee5406]'
              : 'bg-[#4ade9f] shadow-[0_0_7px_1px_rgb(74_222_159/0.7)]';
          return (
            <button key={no} type="button" onClick={() => open(no)}
              className={cn('ok-locker grid gap-2 rounded-xl border px-2 py-2 text-left text-xs font-bold tabular-nums', tone)}
              aria-label={`${no} ${a ? (ending ? 'dolu, 7 gün içinde bitiyor' : 'dolu') : 'müsait'}`}
              title={a ? `${a.customerId} · bitiş ${fmtDate(a.endsAt)}` : 'Müsait'}>
              <span className="flex items-center justify-between">
                <span className={cn('size-2 rounded-full', led)} aria-hidden="true" />
                {a ? <Lock className="size-3 opacity-70" aria-hidden="true" /> : <LockOpen className="size-3 opacity-60" aria-hidden="true" />}
              </span>
              {no}
            </button>
          );
        })}
      </div>
      <Modal wide={!current} open={Boolean(selected)} title={`Dolap ${selected ?? ''}`} onClose={() => setSelected(null)}>
        {selected && (
          <div className="ok-form">
            {current ? (
              <>
                <dl className="ok-dl">
                  <dt>Müşteri</dt><dd><CustomerLink customerId={holder.customerId} role={role} onNavigate={onNavigate}>{holder.fullName}</CustomerLink> · {holder.customerId}</dd>
                  <dt>Telefon</dt><dd>{holder.phone || '—'}</dd>
                  <dt>Başlangıç</dt><dd>{fmtDate(current.startsAt)}</dd>
                  <dt>Bitiş</dt><dd>{fmtDate(current.endsAt)}</dd>
                </dl>
                <p className="ok-muted">Boşaltma aboneliği iptal etmez; abonelik iptali Satış &amp; Üyelikler ekranındadır.</p>
                {notice}
                {!canWrite ? null : confirming ? (
                  <div className="ok-actions" role="group" aria-label="Boşaltma onayı"
                    onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setConfirming(false); } }}>
                    <strong className="text-[13px]">Emin misiniz?</strong>
                    <Button size="sm" className={ACCENT} aria-label={`Evet, ${selected} boşaltılsın`} onClick={() => {
                      setConfirming(false);
                      run(releaseLocker, { assignmentId: current.assignmentId }, `${selected} boşaltıldı`);
                    }}>Evet</Button>
                    <Button size="sm" variant="outline" autoFocus onClick={() => setConfirming(false)}>Vazgeç</Button>
                  </div>
                ) : (
                  <div><Button className={ACCENT} onClick={() => setConfirming(true)}>Boşalt</Button></div>
                )}
              </>
            ) : (
              <>
                <p><StatusBadge status="available" /> Dolap şu an boş.</p>
                {canWrite && (
                  <>
                    <CustomerPicker customers={Customers} value={customerId} onChange={(id) => { clear(); setCustomerId(id); }} />
                    <p className="ok-muted">Süren dolap aboneliği yoksa Aylık Şifreli Dolap satışı ve aboneliği de açılır.</p>
                    {notice}
                    <div>
                      <Button disabled={!customerId}
                        onClick={() => run(assignLocker, { customerId, lockerNo: selected }, `${selected} atandı`, key)}>Dolap Ata</Button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}

export default function Floors({ role, onNavigate, animate }) {
  // Canlı web rezervasyonları veri döneminin ötesine (2027) sarkabilir: bugünün +30 günü de seçilebilir.
  const maxDay = [DATA_PERIOD.end.slice(0, 10), new Date(Date.parse(appNow()) + 30 * 24 * HOUR).toISOString().slice(0, 10)].sort().at(-1);
  // Varsayılan gün gerçek bugün (İstanbul saati), veri aralığına sıkıştırılır.
  const [day, setDay] = useState(() => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return [DATA_PERIOD.start.slice(0, 10), maxDay, today].sort()[1];
  });
  const [floor, setFloor] = useState(0);
  const [tab, setTab] = useState('reservations');
  const [request, setRequest] = useState(null);
  const web = useWebSync(store);
  const listRef = useRef(null);
  const showAll = () => {
    setTab('reservations');
    setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  return (
    <div className="ok-stack min-w-0 max-w-full">
      <div className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Kat doluluğu, grup odaları ve şifreli dolaplar.</p>
        <div className="flex flex-wrap items-center gap-2">
          {web.connected && (
            <span className="flex items-center gap-1.5 rounded-full border border-border bg-card/70 py-1 pl-2.5 pr-1 text-xs font-semibold backdrop-blur-sm" role="status">
              <span className="size-1.5 rounded-full bg-yesil" aria-hidden="true" />
              Web bağlı · {web.count.toLocaleString('tr-TR')} kayıt
              {web.latestDay && web.latestDay !== day && (
                <button type="button" className="ok-link text-xs" onClick={() => setDay(web.latestDay)}>
                  <Globe className="mr-1 inline size-3" aria-hidden="true" />Son web kaydına git
                </button>
              )}
              <button type="button" onClick={web.refresh} disabled={web.syncing} aria-label="Web rezervasyonlarını yenile" title="Yenile"
                className="grid size-6 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground disabled:cursor-wait">
                <RefreshCw className={cn('size-3.5', web.syncing && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
              </button>
            </span>
          )}
          <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">Gün
            <Input type="date" className="h-9 w-40 rounded-md border border-input bg-card py-0 text-foreground" value={day}
              min={DATA_PERIOD.start.slice(0, 10)} max={maxDay}
              onChange={(e) => e.target.value && setDay(e.target.value)} />
          </label>
        </div>
      </div>
      <RecentReservationsFeed role={role} onNavigate={onNavigate} onShowAll={showAll} />
      <Building day={day} selected={floor} onSelect={setFloor}
        onPickResource={can(role, 'writeOperations') ? (resource) => {
          setTab('reservations');
          const now = appNow();
          const from = `${now.slice(11, 13)}:00`;
          setRequest({
            floor: resource.floor, resourceType: resource.resourceType, resourceId: resource.id, day,
            ...(day === now.slice(0, 10) ? { from, to: plusHours(from, 2) } : {}),
          });
        } : undefined} />
      <DensityChart day={day} floor={floor} animate={animate} />
      <div ref={listRef} className="scroll-mt-4" />
      <Tabs label="Rezervasyon ve dolap" value={tab} onValueChange={setTab} tabs={[
        { id: 'reservations', label: 'Rezervasyonlar', content: <Reservations role={role} day={day} floor={floor} onFloor={setFloor} onNavigate={onNavigate} request={request} onRequestHandled={() => setRequest(null)} /> },
        { id: 'lockers', label: 'Şifreli Dolap Haritası', content: <Lockers role={role} onNavigate={onNavigate} /> },
      ]} />
    </div>
  );
}
