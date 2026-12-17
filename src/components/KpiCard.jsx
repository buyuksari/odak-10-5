import { useState } from 'react';
import { Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import AnimatedNumber from './AnimatedNumber.jsx';

const number = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const TONES = {
  good: 'bg-yesil/12 text-yesil',
  bad: 'bg-bakir/10 text-bakir dark:bg-bakir/20 dark:text-[#ff9a63] dark:print:text-bakir',
  flat: 'bg-muted text-muted-foreground',
};

/** delta: { kind: 'percent' | 'point', change: number | null }. */
export function Delta({ delta, previousLabel, goodWhen }) {
  if (delta.change === null) {
    return <p className="text-[11.5px] text-muted-foreground">Kıyas yok{previousLabel ? ` · Önceki ${previousLabel}` : ''}</p>;
  }
  const rounded = Math.round(delta.change * 10) / 10;
  const arrow = rounded > 0 ? '▲' : rounded < 0 ? '▼' : '•';
  const tone = !rounded || !goodWhen ? 'flat' : (rounded > 0) === (goodWhen === 'up') ? 'good' : 'bad';
  const size = number.format(Math.abs(rounded));
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-muted-foreground">
      <Badge variant="secondary" className={cn('rounded-md px-1.5 py-0 text-[11.5px] leading-5', TONES[tone])}>
        {arrow} {delta.kind === 'percent' ? `%${size}` : `${size} puan`}
      </Badge>
      <span className="whitespace-nowrap">Önceki {previousLabel}</span>
    </p>
  );
}

/** Eksensiz mini eğilim çizgisi. points: sayı dizisi (en az 2). Yatay teğetli eğri, taşma yapmaz. */
function Sparkline({ points, label }) {
  const min = Math.min(...points);
  const span = Math.max(...points) - min;
  const xy = points.map((v, i) => [(i / (points.length - 1)) * 100, span ? 28 - ((v - min) / span) * 26 : 15]);
  const path = xy.map(([x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = xy[i - 1];
    const mid = (px + x) / 2;
    return `C${mid},${py} ${mid},${y} ${x},${y}`;
  }).join(' ');
  return (
    <svg className="h-6 w-16 min-w-0 shrink overflow-visible opacity-55" viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label={label}>
      <title>{label}</title>
      <path d={path} fill="none" stroke="var(--primary)" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Formül ve kaynak: üzerine gelince veya dokununca açılır; kart boyu değişmez. */
export function InfoTip({ label, info, hint }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button type="button" aria-label={`${label}: formül ve kaynak`}
          // preventDefault: Radix'in tıklamada kapatan varsayılanını durdurur.
          onPointerDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); setOpen(true); }}
          className="-m-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground/70 hover:text-foreground print:hidden">
          <Info className="size-3.5" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 font-medium leading-relaxed" collisionPadding={8}>
        {hint && <span className="mb-1 block border-b border-border pb-1 font-bold">{hint}</span>}
        {info}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * value null/undefined ise "—" gösterilir; hesaplama çağıran tarafta canlı veriden yapılır.
 * hint kart gövdesinde yer almaz: ⓘ içinde (ve ipucu basılamadığı için yalnız çıktıda) görünür.
 * flow: { value, format } verilirse sayı, değişince akarak güncellenir; value yine metin karşılığıdır.
 */
export function KpiCard({ label, value, hint, info, delta, previousLabel, goodWhen, flat, trend, badge, flow, className, children }) {
  const missing = value === null || value === undefined;
  const Box = flat ? 'article' : Card;
  return (
    <Box className={cn('flex min-w-0 flex-col break-inside-avoid', flat ? 'gap-1 p-4' : 'gap-2 border-border/80 p-4 shadow-xs', className)}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-xs font-medium leading-4 text-muted-foreground">{label}</h3>
        {(info || hint) && <InfoTip label={label} info={info} hint={hint} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className={cn('whitespace-nowrap font-odak font-bold tracking-tight tabular-nums text-foreground', flat ? 'text-xl leading-7' : 'text-2xl leading-8', missing && 'opacity-45')}>
        {missing ? '—' : flow ? <AnimatedNumber value={flow.value} format={flow.format} /> : value}
        </p>
        {badge}
      </div>
      {children}
      {hint && <p className="hidden text-[11px] text-muted-foreground print:block">{hint}</p>}
      <div className="mt-auto flex min-w-0 items-end justify-between gap-2">
        {delta && <Delta delta={delta} previousLabel={previousLabel} goodWhen={goodWhen} />}
        {trend?.length > 1 && <Sparkline points={trend} label={`${label}: ${trend.length} aylık eğilim`} />}
      </div>
    </Box>
  );
}
