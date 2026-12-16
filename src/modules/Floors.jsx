import { useState } from 'react';
import { Lock, LockOpen, Plus } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { CustomerPicker } from '../components/CustomerPicker.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Modal } from '../components/Modal.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { fmtDate, fmtDateTime } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import { assignLocker, createReservation, newIdempotencyKey, releaseLocker, transitionReservation } from '../services/crmActions.js';
import { appNow } from '../services/clock.js';
import { maskCustomerForRole } from '../domain/rules.js';
import { can, screenAccess } from '../domain/roles.js';
import { CHANNELS, DATA_PERIOD, FLOORS, LOCKER_IDS, resourceIds } from '../domain/constants.js';
import { STATUS } from '../domain/schema.js';
import { computeHourlyDensity } from '../domain/kpis.js';

const TYPE_LABELS = { masa: 'Masa', grup_odasi: 'Grup odası', deneme: 'Deneme' };
const STATUS_LABELS = { confirmed: 'Onaylı', completed: 'Tamamlandı', cancelled: 'İptal', no_show: 'Gelmedi' };
const HOUR = 3_600_000;
const ENDING_SOON = 7 * 24 * HOUR;
const STRIP_START = 8;
const STRIP_HOURS = Array.from({ length: 24 - STRIP_START }, (_, i) => STRIP_START + i);
const hh = (hour) => `${String(hour).padStart(2, '0')}:00`;

const ACCENT = 'bg-(--odak-bakir) text-white hover:bg-(--odak-bakir)/90';
const COMPACT = 'h-7 px-2 text-xs';
/** Kat renkleri: omurga zemini ve her iki temada okunan vurgu metni. */
const FLOOR_TONES = {
  3: '[--kat:var(--odak-dugme)] [--kat-metin:var(--odak-grafik)]',
  2: '[--kat:var(--odak-yesil)] [--kat-metin:var(--odak-vurgu-yesil)]',
  1: '[--kat:var(--odak-bakir)] [--kat-metin:var(--odak-vurgu-turuncu)]',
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

function Building({ day, selected, onSelect }) {
  const { Reservations, LockerAssignments } = useStore();
  const now = appNow();
  const lockersFull = new Set(activeAssignments(LockerAssignments, Date.parse(now)).map((a) => a.lockerNo)).size;
  const today = day === now.slice(0, 10);
  const when = today ? 'şu an' : 'gün boyu';
  return (
    <ol className="grid gap-1.5" aria-label="Üç katlı bina kesiti">
      {[...FLOORS].reverse().map((floor) => {
        const s = floorSummary(floor, Reservations, day);
        // Bugün için anlık, başka bir gün için gün boyu boşluk.
        const taken = new Set(s.rows
          .filter((r) => !today || (Date.parse(r.startsAt) <= Date.parse(now) && Date.parse(r.endsAt) > Date.parse(now)))
          .map((r) => r.resourceId));
        const free = (type) => resourceIds(floor.no, type).filter((id) => !taken.has(id));
        const freeRooms = free('grup_odasi');
        const rate = s.rate.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
        const side = {
          3: [LOCKER_IDS.length - lockersFull, `boş dolap · ${lockersFull} dolu`],
          2: [freeRooms.length, `${when} boş grup odası`, freeRooms.join(', ') || 'yok'],
          1: [free('masa').length, `${when} boş konuşmalı masa`],
        }[floor.no];
        return (
          <li key={floor.no} className="group">
            <button type="button" aria-pressed={selected === floor.no} onClick={() => onSelect(selected === floor.no ? 0 : floor.no)}
              className={cn('ok-press-soft grid w-full grid-cols-[40px_minmax(0,1fr)] overflow-hidden rounded-md border border-border bg-card text-left shadow-xs hover:border-(--kat-metin) group-first:rounded-t-2xl sm:grid-cols-[56px_minmax(0,1fr)_minmax(170px,auto)]',
                'aria-pressed:border-(--kat-metin) aria-pressed:bg-(--kat-metin)/8 aria-pressed:ring-1 aria-pressed:ring-(--kat-metin)', FLOOR_TONES[floor.no])}>
              <span className="row-span-2 grid place-items-center bg-(--kat) text-xl font-semibold tabular-nums text-white sm:row-span-1" aria-hidden="true">
                {String(floor.no).padStart(2, '0')}
              </span>
              <span className="grid content-center gap-1.5 px-4 py-3">
                <h2>{floor.name}</h2>
                <span className="text-xs text-muted-foreground">{floor.detail}{floor.no === 2 && ' · 30 kişilik deneme'}</span>
                <span className="block h-1.5 max-w-md overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                  <i className="block h-full rounded-full bg-(--kat-metin)" style={{ width: `${Math.min(100, s.rate)}%` }} />
                </span>
                <span className="text-xs tabular-nums"><strong>Doluluk %{rate}</strong> · {s.rows.length} aktif rezervasyon · {s.used}/{s.capacity} kaynak kullanıldı</span>
              </span>
              <span className="grid content-center border-t border-border px-4 py-3 text-xs text-muted-foreground sm:border-l sm:border-t-0">
                <strong className="text-2xl leading-8 tabular-nums text-(--kat-metin)">{side[0]}</strong>
                <span>{side[1]}</span>
                {side[2] && <span className="tabular-nums">{side[2]}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const NIGHT_COLOR = '#ee5406';
const DAY_COLOR = 'var(--grafik-1)';
const AXIS = { tick: { fill: 'var(--muted-foreground)', fontSize: 11 }, tickLine: false, axisLine: false };
const monthTitle = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const DENSITY_TITLE = '24 Saatlik Yoğunluk (00.00–23.00)';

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

/** Seçili ayın saatlik yoğunluğu; bina kesitinde seçilen kata göre süzülür. */
function DensityChart({ day, floor, animate }) {
  const data = useStore();
  const [year, month] = day.split('-').map(Number);
  const rows = computeHourlyDensity(data, {
    from: `${day.slice(0, 7)}-01`, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10), floor,
  });
  const total = rows.reduce((s, r) => s + r.count, 0);
  const night = rows.reduce((s, r) => s + (r.isNight ? r.count : 0), 0);
  const peak = rows.reduce((best, r) => (r.count > best.count ? r : best), rows[0]);
  const scope = floor ? FLOORS.find((f) => f.no === floor).name : 'Tüm katlar';

  return (
    <Card className="min-w-0 gap-3">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="text-sm!">{DENSITY_TITLE}</h2>
          <p className="text-xs text-muted-foreground">
            {monthTitle.format(new Date(Date.UTC(year, month - 1, 1)))} · {scope} · {floor ? 'rezervasyon başlangıçları' : 'rezervasyon ve giriş satışları'}
          </p>
        </div>
        {total > 0 && (
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">Zirve saat {peak.label}</Badge>
            <Badge variant="outline">Gece payı %{((night / total) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</Badge>
          </div>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {total > 0 ? (
          <>
            <ResponsiveContainer width="100%" height={208}>
              <BarChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} title={`${DENSITY_TITLE}, ${scope}`} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={8} {...AXIS} />
                <YAxis width={32} allowDecimals={false} {...AXIS} />
                <Tooltip content={<HourTip />} cursor={{ fill: 'var(--muted)', opacity: 0.5 }} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={animate} animationDuration={450} animationEasing="ease-out">
                  {rows.map((r) => <Cell key={r.hour} fill={r.isNight ? NIGHT_COLOR : DAY_COLOR} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <ul className="ok-legend">
              <li><i style={{ background: NIGHT_COLOR }} aria-hidden="true" />Gece 23.00–07.00</li>
              <li><i style={{ background: DAY_COLOR }} aria-hidden="true" />Gündüz 07.00–23.00</li>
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

/** 2. Kat grup odaları: seçili günün 08.00–24.00 doluluk şeridi. */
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

function ReservationForm({ role, day, floor: initialFloor, preset, onDone }) {
  const { Customers } = useStore();
  const { run, notice, clear } = useAction(role);
  const [key] = useState(newIdempotencyKey);
  const floor0 = initialFloor || 3;
  const [form, setForm] = useState({
    customerId: '', floor: floor0, resourceType: FLOORS.find((f) => f.no === floor0).resources[0],
    resourceId: '', day, from: '14:00', to: '16:00', channel: 'Resepsiyon', ...preset,
  });
  const set = (patch) => { clear(); setForm({ ...form, ...patch }); };
  const floor = FLOORS.find((f) => f.no === form.floor);
  const ids = resourceIds(form.floor, form.resourceType);
  const resourceId = ids.includes(form.resourceId) ? form.resourceId : ids[0];

  const submit = (e) => {
    e.preventDefault();
    const { from, to, day: date, ...rest } = form;
    const response = run(createReservation, {
      ...rest, resourceId, startsAt: `${date}T${from}:00+03:00`, endsAt: `${date}T${to}:00+03:00`,
    }, 'Rezervasyon oluşturuldu', key);
    if (response.ok) onDone(`Rezervasyon oluşturuldu: ${response.data.reservationId}`);
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      <CustomerPicker customers={Customers} value={form.customerId} onChange={(customerId) => set({ customerId })} />
      <div className="ok-field-pair">
        <label className="ok-field">Kat
          <select value={form.floor} onChange={(e) => {
            const no = Number(e.target.value);
            set({ floor: no, resourceType: FLOORS.find((f) => f.no === no).resources[0], resourceId: '' });
          }}>
            {FLOORS.map((f) => <option key={f.no} value={f.no}>{f.name}</option>)}
          </select>
        </label>
        <label className="ok-field">Kaynak türü
          <select value={form.resourceType} onChange={(e) => set({ resourceType: e.target.value, resourceId: '' })}>
            {floor.resources.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
          </select>
        </label>
        <label className="ok-field">Kaynak
          <select value={resourceId} onChange={(e) => set({ resourceId: e.target.value })}>
            {ids.map((id) => <option key={id}>{id}</option>)}
          </select>
        </label>
      </div>
      <div className="ok-field-pair">
        <label className="ok-field">Gün
          <input type="date" required min={DATA_PERIOD.start.slice(0, 10)} max={DATA_PERIOD.end.slice(0, 10)}
            value={form.day} onChange={(e) => set({ day: e.target.value })} />
        </label>
        <label className="ok-field">Başlangıç<input type="time" required value={form.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="ok-field">Bitiş<input type="time" required value={form.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="ok-field">Kanal
          <select value={form.channel} onChange={(e) => set({ channel: e.target.value })}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      <p className="ok-muted">Ücretli oda/deneme satışı Satış &amp; Üyelikler ekranından girilir.</p>
      {notice}
      <div><Button type="submit" disabled={!form.customerId}>Rezervasyonu oluştur</Button></div>
    </form>
  );
}

function Reservations({ role, day, floor, onFloor, onNavigate }) {
  const { Reservations: rows, Customers } = useStore();
  const { run, notice, clear } = useAction(role);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [onlyDay, setOnlyDay] = useState(true);
  const [creating, setCreating] = useState(null); // null | ön-dolu alanlar
  const [message, setMessage] = useState('');
  const names = new Map(Customers.map((c) => [c.customerId, c.fullName]));
  const now = Date.parse(appNow());

  const filtered = rows
    .filter((r) => (!floor || r.floor === floor) && (!type || r.resourceType === type) && (!status || r.status === status)
      && (!onlyDay || r.startsAt.startsWith(day)))
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  const move = (r, next, label) => {
    setMessage('');
    const linked = next === 'cancelled' && r.orderId ? ` · Bağlı sipariş ${r.orderId}: iade gerekiyorsa Satış ekranından yapın.` : '';
    run(transitionReservation, { reservationId: r.reservationId, status: next }, `${r.reservationId}: ${label}${linked}`);
  };

  const columns = [
    { key: 'reservationId', label: 'No' },
    { key: 'customerId', label: 'Müşteri', render: (r) => <CustomerLink customerId={r.customerId} role={role} onNavigate={onNavigate}>{names.get(r.customerId)}</CustomerLink> },
    { key: 'resourceId', label: 'Kaynak', render: (r) => `${r.floor}. Kat · ${r.resourceId}` },
    { key: 'startsAt', label: 'Zaman', render: (r) => `${fmtDateTime(r.startsAt)}–${r.endsAt.slice(11, 16)}` },
    { key: 'status', label: 'Durum', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions', label: 'İşlem', render: (r) => {
        if (r.status !== 'confirmed') return '—';
        const early = Date.parse(r.startsAt) > now;
        const hint = early ? 'Rezervasyon saati henüz gelmedi' : undefined;
        return (
          <span className="flex items-center gap-1" title={hint}>
            <Button size="sm" className={COMPACT} disabled={early} onClick={() => move(r, 'completed', 'tamamlandı')}>Tamamla</Button>
            <Button size="sm" className={cn(COMPACT, ACCENT)} disabled={early} onClick={() => move(r, 'no_show', 'gelmedi olarak işaretlendi')}>No-Show (Gelmedi)</Button>
            <Button variant="outline" size="sm" className={COMPACT} onClick={() => move(r, 'cancelled', 'iptal edildi')}>İptal Et</Button>
          </span>
        );
      },
    },
  ];

  return (
    <>
    <RoomStrip role={role} day={day} onPick={(preset) => { clear(); setMessage(''); setCreating(preset); }} />
    <section className="ok-card">
      <div className="ok-actions">
        <Button onClick={() => { clear(); setMessage(''); setCreating({}); }}>
          <Plus className="size-3.5" aria-hidden="true" /> Yeni rezervasyon
        </Button>
        <label className="ok-switch"><input type="checkbox" checked={onlyDay} onChange={(e) => setOnlyDay(e.target.checked)} />Yalnız seçili gün</label>
      </div>
      <div className="ok-field-pair">
        <label className="ok-field">Kat
          <select value={floor} onChange={(e) => onFloor(Number(e.target.value))}>
            <option value={0}>Tümü</option>
            {FLOORS.map((f) => <option key={f.no} value={f.no}>{f.name}</option>)}
          </select>
        </label>
        <label className="ok-field">Kaynak türü
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tümü</option>
            {STATUS.resourceType.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
          </select>
        </label>
        <label className="ok-field">Durum
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tümü</option>
            {STATUS.reservation.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
        </label>
      </div>
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      {!creating && notice}
      <DataTable caption="Rezervasyonlar" columns={columns} rows={filtered} rowKey="reservationId"
        emptyTitle="Eşleşen rezervasyon yok" emptyText="Günü veya filtreleri değiştirin." />
      <Modal wide open={Boolean(creating)} title="Yeni rezervasyon" onClose={() => setCreating(null)}>
        {creating && <ReservationForm role={role} day={day} floor={floor} preset={creating} onDone={(text) => { setCreating(null); setMessage(text); }} />}
      </Modal>
    </section>
    </>
  );
}

function Lockers({ role, onNavigate }) {
  const { LockerAssignments, Customers } = useStore();
  const { run, notice, clear } = useAction(role);
  const [selected, setSelected] = useState(null);
  const [customerId, setCustomerId] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const now = Date.parse(appNow());
  const byLocker = new Map(activeAssignments(LockerAssignments, now).map((a) => [a.lockerNo, a]));
  const current = selected && byLocker.get(selected);
  const holder = current && maskCustomerForRole(Customers.find((c) => c.customerId === current.customerId), role);

  const open = (no) => { clear(); setCustomerId(''); setKey(newIdempotencyKey()); setSelected(no); };

  return (
    <section className="ok-card">
      <h2>Şifreli dolap haritası · {byLocker.size} dolu / {LOCKER_IDS.length - byLocker.size} boş</h2>
      <ul className="ok-legend">
        <li><i className="bg-(--odak-dugme)" aria-hidden="true" />Dolu</li>
        <li><i className="bg-(--odak-bakir)" aria-hidden="true" />7 gün içinde bitiyor</li>
        <li><i className="border border-(--odak-vurgu-yesil)" aria-hidden="true" />Müsait (açık kilit)</li>
      </ul>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2">
        {LOCKER_IDS.map((no) => {
          const a = byLocker.get(no);
          const tone = !a
            ? 'border-(--odak-vurgu-yesil)/40 bg-card text-(--odak-vurgu-yesil) hover:border-(--odak-vurgu-yesil)'
            : cn('border-transparent text-white', Date.parse(a.endsAt) - now <= ENDING_SOON ? 'bg-(--odak-bakir)' : 'bg-(--odak-dugme)');
          return (
            <button key={no} type="button" onClick={() => open(no)}
              className={cn('ok-locker grid justify-items-center gap-1 rounded-md border px-1 py-2.5 text-xs font-bold tabular-nums', tone)}
              aria-label={`${no} ${a ? 'dolu' : 'müsait'}`}
              title={a ? `${a.customerId} · bitiş ${fmtDate(a.endsAt)}` : 'Müsait'}>
              {a ? <Lock className="size-3.5" aria-hidden="true" /> : <LockOpen className="size-3.5" aria-hidden="true" />}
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
                <div>
                  <Button className={ACCENT}
                    onClick={() => run(releaseLocker, { assignmentId: current.assignmentId }, `${selected} boşaltıldı`)}>Boşalt</Button>
                </div>
              </>
            ) : (
              <>
                <p><StatusBadge status="available" /> Dolap şu an boş.</p>
                <CustomerPicker customers={Customers} value={customerId} onChange={(id) => { clear(); setCustomerId(id); }} />
                <p className="ok-muted">Süren dolap aboneliği yoksa Aylık Şifreli Dolap satışı ve aboneliği de açılır.</p>
                {notice}
                <div>
                  <Button disabled={!customerId}
                    onClick={() => run(assignLocker, { customerId, lockerNo: selected }, `${selected} atandı`, key)}>Dolap Ata</Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}

export default function Floors({ role, onNavigate, animate }) {
  const [day, setDay] = useState(() => appNow().slice(0, 10));
  const [floor, setFloor] = useState(0);
  return (
    <div className="ok-stack">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Kat doluluğu, grup odaları ve şifreli dolaplar.</p>
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">Gün
          <Input type="date" className="h-9 w-40 rounded-md border border-input bg-card py-0 text-foreground" value={day}
            min={DATA_PERIOD.start.slice(0, 10)} max={DATA_PERIOD.end.slice(0, 10)}
            onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
      </div>
      <Building day={day} selected={floor} onSelect={setFloor} />
      <DensityChart day={day} floor={floor} animate={animate} />
      <Tabs label="Rezervasyon ve dolap" tabs={[
        { id: 'reservations', label: 'Rezervasyonlar', content: <Reservations role={role} day={day} floor={floor} onFloor={setFloor} onNavigate={onNavigate} /> },
        { id: 'lockers', label: 'Şifreli Dolap Haritası', content: <Lockers role={role} onNavigate={onNavigate} /> },
      ]} />
    </div>
  );
}
