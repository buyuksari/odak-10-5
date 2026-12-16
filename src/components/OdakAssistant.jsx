import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Send, Sparkles, Trash2, X } from 'lucide-react';
import { answerAssistantQuery, buildShiftBriefing, suggestedQuestions } from '../services/odakAssistant.js';
import { appNow } from '../services/clock.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

const TONES = {
  ok: 'text-yesil',
  info: 'text-foreground',
  warn: 'text-bakir dark:text-turuncu',
  alert: 'text-red-700 dark:text-red-300',
};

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
  const { title, summary, metrics, items, actions, restricted, suggestions } = answer;
  return (
    <article className={cn('grid gap-2.5 rounded-lg border border-border bg-card p-3 text-card-foreground', restricted && 'border-turuncu')}>
      <h3 className="text-sm font-bold">{title}</h3>
      <p className="text-[13px] leading-5 tabular-nums">{summary}</p>
      {metrics?.length > 0 && (
        <dl className="grid grid-cols-2 gap-1.5">
          {metrics.map((m) => (
            <div key={m.label} className="min-w-0 rounded-md bg-muted px-2.5 py-1.5">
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

/**
 * Sağdan kayan yardımcı panel. App bunu `key={role}` ile bağlar: rol değişince sohbet sıfırlanır.
 * Geçmişte yalnız sorular tutulur; yanıtlar her seferinde güncel veri ve rolle yeniden hesaplanır,
 * böylece anonimleştirilen veya değişen kayıtların eski hali ekranda kalmaz.
 */
export function OdakAssistant({ open, onOpenChange, data, role, onNavigate }) {
  const [questions, setQuestions] = useState([]);
  const [draft, setDraft] = useState('');
  const inputRef = useRef(null);
  const lastRef = useRef(null);

  const briefing = useMemo(() => (open ? buildShiftBriefing({ data, role, now: appNow() }) : []), [open, data, role]);
  const messages = useMemo(
    () => (open ? questions.map((question) => ({ question, answer: answerAssistantQuery({ question, data, role, now: appNow() }) })) : []),
    [open, questions, data, role],
  );

  useEffect(() => {
    // Panel içeriği portalda bir kare sonra yerleşir.
    const frame = requestAnimationFrame(() => lastRef.current?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [open, questions.length]);

  const ask = (question) => {
    const text = question.trim();
    if (!text) return;
    setQuestions((list) => [...list, text]);
    setDraft('');
  };

  const go = ({ screenId, focus }) => {
    onOpenChange(false);
    // Zaman damgası tıklama anında yenilenir; aynı hedef ikinci kez de açılır.
    onNavigate(screenId, focus ? { ...focus, at: Date.now() } : null);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col sm:max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          // Dokunmatik cihazda klavye kendiliğinden açılmasın.
          if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
          else e.currentTarget.focus();
        }}
      >
        <header className="flex items-start gap-2 border-b border-border px-4 py-3">
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle className="flex items-center gap-1.5 text-base font-bold">
                <Sparkles className="size-4 text-turuncu" aria-hidden="true" />
                Odak Asistanı
              </SheetTitle>
              <Badge variant="secondary">{role}</Badge>
            </div>
            <SheetDescription className="text-xs text-muted-foreground">Canlı CRM verisi · Çevrimdışı</SheetDescription>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setQuestions([])} disabled={!questions.length} aria-label="Sohbeti temizle" title="Sohbeti temizle">
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
          <SheetClose asChild>
            <Button variant="ghost" size="icon" aria-label="Asistanı kapat"><X className="size-4" aria-hidden="true" /></Button>
          </SheetClose>
        </header>

        {briefing.length > 0 && (
          <section aria-label="Günlük Vardiya Brifingi" className="grid gap-1.5 border-b border-border px-4 py-2.5">
            <h2 className="text-xs font-bold text-muted-foreground">Günlük Vardiya Brifingi</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {briefing.map((card) => (
                <button key={card.label} type="button" onClick={() => go(card.action)}
                  className="grid cursor-pointer content-between rounded-md border border-border bg-card px-2.5 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="text-[11px] font-semibold leading-4 text-muted-foreground">{card.label}</span>
                  <strong className={cn('text-lg leading-6 tabular-nums', TONES[card.tone])}>{card.value}</strong>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3" role="log" aria-label="Sohbet">
          {messages.length === 0 ? (
            <div className="grid gap-2">
              <p className="text-[13px] text-muted-foreground">Şunlardan biriyle başlayabilirsiniz:</p>
              <Chips questions={suggestedQuestions(role)} onAsk={ask} />
            </div>
          ) : (
            <ol className="grid gap-3">
              {messages.map(({ question, answer }, i) => (
                <li key={i} ref={i === messages.length - 1 ? lastRef : undefined} className="grid gap-2">
                  <p className="max-w-[85%] justify-self-end break-words rounded-lg bg-primary px-3 py-1.5 text-[13px] font-semibold text-primary-foreground">{question}</p>
                  <AnswerCard answer={answer} onAsk={ask} onAction={go} />
                </li>
              ))}
            </ol>
          )}
        </div>

        <form className="flex gap-2 border-t border-border px-4 py-3" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
          <Input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Bir soru yazın…" aria-label="Asistana sorunuz" />
          <Button type="submit" size="icon" className="size-9" disabled={!draft.trim()} aria-label="Gönder">
            <Send className="size-4" aria-hidden="true" />
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
