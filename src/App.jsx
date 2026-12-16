import { Suspense, lazy, useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Building2, Database, LayoutDashboard, LifeBuoy, Lock, Megaphone, Menu, Moon,
  ReceiptText, Search, Settings, Sparkles, Sun, Users,
} from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { ROLES, ROLE_LIST, can, screenAccess } from './domain/roles.js';
import { EmptyState } from './components/EmptyState.jsx';
import { ErrorBoundary } from './components/ErrorBanner.jsx';
import { StatusBadge } from './components/StatusBadge.jsx';
import { lower } from './components/format.js';
import { maskCustomerForRole } from './domain/rules.js';
import { useStore } from './services/useStore.js';
import { isSaveFailing } from './services/store.js';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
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

const SCREENS = [
  { id: 'overview', label: 'Yönetici Paneli', icon: LayoutDashboard, Component: Overview },
  { id: 'customers', label: 'Müşteriler & 360°', icon: Users, Component: Customers },
  { id: 'floors', label: 'Katlar, Rezervasyon & Dolaplar', menuLabel: 'Katlar & Dolaplar', icon: Building2, Component: Floors },
  { id: 'sales', label: 'Satış & Üyelikler', icon: ReceiptText, Component: Sales },
  { id: 'support', label: 'Destek & Şikâyetler', icon: LifeBuoy, Component: Support },
  { id: 'marketing', label: 'Pazarlama & Analitik', icon: Megaphone, Component: Marketing },
  { id: 'admin', label: 'Yönetim & Sistem', icon: Settings, Component: Admin },
];

const ROLE_SHORT = { [ROLES.ADMIN]: 'Yönetici', [ROLES.OPS]: 'Operasyon', [ROLES.MARKETING]: 'Pazarlama' };

const THEME_KEY = 'odak-crm:theme';
const DESKTOP = '(min-width: 901px)';

/** Depo kapalıysa (gizli mod vb.) tema yalnız oturum boyunca tutulur. */
function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Dekoratif (alt=""): marka adı her kullanımda yanında yazılı. Fildişi rozet lacivert şeritte kontrast sağlar. */
function Emblem() {
  return <img src="/odak-mark.png" alt="" width="32" height="32" className="size-8 shrink-0 rounded-lg bg-[#faf7f0] object-contain p-0.5 ring-1 ring-white/15" />;
}

const EASE_OUT = [0.22, 1, 0.36, 1];
const NAV_SPRING = { type: 'spring', stiffness: 420, damping: 34 };

const DRAWER_BUTTON = 'flex h-10 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-left text-[13.5px] font-semibold text-white/70 transition-colors hover:bg-white/5 hover:text-white';
/** Koyu marka şeridindeki araç düğmeleri. */
const TOOL_BUTTON = 'flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[13px] font-semibold text-white/80 hover:bg-white/10 hover:text-white';

/** Sentetik veri ve kalıcılık durumu; Yönetici için Yönetim & Sistem kısayolu. */
function DataStatus({ count, onOpen, compact = false, className }) {
  const failing = isSaveFailing();
  const storage = failing ? 'Kaydedilemedi' : 'Tarayıcıda kalıcı';
  const hint = failing
    ? 'Tarayıcı deposuna yazılamadı; değişiklikler sayfa yenilenince kaybolabilir.'
    : 'Değişiklikler bu tarayıcıda saklanır; başka cihazlarla paylaşılmaz.';
  const data = `Sentetik · ${count.toLocaleString('tr-TR')} müşteri`;
  const Box = onOpen ? 'button' : 'div';

  return (
    <Box
      {...(onOpen ? { type: 'button', onClick: onOpen } : {})}
      title={`${data} · ${storage}. ${hint}${onOpen ? ' Yönetim & Sistem ekranını açar.' : ''}`}
      className={cn(
        'min-w-0 items-center gap-1.5 border border-white/10 text-left text-[11.5px] font-medium leading-4 text-white/65',
        onOpen && 'cursor-pointer hover:bg-white/5 hover:text-white',
        className,
      )}
    >
      <Database className={cn('size-3.5 shrink-0', failing && 'text-turuncu')} aria-hidden="true" />
      <span className={cn(compact && 'truncate')}>
        {data}
        {/* Dar masaüstünde yalnız hata görünür kalır; tam metin title'da. */}
        <span className={cn(failing ? 'font-bold text-turuncu' : compact && 'hidden xl:inline')}> · {storage}</span>
      </span>
    </Box>
  );
}

/** Mobilde Sheet içindeki ekran listesi. */
function DrawerNav({ items, activeId, role, count, onGo }) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto bg-sidebar px-3 py-3 text-white">
      <div className="flex h-10 shrink-0 items-center gap-2.5 px-1">
        <Emblem />
        <span className="grid leading-tight">
          <strong className="whitespace-nowrap font-marka text-[19px] font-semibold">Odak 10,5</strong>
          <small className="text-[11px] font-semibold text-[#e6dec8]/80">Bandırma</small>
        </span>
      </div>
      <nav aria-label="Ana menü" className="grid gap-0.5">
        {items.map(({ id, label, menuLabel = label, icon: Icon }) => {
          const active = id === activeId;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              title={label}
              onClick={() => onGo(id)}
              className={cn(DRAWER_BUTTON, active && 'bg-white/10 font-bold text-white hover:bg-white/10 [&>svg:first-child]:text-turuncu')}
            >
              <Icon className="size-[18px] shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{menuLabel}</span>
              {!screenAccess(role, id) && <Lock className="size-3.5 shrink-0 opacity-60" aria-label="Bu rolde kapalı" />}
            </button>
          );
        })}
      </nav>
      <DataStatus count={count} onOpen={can(role, 'manageSystem') ? () => onGo('admin') : null}
        className="mt-auto flex w-full rounded-md px-3 py-2" />
    </div>
  );
}

/**
 * Yapışkan cam şerit. Masaüstünde ekran sekmeleri, mobilde yalnız aktif ekran adı.
 * layoutRoot: yapışkan kapta kayan çizgi sayfa kaydırmasından etkilenmez.
 */
function NavStrip({ items, activeId, role, title, onGo }) {
  return (
    <motion.div layoutRoot className="ok-nav sticky top-0 z-20 h-11 shrink-0 border-b border-border bg-card/85 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1440px] items-center px-3.5 min-[901px]:px-3">
        <h1 className="min-w-0 truncate text-[15px]! text-foreground min-[901px]:sr-only" title={title}>{title}</h1>
        <motion.nav layoutScroll aria-label="Ana menü" className="ok-nav-scroll hidden h-full min-w-0 flex-1 overflow-x-auto min-[901px]:flex">
          {items.map(({ id, label, menuLabel = label, icon: Icon }) => {
            const active = id === activeId;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                title={label}
                onClick={() => onGo(id)}
                className={cn(
                  'relative flex h-full shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap px-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-offset-[-3px]! min-[1180px]:px-3 min-[1180px]:text-[13px]',
                  active && 'font-bold text-foreground',
                )}
              >
                <Icon className={cn('hidden size-4 shrink-0 min-[1180px]:block', active && 'text-turuncu')} aria-hidden="true" />
                {menuLabel}
                {!screenAccess(role, id) && <Lock className="size-3 shrink-0 opacity-60" aria-label="Bu rolde kapalı" />}
                {active && (
                  <motion.span layoutId="active-nav" transition={NAV_SPRING} aria-hidden="true"
                    className="absolute inset-x-1.5 bottom-0 h-[2.5px] rounded-full bg-turuncu min-[1180px]:inset-x-3" />
                )}
              </button>
            );
          })}
        </motion.nav>
      </div>
    </motion.div>
  );
}

/**
 * Ctrl+K paleti: ad veya ID ile ilk 8 müşteri (role göre maskeli) ve ekran geçişi.
 * Süzme burada yapılır (Türkçe küçük harf), cmdk yalnız klavye gezinmesini sağlar.
 */
function CommandPalette({ open, onOpenChange, container, theme, role, customers, screens, onPickCustomer, onPickScreen }) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  const q = lower(query);
  const matches = q
    ? customers.filter((c) => lower(c.fullName).includes(q) || lower(c.customerId).includes(q))
      .slice(0, 8).map((c) => maskCustomerForRole(c, role))
    : [];
  const pages = screens.filter((s) => !q || lower(s.label).includes(q));
  const values = [...matches.map((c) => c.customerId), ...pages.map((s) => `screen:${s.id}`)];
  // Sorgu değişince seçim ilk sonuca döner; Enter onu açar.
  const selected = values.includes(picked) ? picked : values[0] ?? '';

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      container={container}
      title="Hızlı arama"
      description="Öğrenci adı, müşteri ID veya ekran adı yazın."
      commandProps={{ shouldFilter: false, value: selected, onValueChange: setPicked }}
    >
      <CommandInput value={query} onValueChange={(v) => { setQuery(v); setPicked(''); }} placeholder="Öğrenci adı, ID veya ekran…" />
      <CommandList>
        <CommandEmpty>Eşleşen öğrenci veya ekran yok.</CommandEmpty>
        {matches.length > 0 && (
          <CommandGroup heading="Müşteriler">
            {matches.map((c) => (
              <CommandItem key={c.customerId} value={c.customerId} onSelect={() => onPickCustomer(c.customerId)}>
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
      </CommandList>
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
  const [role, setRole] = useState(ROLES.ADMIN);
  const [screenId, setScreenId] = useState('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [focus, setFocus] = useState(null);
  const [theme, setTheme] = useState(readTheme);
  /** null: kapalı. `host`: açık bir yerel <dialog> varsa palet onun içine açılır. */
  const [search, setSearch] = useState(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const data = useStore();
  const { Customers } = data;

  const visible = SCREENS.filter((s) => s.id !== 'admin' || can(role, 'manageSystem'));
  const screen = visible.find((s) => s.id === screenId) ?? visible[0];
  const access = screenAccess(role, screen.id);
  const canSearch = Boolean(screenAccess(role, 'customers'));
  const searchOpen = Boolean(search) && canSearch;

  const openSearch = () => {
    setDrawerOpen(false);
    setAssistantOpen(false);
    setSearch({ host: Array.from(document.querySelectorAll('dialog[open]')).at(-1) });
  };

  const openAssistant = () => {
    setDrawerOpen(false);
    setSearch(null);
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
    const media = window.matchMedia(DESKTOP);
    const onChange = () => media.matches && setDrawerOpen(false);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!canSearch) return undefined;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      if (searchOpen) setSearch(null);
      else openSearch();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSearch, searchOpen]);

  // Alt+A asistanı açar/kapatır. Açık bir yerel <dialog> panelin üstünde kalacağından o sırada açılmaz.
  useEffect(() => {
    const onKey = (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat || e.code !== 'KeyA') return;
      if (!assistantOpen && !search && document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (assistantOpen) setAssistantOpen(false);
      else openAssistant();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [assistantOpen, search]);

  const dark = theme === 'dark';
  const themeLabel = dark ? 'Gündüz Odak temasına geç' : 'Gece Odak temasına geç';
  const toggleTheme = () => {
    const next = dark ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Seçim kalıcı olmaz; tema yine de değişir.
    }
  };

  const changeRole = (next) => {
    setRole(next);
    setSearch(null);
    setFocus(null);
    if (screenId === 'admin' && !can(next, 'manageSystem')) setScreenId('overview');
  };

  const go = (id, nextFocus = null) => {
    setScreenId(id);
    setFocus(nextFocus);
    setDrawerOpen(false);
  };

  return (
    <MotionConfig reducedMotion="user">
    <TooltipProvider>
      <div className="odak-crm" data-theme={theme}>
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent side="left" className="w-60 border-r-0">
            <SheetTitle className="sr-only">Ana menü</SheetTitle>
            <SheetDescription className="sr-only">Ekranlar arasında geçiş yapın.</SheetDescription>
            <DrawerNav items={visible} activeId={screen.id} role={role} count={Customers.length} onGo={go} />
          </SheetContent>
        </Sheet>

        <header className="flex h-12 shrink-0 flex-nowrap items-center gap-1.5 bg-sidebar px-2 text-white sm:gap-2 sm:px-4">
          <button type="button" className={cn(TOOL_BUTTON, 'w-8 min-[901px]:hidden')} onClick={() => setDrawerOpen(true)} aria-label="Menüyü aç">
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <div className="flex shrink-0 items-center gap-2">
            <Emblem />
            <strong className="whitespace-nowrap font-marka text-[15px] font-semibold max-[359px]:sr-only sm:text-[17px]">Odak 10,5</strong>
          </div>
          <DataStatus compact count={Customers.length} onOpen={can(role, 'manageSystem') ? () => go('admin') : null}
            className="ml-1 hidden h-6 rounded-full px-2.5 min-[901px]:flex" />

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
            <div className="hidden shrink-0 gap-0.5 rounded-lg bg-white/10 p-0.5 sm:flex" role="group" aria-label="Rol seçici">
              {ROLE_LIST.map((r) => (
                <button key={r} type="button" title={r} aria-label={r} aria-pressed={r === role} onClick={() => changeRole(r)}
                  className="relative h-7 cursor-pointer whitespace-nowrap rounded-md px-2.5 text-xs font-semibold text-white/70 hover:text-white aria-pressed:text-[#0f3d6e]">
                  {r === role && (
                    <motion.span layoutId="active-role" transition={{ duration: 0.16, ease: EASE_OUT }} aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-white shadow-sm" />
                  )}
                  <span className="relative">{ROLE_SHORT[r]}</span>
                </button>
              ))}
            </div>
            <select aria-label="Rol seçici" title={role} value={role} onChange={(e) => changeRole(e.target.value)}
              className="h-8 shrink-0 rounded-md border-white/20 bg-sidebar px-1.5 py-0 text-xs font-semibold text-white sm:hidden">
              {ROLE_LIST.map((r) => <option key={r} value={r}>{ROLE_SHORT[r]}</option>)}
            </select>

            {canSearch && (
              <button type="button" className={cn(TOOL_BUTTON, 'w-8 sm:w-auto sm:px-2.5')} onClick={openSearch}
                aria-label="Ara" aria-keyshortcuts="Control+K Meta+K">
                <Search className="size-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Ara</span>
                <kbd className="hidden rounded border border-white/25 px-1 font-odak text-[10.5px] font-semibold text-white/70 lg:inline">Ctrl+K</kbd>
              </button>
            )}

            <button type="button" className={cn(TOOL_BUTTON, 'w-8 sm:w-auto sm:px-2.5')} onClick={openAssistant}
              aria-label="Odak Asistanı" aria-keyshortcuts="Alt+A" title="Odak Asistanı (Alt+A)">
              <Sparkles className="size-3.5 text-turuncu" aria-hidden="true" />
              <span className="hidden md:inline">Asistan</span>
            </button>

            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" className={cn(TOOL_BUTTON, 'w-8')} onClick={toggleTheme} aria-label={themeLabel}>
                  {dark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
                </button>
              </TooltipTrigger>
              <TooltipContent>{themeLabel}</TooltipContent>
            </Tooltip>
          </div>
        </header>

        <NavStrip items={visible} activeId={screen.id} role={role} title={screen.label} onGo={go} />

        <main className="ok-content">
          <ErrorBoundary key={`${screen.id}-${role}`}>
            {/* Geçiş Suspense içinde: ekran parçası yüklendikten sonra oynar. */}
            <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground" role="status">Ekran yükleniyor…</p>}>
              <motion.div key={`${screen.id}-${role}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}>
                {access ? (
                  <screen.Component key={focus?.ids ? focus.at : 'screen'} role={role} readOnly={access === 'read'} onNavigate={go} focus={focus} animate={chartAnimation} />
                ) : (
                  <EmptyState
                    icon={Lock}
                    title="Bu ekran rolünüze kapalı"
                    description={`${role} rolü ${screen.label} ekranını görüntüleyemez. Üst bardan yetkili bir role geçebilirsiniz.`}
                  />
                )}
              </motion.div>
            </Suspense>
          </ErrorBoundary>
        </main>

        {/* key={role}: rol değişince önceki rolün sohbeti tamamen silinir. */}
        <Suspense fallback={null}>
          <OdakAssistant key={role} open={assistantOpen} onOpenChange={setAssistantOpen} data={data} role={role} onNavigate={go} />
        </Suspense>

        {searchOpen && (
          <CommandPalette
            open
            onOpenChange={(open) => !open && setSearch(null)}
            container={search.host}
            theme={theme}
            role={role}
            customers={Customers}
            screens={visible.filter((s) => screenAccess(role, s.id))}
            onPickCustomer={(customerId) => { setSearch(null); go('customers', { customerId, at: Date.now() }); }}
            onPickScreen={(id) => { setSearch(null); go(id); }}
          />
        )}
      </div>
    </TooltipProvider>
    </MotionConfig>
  );
}
