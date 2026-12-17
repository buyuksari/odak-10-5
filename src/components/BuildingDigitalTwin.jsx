/**
 * Binanın dijital ikizi: varsayılan 3D maket (Three.js, ayrı parça), yedek 2D izometrik kesit.
 * 2D'de masalar, dolaplar ve odalar gerçek kaynak kimliklerine bağlıdır: dolu işaretleri "şu an"ı,
 * kat yüzdeleri seçili dönemi gösterir.
 */
import { Component, Suspense, lazy, useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { FLOORS, LOCKER_IDS, floorLabel, resourceIds } from '../domain/constants.js';
import { useStore } from '../services/useStore.js';
import { appNow } from '../services/clock.js';

const Building3DScene = lazy(() => import('./Building3DScene.jsx'));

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

/** 3D parçası indirilemez ya da çizilemezse 2D kesit kalır. */
class SceneBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** Floors.jsx dolap haritasıyla aynı "7 günde bitiyor" kuralı. */
const ENDING_SOON = 7 * 24 * 3600 * 1000;

const WIDTH = 400;
const DEPTH = 150;
const WALL = 34;
const SLAB = 12;
const STOREY = 128;
const ORIGIN_X = 100;

const FLOOR_META = {
  3: { title: '2. Kat · Derin Odak', short: 'Derin Odak' },
  2: { title: '1. Kat · Üretim & Sınav', short: 'Üretim & Sınav' },
  1: { title: 'Zemin Kat · Kafe & Bahçe', short: 'Kafe & Bahçe' },
};

const percent = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 1 });
const share = (v) => (v === null || v === undefined ? '—' : percent.format(v));
const range = (n) => Array.from({ length: n }, (_, i) => i);

/** Zemin düzlemi (x sağa-aşağı, y sola-aşağı) + yükseklik z → ekran noktası. */
const at = (x, y, z = 0) => `${(ORIGIN_X + x * 0.93 - y * 0.56).toFixed(1)},${(x * 0.21 + y * 0.38 - z).toFixed(1)}`;
const pts = (...points) => points.map((p) => at(...p)).join(' ');
const xy = (x, y, z) => {
  const [cx, cy] = at(x, y, z).split(',');
  return { cx, cy };
};

/** Üç görünür yüzüyle kutu: üst, ön (+y) ve yan (+x). */
function Box({ x, y, w, d, h, z = 0, className }) {
  const top = z + h;
  return (
    <g className={className}>
      <polygon className="tw-front" points={pts([x, y + d, z], [x + w, y + d, z], [x + w, y + d, top], [x, y + d, top])} />
      <polygon className="tw-side" points={pts([x + w, y, z], [x + w, y + d, z], [x + w, y + d, top], [x + w, y, top])} />
      <polygon className="tw-top" points={pts([x, y, top], [x + w, y, top], [x + w, y + d, top], [x, y + d, top])} />
    </g>
  );
}

/** Masa; lamba ışığı yalnız Gece temasında, doluluk noktası yalnız masa şu an doluysa görünür. */
function Desk({ x, y, w, d, h = 7, busy, glow }) {
  const center = xy(x + w / 2, y + d / 2, h);
  return (
    <g>
      <ellipse className="tw-glow" {...center} rx={w * 0.95} ry={w * 0.55} fill={`url(#${glow})`} />
      <Box x={x} y={y} w={w} d={d} h={h} />
      {busy && <circle className="tw-dot" {...center} r="4.2" />}
    </g>
  );
}

/** 2. Kat (floor 3): arka duvarda 60 dolap, önünde 40 sessiz çalışma masası. */
function DeepFocus({ taken, lockers, glow }) {
  const desks = resourceIds(3, 'masa');
  return (
    <>
      {LOCKER_IDS.map((id, i) => {
        const x = 58 + (i % 30) * 11.1;
        const z = 4 + (1 - Math.floor(i / 30)) * 13;
        return (
          <polygon key={id} className={cn('tw-locker', lockers.has(id) && 'is-full')}
            points={pts([x, 0, z], [x + 9, 0, z], [x + 9, 0, z + 11], [x, 0, z + 11])} />
        );
      })}
      {desks.map((id, i) => (
        <Desk key={id} x={26 + (i % 10) * 37} y={24 + Math.floor(i / 10) * 31} w={21} d={13} busy={taken.has(id)} glow={glow} />
      ))}
    </>
  );
}

/** 1. Kat (floor 2): 4 cam bölmeli grup odası ve 30 kişilik deneme düzeni. */
function Production({ taken, glow }) {
  const rooms = resourceIds(2, 'grup_odasi');
  const seats = resourceIds(2, 'deneme');
  return (
    <>
      {rooms.map((id, i) => {
        const x = 10 + i * 96;
        const busy = taken.has(id);
        const label = xy(x + 70, 46, 1);
        return (
          <g key={id}>
            <polygon className={cn('tw-room', busy && 'is-full')} points={pts([x, 6], [x + 84, 6], [x + 84, 62], [x, 62])} />
            <polygon className="tw-glass" points={pts([x, 6, 0], [x, 62, 0], [x, 62, 28], [x, 6, 28])} />
            <Desk x={x + 14} y={18} w={36} d={22} busy={busy} glow={glow} />
            <polygon className="tw-glass" points={pts([x + 84, 6, 0], [x + 84, 62, 0], [x + 84, 62, 28], [x + 84, 6, 28])} />
            <text className="tw-room-name" x={label.cx} y={label.cy}>{id.slice(3)}</text>
          </g>
        );
      })}
      {seats.map((id, i) => (
        <Desk key={id} x={24 + (i % 10) * 37} y={76 + Math.floor(i / 10) * 24} w={19} d={11} h={6} busy={taken.has(id)} glow={glow} />
      ))}
    </>
  );
}

/** Zemin Kat (floor 1): espresso barı, 12 sosyal masa ve bahçe köşesi. */
function Cafe({ taken, glow }) {
  const tables = resourceIds(1, 'masa');
  return (
    <>
      <ellipse className="tw-glow" {...xy(78, 40, 20)} rx="90" ry="44" fill={`url(#${glow})`} />
      <Box x={16} y={12} w={118} d={22} h={20} className="tw-bar" />
      <Box x={16} y={34} w={22} d={62} h={20} className="tw-bar" />
      <Box x={44} y={15} w={30} d={14} h={13} z={20} className="tw-machine" />
      {[88, 100, 112].map((x) => <circle key={x} className="tw-cup" {...xy(x, 22, 22)} r="2.6" />)}
      {[60, 92, 124].map((x) => <Box key={x} x={x} y={48} w={11} d={11} h={11} className="tw-stool" />)}
      {tables.map((id, i) => (
        <Desk key={id} x={160 + (i % 6) * 37} y={28 + Math.floor(i / 6) * 62} w={22} d={24} h={9} busy={taken.has(id)} glow={glow} />
      ))}
      {[[388, 14], [388, 60], [388, 112], [120, 132]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <Box x={x - 6} y={y - 6} w={12} d={12} h={8} className="tw-stool" />
          {/* Ağaç: yuvarlak doluluk noktalarıyla karışmasın diye sivri. */}
          <polygon className="tw-plant" points={pts([x, y, 30], [x + 7, y, 8], [x, y + 7, 8], [x - 7, y, 8])} />
        </g>
      ))}
    </>
  );
}

/** Kat plakası ve arkadaki iki duvar (ön yüz açık kesit). */
function Shell() {
  return (
    <>
      <polygon className="tw-slab-front" points={pts([0, DEPTH], [WIDTH, DEPTH], [WIDTH, DEPTH, -SLAB], [0, DEPTH, -SLAB])} />
      <polygon className="tw-slab-side" points={pts([WIDTH, 0], [WIDTH, DEPTH], [WIDTH, DEPTH, -SLAB], [WIDTH, 0, -SLAB])} />
      <polygon className="tw-slab-top" points={pts([0, 0], [WIDTH, 0], [WIDTH, DEPTH], [0, DEPTH])} />
      <polygon className="tw-wall" points={pts([0, 0], [WIDTH, 0], [WIDTH, 0, WALL], [0, 0, WALL])} />
      <polygon className="tw-wall tw-wall-side" points={pts([0, 0], [0, DEPTH], [0, DEPTH, WALL], [0, 0, WALL])} />
      {[0.14, 0.4, 0.66].map((t) => (
        <polygon key={t} className="tw-window"
          points={pts([0, DEPTH * t, 8], [0, DEPTH * (t + 0.18), 8], [0, DEPTH * (t + 0.18), 27], [0, DEPTH * t, 27])} />
      ))}
    </>
  );
}

const HIT = pts([0, 0, WALL], [WIDTH, 0, WALL], [WIDTH, 0, -SLAB], [WIDTH, DEPTH, -SLAB], [0, DEPTH, -SLAB], [0, DEPTH, WALL]);

/** 2D izometrik kesit: yazdırma, WebGL'siz tarayıcı, yükleme anı ve "2D" seçimi için. */
function BuildingSvgFallback({ floors, selected, onSelect, taken, lockers, periodName }) {
  const uid = useId().replace(/:/g, '');
  const onKey = (no) => (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onSelect(no);
  };
  return (
    <svg viewBox="0 0 560 468" className="mx-auto my-auto block h-auto w-full max-w-[680px] print:max-w-[500px]" role="group" aria-label="Üç katlı bina kesiti; bir kat seçin">
      <defs>
        {[[3, '#8cc4ff'], [2, '#7fe0b8'], [1, '#ff7a2e']].map(([no, color]) => (
          <radialGradient key={no} id={`${uid}-glow-${no}`}>
            <stop offset="0%" stopColor={color} stopOpacity="0.55" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      {/* Taşıyıcı akslar: katlar tek bina olarak okunur. */}
      {[[0, 0], [WIDTH, 0], [0, DEPTH], [WIDTH, DEPTH]].map(([x, y]) => (
        <polyline key={`${x}-${y}`} className="tw-axis" points={pts([x, y, -48], [x, y, -48 - 2 * STOREY])} />
      ))}
      {floors.map((f, index) => {
        const Interior = { 3: DeepFocus, 2: Production, 1: Cafe }[f.no];
        return (
          <g key={f.no} transform={`translate(0 ${48 + index * STOREY})`}>
            <g className={`tw-floor tw-floor-${f.no}`} role="button" tabIndex={0} aria-pressed={selected === f.no}
              aria-label={`${f.title}, ${periodName} rezerve saat payı ${share(f.share)}`}
              onClick={() => onSelect(f.no)} onKeyDown={onKey(f.no)}>
              {/* Sabit isabet alanı: kat yükselirken imleç dışarıda kalıp titremesin. */}
              <polygon points={HIT} fill="transparent" />
              <g className="tw-lift">
                <Shell />
                <Interior taken={taken} lockers={lockers} glow={`${uid}-glow-${f.no}`} />
                <text className="tw-label" x="482" y="66">{floorLabel(f.no)}</text>
                <text className="tw-share" x="482" y="90">{share(f.share)}</text>
              </g>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * distribution: computeDashboard().focus.floorDistribution (seçili dönem).
 * periodName: "Aralık 2026" gibi.
 */
export default function BuildingDigitalTwin({ distribution, periodName, onNavigate, className }) {
  const { Reservations, LockerAssignments } = useStore();
  const [viewMode, setViewMode] = useState('all'); // 'all' | 3 | 2 | 1
  const [picked, setPicked] = useState(null); // son seçilen kat
  const [dimension, setDimension] = useState('3d');
  const [failed, setFailed] = useState(false);
  const pick = (mode) => {
    setViewMode(mode);
    if (mode !== 'all') setPicked(mode);
  };

  const now = Date.parse(appNow());
  const taken = new Set(Reservations
    .filter((r) => (r.status === 'confirmed' || r.status === 'completed') && Date.parse(r.startsAt) <= now && Date.parse(r.endsAt) > now)
    .map((r) => r.resourceId));
  const activeLockers = LockerAssignments.filter((a) => a.status === 'active' && Date.parse(a.endsAt) > now);
  const lockers = new Set(activeLockers.map((a) => a.lockerNo));
  const endingLockers = new Set(activeLockers.filter((a) => Date.parse(a.endsAt) - now <= ENDING_SOON).map((a) => a.lockerNo));
  const freeRooms = resourceIds(2, 'grup_odasi').filter((id) => !taken.has(id));
  const busyCount = (floor, type) => resourceIds(floor, type).filter((id) => taken.has(id)).length;

  const floors = [3, 2, 1].map((no) => ({ no, ...distribution.find((f) => f.floor === no), ...FLOOR_META[no] }));
  const busiest = floors.reduce((best, f) => ((f.share ?? 0) > (best.share ?? 0) ? f : best), floors[0]);
  const selected = picked ?? busiest.no;
  const current = floors.find((f) => f.no === selected);
  const show3d = dimension === '3d' && !failed && hasWebGL();

  const live = {
    3: [`${lockers.size}/${LOCKER_IDS.length} dolap dolu`, `Şu an ${busyCount(3, 'masa')}/${resourceIds(3, 'masa').length} sessiz masa dolu`],
    2: [
      freeRooms.length ? `Şu an boş grup odası: ${freeRooms.join(', ')}` : 'Şu an boş grup odası yok',
      `Deneme salonunda ${busyCount(2, 'deneme')}/${resourceIds(2, 'deneme').length} yer dolu`,
    ],
    1: ['7/24 Kafe & Bahçe', `Şu an ${busyCount(1, 'masa')}/${resourceIds(1, 'masa').length} konuşmalı masa dolu`],
  }[selected];

  const svg = (
    <BuildingSvgFallback floors={floors} selected={viewMode === 'all' ? selected : viewMode} onSelect={pick}
      taken={taken} lockers={lockers} periodName={periodName} />
  );

  return (
    <Card className={cn('ok-twin min-w-0 break-inside-avoid gap-3', className)}>
      <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-sm! text-foreground">Binanın dijital ikizi</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-xs text-muted-foreground">
            Yüzdeler: {periodName} rezerve saat payı{show3d ? ' · Sürükleyerek döndürün' : ' · Noktalar: şu an dolu'}
          </p>
          {!failed && hasWebGL() && (
            <div className="flex gap-0.5 rounded-lg bg-foreground/6 p-0.5 print:hidden" role="group" aria-label="Görünüm boyutu">
              {['3d', '2d'].map((id) => (
                <button key={id} type="button" aria-pressed={dimension === id} onClick={() => setDimension(id)}
                  className="h-6 rounded-md px-2 text-xs font-semibold text-muted-foreground aria-pressed:bg-card aria-pressed:font-bold aria-pressed:text-foreground aria-pressed:shadow-sm dark:aria-pressed:bg-white/12">
                  {id.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {show3d ? (
          <>
            <div className="print:hidden">
              <SceneBoundary fallback={svg}>
                <Suspense fallback={svg}>
                  <Building3DScene viewMode={viewMode} onSelectFloor={pick} onError={() => setFailed(true)}
                  live={{ taken, lockers, endingLockers }}
                  distribution={floors.map((f) => ({ no: f.no, title: f.title, shareText: share(f.share) }))}
                    label={`Odak 10,5 binasının 3D maketi: ${viewMode === 'all' ? 'üç kat' : current.title}. Sürükleyerek döndürün.`} />
                </Suspense>
              </SceneBoundary>
            </div>
            <div className="hidden print:block">{svg}</div>
          </>
        ) : svg}

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 print:hidden" role="group" aria-label="Kat seçici">
          <button type="button" aria-pressed={viewMode === 'all'} onClick={() => pick('all')}
            className="grid min-w-0 cursor-pointer content-center gap-0.5 rounded-lg border border-border px-2 py-1.5 text-left hover:border-foreground/40 aria-pressed:border-foreground/60 aria-pressed:bg-foreground/8">
            <span className="truncate text-[11px] font-bold text-muted-foreground">Tümü (3 Kat)</span>
            <span className="text-sm font-bold text-foreground">Bina</span>
          </button>
          {floors.map((f) => (
            <button key={f.no} type="button" aria-pressed={viewMode === f.no} onClick={() => pick(f.no)}
              className={cn(`tw-floor-${f.no}`, 'grid min-w-0 cursor-pointer gap-0.5 rounded-lg border border-border px-2 py-1.5 text-left hover:border-(--kat)',
                'aria-pressed:border-(--kat) aria-pressed:bg-(--kat)/10')}>
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                <span className="size-2 shrink-0 rounded-full bg-(--kat)" aria-hidden="true" />{FLOORS.find((x) => x.no === f.no).code}
                <span className="truncate font-semibold">{f.short}</span>
              </span>
              <span className="text-sm font-bold text-foreground">{share(f.share)}</span>
            </button>
          ))}
        </div>

        <div className={cn(`tw-floor-${selected}`, 'flex flex-wrap items-end justify-between gap-x-4 gap-y-2 rounded-xl border border-(--kat)/40 bg-(--kat)/8 p-3')}
          aria-live="polite">
          <div className="grid min-w-0 gap-0.5">
            <h3 className="text-sm! font-bold text-foreground">{current.title}</h3>
            <p className="text-xs text-muted-foreground">
              <strong className="text-xl font-bold text-foreground">{share(current.share)}</strong>
              {' '}{periodName} payı · {Math.round(current.hours).toLocaleString('tr-TR')} saat rezervasyon
            </p>
            {live.map((line, i) => (
              <p key={line} className={cn('text-xs', i ? 'text-muted-foreground' : 'font-bold text-foreground')}>{line}</p>
            ))}
          </div>
          {onNavigate && (
            <Button variant="outline" size="sm" className="print:hidden" onClick={() => onNavigate('floors')}>
              Katlar ekranında aç <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
