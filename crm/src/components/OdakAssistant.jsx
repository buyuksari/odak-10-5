import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight, Banknote, CircleAlert, ClipboardList, Coffee, DoorOpen, Info, Lock, Mail, Megaphone, MessageCircleQuestion,
  Moon, Repeat, Send, ShieldCheck, Sparkles, Trash2, TrendingDown, Trophy, Users, X,
} from 'lucide-react';
import { answerAssistantQuery, askRemoteAssistant, buildShiftBriefing, REVENUE_QUESTION, shouldUseAi, suggestedQuestions } from '../services/odakAssistant.js';
import { appNow } from '../services/clock.js';
import { ROLES } from '../domain/roles.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

const BRIEFING_QUESTION = 'Vardiya özeti';

const TONES = {
  ok: { text: 'text-yesil', dot: 'bg-yesil', label: 'Yolunda' },
  info: { text: 'text-foreground', dot: 'bg-primary', label: 'Bilgi' },
  warn: { text: 'text-bakir dark:text-turuncu', dot: 'bg-turuncu', label: 'Dikkat' },
  alert: { text: 'text-red-700 dark:text-red-300', dot: 'bg-red-600 dark:bg-red-400', label: 'Acil' },
};

/** Brifing kartı etiketi -> ikon. */
const BRIEFING_ICONS = [
  [/dolap/i, Lock], [/abonelik/i, Repeat], [/talep|sla/i, CircleAlert], [/oda/i, DoorOpen],
  [/izinli/i, Mail], [/kampanya/i, Megaphone],
];
const briefingIcon = (label) => BRIEFING_ICONS.find(([pattern]) => pattern.test(label))?.[1] ?? Users;

/** Önerilen soruların ikon ve açıklaması. */
const PROMPTS = {
  'Aralık performansını yorumla ve 3 öneri ver': [Sparkles, 'Yapay zekâ ile kısa yorum ve öneriler'],
  'Gece payını artırmak için kampanya öner': [Sparkles, 'Yapay zekâ ile kampanya fikirleri'],
  'Vardiya özeti': [ClipboardList, 'Bugün öne çıkan işler tek kartta'],
  [REVENUE_QUESTION]: [Banknote, 'Net satış, düzenli gelir ve ortalama sipariş'],
  'Kaç dolap boş?': [Lock, 'Dolu, boş ve süresi bitecek dolaplar'],
  'Süre aşımı olan talep var mı?': [CircleAlert, 'Açık talepler ve yanıt süreleri'],
  'En çok satanlar neler?': [Coffee, 'Dönemin ilk beş ürünü ve kafe ek satışı'],
  'Gece payı hedefte mi?': [Moon, '23.00–07.00 girişlerinin payı'],
  'Boş grup odası var mı?': [DoorOpen, '1. kattaki grup odalarının şu anki durumu'],
  'Biten dolaplar hangileri?': [Lock, '7 gün içinde süresi dolacak dolaplar'],
  'Acil talep var mı?': [CircleAlert, 'Bekleyen acil talepler ve yanıt süreleri'],
  'Boş masa var mı?': [Users, 'Kat kat boş masa ve deneme koltuğu'],
  'Risk altında kaç öğrenci var?': [TrendingDown, 'RFM risk segmenti ve izinli kitle'],
  'SMS izni kaç kişide açık?': [ShieldCheck, 'Kampanya gönderilebilecek kişi sayısı'],
  'Şampiyonlar segmenti': [Trophy, 'En değerli öğrenciler ve izinleri'],
  'Abonelik kaybı ile pasifleşme farkı nedir?': [Info, 'İki kayıp türü nasıl ayrılır?'],
  'Aktif kampanya var mı?': [Megaphone, 'Kampanya kitlesi ve izinli kanallar'],
  'KVKK anonimleştirme nasıl işler?': [ShieldCheck, 'Hangi alanlar maskelenir, ne korunur?'],
};
const EXTRA_PROMPTS = {
  [ROLES.ADMIN]: ['En çok satanlar neler?', 'Gece payı hedefte mi?', 'Aralık performansını yorumla ve 3 öneri ver'],
  [ROLES.OPS]: ['Boş masa var mı?', 'En çok satanlar neler?'],
  [ROLES.SUPPORT]: ['Boş grup odası var mı?', 'Boş masa var mı?'],
  [ROLES.MARKETING]: ['Aktif kampanya var mı?', 'KVKK anonimleştirme nasıl işler?', 'Gece payını artırmak için kampanya öner'],
};

const EASE_OUT = [0.22, 1, 0.36, 1];

function Chips({ questions, onAsk }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {questions.map((q) => (
        <Button key={q} variant="outline" size="sm" className="h-auto whitespace-normal rounded-full py-1.5 text-left" onClick={() => onAsk(q)}>
          {q}
        </Button>
      ))}
    </div>
  );
}

function AnswerCard({ answer, onAsk, onAction }) {
  const { title, summary, metrics, items, actions, restricted, suggestions, ai, loading } = answer;
  return (
    <article className={cn('grid gap-2.5 rounded-2xl rounded-tl-md border border-border bg-card p-3.5 text-card-foreground', restricted && 'border-turuncu')} aria-busy={loading || undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold">{title}</h3>
        {ai && <Badge variant="secondary" className="gap-1"><span aria-hidden="true">✦</span> Yapay Zekâ</Badge>}
      </div>
      <p className={cn('text-[13px] leading-5 tabular-nums', ai && 'whitespace-pre-line', loading && 'animate-pulse text-muted-foreground')}>{summary}</p>
      {metrics?.length > 0 && (
        <dl className="grid grid-cols-2 gap-1.5">
          {metrics.map((m) => (
            <div key={m.label} className="min-w-0 rounded-lg bg-muted px-2.5 py-1.5">
              <dt className="text-[11px] font-semibold leading-4 text-foreground/70">{m.label}</dt>
              <dd className="break-words text-sm font-bold tabular-nums">{m.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {items?.length > 0 && (
        <ul className="grid divide-y divide-border text-[12.5px] leading-5">
          {items.map((item) => (
            <li key={item.label} className="grid py-1.5 tabular-nums">
              <span className="font-semibold">{item.label}</span>
              {item.detail && <span className="break-words text-muted-foreground">{item.detail}</span>}
            </li>
          ))}
        </ul>
      )}
      {actions?.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {actions.map((a, i) => (
            <Button key={a.label} size="sm" variant={i ? 'outline' : 'default'} className="h-auto min-h-8 whitespace-normal py-1 text-left" onClick={() => onAction(a)}>
              {a.label}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          ))}
        </div>
      )}
      {suggestions && <Chips questions={suggestions} onAsk={onAsk} />}
    </article>
  );
}

function Briefing({ cards, onGo }) {
  return (
    <section aria-label="Günlük Vardiya Brifingi" className="grid gap-2">
      <h2 className="text-xs font-bold text-muted-foreground">Günlük Vardiya Brifingi</h2>
      <div className="grid grid-cols-2 gap-2">
        {cards.map((card) => {
          const Icon = briefingIcon(card.label);
          const tone = TONES[card.tone] ?? TONES.info;
          return (
            <button key={card.label} type="button" onClick={() => onGo(card.action)}
              className="group grid cursor-pointer content-between gap-1 rounded-xl border border-border bg-card px-3 py-2.5 text-left outline-none transition-colors hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring">
              <span className="flex items-center justify-between gap-2">
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className={cn('size-2 rounded-full', tone.dot)} title={tone.label}><span className="sr-only">{tone.label}</span></span>
              </span>
              <span className="text-[11.5px] font-semibold leading-4 text-muted-foreground">{card.label}</span>
              <span className="flex items-end justify-between gap-2">
                <strong className={cn('text-xl leading-6 tabular-nums', tone.text)}>{card.value}</strong>
                <ArrowRight className="size-3.5 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1 group-focus-visible:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Welcome({ role, onAsk }) {
  const questions = [...suggestedQuestions(role), ...(EXTRA_PROMPTS[role] ?? [])];
  return (
    <section aria-label="Önerilen sorular" className="grid gap-2.5">
      <div className="grid gap-0.5 text-center">
        <p className="font-marka text-[19px] font-semibold leading-7">Merhaba, neye odaklanalım?</p>
        <p className="text-[13px] text-muted-foreground">Bir karta dokunun ya da sorunuzu aşağıya yazın.</p>
      </div>
      <ul className="grid gap-1.5">
        {questions.map((q) => {
          const [Icon, description] = PROMPTS[q] ?? [MessageCircleQuestion, 'Canlı CRM verisinden yanıtlanır'];
          return (
            <li key={q}>
              <button type="button" onClick={() => onAsk(q)}
                className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left outline-none transition-colors hover:border-foreground/30 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground group-hover:bg-card"><Icon className="size-4" aria-hidden="true" /></span>
                <span className="grid min-w-0 flex-1">
                  <span className="text-[13px] font-bold leading-5">{q}</span>
                  <span className="truncate text-xs text-muted-foreground">{description}</span>
                </span>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Çekmecenin içeriği. Yalnız panel görünürken (kapanış animasyonu dahil) bağlıdır.
 * Geçmişte yalnız sorular tutulur; yanıtlar her seferinde güncel veri ve rolle yeniden hesaplanır,
 * böylece anonimleştirilen veya değişen kayıtların eski hali ekranda kalmaz.
 */
function AssistantPanel({ questions, setQuestions, remote, setRemote, epochRef, inputRef, data, role, onGo }) {
  const [draft, setDraft] = useState('');
  const logRef = useRef(null);
  const lastRef = useRef(null);
  const briefing = useMemo(() => buildShiftBriefing({ data, role, now: appNow() }), [data, role]);
  const messages = useMemo(
    () => questions.map((question, i) => {
      const local = answerAssistantQuery({ question, data, role, now: appNow() });
      const state = remote[i];
      if (state?.loading) return { question, answer: { title: 'Yapay Zekâ Analizi', summary: 'Odak Asistanı verileri analiz ediyor…', ai: true, loading: true } };
      return { question, answer: state?.answer ?? local };
    }),
    [questions, remote, data, role],
  );
  const busy = Object.values(remote).some((s) => s.loading);
  const chatting = messages.length > 0;

  useEffect(() => {
    // Panel içeriği portalda bir kare sonra yerleşir.
    const frame = requestAnimationFrame(() => {
      const log = logRef.current;
      const last = lastRef.current;
      // scrollIntoView kayan paneli de oynatabilir; yalnız sohbet alanı kaydırılır.
      if (log && last) log.scrollTop += last.getBoundingClientRect().top - log.getBoundingClientRect().top - 12;
    });
    return () => cancelAnimationFrame(frame);
  }, [questions.length]);

  const ask = (question) => {
    const text = question.trim();
    if (!text || busy) return;
    const index = questions.length;
    const now = appNow();
    const local = answerAssistantQuery({ question: text, data, role, now });
    setQuestions((list) => [...list, text]);
    setDraft('');
    if (!shouldUseAi(text, local, data)) return;
    const epoch = epochRef.current;
    const history = messages.filter((m) => m.answer.ai && !m.answer.loading).slice(-2)
      .flatMap((m) => [{ role: 'user', text: m.question.slice(0, 200) }, { role: 'model', text: m.answer.summary.slice(0, 400) }]);
    setRemote((r) => ({ ...r, [index]: { loading: true } }));
    askRemoteAssistant({ question: text, data, role, now, history }).then((answer) => {
      if (epoch !== epochRef.current) return; // sohbet temizlendi
      setRemote((r) => ({ ...r, [index]: { answer } })); // null: yerel yanıta sessiz dönüş
    });
  };

  return (
    <>
      <header className="flex items-start gap-3 border-b border-border bg-card px-4 py-3">
        <img src={`${import.meta.env.BASE_URL}odak-mark.png`} alt="" width="44" height="44" className="size-11 shrink-0 rounded-xl border border-border bg-[#faf7f0] object-contain p-0.5" />
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <SheetTitle className="flex items-center gap-1.5 font-marka text-lg font-semibold leading-6">
              Odak Asistanı
              <Sparkles className="size-4 text-turuncu" aria-hidden="true" />
            </SheetTitle>
            <Badge variant="secondary">{role}</Badge>
          </div>
          <SheetDescription className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-yesil" aria-hidden="true" />
            <strong className="font-bold text-foreground">7/24 Operasyon Asistanı</strong>
            <span>Canlı CRM verisiyle</span>
          </SheetDescription>
        </div>
        <Button variant="ghost" size="icon" onClick={() => { epochRef.current += 1; setRemote({}); setQuestions([]); inputRef.current?.focus(); }} disabled={!chatting} aria-label="Sohbeti temizle" title="Sohbeti temizle">
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
        <SheetClose asChild>
          <Button variant="ghost" size="icon" aria-label="Asistanı kapat"><X className="size-4" aria-hidden="true" /></Button>
        </SheetClose>
      </header>

      <div ref={logRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3" role="log" aria-label="Sohbet">
        {!chatting && (
          <div className="grid gap-4">
            {briefing.length > 0 && <Briefing cards={briefing} onGo={onGo} />}
            <Welcome role={role} onAsk={ask} />
          </div>
        )}
        <ol className="grid gap-4">
          {/* initial={false}: panel yeniden açıldığında eski mesajlar tekrar canlandırılmaz. */}
          <AnimatePresence initial={false}>
            {messages.map(({ question, answer }, i) => (
              <motion.li key={i} ref={i === messages.length - 1 ? lastRef : undefined} className="grid gap-2"
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: EASE_OUT }}>
                <p className="max-w-[85%] justify-self-end break-words rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-[13px] font-semibold text-primary-foreground">{question}</p>
                <AnswerCard answer={answer} onAsk={ask} onAction={onGo} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      </div>

      <div className="grid gap-2 px-3 pb-14 pt-1">
        {chatting && (
          <Button variant="outline" size="sm" className="justify-self-start rounded-full" disabled={busy} onClick={() => ask(BRIEFING_QUESTION)}>
            <ClipboardList className="size-3.5" aria-hidden="true" />
            {BRIEFING_QUESTION}
          </Button>
        )}
        <form className="flex items-center gap-2 rounded-full border border-input bg-card py-1.5 pl-4 pr-1.5 shadow-sm focus-within:ring-2 focus-within:ring-ring" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
          <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Bir soru yazın…" aria-label="Asistana sorunuz" disabled={busy}
            className="h-9 min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground" />
          <Button type="submit" size="icon" className="size-9 rounded-full" disabled={busy || !draft.trim()} aria-label="Gönder">
            <Send className="size-4" aria-hidden="true" />
          </Button>
        </form>
      </div>
    </>
  );
}

/** Sağdan kayan yardımcı panel. App bunu `key={role}` ile bağlar: rol değişince sohbet sıfırlanır. */
export function OdakAssistant({ open, onOpenChange, data, role, onNavigate }) {
  const [questions, setQuestions] = useState([]);
  const [remote, setRemote] = useState({});
  const epochRef = useRef(0);
  const inputRef = useRef(null);

  const go = ({ screenId, focus }) => {
    onOpenChange(false);
    // Zaman damgası tıklama anında yenilenir; aynı hedef ikinci kez de açılır.
    onNavigate(screenId, focus ? { ...focus, at: Date.now() } : null);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          // Dokunmatik cihazda klavye kendiliğinden açılmasın.
          if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true });
          else e.currentTarget.focus();
        }}
      >
        <AssistantPanel questions={questions} setQuestions={setQuestions} remote={remote} setRemote={setRemote} epochRef={epochRef} inputRef={inputRef} data={data} role={role} onGo={go} />
      </SheetContent>
    </Sheet>
  );
}
