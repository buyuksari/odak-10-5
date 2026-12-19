import { useId, useRef, useState } from 'react';
import { ArrowLeft, Building2, CircleAlert, Eye, EyeOff, Lock, LogIn, Moon, ShieldCheck, Sun, Users } from 'lucide-react';
import { DEMO_ACCOUNTS, authenticate } from '../services/auth.js';
import { cn } from '@/lib/utils';

const LOGO = `${import.meta.env.BASE_URL}odak-mark.png`;

const SHORT = { 'yonetici': 'Yönetici', 'resepsiyon': 'Resepsiyon', 'destek': 'Destek', 'pazarlama': 'Pazarlama' };

const FACTS = [
  [Building2, '3 kat', 'Kafe & Bahçe, Üretim ve Sınav, Derin Odak'],
  [Lock, '60 dolap', 'Ücretli şifreli dolap yönetimi'],
  [Users, '4 yetki katmanı', 'Rol bazlı erişim ve maskeli veri'],
  [ShieldCheck, 'KVKK uyumlu', 'Silme yerine anonimleştirme'],
];

const FIELD = 'h-11 w-full rounded-lg border border-input bg-background/60 px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring';

/** Personel girişi. Oturum kaydı üst bileşende yapılır (onLogin). */
export default function LoginScreen({ dark, onToggleTheme, onLogin }) {
  const ids = { email: useId(), password: useId(), error: useId() };
  const submitRef = useRef(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const user = authenticate(email, password);
    if (!user) {
      setError('E-posta veya şifre hatalı. Lütfen bilgilerinizi kontrol edip tekrar deneyin.');
      return;
    }
    setError('');
    onLogin(user, remember, password);
  };

  const fill = (account) => {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
    submitRef.current?.focus();
  };

  const ThemeIcon = dark ? Sun : Moon;
  const themeLabel = dark ? 'Gündüz Odak temasına geç' : 'Gece Odak temasına geç';

  return (
    <div className="grid min-h-screen grid-cols-1 bg-background text-foreground min-[960px]:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative flex flex-col justify-between gap-10 overflow-hidden bg-[#0f3d6e] px-6 py-8 text-[#faf7f0] min-[960px]:px-12 min-[960px]:py-12 dark:bg-[#0b1a30]">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-[#ee5406]/25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-20 size-96 rounded-full bg-white/6 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <img src={LOGO} alt="" width="48" height="48" className="size-12 shrink-0 rounded-xl bg-[#faf7f0] object-contain p-1" />
          <div className="grid">
            <strong className="font-marka text-[26px] font-semibold leading-8">Odak 10,5</strong>
            <span className="text-[13px] font-medium text-[#faf7f0]/80">7/24 Kütüphane &amp; Kafe · Personel Portalı</span>
          </div>
        </div>

        <div className="relative hidden gap-6 min-[960px]:grid">
          <h2 className="font-marka text-[34px]! font-semibold leading-tight text-[#faf7f0]!">Odağınızı koruyan operasyon, tek ekranda.</h2>
          <ul className="grid grid-cols-2 gap-3">
            {FACTS.map(([Icon, title, text]) => (
              <li key={title} className="grid gap-1 rounded-xl border border-white/12 bg-white/7 p-3.5 backdrop-blur-sm">
                <Icon className="size-4 text-[#ff9a63]" aria-hidden="true" />
                <strong className="text-[15px] font-bold">{title}</strong>
                <span className="text-xs leading-5 text-[#faf7f0]/75">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <a href="../" className="relative inline-flex w-fit items-center gap-1.5 text-[13px] font-semibold text-[#faf7f0]! no-underline! hover:underline!">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Ana Siteye Dön
        </a>
      </aside>

      <main className="relative grid place-items-center px-5 py-10 min-[960px]:px-10">
        <button type="button" onClick={onToggleTheme} aria-label={themeLabel} title={themeLabel}
          className="absolute right-4 top-4 grid size-9 cursor-pointer place-items-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground">
          <ThemeIcon className="size-4" aria-hidden="true" />
        </button>

        <div className="grid w-full max-w-[420px] gap-5 rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-sm min-[960px]:p-8">
          <div className="grid gap-1">
            <h1 className="font-marka text-[26px]! font-semibold">Personel Girişi</h1>
            <p className="text-[13px] text-muted-foreground">Odak 10,5 CRM’e hesabınızla giriş yapın.</p>
          </div>

          <form onSubmit={submit} className="grid gap-4" noValidate>
            {error && (
              <p id={ids.error} role="alert" className="flex items-start gap-2 rounded-lg border border-red-600/40 bg-red-600/10 px-3 py-2.5 text-[13px] font-semibold leading-5 text-red-700 dark:text-red-300">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}
            <div className="grid gap-1.5">
              <label htmlFor={ids.email} className="text-[13px] font-bold">E-posta</label>
              <input id={ids.email} type="email" autoComplete="username" required value={email} placeholder="ad@odak105.com"
                aria-describedby={error ? ids.error : undefined} aria-invalid={error ? true : undefined}
                onChange={(e) => setEmail(e.target.value)} className={FIELD} />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor={ids.password} className="text-[13px] font-bold">Şifre</label>
              <div className="relative">
                <input id={ids.password} type={show ? 'text' : 'password'} autoComplete="current-password" required value={password} placeholder="Şifreniz"
                  aria-describedby={error ? ids.error : undefined} aria-invalid={error ? true : undefined}
                  onChange={(e) => setPassword(e.target.value)} className={cn(FIELD, 'pr-11')} />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Şifreyi gizle' : 'Şifreyi göster'} aria-pressed={show}
                  className="absolute right-1 top-1 grid size-9 cursor-pointer place-items-center rounded-md text-muted-foreground hover:text-foreground">
                  {show ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
              </div>
            </div>
            <label className="flex w-fit cursor-pointer items-center gap-2 text-[13px] font-semibold">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 accent-[#ee5406]" />
              Oturumu açık tut
            </label>
            <button ref={submitRef} type="submit"
              className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary text-sm font-bold text-primary-foreground hover:opacity-90">
              <LogIn className="size-4" aria-hidden="true" />
              Giriş Yap
            </button>
          </form>

          <div className="grid gap-2.5 border-t border-border pt-4">
            <p className="text-xs font-bold text-muted-foreground">Hızlı test hesapları (kutuları doldurur)</p>
            <div className="grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-4">
              {DEMO_ACCOUNTS.map((a) => (
                <button key={a.email} type="button" onClick={() => fill(a)} title={`${a.name} · ${a.role}`}
                  className={cn('h-8 cursor-pointer rounded-full border border-border bg-background/60 px-2 text-xs font-semibold hover:border-foreground/30 hover:bg-muted',
                    email === a.email && 'border-turuncu bg-turuncu/10')}>
                  {SHORT[a.email.split('@')[0]]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
