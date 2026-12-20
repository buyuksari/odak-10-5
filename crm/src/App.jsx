import { Fragment, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import {
  Building2, ChevronRight, LayoutDashboard, LifeBuoy, Lock, Megaphone, Menu, Moon,
  LogOut, Printer, ReceiptText, RefreshCw, Search, Settings, Sparkles, Sun, Users,
} from 'lucide-react';
import { LayoutGroup, MotionConfig, motion } from 'motion/react';
import { ROLES, can, screenAccess } from './domain/roles.js';
import { DEMO_ACCOUNTS, clearSession, defaultScreenForRole, loginRemote, logoutRemote, readSession, saveSession } from './services/auth.js';
import { AREA_LABELS, syncWebReservations, transitionWebReservation, useWebSync } from './services/webSync.js';
import { CustomerAvatar } from './components/CustomerAvatar.jsx';
import { EmptyState } from './components/EmptyState.jsx';
import { ErrorBoundary } from './components/ErrorBanner.jsx';
import { StatusBadge } from './components/StatusBadge.jsx';
import { fmtDateTime, lower } from './components/format.js';
import { maskCustomerForRole } from './domain/rules.js';
import { useStore } from './services/useStore.js';
import { store } from './services/store.js';
import { appNow } from './services/clock.js';
import { FLOORS, LOCKER_IDS, floorTitle, resourceIds } from './domain/constants.js';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import './styles/odak-theme.css';

// Her ekran ayrı parça: ilk yükleme yalnız kabuğu ve açılan ekranı indirir.
const Overview = lazy(() => import('./modules/Overview.jsx'));
const Customers = lazy(() => import('./modules/Customers.jsx'));
const Floors = lazy(() => import('./modules/Floors.jsx'));
const Sales = lazy(() => import('./modules/Sales.jsx'));
const Support = lazy(() => import('./modules/Support.jsx'));
const Marketing = lazy(() => import('./modules/Marketing.jsx'));
const Admin = lazy(() => import('./modules/Admin.jsx'));
// Ana parçayı 500 kB altında tutar; hemen indirilir ama ilk çizimi bekletmez.
const OdakAssistant = lazy(() => import('./components/OdakAssistant.jsx').then((m) => ({ default: m.OdakAssistant })));
const AnimatedNumber = lazy(() => import('./components/AnimatedNumber.jsx'));

const LoginScreen = lazy(() => import('./components/LoginScreen.jsx'));
// cmdk de ana parçanın dışında kalır; kabuk çizilince önceden indirilir. React.lazy kullanılmaz:
// Suspense gecikmesi, Ctrl+K'nin hemen ardından yazılan harfleri yutardı.
const loadCommand = () => import('@/components/ui/command');

const SCREENS = [
  { id: 'overview', label: 'Yönetici Paneli', icon: LayoutDashboard, Component: Overview },
  { id: 'customers', label: 'Müşteriler & 360°', icon: Users, Component: Customers },
  { id: 'floors', label: 'Katlar, Rezervasyon & Dolaplar', menuLabel: 'Katlar & Dolaplar', icon: Building2, Component: Floors },
  { id: 'sales', label: 'Satış & Üyelikler', icon: ReceiptText, Component: Sales },
  { id: 'support', label: 'Destek & Şikâyetler', icon: LifeBuoy, Component: Support },
  { id: 'marketing', label: 'Pazarlama & Analitik', icon: Megaphone, Component: Marketing },
  { id: 'admin', label: 'Yönetim & Sistem', icon: Settings, Component: Admin },
];

const GROUPS = [
  { title: 'GENEL', ids: ['overview'] },
  { title: 'OPERASYON', ids: ['customers', 'floors', 'sales', 'support'] },
  { title: 'BÜYÜME & SİSTEM', ids: ['marketing', 'admin'] },
];

const initials = (name) => name.split(' ').map((w) => w[0]).join('');

const THEME_KEY = 'odak-crm:theme';
const DESKTOP = '(min-width: 960px)';

/** Depo kapalıysa (gizli mod vb.) tema yalnız oturum boyunca tutulur. */
function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Dekoratif (alt=""): marka adı yanında yazılı. Fildişi rozet iki temada da amblemi okunur tutar. */
function Emblem() {
  return <img src={`${import.meta.env.BASE_URL}odak-mark.png`} alt="" width="32" height="32" className="size-8 shrink-0 rounded-lg bg-[#faf7f0] object-contain p-0.5 ring-1 ring-border" />;
}

const EASE_OUT = [0.22, 1, 0.36, 1];
const NAV_SPRING = { type: 'spring', stiffness: 420, damping: 34 };

const ICON_BUTTON = 'grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-foreground/5 hover:text-foreground';
const NAV_BUTTON = 'relative flex h-[34px] [@media(max-height:760px)]:h-[29px] w-full cursor-pointer items-center rounded-lg px-2.5 text-left text-[13px] font-semibold text-muted-foreground hover:bg-foreground/4 hover:text-foreground';

const subscribeDesktop = (notify) => {
  const media = window.matchMedia(DESKTOP);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const useIsDesktop = () => useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches);

/** Uygulama saatine göre şu anki doluluk; veri değişince ve dakikada bir yenilenir. */
function useLivePulse({ Customers, Reservations, LockerAssignments, Tickets }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

  const now = Date.parse(appNow());
  const taken = new Set(Reservations
    .filter((r) => (r.status === 'confirmed' || r.status === 'completed') && Date.parse(r.startsAt) <= now && Date.parse(r.endsAt) > now)
    .map((r) => r.resourceId));

  return {
    customers: Customers.length,
    openTickets: Tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    freeRooms: resourceIds(2, 'grup_odasi').filter((id) => !taken.has(id)).length,
    lockers: new Set(LockerAssignments.filter((a) => a.status === 'active' && Date.parse(a.endsAt) > now).map((a) => a.lockerNo)).size,
  };
}

/**
 * Kat payları: panelle aynı alan hesabı (computeDashboard). Dönem, Yönetici Paneli açıkken oradaki
 * filtre; diğer ekranlarda varsayılan ay. KPI modülü ana parçayı şişirmesin diye sonradan yüklenir.
 */
function useFloorShares(data, period) {
  const [kpis, setKpis] = useState(null);
  useEffect(() => {
    import('./domain/kpis.js').then(setKpis, () => {});
  }, []);
  return useMemo(() => {
    if (!kpis) return { label: '', floors: [3, 2, 1].map((floor) => ({ floor, share: null })) };
    const chosen = period ?? kpis.PRESETS[0];
    return { label: chosen.label, floors: kpis.computeDashboard(data, chosen).focus.floorDistribution };
  }, [kpis, data, period]);
}

/** Sayı geçişi ayrı parçada; inene kadar düz rakam görünür. */
function Count({ value }) {
  return (
    <Suspense fallback={value.toLocaleString('tr-TR')}>
      <AnimatedNumber value={value} />
    </Suspense>
  );
}

/** Menü satırının sağındaki canlı gösterge. */
function NavMeta({ id, pulse }) {
  if (id === 'customers') {
    return (
      <span className="rounded-full bg-foreground/7 px-1.5 text-[11px] font-bold leading-[18px] text-muted-foreground">
        <Count value={pulse.customers} /><span className="sr-only"> müşteri</span>
      </span>
    );
  }
  if (id === 'floors') {
    return (
      <span className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground" title={`Şu an ${pulse.freeRooms} boş grup odası`}>
        {pulse.webPending > 0 && (
          <span className="rounded-full bg-turuncu px-1.5 text-[11px] font-bold leading-[18px] text-white" title={`${pulse.webPending} web onayı bekliyor`}>
            {pulse.webPending}<span className="sr-only"> web onayı bekliyor</span>
          </span>
        )}
        <span className="flex items-center gap-1">
          <span className={cn('size-1.5 rounded-full', pulse.freeRooms ? 'bg-yesil' : 'bg-muted-foreground/50')} aria-hidden="true" />
          <Count value={pulse.freeRooms} /><span className="sr-only"> boş grup odası</span>
        </span>
      </span>
    );
  }
  if (id === 'support' && pulse.openTickets > 0) {
    return (
      <span className="rounded-full bg-[#c24100] px-1.5 text-[11px] font-bold leading-[18px] text-white">
        <Count value={pulse.openTickets} /><span className="sr-only"> açık talep</span>
      </span>
    );
  }
  return null;
}

const FLOOR_BAR = { 3: 'bg-(--kat-3)', 2: 'bg-(--kat-2)', 1: 'bg-(--kat-1)' };
const sharePercent = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 1 });

function Bar({ used, total, className, thin }) {
  return (
    <span className={cn('block overflow-hidden rounded-full bg-foreground/8', thin ? 'h-1' : 'h-1.5')} aria-hidden="true">
      <span className={cn('block h-full origin-left rounded-full transition-transform duration-500', className)}
        style={{ transform: `scaleX(${total ? used / total : 0})` }} />
    </span>
  );
}

/** İmza mini grafik: seçili dönemde katların rezerve saat payı ve anlık dolaplar. */
function BuildingPulse({ pulse, shares, onOpen }) {
  const text = (v) => (v === null ? '—' : sharePercent.format(v));
  const summary = shares.floors.map((f) => `${floorTitle(f.floor)} ${text(f.share)}`).join(', ');
  return (
    <button type="button" onClick={onOpen}
      aria-label={`Canlı Bina Nabzı, ${shares.label} rezerve saat payı: ${summary}; ${pulse.lockers}/${LOCKER_IDS.length} dolap dolu. Katlar & Dolaplar ekranını açar.`}
      className="mt-auto grid w-full shrink-0 cursor-pointer gap-1.5 rounded-xl border border-border bg-background/55 p-2.5 text-left text-[11px] font-semibold text-muted-foreground hover:border-foreground/25">
      <span className="flex items-center justify-between gap-2 text-xs font-bold text-foreground">
        Canlı Bina Nabzı
        <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
      </span>
      <span className="-mt-1 truncate text-[10.5px] font-medium">{shares.label} rezerve saat payı</span>
      {shares.floors.map((f) => (
        <span key={f.floor} className="grid grid-cols-[18px_minmax(0,1fr)_40px] items-center gap-2">
          <span>{FLOORS.find((x) => x.no === f.floor).code}</span>
          <Bar used={f.share ?? 0} total={1} className={FLOOR_BAR[f.floor]} />
          <span className="text-right text-foreground">{text(f.share)}</span>
        </span>
      ))}
      <span className="mt-0.5 grid gap-1 border-t border-border pt-1.5">
        <span><strong className="text-foreground">{pulse.lockers}/{LOCKER_IDS.length}</strong> dolap dolu</span>
        <Bar thin used={pulse.lockers} total={LOCKER_IDS.length} className="bg-foreground/45" />
      </span>
    </button>
  );
}

/** Üst çubuk ve başlık satırı için canlı "Web Onayı Bekliyor" hapı. */
function WebPendingPill({ count, onOpen, className }) {
  return (
    <button type="button" onClick={onOpen}
      className={cn('flex h-8 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-turuncu/50 bg-turuncu/10 px-3 text-[12.5px] font-bold text-foreground hover:bg-turuncu/18', className)}>
      <span className="relative flex size-2" aria-hidden="true">
        <span className="absolute inline-flex size-full rounded-full bg-turuncu/60 motion-safe:animate-ping" />
        <span className="relative inline-flex size-2 rounded-full bg-turuncu" />
      </span>
      {count} Web Onayı Bekliyor
    </button>
  );
}

/** Sağdan açılan 1-tık onay çekmecesi: bekleyen web rezervasyonlarını onayla / reddet. */
function WebApprovalSheet({ open, onOpenChange, web, theme }) {
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState('');
  const decide = async (reference, action) => {
    setBusy(reference);
    setMessage('');
    const res = await transitionWebReservation(reference, action);
    setMessage(res.ok ? (action === 'confirm' ? 'Rezervasyon onaylandı.' : 'Rezervasyon reddedildi.') : 'Web sunucusuna ulaşılamadı; işlem iletilemedi.');
    await web.refresh();
    setBusy(null);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(420px,94vw)]">
        <div className="odak-crm odak-inline h-full min-h-0 overflow-y-auto" data-theme={theme}>
        <div className="flex flex-col gap-3 px-5 py-5">
          <div className="flex items-center justify-between gap-2 pr-8">
            <SheetTitle className="text-base font-bold">Onay Bekleyen Web Rezervasyonları</SheetTitle>
            <button type="button" className={ICON_BUTTON} onClick={web.refresh} disabled={web.syncing} aria-label="Web rezervasyonlarını yenile" title="Yenile">
              <RefreshCw className={cn('size-4', web.syncing && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
            </button>
          </div>
          <SheetDescription className="sr-only">Web sitesinden gelen rezervasyonları tek tıkla onaylayın veya reddedin.</SheetDescription>
          {message && <p className="rounded-lg bg-foreground/6 px-3 py-1.5 text-xs font-semibold" role="status">{message}</p>}
          {web.pendingItems.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Onay bekleyen web rezervasyonu yok.</p>
          ) : (
            <ul className="grid gap-2.5">
              {web.pendingItems.map((item) => {
                const disabled = busy === item.reference;
                return (
                  <li key={item.reference} className="grid gap-2 rounded-xl border border-border bg-card p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="min-w-0 truncate text-[14px]">{item.fullName}</strong>
                      <span className="rounded-full bg-turuncu/12 px-2 text-[11px] font-bold leading-[18px] text-[#c24100] dark:text-turuncu">Canlı Web</span>
                      <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">#{item.reference.slice(-8)}</span>
                    </div>
                    <p className="text-[12.5px] text-muted-foreground">
                      {AREA_LABELS[item.area] ?? item.area}{item.place && ` · ${item.place}`} · {item.partySize} kişi
                    </p>
                    <p className="text-[12.5px] font-semibold tabular-nums">
                      {fmtDateTime(item.startsAt)}–{item.endsAt?.slice(11, 16)}
                    </p>
                    <div className="flex gap-2">
                      <button type="button" disabled={disabled} onClick={() => decide(item.reference, 'confirm')}
                        className="h-8 flex-1 cursor-pointer rounded-lg bg-(--odak-bakir) px-3 text-xs font-bold text-white hover:bg-(--odak-bakir)/90 disabled:cursor-wait disabled:opacity-60">
                        {disabled ? 'İşleniyor…' : 'Onayla'}
                      </button>
                      <button type="button" disabled={disabled} onClick={() => decide(item.reference, 'cancel')}
                        className="h-8 flex-1 cursor-pointer rounded-lg border border-border bg-transparent px-3 text-xs font-bold hover:bg-foreground/5 disabled:cursor-wait disabled:opacity-60">
                        Reddet
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ThemeButton({ dark, onToggle }) {
  const label = dark ? 'Gündüz Odak temasına geç' : 'Gece Odak temasına geç';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className={ICON_BUTTON} onClick={onToggle} aria-label={label}>
          {dark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Sol panelin içeriği; masaüstünde yüzen panelde, mobilde Sheet çekmecesinde. */
function RailContent({ items, activeId, role, session, pulse, shares, dark, onToggleTheme, onGo, onSearch, onAssistant, onLogout }) {
  return (
    <LayoutGroup>
      <div className="flex shrink-0 items-center gap-2.5 px-3 pb-2 pt-3">
        <Emblem />
        <strong className="whitespace-nowrap font-marka text-[18px] font-semibold text-foreground">Odak 10,5</strong>
        <span className="flex items-center gap-1 text-[11px] font-bold text-muted-foreground" title="7/24 açık çalışma hedefi">
          <span className="size-1.5 rounded-full bg-yesil" aria-hidden="true" />7/24
        </span>
        <span className="ml-auto"><ThemeButton dark={dark} onToggle={onToggleTheme} /></span>
      </div>

      {onSearch && (
        <div className="shrink-0 px-3 pb-1">
          <button type="button" onClick={onSearch} aria-label="Ara" aria-keyshortcuts="Control+K Meta+K"
            className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-background/55 px-2.5 text-[13px] text-muted-foreground hover:border-foreground/25 hover:text-foreground">
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Ara…</span>
            <kbd className="ml-auto">Ctrl+K</kbd>
          </button>
        </div>
      )}

      <motion.div layoutScroll className="ok-rail-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-2">
        <nav aria-label="Ana menü" className="grid shrink-0 gap-2.5 [@media(max-height:760px)]:gap-1">
          {GROUPS.map((group) => {
            const entries = group.ids.map((id) => items.find((s) => s.id === id)).filter(Boolean);
            if (entries.length === 0) return null;
            return (
              <div key={group.title} className="grid gap-px">
                <p className="px-2.5 pb-0.5 text-[10.5px] font-bold tracking-[0.06em] text-muted-foreground">{group.title}</p>
                {entries.map(({ id, label, menuLabel = label, icon: Icon }) => {
                  const active = id === activeId;
                  return (
                    <button key={id} type="button" aria-current={active ? 'page' : undefined} title={label} onClick={() => onGo(id)}
                      className={cn(NAV_BUTTON, active && 'font-bold text-foreground hover:bg-transparent')}>
                      {active && (
                        <motion.span layoutId="rail-active" transition={NAV_SPRING} aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-[#0f3d6e]/9 dark:bg-white/10" />
                      )}
                      <span className="relative flex w-full min-w-0 items-center gap-2.5">
                        <Icon className={cn('size-4 shrink-0', active && 'text-turuncu')} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{menuLabel}</span>
                        <NavMeta id={id} pulse={pulse} />
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
        {screenAccess(role, 'floors') && <BuildingPulse pulse={pulse} shares={shares} onOpen={() => onGo('floors')} />}
      </motion.div>

      <div className="grid shrink-0 gap-2 border-t border-border p-3 pb-2.5">
        <button type="button" onClick={onAssistant} aria-label="Odak Asistanı" aria-keyshortcuts="Alt+A"
          className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-turuncu/35 bg-turuncu/8 px-2.5 text-[13px] font-bold text-foreground hover:bg-turuncu/14">
          <Sparkles className="size-3.5 shrink-0 text-turuncu" aria-hidden="true" />
          Odak Asistanı
          <kbd className="ml-auto text-muted-foreground">Alt+A</kbd>
        </button>
        <div className="flex items-center gap-2.5 rounded-lg bg-foreground/6 p-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground" aria-hidden="true">{initials(session?.name ?? ' ')}</span>
          <span className="grid min-w-0 flex-1 leading-4">
            <strong className="truncate text-[13px] font-bold">{session?.name}</strong>
            <span className="truncate text-[11px] font-medium text-muted-foreground">{role}</span>
          </span>
          <button type="button" className={ICON_BUTTON} onClick={onLogout} aria-label="Çıkış Yap">
            <LogOut className="size-4" aria-hidden="true" />
          </button>
        </div>
        <a href="../" className="-mt-0.5 flex items-center justify-center gap-1 rounded-md py-0.5 text-[11.5px] font-medium text-muted-foreground! no-underline! transition-colors hover:text-foreground!">
          <span aria-hidden="true">←</span> Ana site
        </a>
      </div>
    </LayoutGroup>
  );
}

const KEY_HINTS = [['↑↓', 'Gezin'], ['↵', 'Aç'], ['Esc', 'Kapat']];

/**
 * Ctrl+K paleti: ad veya ID ile ilk 8 müşteri (role göre maskeli), ekran geçişi ve hızlı işlemler.
 * Süzme burada yapılır (Türkçe küçük harf), cmdk yalnız klavye gezinmesini sağlar.
 */
function PaletteView({ ui, open, onOpenChange, container, theme, role, customers, screens, actions, onPickCustomer, onPickScreen }) {
  const { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } = ui;
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  // Palet kapalıyken de bağlı kalır (çıkış animasyonu için); her açılışta arama sıfırlanır.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery('');
      setPicked('');
    }
  }
  const q = lower(query);
  const matches = q
    ? customers.filter((c) => lower(c.fullName).includes(q) || lower(c.customerId).includes(q))
      .slice(0, 8).map((c) => maskCustomerForRole(c, role))
    : [];
  const pages = screens.filter((s) => !q || lower(s.label).includes(q));
  const commands = actions.filter((a) => !q || lower(a.label).includes(q));
  const values = [...matches.map((c) => c.customerId), ...pages.map((s) => `screen:${s.id}`), ...commands.map((a) => `action:${a.id}`)];
  // Sorgu değişince seçim ilk sonuca döner; Enter onu açar.
  const selected = values.includes(picked) ? picked : values[0] ?? '';

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      container={container}
      title="Hızlı arama"
      description="Öğrenci adı, müşteri ID, ekran veya işlem adı yazın."
      commandProps={{ shouldFilter: false, value: selected, onValueChange: setPicked }}
    >
      <CommandInput value={query} onValueChange={(v) => { setQuery(v); setPicked(''); }} placeholder="Öğrenci, ID, ekran veya işlem…" />
      <CommandList>
        <CommandEmpty>Eşleşen öğrenci, ekran veya işlem yok.</CommandEmpty>
        {matches.length > 0 && (
          <CommandGroup heading="Müşteriler">
            {matches.map((c) => (
              <CommandItem key={c.customerId} value={c.customerId} onSelect={() => onPickCustomer(c.customerId)}>
                <span className="odak-crm odak-inline" data-theme={theme}><CustomerAvatar id={c.customerId} name={c.fullName} size="sm" /></span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-semibold">{c.fullName} <span className="font-medium text-muted-foreground">· {c.customerId}</span></span>
                  <span className="truncate text-xs text-muted-foreground">{c.phone || '—'} · {c.email || '—'}</span>
                </span>
                <span className="odak-crm odak-inline" data-theme={theme}><StatusBadge status={c.status} /></span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {pages.length > 0 && (
          <CommandGroup heading="Ekranlar">
            {pages.map(({ id, label, icon: Icon }) => (
              <CommandItem key={id} value={`screen:${id}`} onSelect={() => onPickScreen(id)}>
                <Icon className="text-muted-foreground" aria-hidden="true" />
                {label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {commands.length > 0 && (
          <CommandGroup heading="Hızlı İşlemler">
            {commands.map(({ id, label, icon: Icon, run }) => (
              <CommandItem key={id} value={`action:${id}`} onSelect={run}>
                <Icon className="text-muted-foreground" aria-hidden="true" />
                {label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
      <div className="flex items-center gap-2 border-t border-border px-4 py-2 text-[11px] font-medium text-muted-foreground">
        {KEY_HINTS.map(([keys, label], i) => (
          <Fragment key={label}>
            {i > 0 && <span aria-hidden="true">·</span>}
            <span className="flex items-center gap-1.5">
              <kbd className="rounded border border-border bg-background/60 px-1.5 font-odak font-bold leading-4 text-foreground">{keys}</kbd>
              {label}
            </span>
          </Fragment>
        ))}
      </div>
    </CommandDialog>
  );
}

/**
 * Grafik animasyonu ayarı. 'auto' işletim sisteminin hareket azaltma tercihine uyar.
 * Yazdırırken kapanır: yarım çizilmiş grafik kâğıda boş basılır. flushSync, anlık görüntüden önce çizdirir.
 */
function useChartAnimation() {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const start = () => flushSync(() => setPrinting(true));
    const end = () => setPrinting(false);
    window.addEventListener('beforeprint', start);
    window.addEventListener('afterprint', end);
    return () => {
      window.removeEventListener('beforeprint', start);
      window.removeEventListener('afterprint', end);
    };
  }, []);
  return printing ? false : 'auto';
}

export default function App() {
  const chartAnimation = useChartAnimation();
  const [session, setSession] = useState(readSession);
  const role = session?.role ?? ROLES.ADMIN;
  const [screenId, setScreenId] = useState(() => defaultScreenForRole(readSession()?.role));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [focus, setFocus] = useState(null);
  const [theme, setTheme] = useState(readTheme);
  /** `host`: açık bir yerel <dialog> varsa palet onun içine açılır; çıkış animasyonu boyunca korunur. */
  const [search, setSearch] = useState({ open: false, host: undefined });
  const [assistantOpen, setAssistantOpen] = useState(false);
  const data = useStore();
  const { Customers } = data;
  const desktop = useIsDesktop();
  const web = useWebSync(store);
  const canApprove = Boolean(session) && can(role, 'writeOperations');
  const webPending = canApprove ? web.pendingItems.length : 0;
  const [approvalOpen, setApprovalOpen] = useState(false);
  const livePulse = useLivePulse(data);
  const pulse = { ...livePulse, webPending };
  const [period, setPeriod] = useState(null);
  const shares = useFloorShares(data, period);

  const visible = SCREENS.filter((s) => screenAccess(role, s.id) && (s.id !== 'admin' || can(role, 'manageSystem')))
    .map((s) => (s.id === 'overview' && !can(role, 'viewFinance') ? { ...s, label: 'Genel Bakış' } : s));
  const screen = visible.find((s) => s.id === screenId) ?? visible[0];
  const access = screenAccess(role, screen.id);
  const canSearch = Boolean(screenAccess(role, 'customers'));
  const searchOpen = search.open && canSearch;
  const closeSearch = () => setSearch((s) => ({ ...s, open: false }));
  // Seçimle ekran değişirse ev sahibi <dialog> DOM'dan kalkar; kopuk düğümde animasyon bitmeyeceği için palet hemen sökülür.
  const dismissSearch = () => setSearch((s) => ({ open: false, host: s.host ? null : undefined }));

  const openSearch = () => {
    setDrawerOpen(false);
    setAssistantOpen(false);
    setSearch({ open: true, host: Array.from(document.querySelectorAll('dialog[open]')).at(-1) });
  };

  const openAssistant = () => {
    setDrawerOpen(false);
    closeSearch();
    setAssistantOpen(true);
  };

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen.id]);

  // Radix portalları body altında açılır; tema belirteçlerini <html> üzerinden alırlar.
  useLayoutEffect(() => {
    document.documentElement.dataset.odakTheme = theme;
    return () => { delete document.documentElement.dataset.odakTheme; };
  }, [theme]);

  useEffect(() => {
    if (desktop) setDrawerOpen(false);
  }, [desktop]);

  const [commandUi, setCommandUi] = useState(null);
  useEffect(() => {
    // İndirme başarısız olursa bir sonraki açma isteğinde yeniden denenir.
    if (!commandUi) loadCommand().then(setCommandUi, () => {});
  }, [commandUi, search]);

  useEffect(() => {
    if (!canSearch) return undefined;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      if (searchOpen) closeSearch();
      else openSearch();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSearch, searchOpen]);

  // Alt+A asistanı açar/kapatır. Açık bir yerel <dialog> panelin üstünde kalacağından o sırada açılmaz.
  useEffect(() => {
    const onKey = (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat || e.code !== 'KeyA') return;
      if (!assistantOpen && !searchOpen && document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (assistantOpen) setAssistantOpen(false);
      else openAssistant();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [assistantOpen, searchOpen]);

  const dark = theme === 'dark';
  const toggleTheme = () => {
    const next = dark ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Seçim kalıcı olmaz; tema yine de değişir.
    }
  };

  const startSession = (user) => {
    setSession(user);
    setScreenId(defaultScreenForRole(user?.role));
    setFocus(null);
    setDrawerOpen(false);
    setAssistantOpen(false);
    setSearch({ open: false, host: undefined });
  };
  const login = (user, remember, password) => {
    saveSession(user, remember);
    startSession(user);
    // Arka planda sunucu oturumu ve web rezervasyonları; sunucu yoksa sessizce atlanır.
    loginRemote(user.email, password).then(() => syncWebReservations(store));
  };
  const logout = () => { clearSession(); logoutRemote(); startSession(null); };

  // Kayıtlı oturumla açılışta da web kayıtları çekilir.
  useEffect(() => {
    const saved = readSession();
    if (!saved) return;
    // "Oturumu açık tut": sunucu çerezi süresi dolmuş olabilir, önce yenilenir.
    const account = DEMO_ACCOUNTS.find((a) => a.email === saved.email);
    loginRemote(saved.email, account?.password).then(() => syncWebReservations(store));
  }, []);

  // Oturum açıkken 30 sn'de bir, yalnız sekme görünürken sessiz web senkronu.
  useEffect(() => {
    if (!session) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') syncWebReservations(store);
    }, 30_000);
    return () => clearInterval(id);
  }, [session]);

  const go = (id, nextFocus = null) => {
    setScreenId(id);
    setFocus(nextFocus);
    setDrawerOpen(false);
  };

  // Rapor, Yönetici Paneli çizilip palet kapandıktan sonra yazdırılır (en çok 5 sn beklenir).
  const [printPending, setPrintPending] = useState(false);
  useEffect(() => {
    if (!printPending) return undefined;
    let tries = 0;
    const timer = setInterval(() => {
      const ready = document.querySelector('[data-report="overview"] .recharts-surface') && !document.querySelector('[cmdk-root]');
      tries += 1;
      if (!ready && tries < 50) return;
      clearInterval(timer);
      setPrintPending(false);
      if (ready) window.print();
    }, 100);
    return () => clearInterval(timer);
  }, [printPending]);

  const quickActions = [
    { id: 'theme', label: dark ? 'Gündüz Odak temasına geç' : 'Gece Odak temasına geç', icon: dark ? Sun : Moon,
      run: () => { closeSearch(); toggleTheme(); } },
    // Açık bir yerel <dialog> asistan panelinin üstünde kalacağından o sırada sunulmaz.
    !search.host && { id: 'assistant', label: 'Odak Asistanı’nı aç', icon: Sparkles, run: openAssistant },
    { id: 'logout', label: 'Oturumu kapat', icon: LogOut, run: () => { dismissSearch(); logout(); } },
    screenAccess(role, 'overview') && { id: 'print', label: 'Yönetici Raporu Yazdır / PDF', icon: Printer,
      run: () => { dismissSearch(); if (screen.id !== 'overview') go('overview'); setPrintPending(true); } },
  ].filter(Boolean);

  const rail = (
    <RailContent items={visible} activeId={screen.id} role={role} session={session} pulse={pulse} shares={shares} dark={dark} onToggleTheme={toggleTheme} onGo={go}
      onSearch={canSearch ? openSearch : null} onAssistant={openAssistant} onLogout={logout} />
  );

  if (!session) {
    return (
      <div className="odak-crm" data-theme={theme}>
        <Suspense fallback={null}>
          <LoginScreen dark={dark} onToggleTheme={toggleTheme} onLogin={login} />
        </Suspense>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <TooltipProvider>
      <div className="odak-crm ok-shell" data-theme={theme}>
        {desktop ? (
          // layoutRoot: yapışkan panelde kayan vurgu sayfa kaydırmasından etkilenmez.
          <motion.aside layoutRoot aria-label="Kenar paneli"
            className="ok-rail sticky top-3 m-3 mr-0 flex h-[calc(100vh-24px)] w-[264px] shrink-0 flex-col rounded-2xl border border-border bg-card/95 shadow-sm backdrop-blur-md">
            {rail}
          </motion.aside>
        ) : (
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetContent side="left" className="w-[min(288px,88vw)]"
              onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget.focus(); }}>
              <SheetTitle className="sr-only">Ana menü</SheetTitle>
              <SheetDescription className="sr-only">Ekran, rol ve tema seçimi.</SheetDescription>
              <div className="odak-crm odak-inline" data-theme={theme}>{rail}</div>
            </SheetContent>
          </Sheet>
        )}

        <div className="flex w-full min-w-0 flex-1 flex-col self-stretch">
          {!desktop && (
            <header className="ok-topbar sticky top-0 z-20 flex h-12 shrink-0 items-center gap-1 border-b border-border bg-card/90 px-2 backdrop-blur-md">
              <button type="button" className={ICON_BUTTON} onClick={() => setDrawerOpen(true)} aria-label="Menüyü aç">
                <Menu className="size-5" aria-hidden="true" />
              </button>
              <Emblem />
              <strong className="ml-1 whitespace-nowrap font-marka text-[16px] font-semibold">Odak 10,5</strong>
              <span className="ml-auto" />
              {webPending > 0 && <WebPendingPill count={webPending} onOpen={() => setApprovalOpen(true)} className="h-7 px-2 text-[11.5px]" />}
              {canSearch && (
                <button type="button" className={ICON_BUTTON} onClick={openSearch} aria-label="Ara" aria-keyshortcuts="Control+K Meta+K">
                  <Search className="size-4" aria-hidden="true" />
                </button>
              )}
              <button type="button" className={ICON_BUTTON} onClick={openAssistant} aria-label="Odak Asistanı" aria-keyshortcuts="Alt+A">
                <Sparkles className="size-4 text-turuncu" aria-hidden="true" />
              </button>
              <ThemeButton dark={dark} onToggle={toggleTheme} />
            </header>
          )}

          <main className="ok-content">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 print:hidden">
              <h1 className="text-balance text-[20px]! min-[960px]:text-[24px]!">{screen.label}</h1>
              {desktop && webPending > 0 && <WebPendingPill count={webPending} onOpen={() => setApprovalOpen(true)} />}
            </div>
            <ErrorBoundary key={`${screen.id}-${role}`}>
              {/* Geçiş Suspense içinde: ekran parçası yüklendikten sonra oynar. */}
              <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground" role="status">Ekran yükleniyor…</p>}>
                <motion.div key={`${screen.id}-${role}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: EASE_OUT }}>
                  {access ? (
                    <screen.Component key={focus?.ids ? focus.at : 'screen'} role={role} readOnly={access === 'read'} onNavigate={go} focus={focus} animate={chartAnimation} onPeriodChange={setPeriod}
                      onOpenAssistant={() => setAssistantOpen(true)} onOpenApprovals={() => setApprovalOpen(true)} />
                  ) : (
                    <EmptyState
                      icon={Lock}
                      title="Bu ekran rolünüze kapalı"
                      description={`${role} rolü ${screen.label} ekranını görüntüleyemez. Yetkili bir hesapla giriş yapabilirsiniz.`}
                    />
                  )}
                </motion.div>
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>

        {canApprove && <WebApprovalSheet open={approvalOpen} onOpenChange={setApprovalOpen} web={web} theme={theme} />}

        {/* key={role}: rol değişince önceki rolün sohbeti tamamen silinir. */}
        <Suspense fallback={null}>
          <OdakAssistant key={role} open={assistantOpen} onOpenChange={setAssistantOpen} data={data} role={role} onNavigate={go} />
        </Suspense>

        {commandUi && search.host !== null && (
          <PaletteView
            ui={commandUi}
            open={searchOpen}
            onOpenChange={(open) => !open && closeSearch()}
            container={search.host}
            theme={theme}
            role={role}
            customers={Customers}
            screens={visible}
            actions={quickActions}
            onPickCustomer={(customerId) => { dismissSearch(); go('customers', { customerId, at: Date.now() }); }}
            onPickScreen={(id) => { dismissSearch(); go(id); }}
          />
        )}
      </div>
    </TooltipProvider>
    </MotionConfig>
  );
}
