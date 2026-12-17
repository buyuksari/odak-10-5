import { Armchair, Check, DoorClosed, Lock, TreePine } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStore } from '../services/useStore.js';
import { resourceIds } from '../domain/constants.js';

/** Kat renkleri odak-theme.css --kat-* ile aynı; harita kendi kapsamında --kat tanımlar. */
const TONES = {
  3: '[--kat:var(--kat-3)]',
  2: '[--kat:var(--kat-2)]',
  1: '[--kat:var(--kat-1)]',
};
const BUSY_STATUSES = ['confirmed', 'completed'];
const shortId = (id) => id.replace(/^[A-Z0-9]+-/, '');

/** Seçili gün ve saat aralığıyla çakışan kaynaklar: resourceId → { customerName, time }. */
export function useBusyResources(day, from, to) {
  const { Reservations, Customers } = useStore();
  const busy = new Map();
  if (!day || !from || !to || from >= to) return busy;
  const start = Date.parse(`${day}T${from}:00+03:00`);
  const end = Date.parse(`${day}T${to}:00+03:00`);
  const names = new Map(Customers.map((c) => [c.customerId, c.fullName]));
  Reservations.forEach((r) => {
    if (!BUSY_STATUSES.includes(r.status) || busy.has(r.resourceId)) return;
    if (Date.parse(r.startsAt) < end && Date.parse(r.endsAt) > start) {
      busy.set(r.resourceId, {
        customerName: names.get(r.customerId) ?? r.customerId,
        time: `${r.startsAt.slice(11, 16)}–${r.endsAt.slice(11, 16)}`,
      });
    }
  });
  return busy;
}

const busyText = (info) => `Dolu: ${info.customerName} · ${info.time}`;

/** Sinema koltuğu: boş, seçili ve dolu hâli; dolu olan devre dışıdır. */
function Seat({ id, busy, selected, disabled, onPick, className }) {
  const locked = Boolean(busy);
  return (
    <button type="button" aria-pressed={selected} disabled={locked || disabled}
      aria-label={locked ? `${id} ${busyText(busy)}` : `${id} müsait`}
      title={locked ? busyText(busy) : `${id} · müsait`}
      onClick={() => onPick(id)}
      className={cn(
        'relative grid min-w-0 place-items-center gap-0.5 rounded-t-xl rounded-b-md border-2 border-b-[5px] px-1 pb-1 pt-1.5 text-[11px] font-bold tabular-nums leading-4',
        'border-(--kat) bg-card text-foreground enabled:hover:bg-(--kat)/12',
        'aria-pressed:border-turuncu aria-pressed:bg-turuncu aria-pressed:text-white aria-pressed:shadow-md',
        'disabled:cursor-not-allowed disabled:border-foreground/15 disabled:bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgb(120_120_120/0.14)_4px_8px)] disabled:text-muted-foreground disabled:opacity-70',
        className,
      )}>
      {selected ? <Check className="size-3.5" aria-hidden="true" /> : locked ? <Lock className="size-3" aria-hidden="true" /> : <Armchair className="size-3.5 opacity-70" aria-hidden="true" />}
      {shortId(id)}
    </button>
  );
}

function Zone({ title, note, icon: Icon, className, children }) {
  return (
    <section className={cn('grid min-w-0 content-start gap-2 rounded-xl border border-border bg-foreground/[0.03] p-2.5', className)}>
      <h3 className="flex items-center gap-1.5 text-xs! font-bold">
        {Icon && <Icon className="size-3.5 text-(--kat-metin,var(--kat))" aria-hidden="true" />}
        {title}
        {note && <span className="font-medium text-muted-foreground">{note}</span>}
      </h3>
      {children}
    </section>
  );
}

const range = (ids, a, b) => ids.slice(a - 1, b);

/** Kaynak kimliğinin harita bölgesi (3D maketteki bölge adlarıyla aynı). */
export function resourceZone(id) {
  const [prefix] = id.split('-');
  const n = Number(id.match(/(\d+)$/)?.[1]);
  if (prefix === 'K2') return n <= 7 ? 'Pencere Kabinleri' : n <= 14 ? 'Duvar Kabinleri' : 'Orta Uzun Masalar';
  if (prefix === 'K1') return id.startsWith('K1-O') ? 'Grup Odası' : 'Deneme Salonu';
  return n <= 2 ? 'Deri Bank' : n <= 8 ? 'Ortak Meşe Masalar' : 'Ahşap Bahçe';
}

export default function ResourceSeatMap({ floor, resourceType, day, from, to, value, onChange }) {
  const busy = useBusyResources(day, from, to);
  const ids = resourceIds(floor, resourceType);
  const valid = Boolean(from && to && from < to);
  const busyCount = ids.filter((id) => busy.has(id)).length;
  const pick = (id) => onChange(value === id ? '' : id);
  const seat = (id, className) => (
    <Seat key={id} id={id} busy={busy.get(id)} selected={value === id} disabled={!valid} onPick={pick} className={className} />
  );
  const row = (list, cols) => <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>{list.map((id) => seat(id))}</div>;

  let body;
  if (floor === 3) {
    const tables = [0, 1, 2].map((t) => range(ids, 15 + t * 8, 22 + t * 8));
    body = (
      <>
        <Zone title="Pencere Kabinleri" note={`· ${ids[0]}–${ids[6]}`} icon={Armchair}>{row(range(ids, 1, 7), 7)}</Zone>
        <Zone title="Orta Uzun Masalar" note={`· ${ids[14]}–${ids[37]} + uç koltuklar`} icon={Armchair}>
          <div className="grid gap-1.5">
            {row([ids[38]], 1)}
            <div className="grid grid-cols-3 gap-2">
              {tables.map((list, i) => (
                <div key={list[0]} className="grid grid-cols-[1fr_6px_1fr] gap-1.5 rounded-lg bg-foreground/[0.05] p-1.5" role="group" aria-label={`Ortak masa ${i + 1}`}>
                  <div className="grid gap-1.5">{list.slice(0, 4).map((id) => seat(id))}</div>
                  <i className="rounded-full bg-(--kat)/40" aria-hidden="true" />
                  <div className="grid gap-1.5">{list.slice(4).map((id) => seat(id))}</div>
                </div>
              ))}
            </div>
            {row([ids[39]], 1)}
          </div>
        </Zone>
        <Zone title="Duvar Kabinleri" note={`· ${ids[7]}–${ids[13]}`} icon={Armchair}>{row(range(ids, 8, 14), 7)}</Zone>
      </>
    );
  } else if (floor === 2 && resourceType === 'grup_odasi') {
    body = (
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {ids.map((id) => {
          const info = busy.get(id);
          const selected = value === id;
          return (
            <button key={id} type="button" aria-pressed={selected} disabled={Boolean(info) || !valid}
              aria-label={info ? `${id} ${busyText(info)}` : `${id} müsait`} title={info ? busyText(info) : `${id} · müsait`}
              onClick={() => pick(id)}
              className={cn(
                'grid min-h-24 min-w-0 content-between gap-2 rounded-xl border-2 border-(--kat) bg-(--kat)/8 p-3 text-left enabled:hover:bg-(--kat)/16',
                'aria-pressed:border-turuncu aria-pressed:bg-turuncu aria-pressed:text-white',
                'disabled:cursor-not-allowed disabled:border-foreground/15 disabled:bg-foreground/[0.05] disabled:opacity-80',
              )}>
              <span className="flex items-center justify-between gap-1 text-sm font-extrabold">
                <span className="flex items-center gap-1.5"><DoorClosed className="size-4" aria-hidden="true" />{id}</span>
                {selected && <Check className="size-4" aria-hidden="true" />}
                {info && <Lock className="size-3.5" aria-hidden="true" />}
              </span>
              {info ? (
                <span className="grid text-xs font-semibold text-muted-foreground">
                  <span className="truncate">{info.customerName}</span>
                  <span className="tabular-nums">{info.time}</span>
                </span>
              ) : (
                <span className={cn('w-fit rounded-full px-2 py-0.5 text-[11px] font-bold', selected ? 'bg-white/25' : 'bg-(--odak-yesil)/15 text-(--odak-vurgu-yesil)')}>
                  {selected ? 'Seçili' : 'Müsait'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  } else if (floor === 2) {
    const pods = Array.from({ length: Math.ceil(ids.length / 4) }, (_, p) => range(ids, p * 4 + 1, p * 4 + 4));
    body = (
      <Zone title="Deneme Salonu" note="· 4'lü sınav masaları">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {pods.map((list, p) => (
            <div key={list[0]} className="grid grid-cols-2 gap-1 rounded-lg bg-foreground/[0.05] p-1.5" role="group" aria-label={`Sınav masası ${p + 1}`}>
              {list.map((id) => seat(id))}
            </div>
          ))}
        </div>
      </Zone>
    );
  } else {
    body = (
      <>
        <Zone title="İç Kafe" icon={Armchair}>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="grid gap-1.5 rounded-lg bg-[#a8592a]/10 p-2">
              <span className="text-[11px] font-bold text-muted-foreground">Deri Bank · {ids[0]}–{ids[1]}</span>
              {row(range(ids, 1, 2), 2)}
            </div>
            <div className="grid gap-1.5 rounded-lg bg-[#c98a45]/12 p-2">
              <span className="text-[11px] font-bold text-muted-foreground">Ortak Meşe Masalar · {ids[2]}–{ids[7]}</span>
              <div className="grid grid-cols-3 gap-2">
                {[3, 5, 7].map((a) => <div key={a} className="grid grid-cols-2 gap-1">{range(ids, a, a + 1).map((id) => seat(id))}</div>)}
              </div>
            </div>
          </div>
        </Zone>
        <Zone title="Ahşap Bahçe" note={`· ${ids[8]}–${ids[11]}`} icon={TreePine} className="border-[#3f8a45]/45 bg-[#3f8a45]/8 shadow-[inset_0_0_0_2px_rgb(201_138_69/0.25)]">
          {row(range(ids, 9, 12), 4)}
        </Zone>
      </>
    );
  }

  return (
    <div className={cn('grid gap-2', TONES[floor])}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold" role="status" aria-live="polite">
        {valid ? (
          <>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-(--odak-yesil)" aria-hidden="true" />{ids.length - busyCount} müsait</span>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-foreground/35" aria-hidden="true" />{busyCount} dolu</span>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-turuncu" aria-hidden="true" />{value && ids.includes(value) && !busy.has(value) ? `Seçili: ${value}` : 'Seçili yok'}</span>
          </>
        ) : (
          <span className="rounded-md bg-turuncu/15 px-2 py-1 font-bold text-(--odak-vurgu-turuncu)">Bitiş saati başlangıçtan sonra olmalı</span>
        )}
      </div>
      <div className="max-h-[300px] overflow-y-auto pr-1">
        <div className="grid gap-2">{body}</div>
      </div>
    </div>
  );
}
