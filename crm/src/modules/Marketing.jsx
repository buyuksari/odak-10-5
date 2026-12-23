import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, CircleCheck, Gauge, Plus, Sparkles, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import AnimatedNumber from '../components/AnimatedNumber.jsx';
import EChart from '../components/EChart.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Modal } from '../components/Modal.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { fmtDate, parseTL } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import { createCampaignSimulation, newIdempotencyKey } from '../services/crmActions.js';
import {
  AUDIENCE_SEGMENTS, campaignAudience, COHORT_MONTHS, computeCampaigns, computeCohorts, computeRfm,
  F_RULE_LABEL, M_RULES, R_RULES, RFM_PERIODS,
} from '../domain/analytics.js';
import { can, screenAccess } from '../domain/roles.js';
import { formatTL, maskCustomerForRole } from '../domain/rules.js';
import { CONSENT_CHANNELS } from '../domain/constants.js';

const CHANNEL_LABELS = { sms: 'SMS', email: 'E-posta', phone: 'Telefon' };
const one = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const score = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (v) => (v === null || v === undefined ? '—' : `%${one.format(v * 100)}`);
const count = (n) => n.toLocaleString('tr-TR');

const strategy = (goal, actions, channel, metric, tone) => ({ goal, actions, channel, metric, tone });
const STRATEGIES = {
  'Şampiyonlar': strategy('Bağlılığı ödüllendirip tavsiye kaynağına dönüştürmek',
    ['Sınav haftasında öncelikli grup odası hakkı', 'Arkadaşını getirene günlük geçiş', 'Yeni dolap ve oturma düzeni için erken görüş alma'],
    'E-posta', 'Yenileme oranı ve getirilen yeni üye', 'is-strong'),
  'Sadık müşteriler': strategy('Ziyaret düzenini aylık üyeliğe bağlamak',
    ['Aylık üyelik + şifreli dolap paketi önerisi', '10. ziyarette ücretsiz filtre kahve', '2. Kat sessiz masada sınav dönemi ön rezervasyon'],
    'SMS', 'Aylık üyeliğe geçiş ve düzenli gelir', 'is-strong'),
  'Potansiyel sadıklar': strategy('Alışkanlık oluşturup sıklığı artırmak',
    ['Haftalık pakete yükseltme teklifi', 'Hafta içi akşam için kafe + geçiş ikilisi', 'Deneme oturumu davetiyle 1. Katı tanıtma'],
    'E-posta', '30 gün içinde ikinci ve üçüncü ziyaret', 'is-mid'),
  'Yeni müşteriler': strategy('İlk deneyimi ikinci ziyarete çevirmek',
    ['İlk hafta ücretsiz filtre kahve', 'Üç katı anlatan karşılama turu', 'Gürültü veya Wi-Fi sorunu yaşayıp yaşamadığını sorma'],
    'SMS', '14 gün içinde geri dönüş oranı', 'is-new'),
  'Umut vadeden': strategy('Doğru katı ve saati bulmasına yardım etmek',
    ['Gece 23.00–07.00 geçişini tanıtma', 'Grup odası ilk saat indirimi', '4’lü deneme paketi önerisi'],
    'E-posta', 'İkinci alışveriş oranı', 'is-new'),
  'İlgi bekliyor': strategy('Seyrelen ziyareti yeniden canlandırmak',
    ['Sınav takvimine göre hatırlatma', 'Ücretsiz büyük demleme çay', 'Açık destek veya gürültü şikâyeti varsa önce onu kapatma'],
    'E-posta', '30 gün içinde tekrar ziyaret', 'is-mid'),
  'Uyumak üzere': strategy('Pasifleşmeden önce geri çağırmak',
    ['Bir sonraki günlük geçişte indirim', 'Hafta sonu deneme oturumu daveti', 'Açık gürültü şikâyeti kontrolü'],
    'SMS', '21 gün içinde geri dönüş', 'is-risk'),
  'Risk altında': strategy('Sık gelen ama kaybolmaya başlayan öğrenciyi geri kazanmak',
    ['Ayrılma nedenini soran kısa arama', 'Gençlik Merkezi’ne karşı sessiz kat + dolap avantajlı geri kazanım teklifi', 'Açık gürültü şikâyeti kontrolü'],
    'Telefon', 'Geri kazanılan müşteri sayısı', 'is-risk'),
  'Kaybetmemeliyiz': strategy('En sık gelmiş ama uzaklaşan müşteriyi kaybetmemek',
    ['Resepsiyondan kişisel arama', '1 haftalık ücretsiz dolap', 'Gençlik Merkezi rekabetine karşı 7/24 erişim vurgulu geri dönüş paketi'],
    'Telefon', '30 gün içinde geri dönüş ve yenileme', 'is-risk'),
  'Uykuda': strategy('Düşük maliyetle yeniden hatırlatmak',
    ['Sınav dönemi açılışında tek hatırlatma', 'Dönüşte ücretsiz kahve', 'İzin yoksa hiç iletişim kurmama'],
    'SMS', 'Geri dönüş başına maliyet', 'is-mid'),
};

const CARD = 'min-w-0 gap-4 rounded-2xl p-4 shadow-xs sm:p-5';
const MONEY = { style: 'currency', currency: 'TRY' };
const PERCENT = { style: 'percent', maximumFractionDigits: 1 };
const Stat = ({ label, value, format, hint, className }) => (
  <Card className={cn('min-w-0 gap-1 rounded-2xl p-3 shadow-xs sm:p-4', className)}>
    <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
    <p className="break-words text-[15px] font-bold leading-7 tracking-tight tabular-nums sm:text-xl">
      {typeof value === 'string' ? value : <AnimatedNumber value={value} format={format} />}
    </p>
    {hint && <p className="text-xs leading-4 text-muted-foreground">{hint}</p>}
  </Card>
);
const money = (kurus) => (Number.isFinite(kurus) ? kurus / 100 : null);

/** Canvas CSS değişkeni okuyamaz; seri renkleri temaya göre burada seçilir. */
const subscribeTheme = (notify) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ['data-odak-theme'] });
  return () => observer.disconnect();
};
const useDark = () => useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.odakTheme === 'dark');

/** Segment tonları: [gündüz, gece, etiket rengi]. Yeşil = değerli, lacivert = büyüyen, kum/antrasit = sönen, bakır = risk. */
const TONES = {
  'Şampiyonlar': ['#184a3b', '#24735b', '#fff'],
  'Sadık müşteriler': ['#1f5a48', '#2b7d63', '#fff'],
  'Potansiyel sadıklar': ['#0f3d6e', '#1d5590', '#fff'],
  'Yeni müşteriler': ['#1a4a7a', '#2865a6', '#fff'],
  'Umut vadeden': ['#23507d', '#2f6ba5', '#fff'],
  'İlgi bekliyor': ['#d9c9a0', '#d9c9a0', '#18222f'],
  'Uyumak üzere': ['#bba981', '#b5a37d', '#18222f'],
  'Uykuda': ['#333f4c', '#4d5c6d', '#fff'],
  'Risk altında': ['#ee5406', '#ee5406', '#111111'],
  'Kaybetmemeliyiz': ['#9a3400', '#b23c00', '#fff'],
};
const toneOf = (name, dark) => TONES[name][dark ? 1 : 0];
const GROUPS = [
  { name: 'Değerli & Sadık', badge: 'is-good', color: ['#3a7862', '#2f7a62'], segments: ['Şampiyonlar', 'Sadık müşteriler'] },
  { name: 'Büyüyen & Nötr', badge: 'is-info', color: ['#3a6a9c', '#34679c'], segments: ['Potansiyel sadıklar', 'Yeni müşteriler', 'Umut vadeden', 'İlgi bekliyor'] },
  { name: 'Risk & Kayıp', badge: 'is-warn', color: ['#b4511f', '#a84a1c'], segments: ['Risk altında', 'Kaybetmemeliyiz', 'Uyumak üzere', 'Uykuda'] },
];
const VIEWS = [
  { id: 'treemap', label: 'Treemap', title: 'Segment büyüklükleri' },
  { id: 'bubble', label: 'Balon (R×F×M)', title: 'Stratejik kuadran haritası' },
  { id: 'sunburst', label: 'Sunburst', title: 'Grup ve segment halkaları' },
  { id: 'pareto', label: 'Pareto 80/20', title: 'Konsantrasyon eğrisi' },
];

function Segmented({ label, options, value, onChange }) {
  return (
    <div className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg border border-border bg-background/60 p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <Button key={o.id} variant="ghost" size="sm" aria-pressed={o.id === value} onClick={() => onChange(o.id)}
          className="h-auto min-h-8 whitespace-normal px-2.5 py-1 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
          {o.label}
        </Button>
      ))}
    </div>
  );
}

const compactTL = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });
const shortTL = (kurus) => `₺${compactTL.format(kurus / 100)}`;
const shareText = (v, total) => percent(total ? v / total : 0);

/** 6 haneli hex rengi açar (+) veya koyulaştırır (-). */
const shade = (hex, amount) => `#${[1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16);
  return Math.round(c + (amount > 0 ? 255 - c : c) * amount).toString(16).padStart(2, '0');
}).join('')}`;
const alpha = (hex, a) => `${hex}${Math.round(a * 255).toString(16).padStart(2, '0')}`;

let ruler;
const textWidth = (text, size, weight = 700) => {
  ruler ??= document.createElement('canvas').getContext('2d');
  ruler.font = `${weight} ${size}px Manrope, system-ui, sans-serif`;
  return ruler.measureText(text).width;
};

/** Kutuya sığan en zengin etiket: değer + ad + pay, sonra değer + pay, sonra yalnız değer, yoksa boş. */
function tileLabel({ name, long, short, share, width, height }) {
  const room = width - 22;
  const words = textWidth(name, 12) <= room ? [name] : name.split(' ');
  const big = [long, short].find((v) => textWidth(v, 24, 800) <= room);
  if (big && height >= 70 + words.length * 16 && words.every((line) => textWidth(line, 12) <= room)) {
    return [`{v|${big}}`, ...words.map((line) => `{n|${line}}`), `{p|${share}}`].join('\n');
  }
  if (textWidth(short, 16, 800) <= room && textWidth(share, 12) <= room && height >= 58) return `{s|${short}}\n{p|${share}}`;
  return textWidth(short, 12, 800) <= width - 24 && height >= 40 ? `{m|${short}}` : '';
}

/** rows: [{ name, count, r, f, netKurus }]; netKurus yalnız finans yetkisinde doludur. */
function rfmOption({ view, rows, selected, metric, finance, dark, narrow, chartRef }) {
  const card = dark ? '#0e1d33' : '#faf7f0';
  const ink = dark ? '#f4f7fb' : '#18222f';
  const muted = dark ? '#93a5bd' : '#4e5c6e';
  const revenue = metric === 'revenue';
  const value = (row) => (revenue ? row.netKurus / 100 : row.count);
  const total = rows.reduce((t, row) => t + value(row), 0);
  const byName = new Map(rows.map((row) => [row.name, row]));
  const describe = (name, extra) => {
    const row = byName.get(name);
    if (!row) return name;
    return [`<strong>${name}</strong>`, `${count(row.count)} kişi`,
      `${revenue ? 'Ciro' : 'Kişi'} payı ${shareText(value(row), total)}`,
      row.count ? `Ortalama R ${one.format(row.r)} · F ${one.format(row.f)}` : null,
      finance ? `Net satış ${formatTL(row.netKurus)}` : null, extra].filter(Boolean).join('<br/>');
  };
  const tooltip = { confine: true, formatter: ({ name }) => describe(name) };

  if (view === 'treemap') {
    const data = rows.filter((row) => value(row) > 0);
    return {
      tooltip,
      series: [{
        type: 'treemap', roam: false, nodeClick: false, breadcrumb: { show: false }, top: 4, left: 4, right: 4, bottom: 4,
        itemStyle: { gapWidth: narrow ? 4 : 6, borderWidth: 0, borderRadius: 10, borderColor: card },
        emphasis: { itemStyle: { shadowBlur: 14, shadowColor: 'rgba(0,0,0,0.25)' } },
        data: data.map((row) => {
          const on = row.name === selected;
          const tone = toneOf(row.name, dark);
          const darkText = TONES[row.name][2] !== '#fff';
          // Seçili olmayan kutular %78 opaklıkla geri çekilir; gradyan etiketten uzaklaştıkça derinleşir.
          const fill = (hex) => (on ? hex : alpha(hex, 0.78));
          const color = dark && !on && row.name === 'Risk altında' ? '#fff' : TONES[row.name][2];
          const text = { color, fontWeight: 800 };
          return {
            name: row.name,
            value: value(row),
            itemStyle: {
              color: {
                type: 'linear', x: 0, y: 0, x2: 0.35, y2: 1,
                colorStops: [{ offset: 0, color: fill(tone) }, { offset: 1, color: fill(shade(tone, darkText ? 0.16 : -0.22)) }],
              },
              borderRadius: 10,
              ...(on && { borderWidth: 2, borderColor: alpha(ink, 0.55), shadowBlur: 18, shadowColor: alpha(tone, 0.75) }),
            },
            label: {
              show: true, position: 'insideTopLeft', distance: 10, overflow: 'none', color,
              rich: {
                v: { ...text, fontSize: 24, lineHeight: 30 },
                s: { ...text, fontSize: 16, lineHeight: 21 },
                m: { ...text, fontSize: 12, lineHeight: 15 },
                n: { ...text, fontSize: 12, fontWeight: 700, lineHeight: 16 },
                p: { ...text, fontSize: 12, fontWeight: 600, lineHeight: 18 },
              },
              formatter: ({ dataIndex }) => {
                const box = chartRef.current?.getModel().getSeriesByIndex(0).getData().getItemLayout(dataIndex);
                if (!box) return '';
                return tileLabel({
                  name: row.name, share: shareText(value(row), total), width: box.width, height: box.height,
                  long: revenue ? formatTL(row.netKurus) : count(row.count),
                  short: revenue ? shortTL(row.netKurus) : count(row.count),
                });
              },
            },
          };
        }),
      }],
    };
  }

  if (view === 'bubble') {
    const max = Math.max(1, ...rows.map(value));
    // Çizgiler puan aralarından (0,5 · 1,5 …), etiketler puanların üzerinden geçer.
    const scores = [1, 2, 3, 4, 5];
    const grid = dark ? 'rgba(255,255,255,0.07)' : 'rgba(92,68,32,0.11)';
    // Üstteki fazladan pay, bölge adlarının F=5 balonlarıyla çakışmasını önler.
    const top = 5.9;
    const axis = (name, gap, end) => ({
      type: 'value', min: 0.5, max: end, interval: 1, name, nameLocation: 'middle', nameGap: gap,
      axisLabel: { customValues: scores }, axisTick: { customValues: scores }, axisLine: { show: false },
      splitLine: { lineStyle: { type: 'dashed', color: grid } },
    });
    const zone = (name, from, to, color, position, textColor) => [
      { name, coord: from, itemStyle: { color }, label: { position, color: textColor } },
      { coord: to },
    ];
    const tint = dark ? 0.13 : 0.075;
    return {
      tooltip,
      grid: { left: narrow ? 34 : 46, right: narrow ? 8 : 16, top: 8, bottom: 46 },
      xAxis: axis('Ortalama R (tazeler sağda)', 28, 5.5),
      yAxis: axis('Ortalama F (sık gelenler üstte)', narrow ? 22 : 30, top),
      series: [{
        type: 'scatter',
        markArea: {
          silent: true,
          label: { fontSize: narrow ? 10 : 11.5, fontWeight: 700, distance: 8 },
          data: [
            zone('Şampiyon & Sadık', [3, 3], [5.5, top], alpha(dark ? '#34b388' : '#1f5a48', tint), 'insideTopRight', dark ? '#8fdcc0' : '#1f5a48'),
            zone('Acil Kurtarma', [0.5, 3], [3, top], alpha('#ee5406', tint), 'insideTopLeft', dark ? '#ffab7d' : '#8f3900'),
            zone('Yeni & Büyüyen', [3, 0.5], [5.5, 3], alpha(dark ? '#4a90d9' : '#0f3d6e', tint), 'insideBottomRight', dark ? '#a5cdfb' : '#0f3d6e'),
            zone('Uykuda', [0.5, 0.5], [3, 3], alpha(dark ? '#93a5bd' : '#333f4c', tint * 0.8), 'insideBottomLeft', muted),
          ],
        },
        markLine: {
          silent: true, symbol: 'none', label: { show: false },
          lineStyle: { type: [6, 5], width: 1, color: alpha(dark ? '#f4f7fb' : '#18222f', 0.32) },
          data: [{ xAxis: 3 }, { yAxis: 3 }],
        },
        // Küçük balonlar üstte kalsın ki tıklanabilsin.
        data: rows.filter((row) => row.count > 0).sort((a, b) => value(b) - value(a)).map((row) => {
          const on = row.name === selected;
          const tone = toneOf(row.name, dark);
          const ring = dark ? shade(tone, 0.45) : tone;
          return {
            name: row.name,
            value: [row.r, row.f, value(row)],
            symbolSize: (narrow ? 12 : 18) + Math.sqrt(value(row) / max) * (narrow ? 30 : 54),
            itemStyle: {
              color: alpha(tone, on ? 0.9 : 0.55), borderColor: ring, borderWidth: on ? 2.5 : 1.25,
              ...(on && { shadowBlur: 20, shadowColor: ring }),
            },
            label: { show: !narrow || on, position: narrow && row.r > 4.3 ? 'bottom' : 'top', ...(narrow && row.r > 4.3 && { offset: [-16, 0] }), color: ink, fontSize: on ? 12.5 : 11, fontWeight: on ? 800 : 700, formatter: row.name },
          };
        }),
        labelLayout: { hideOverlap: true },
      }],
    };
  }

  if (view === 'pareto') {
    const sorted = [...rows].sort((a, b) => value(b) - value(a));
    let running = 0;
    const cumulative = sorted.map((row) => {
      running += value(row);
      return total ? Math.round((running / total) * 1000) / 10 : 0;
    });
    return {
      tooltip: {
        trigger: 'axis', confine: true, axisPointer: { type: 'shadow' },
        formatter: (points) => describe(points[0].name, `Kümülatif pay %${one.format(cumulative[points[0].dataIndex])}`),
      },
      grid: { left: narrow ? 2 : 8, right: narrow ? 2 : 8, top: 30, bottom: 0, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
      xAxis: {
        type: 'category', data: sorted.map((row) => row.name),
        axisLabel: { interval: 0, rotate: narrow ? 90 : 40, fontSize: narrow ? 10 : 11, color: ink },
      },
      yAxis: [
        {
          type: 'value', name: revenue ? 'Net satış' : 'Kişi', nameTextStyle: { color: muted },
          axisLabel: { formatter: (v) => (revenue ? `₺${compactTL.format(v)}` : count(v)), fontSize: narrow ? 10 : 11 },
          splitLine: { lineStyle: { type: 'dashed', opacity: 0.7 } },
        },
        {
          type: 'value', min: 0, max: 100, name: 'Birikimli', nameTextStyle: { color: muted },
          axisLabel: { formatter: '%{value}', fontSize: narrow ? 10 : 11 }, splitLine: { show: false },
        },
      ],
      series: [
        {
          type: 'bar', barMaxWidth: 34, barCategoryGap: '28%',
          data: sorted.map((row) => ({
            value: value(row),
            itemStyle: {
              color: alpha(toneOf(row.name, dark), row.name === selected ? 1 : 0.5), borderRadius: [6, 6, 0, 0],
              ...(row.name === selected && { shadowBlur: 14, shadowColor: alpha(toneOf(row.name, dark), 0.7) }),
            },
          })),
        },
        {
          type: 'line', yAxisIndex: 1, data: cumulative, smooth: 0.35, smoothMonotone: 'x', symbol: 'circle', symbolSize: 6,
          color: '#ee5406', lineStyle: { width: 2.5 }, z: 4,
          markLine: {
            silent: true, symbol: 'none', lineStyle: { type: 'dashed', width: 1.25, color: muted },
            label: {
              position: 'insideEndTop', formatter: '%80 Eşiği', color: ink, fontSize: 11, fontWeight: 700,
              backgroundColor: card, padding: [2, 6], borderRadius: 4,
            },
            data: [{ yAxis: 80 }],
          },
        },
      ],
    };
  }

  // Sunburst: dış halkada yalnız rahat sığan adlar yazılır; diğerlerinde sayı veya boşluk.
  const radius = narrow ? 150 : 214;
  const ring = radius * 0.35;
  const outerLabel = (row) => {
    const angle = total ? (value(row) / total) * 360 : 0;
    const arc = (angle * Math.PI * radius * 0.76) / 180;
    const size = narrow ? 9.5 : 11;
    const lines = textWidth(row.name, size) <= ring - 12 ? [row.name] : row.name.split(' ');
    if (arc >= lines.length * (size + 3) + 4 && lines.every((line) => textWidth(line, size) <= ring - 12)) return lines.join('\n');
    const short = revenue ? shortTL(row.netKurus) : count(row.count);
    return arc >= size + 6 && textWidth(short, size) <= ring - 8 ? short : '';
  };
  return {
    tooltip,
    series: [{
      type: 'sunburst', nodeClick: false, sort: null, radius: ['34%', '94%'], center: ['50%', '50%'],
      itemStyle: { borderColor: card, borderWidth: 3, borderRadius: 6 },
      emphasis: { focus: 'ancestor' },
      levels: [
        {},
        { r0: '34%', r: '58%', label: { rotate: 'tangential', color: '#fff', fontSize: narrow ? 9 : 11, fontWeight: 800, lineHeight: narrow ? 11 : 14, minAngle: 40 } },
        { r0: '59%', r: '94%', label: { rotate: 'radial', fontSize: narrow ? 9.5 : 11, fontWeight: 700, lineHeight: narrow ? 12 : 14 } },
      ],
      data: GROUPS.map((group) => ({
        name: group.name,
        itemStyle: { color: group.color[dark ? 1 : 0] },
        label: { formatter: group.name.replace(' & ', ' &\n') },
        children: group.segments.map((name) => byName.get(name)).filter((row) => value(row) > 0).map((row) => {
          const text = outerLabel(row);
          return {
            name: row.name,
            value: value(row),
            label: { show: Boolean(text), color: TONES[row.name][2], formatter: text },
            itemStyle: {
              color: toneOf(row.name, dark),
              ...(row.name === selected && { shadowBlur: 18, shadowColor: toneOf(row.name, dark), borderColor: ink, borderWidth: 2 }),
            },
          };
        }),
      })),
    }],
  };
}

/** Sunburst deliğindeki canlı gösterge; tıklamalar alttaki grafiğe geçer. */
function SunburstCenter({ name, value, unit, share, narrow }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center text-center" aria-live="polite">
      <div className={cn('grid justify-items-center gap-0.5', narrow ? 'w-[88px]' : 'w-[132px]')}>
        <span className={cn('font-bold leading-tight text-muted-foreground', narrow ? 'text-[10px]' : 'text-xs')}>{name}</span>
        <strong className={cn('font-extrabold leading-tight tracking-tight tabular-nums', narrow ? 'text-lg' : 'text-[26px]')}>{value}</strong>
        <span className={cn('font-semibold tabular-nums', narrow ? 'text-[10px]' : 'text-xs')}>{unit} · {share}</span>
      </div>
    </div>
  );
}

/** Pareto özet cümlesi için yüzdeye gelen iyelik + belirtme eki ('si, 'unu …). */
const percentSuffix = (text) => {
  const decimal = text.split(',')[1];
  const n = Number(decimal ?? text.replace(/\D/g, ''));
  if (n % 10) return ['', 'ini', 'sini', 'ünü', 'ünü', 'ini', 'sını', 'sini', 'ini', 'unu'][n % 10];
  return n === 0 ? 'ını' : ['ünü', 'unu', 'sini', 'unu', 'ını', 'sini', 'ını', 'ini', 'ini', 'ını'][(n / 10) % 10];
};

const MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const SHORT_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const monthIndex = (month) => Number(month.slice(5)) - 1;
const cohortName = (month) => `${SHORT_MONTHS[monthIndex(month)]} ${month.slice(0, 4)}`;
const COHORT_PICKS = [0, 3, 6, 9];

const subscribeNarrow = (notify) => {
  const media = window.matchMedia('(max-width: 600px)');
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia('(max-width: 600px)').matches);

function RfmTab({ role, onNavigate, animate, onBuildCampaign }) {
  const data = useStore();
  const [periodId, setPeriodId] = useState(RFM_PERIODS[0].id);
  const [selected, setSelected] = useState('Şampiyonlar');
  const [view, setView] = useState(VIEWS[0].id);
  const [metricChoice, setMetric] = useState('count');
  const dark = useDark();
  const narrow = useNarrow();
  const chartRef = useRef(null);
  const period = RFM_PERIODS.find((p) => p.id === periodId);
  const rfm = computeRfm(data, period);
  const finance = can(role, 'viewFinance');
  const metric = finance ? metricChoice : 'count';
  // Finans yetkisi yoksa tutar grafik verisine hiç girmez.
  const rows = useMemo(() => rfm.segments.map(({ name }) => {
    const list = rfm.customers.filter((c) => c.segment === name);
    const mean = (key) => (list.length ? list.reduce((t, c) => t + c[key], 0) / list.length : 0);
    return { name, count: list.length, r: mean('r'), f: mean('f'), netKurus: finance ? list.reduce((t, c) => t + c.monetaryKurus, 0) : null };
  }), [rfm, finance]);
  const chartMetric = view === 'bubble' && finance ? 'revenue' : metric;
  const option = useMemo(
    () => rfmOption({ view, rows, selected, metric: chartMetric, finance, dark, narrow, chartRef }),
    [view, rows, selected, chartMetric, finance, dark, narrow],
  );
  // Pareto'da sütun sırası değişince grafik baştan çizilir; yoksa geçiş animasyonu kümülatif çizgiyi düğümler.
  const chartKey = view === 'pareto' ? `${view}-${chartMetric}-${option.xAxis.data.join('|')}` : view;
  const current = rows.find((row) => row.name === selected);
  const valueOf = (row) => (chartMetric === 'revenue' ? row.netKurus : row.count);
  const total = rows.reduce((t, row) => t + valueOf(row), 0);
  const top = rows.map(valueOf).filter((v) => v > 0).sort((a, b) => b - a).slice(0, 3);
  const topShare = shareText(top.reduce((t, v) => t + v, 0), total);
  const pick = (params) => { if (TONES[params.name]) setSelected(params.name); };
  const customers = useMemo(() => new Map(data.Customers.map((c) => [c.customerId, c])), [data.Customers]);
  const members = rfm.customers.filter((c) => c.segment === selected)
    .sort((a, b) => a.days - b.days)
    .map((c) => ({ ...maskCustomerForRole(customers.get(c.customerId), role), r: c.r, f: c.f, m: c.m }));
  const plan = STRATEGIES[selected];
  const group = GROUPS.find((g) => g.segments.includes(selected));
  const consentChannel = Object.keys(CHANNEL_LABELS).find((key) => CHANNEL_LABELS[key] === plan.channel);
  // Kampanya hedeflemesiyle aynı hesap: segment üyeliği yılbaşından bu yana olan döneme göredir.
  const reach = useMemo(() => campaignAudience(data, { consentChannel, segment: selected }), [data, consentChannel, selected]);
  const label = `RFM ${selected} (${period.label})`;
  const openProfile = onNavigate && screenAccess(role, 'customers')
    ? (customerId) => onNavigate('customers', { customerId, at: Date.now() })
    : null;

  return (
    <>
      <Segmented label="RFM dönemi" value={periodId} onChange={setPeriodId}
        options={RFM_PERIODS.map((p) => ({ id: p.id, label: `${p.label} (${fmtDate(`${p.from}T12:00:00+03:00`)} – ${fmtDate(`${p.to}T12:00:00+03:00`)})` }))} />
      <div className={cn('grid gap-3', finance
        ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 max-lg:[&>*:last-child]:col-span-2'
        : 'grid-cols-1 sm:grid-cols-3')}>
        <Stat label="Puanlanan alıcı" value={rfm.customers.length} />
        <Stat label="Dönemde alım yok" value={rfm.noPurchaseCustomers.length} hint="Grafiklere girmez" />
        {finance && <Stat label="Dönem net satışı" value={money(rfm.netKurus)} format={MONEY} hint="Puanlanan alıcılar; kayıtsız satış hariç" />}
        {finance && <Stat label="Alıcı başı net" value={rfm.customers.length ? money(Math.round(rfm.netKurus / rfm.customers.length)) : null} format={MONEY} />}
        <Stat label="Referans tarihi" value={fmtDate(rfm.reference)} hint="23:59:59 (+03:00)" />
      </div>

      <div className="ok-rfm-layout">
        <Card className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>{VIEWS.find((v) => v.id === view).title}</h2>
            <Segmented label="RFM görünümü" options={VIEWS} value={view} onChange={setView} />
          </div>
          {finance && view !== 'bubble' && (
            <Segmented label="Alan ölçüsü" value={metric} onChange={setMetric}
              options={[{ id: 'count', label: 'Kişi Sayısı' }, { id: 'revenue', label: 'Ciro (TL)' }]} />
          )}
          {view === 'pareto' && (
            <p className="ok-note w-fit text-[13px] font-semibold tabular-nums" role="status">
              {total
                ? `En üst ${top.length} segment toplam ${chartMetric === 'revenue' ? 'cironun' : 'kişi sayısının'} ${topShare}'${percentSuffix(topShare)} oluşturuyor.`
                : 'Bu dönemde puanlanan alıcı yok.'}
            </p>
          )}
          <div className="relative min-w-0">
            <EChart key={chartKey} instanceRef={chartRef} option={option} height={narrow ? 360 : 440} animate={animate} onChartClick={pick}
              label={`RFM ${VIEWS.find((v) => v.id === view).label}: ${rfm.segments.map((x) => `${x.name} ${x.count} kişi`).join(', ')}. Seçili: ${selected}.`} />
            {view === 'sunburst' && (
              <SunburstCenter name={selected} narrow={narrow} share={shareText(valueOf(current), total)}
                value={chartMetric === 'revenue' ? shortTL(current.netKurus) : count(current.count)}
                unit={chartMetric === 'revenue' ? 'ciro' : 'kişi'} />
            )}
          </div>
          {/* Grafik tuvali klavyeyle gezilemez; aynı seçim burada düğme olarak sunulur. */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Segment seçimi">
            {GROUPS.flatMap((g) => g.segments).map((name) => (
              <button key={name} type="button" aria-pressed={name === selected} onClick={() => setSelected(name)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-semibold aria-pressed:border-foreground aria-pressed:bg-foreground/8">
                <i className="size-2.5 shrink-0 rounded-full" style={{ background: toneOf(name, dark) }} aria-hidden="true" />
                {name}
                <span className="tabular-nums text-muted-foreground">{count(rfm.segments.find((x) => x.name === name).count)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            {view === 'bubble' && `Balon büyüklüğü: ${finance ? 'segment net satışı' : 'kişi sayısı'}. `}
            R (1→5): {[...R_RULES].reverse().map((x) => `${x.score} = ${x.label}`).join(' · ')}<br />
            {F_RULE_LABEL}<br />
            {finance ? `M: ${M_RULES.map((x) => `${x.score} = ${x.label}`).join(' · ')}` : 'M: dönem harcama puanı (1–5)'}
          </p>
        </Card>
        <Card className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2">
              <i className="size-3 shrink-0 rounded-full" style={{ background: toneOf(selected, dark) }} aria-hidden="true" />
              {selected}
            </h2>
            <span className={cn('ok-badge', group.badge)}>{group.name}</span>
          </div>
          <dl className="ok-kokpit">
            <div>
              <dt>Kitle ve pay</dt>
              <dd>{count(current.count)} kişi</dd>
              <dd>{shareText(current.count, rfm.customers.length)}</dd>
            </div>
            <div>
              <dt>Ortalama skor</dt>
              <dd>R {current.count ? score.format(current.r) : '—'}</dd>
              <dd>F {current.count ? score.format(current.f) : '—'}</dd>
            </div>
            <div>
              <dt>KVKK izinli erişim</dt>
              <dd>{count(reach.eligible.length)} / {count(reach.eligible.length + reach.excludedNoConsent)}</dd>
              <dd>{plan.channel} izinli</dd>
            </div>
          </dl>
          {periodId !== 'ytd' && <p className="text-xs text-muted-foreground">İzinli erişim, kampanya hedeflemesi gibi yılbaşından bu yana olan segmente göredir.</p>}
          {finance && (
            <p className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
              <span className="text-muted-foreground">Segment net satışı</span>
              <strong className="tabular-nums">{formatTL(current.netKurus)}</strong>
            </p>
          )}
          <div className="grid gap-4 text-[13.5px]">
            <section className="flex gap-2.5">
              <Target className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div><h3 className="text-xs! font-medium! text-muted-foreground">Hedef</h3><p>{plan.goal}</p></div>
            </section>
            <section className="grid gap-2 border-t border-border pt-3">
              <h3 className="text-xs! font-medium! text-muted-foreground">Aksiyonlar</h3>
              <ul className="grid gap-2">
                {plan.actions.map((a) => (
                  <li key={a} className="flex gap-2.5">
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-yesil" aria-hidden="true" />{a}
                  </li>
                ))}
              </ul>
            </section>
            <section className="flex gap-2.5 border-t border-border pt-3">
              <Gauge className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div><h3 className="text-xs! font-medium! text-muted-foreground">Ölçüt</h3><p>{plan.metric}</p></div>
            </section>
          </div>
          {can(role, 'manageCampaigns') && (
            <Button className="h-auto min-h-11 w-full whitespace-normal" onClick={() => onBuildCampaign({ segment: selected, consentChannel })}>
              Bu segmente kampanya kur <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          )}
        </Card>
      </div>

      <Card className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>{selected} ({members.length})</h2>
          <Button variant="outline" size="sm" disabled={!members.length}
            onClick={() => onNavigate('customers', { ids: members.map((c) => c.customerId), label })}>
            Müşteriler ekranında gör
          </Button>
        </div>
        <DataTable key={`${periodId}-${selected}`} caption={label} rows={members} rowKey="customerId"
          emptyTitle="Bu segmentte müşteri yok" emptyText="Dönemi veya segmenti değiştirin."
          columns={[
            { key: 'fullName', label: 'Müşteri', render: (c) => (openProfile
              ? <button type="button" className="ok-link" onClick={() => openProfile(c.customerId)}>{c.fullName}</button>
              : c.fullName) },
            { key: 'phone', label: 'Telefon', render: (c) => c.phone || '—' },
            { key: 'r', label: 'R', align: 'right' },
            { key: 'f', label: 'F', align: 'right' },
            { key: 'm', label: 'M', align: 'right' },
            { key: 'go', label: 'Profil', render: (c) => <button type="button" className="ok-link whitespace-nowrap" disabled={!openProfile} onClick={() => openProfile(c.customerId)}>Müşteri 360° aç</button> },
          ]} />
      </Card>
      <p className="text-xs text-muted-foreground">Kural tabanlı davranışsal segmentasyondur; makine öğrenmesi tahmini değildir.</p>
    </>
  );
}

/** M(offset) için verilen kohortların üye ağırlıklı elde tutma oranı; hiçbiri gözlenmediyse null. */
const weightedRate = (cohorts, offset) => {
  const rows = cohorts.filter((row) => row.cells[offset]?.state === 'observed');
  const size = rows.reduce((t, row) => t + row.size, 0);
  return size ? rows.reduce((t, row) => t + row.cells[offset].count, 0) / size : null;
};

/** Ay ('2026-01') -> o kohortun müşteri ID'leri; computeCohorts ile aynı kural: ilk geçerli siparişin ayı. */
function cohortMembers(data) {
  const first = new Map();
  for (const o of data.Orders) {
    if (!o.customerId || (o.status !== 'completed' && o.status !== 'partial_refund')) continue;
    // Ay sınırı yerel saate (+03:00) göredir.
    const month = new Date(Date.parse(o.createdAt) + 3 * 3_600_000).toISOString().slice(0, 7);
    if (!COHORT_MONTHS.includes(month)) continue;
    if (!first.has(o.customerId) || month < first.get(o.customerId)) first.set(o.customerId, month);
  }
  const members = new Map(COHORT_MONTHS.map((month) => [month, []]));
  first.forEach((month, customerId) => members.get(month).push(customerId));
  return members;
}

/** Eğri: seçili aylar + ağırlıklı ortalama; tabloda odaklanan kohort parlar, diğerleri solar. */
function cohortOption({ cohorts, average, focus, dark, narrow }) {
  const ink = dark ? '#f4f7fb' : '#18222f';
  const card = dark ? '#0e1d33' : '#faf7f0';
  const brand = dark ? '#60a5fa' : '#0f3d6e';
  const colors = dark ? ['#6fd1b0', '#d9c9a0', '#ff8a4c', '#b4c2d6'] : ['#1f5a48', '#8a7650', '#d14a05', '#4d5c6d'];
  const offsets = COHORT_MONTHS.map((_, i) => i);
  const shown = focus === null || COHORT_PICKS.includes(focus) ? COHORT_PICKS : [...COHORT_PICKS, focus];
  const line = (name, data, color, extra) => ({
    name, type: 'line', data, color, smooth: 0.36, smoothMonotone: 'x', symbol: 'circle', symbolSize: 7, showSymbol: false,
    emphasis: { focus: 'series', scale: 1.4 }, ...extra,
  });
  return {
    tooltip: { trigger: 'axis', confine: true, valueFormatter: (v) => (v === null || v === undefined ? '—' : `%${one.format(v)}`) },
    legend: { top: 0, left: 0, itemWidth: 18, itemHeight: 8, itemGap: narrow ? 8 : 16, icon: 'roundRect' },
    grid: { left: 44, right: 12, top: narrow ? 62 : 38, bottom: 26 },
    xAxis: { type: 'category', boundaryGap: false, data: offsets.map((i) => `M${i}`), axisLine: { show: false } },
    yAxis: { type: 'value', min: 0, max: 100, axisLabel: { formatter: '%{value}' }, splitLine: { lineStyle: { type: 'dashed', opacity: 0.6 } } },
    series: [
      ...shown.map((start) => {
        const on = start === focus;
        const pick = COHORT_PICKS.indexOf(start);
        const color = pick < 0 ? (dark ? '#ffab7d' : '#c24100') : colors[pick];
        const cells = cohorts[start].cells;
        return line(MONTH_NAMES[start], offsets.map((o) => (cells[o].state === 'observed' && cohorts[start].size ? cells[o].rate * 100 : null)), color, {
          showSymbol: on, z: on ? 6 : 2,
          lineStyle: { width: on ? 4 : 1.75, opacity: focus === null ? 0.85 : on ? 1 : 0.18, ...(on && { shadowBlur: 14, shadowColor: color }) },
          itemStyle: { borderColor: card, borderWidth: 1, opacity: focus === null || on ? 1 : 0.18 },
        });
      }),
      line('Ortalama Elde Tutma', average.map((v) => (v === null ? null : v * 100)), brand, {
        z: 4,
        lineStyle: { width: 3.25, opacity: focus === null ? 1 : 0.45 },
        areaStyle: {
          opacity: focus === null ? 1 : 0.4,
          color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: alpha(brand, dark ? 0.42 : 0.26) }, { offset: 1, color: alpha(brand, 0.02) }] },
        },
      }),
    ],
  };
}

/** Isı tonu: %45 altı açık tonda, üstü doygun tonda; arada belirgin bir sıçrama vardır. */
const heat = (rate) => {
  const high = rate >= 0.45;
  const mix = high ? 0.72 + ((rate - 0.45) / 0.55) * 0.28 : 0.04 + rate * 0.95;
  return { className: high ? 'ok-heat-cell is-high' : 'ok-heat-cell', style: { '--isi': `${Math.round(mix * 100)}%` } };
};

/** Son üç ayın kohortları yıl ortalamasıyla M1'de karşılaştırılır (M1'i gözlenmeyen ay hesaba girmez). */
const quarterNote = (cohorts, average) => {
  const recent = weightedRate(cohorts.slice(-3), 1);
  if (recent === null || average[1] === null) return null;
  const gap = (recent - average[1]) * 100;
  const word = gap >= 5 ? 'belirgin üstünde' : gap >= 1 ? 'üstünde' : gap > -1 ? 'düzeyinde' : gap > -5 ? 'altında' : 'belirgin altında';
  const range = `${SHORT_MONTHS[monthIndex(cohorts.at(-3).month)]}–${SHORT_MONTHS[monthIndex(cohorts.at(-1).month)]}`;
  return `Son çeyrek (${range}) kohortlarının M1’i (${percent(recent)}) yıl ortalamasının ${word}.`;
};

function CohortTab({ role, onNavigate, animate }) {
  const data = useStore();
  const cohorts = useMemo(() => computeCohorts(data), [data]);
  const members = useMemo(() => cohortMembers(data), [data]);
  const average = useMemo(() => COHORT_MONTHS.map((_, i) => weightedRate(cohorts, i)), [cohorts]);
  const [hover, setHover] = useState(null); // { row, col }
  const [pinned, setPinned] = useState(null);
  const [touched, setTouched] = useState(false);
  const dark = useDark();
  const narrow = useNarrow();
  const focus = hover?.row ?? pinned;
  const option = useMemo(() => cohortOption({ cohorts, average, focus, dark, narrow }), [cohorts, average, focus, dark, narrow]);
  const openCustomers = onNavigate && screenAccess(role, 'customers')
    ? (row) => onNavigate('customers', { label: `${MONTH_NAMES[monthIndex(row.month)]} ${row.month.slice(0, 4)} kohortu`, ids: members.get(row.month), at: Date.now() })
    : null;
  const enter = (row, col) => { setTouched(true); setHover({ row, col }); };
  const describe = (row, cell) => `${cohortName(row.month)} · M${cell.offset} · ${percent(cell.rate)} · ${cell.count}/${row.size} üye`;
  const maxSize = Math.max(1, ...cohorts.map((row) => row.size));
  const active = hover && hover.row >= 0 && hover.col !== null ? cohorts[hover.row] : null;
  const note = quarterNote(cohorts, average);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex min-w-0 flex-[1_1_320px] items-start gap-2 text-[13.5px] font-semibold tabular-nums">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>M1 ortalama elde tutma {percent(average[1])} · M3 {percent(average[3])}{note && ` · ${note}`}</span>
        </p>
        <dl className="flex flex-wrap gap-2">
          {[1, 3, 6].map((i) => (
            <div key={i} className="flex items-baseline gap-2 rounded-full border border-border bg-card px-3 py-1.5">
              <dt className="text-xs text-muted-foreground">M{i} ort.</dt>
              <dd className="text-sm font-extrabold tabular-nums">{percent(average[i])}</dd>
            </div>
          ))}
        </dl>
      </div>

      <Card className={CARD}>
        <div>
          <h2>Elde tutma eğrisi</h2>
          <p className="text-xs leading-5 text-muted-foreground">Ocak, Nisan, Temmuz ve Ekim kohortları ile o ayı gözlenen tüm kohortların üye ağırlıklı ortalaması. Tabloda bir satıra gelince o kohort öne çıkar.</p>
        </div>
        <EChart option={option} height={narrow ? 300 : 320} animate={touched ? false : animate}
          label={`Kohort elde tutma eğrisi, M0'dan M${COHORT_MONTHS.length - 1}'a. Değerler aşağıdaki tabloda.`} />
      </Card>

      <Card className={CARD}>
        <div>
          <h2>Kohort ve elde tutma</h2>
          <p className="text-xs leading-5 text-muted-foreground">
            Kohort: ilk geçerli siparişin ayı. M0 sabit paydadır; hücre, o ayda en az bir geçerli siparişi olan kohort üyesidir.
            {openCustomers ? ' Kohort adına tıklayınca üyeleri Müşteriler ekranında açılır; hücreye tıklayınca eğride sabitlenir.' : ' Hücreye tıklayınca kohort eğride sabitlenir.'}
          </p>
        </div>
        <p className="min-h-5 text-[13px] font-semibold tabular-nums" aria-live="polite">
          {active ? describe(active, active.cells[hover.col]) : pinned !== null ? `Eğride sabit: ${cohortName(cohorts[pinned].month)} kohortu`
            : <span className="font-medium text-muted-foreground">Üye sayısı ve oran için bir hücrenin üzerine gelin.</span>}
        </p>
        <div className="overflow-x-auto" onMouseLeave={() => setHover(null)}>
          <table className="ok-heat">
            <thead>
              <tr>
                <th scope="col">Kohort</th>
                {COHORT_MONTHS.map((_, i) => <th key={i} scope="col" className={hover?.col === i ? 'is-cross' : undefined}>M{i}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr className="ok-heat-ortalama">
                <th scope="row">Ortalama</th>
                {average.map((rate, i) => (rate === null ? <td key={i} /> : (
                  <td key={i} {...heat(rate)} title={`Ortalama · M${i} · ${percent(rate)}`}>{percent(rate)}</td>
                )))}
              </tr>
              <tr aria-hidden="true"><td colSpan={COHORT_MONTHS.length + 1} className="ok-heat-ayirac" /></tr>
              {cohorts.map((row, index) => (
                <tr key={row.month} className={focus === index ? 'is-focus' : undefined}>
                  <th scope="row">
                    <button type="button" className="ok-heat-kohort" disabled={!openCustomers || !row.size}
                      onClick={() => openCustomers(row)} onMouseEnter={() => enter(index, null)} onFocus={() => enter(index, null)} onBlur={() => setHover(null)}
                      aria-label={openCustomers ? `${cohortName(row.month)} kohortu, ${row.size} üye: müşterileri aç` : `${cohortName(row.month)} kohortu, ${row.size} üye`}>
                      <span>{cohortName(row.month)}</span>
                      <span className="ok-heat-adet">{row.size}</span>
                      <i style={{ width: `${(row.size / maxSize) * 100}%` }} aria-hidden="true" />
                    </button>
                  </th>
                  {row.cells.map((cell) => {
                    if (cell.state === 'unobserved') return <td key={cell.offset} />;
                    const tone = heat(cell.rate);
                    const cross = hover?.col === cell.offset || hover?.row === index;
                    return (
                      <td key={cell.offset} style={tone.style} className={cn(tone.className, cross && 'is-cross')} title={describe(row, cell)}
                        onMouseEnter={() => enter(index, cell.offset)} onClick={() => { setTouched(true); setPinned(pinned === index ? null : index); }}>
                        {percent(cell.rate)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Yatay karşılaştırma: kampanya başına bir satır, her seri bir çubuk.
 * Kategori anahtarı campaignId'dir (aynı adlı kampanyalar birleşmesin); ad ipucunda HTML olarak kaçırılır.
 */
function campaignOption({ campaigns, series, tip, dark, narrow, max }) {
  const ink = dark ? '#f4f7fb' : '#18222f';
  const names = new Map(campaigns.map((c) => [c.campaignId, c.name]));
  return {
    grid: { left: 0, right: narrow ? 58 : 76, top: 0, bottom: 0, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
    xAxis: { type: 'value', show: false, max },
    yAxis: {
      type: 'category', inverse: true, data: campaigns.map((c) => c.campaignId), axisLine: { show: false },
      axisLabel: { color: ink, fontSize: 12, fontWeight: 600, width: narrow ? 96 : 150, overflow: 'break', lineHeight: 15, formatter: (id) => names.get(id) },
    },
    tooltip: {
      trigger: 'axis', confine: true, axisPointer: { type: 'shadow' },
      formatter: (points) => {
        const c = campaigns[points[0].dataIndex];
        return [`<strong>${escapeHtml(c.name)}</strong>`, ...tip(c).map(escapeHtml)].join('<br/>');
      },
    },
    series: series.map((s) => ({
      name: s.name, type: 'bar', barMaxWidth: 14, barGap: '35%',
      itemStyle: {
        color: { type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: alpha(s.color, 0.55) }, { offset: 1, color: s.color }] },
        borderRadius: [0, 6, 6, 0],
      },
      label: { show: true, position: 'right', color: ink, fontSize: 11, fontWeight: 700, formatter: ({ dataIndex }) => s.label(campaigns[dataIndex]) },
      data: campaigns.map(s.value),
    })),
  };
}

/** Finans yetkisi yoksa net satış grafik verisine, ipucuna ve tabloya hiç girmez. */
function CampaignCharts({ campaigns, finance, animate }) {
  const dark = useDark();
  const narrow = useNarrow();
  const cost = (v) => (v === null ? 'Hesaplanamaz' : formatTL(v));
  const ratio = (c) => `${c.converted} / ${c.sent}`;
  const costColor = '#ee5406';
  const netColor = dark ? '#34b388' : '#1f5a48';
  const height = Math.max(180, campaigns.length * (finance ? 68 : 54));

  const conversion = campaignOption({
    campaigns, dark, narrow,
    series: [{ name: 'Dönüşüm oranı', color: dark ? '#7fb2e8' : '#0f3d6e', value: (c) => (c.conversion.value ?? 0) * 100, label: (c) => percent(c.conversion.value) }],
    tip: (c) => [
      `Dönüşüm ${percent(c.conversion.value)} (${ratio(c)})`,
      `${CHANNEL_LABELS[c.consentChannel]} · ${c.segment}`,
      `Etkileşen ${c.engaged} · vazgeçen ${c.optedOut}`,
      `Dönüşüm başı ${cost(c.costPerConversion)}`,
    ],
  });
  const money$ = (name, color, key) => ({ name, color, value: (c) => c[key] / 100, label: (c) => `₺${compactTL.format(c[key] / 100)}` });
  const costs = campaignOption({
    campaigns, dark, narrow,
    series: [money$('Toplam maliyet', costColor, 'totalCostKurus'), ...(finance ? [money$('Atfedilen net satış', netColor, 'netKurus')] : [])],
    tip: (c) => [`Toplam maliyet ${formatTL(c.totalCostKurus)}`, ...(finance ? [`Atfedilen net satış ${formatTL(c.netKurus)}`] : [])],
  });
  const costTitle = finance ? 'Maliyet ve atfedilen net satış' : 'Kampanya maliyeti';

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className={CARD}>
        <div>
          <h2>Kampanya dönüşümü</h2>
          <p className="text-xs text-muted-foreground">Dönüşen / ulaşılan; ayrıntı için satırın üzerine gelin.</p>
        </div>
        <EChart option={conversion} height={height} animate={animate} label="Kampanyalara göre dönüşüm oranı. Değerler gizli tabloda." />
        {/* Sarmalayıcı: tablo 1px genişliğe inmez, mobilde sayfayı taşırır. */}
        <div className="ok-sr-only"><table>
          <caption>Kampanya dönüşümü</caption>
          <thead><tr>{['Kampanya', 'Oran', 'Dönüşen / ulaşılan', 'Kanal', 'Segment', 'Etkileşen', 'Vazgeçen', 'Dönüşüm başı maliyet'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>
            {campaigns.map((c) => (
              <tr key={c.campaignId}>
                <th scope="row">{c.name}</th><td>{percent(c.conversion.value)}</td><td>{ratio(c)}</td><td>{CHANNEL_LABELS[c.consentChannel]}</td>
                <td>{c.segment}</td><td>{c.engaged}</td><td>{c.optedOut}</td><td>{cost(c.costPerConversion)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Card>
      <Card className={CARD}>
        <h2>{costTitle}</h2>
        <ul className="ok-legend">
          <li><i style={{ background: costColor }} aria-hidden="true" />Toplam maliyet</li>
          {finance && <li><i style={{ background: netColor }} aria-hidden="true" />Atfedilen net satış</li>}
        </ul>
        <EChart option={costs} height={height} animate={animate} label={`${costTitle}, kampanyalara göre. Değerler gizli tabloda.`} />
        <div className="ok-sr-only"><table>
          <caption>{costTitle}</caption>
          <thead><tr><th scope="col">Kampanya</th><th scope="col">Toplam maliyet</th>{finance && <th scope="col">Atfedilen net satış</th>}</tr></thead>
          <tbody>
            {campaigns.map((c) => (
              <tr key={c.campaignId}><th scope="row">{c.name}</th><td>{formatTL(c.totalCostKurus)}</td>{finance && <td>{formatTL(c.netKurus)}</td>}</tr>
            ))}
          </tbody>
        </table></div>
        <p className="mt-auto text-xs text-muted-foreground">Gözlenen sonuçlar; kârlılık hesaplanmıyor.</p>
      </Card>
    </div>
  );
}

/**
 * Huninin ilk basamağı. Uygulamada oluşturulan kampanyada hedef kitle denetim kaydından bilinir
 * (ulaşılan + izinsiz elenen); geçmiş kampanyalarda segment büyüklüğü saklanmadığı için
 * başlangıç tarihindeki kayıtlı müşteri sayısı kullanılır ve alt notta bu yazılır.
 */
function campaignTargets(data, campaigns) {
  const excluded = new Map(data.AuditLogs
    .filter((l) => l.entity === 'Campaigns' && Number.isInteger(l.details?.excludedNoConsent))
    .map((l) => [l.entityId, l.details.excludedNoConsent]));
  return new Map(campaigns.map((c) => {
    if (excluded.has(c.campaignId)) return [c.campaignId, { size: c.sent + excluded.get(c.campaignId), recorded: true }];
    const start = Date.parse(c.startsAt);
    const pool = data.Customers.filter((x) => x.status !== 'anonymized' && Date.parse(x.createdAt) <= start).length;
    return [c.campaignId, { size: Math.max(pool, c.sent), recorded: false }];
  }));
}

/** Huni yerleşimi (px): yandaki HTML etiket satırları aynı ölçülerle hizalanır. */
const FUNNEL = { height: 340, pad: 8, gap: 10 };

function funnelOption({ stages, optedOut, dark }) {
  const colors = dark ? ['#4d5c6d', '#2f6ba5', '#4a90d9', '#ee5406'] : ['#333f4c', '#0f3d6e', '#2b6cb0', '#d14a05'];
  const top = Math.max(1, stages[0].value);
  return {
    tooltip: {
      confine: true,
      formatter: ({ dataIndex }) => {
        const s = stages[dataIndex];
        return [`<strong>${s.name}</strong>`, `${count(s.value)} kişi`, s.step && `Önceki adıma göre ${s.step}`,
          dataIndex === 3 && `Vazgeçen ${count(optedOut)}`].filter(Boolean).join('<br/>');
      },
    },
    series: [{
      type: 'funnel', sort: 'none', left: 6, right: 6, top: FUNNEL.pad, bottom: FUNNEL.pad,
      min: 0, max: top, minSize: '18%', maxSize: '100%', gap: FUNNEL.gap, label: { show: false }, labelLine: { show: false },
      // Aynı renkte yuvarlak birleşimli kenar, köşeleri yumuşatır.
      data: stages.map((s, i) => ({ name: s.name, value: s.value, itemStyle: { color: colors[i], borderColor: colors[i], borderWidth: 6, borderJoin: 'round' } })),
    }],
  };
}

function FunnelCard({ campaigns, animate }) {
  const data = useStore();
  const dark = useDark();
  const [choice, setChoice] = useState('all');
  const targets = useMemo(() => campaignTargets(data, campaigns), [data, campaigns]);
  const picked = campaigns.filter((c) => choice === 'all' || c.campaignId === choice);
  const total = (pick) => picked.reduce((t, c) => t + pick(c), 0);
  const values = [total((c) => targets.get(c.campaignId).size), total((c) => c.sent), total((c) => c.engaged), total((c) => c.converted)];
  const names = ['Hedef Kitle', 'KVKK İzinli Ulaşılan', 'Etkileşen (Açan / Tıklayan)', 'Dönüşen'];
  const stages = values.map((value, i) => ({
    name: names[i], value, step: i && values[i - 1] ? percent(value / values[i - 1]) : null,
  }));
  const optedOut = total((c) => c.optedOut);
  const recorded = picked.filter((c) => targets.get(c.campaignId).recorded).length;
  const past = picked.length - recorded;

  return (
    <Card className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Kampanya dönüşüm hunisi</h2>
        <label className="ok-field w-full max-w-64">
          <span className="ok-sr-only">Huni kampanyası</span>
          <select value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="all">Tüm Kampanyalar</option>
            {campaigns.map((c) => <option key={c.campaignId} value={c.campaignId}>{c.name} ({c.campaignId})</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-3 sm:gap-5">
        <EChart option={funnelOption({ stages, optedOut, dark })} height={FUNNEL.height} animate={animate}
          label={`Dönüşüm hunisi: ${stages.map((s) => `${s.name} ${s.value}`).join(', ')}. Vazgeçen ${optedOut}.`} />
        <ol className="grid grid-rows-4" style={{ height: FUNNEL.height, paddingBlock: FUNNEL.pad, rowGap: FUNNEL.gap }}>
          {stages.map((s, i) => (
            <li key={s.name} className="grid min-h-0 content-center">
              <span className="text-xs font-semibold leading-4 text-muted-foreground">{s.name}</span>
              <span className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
                <strong className="text-lg font-extrabold leading-6 sm:text-xl">{count(s.value)}</strong>
                {s.step && <span className="text-xs font-bold text-muted-foreground">{s.step}</span>}
                {i === 3 && <span className="ok-badge is-warn">Vazgeçen: {count(optedOut)}</span>}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-auto text-xs leading-5 text-muted-foreground">
        {past > 0 && 'Geçmiş kampanyalarda segment büyüklüğü kaydedilmediği için “Hedef Kitle”, kampanya başlangıcındaki kayıtlı müşteri sayısıdır (üst sınır). '}
        {recorded > 0 && 'Uygulamada oluşturulan kampanyalarda hedef kitle, denetim kaydındaki ulaşılan + izinsiz elenen toplamıdır. '}
        Diğer basamaklar kampanya olaylarından sayılır{choice === 'all' && '; bir müşteri her kampanyada ayrı sayılır'}.
      </p>
    </Card>
  );
}

/** Güncel izin durumu: anonim olmayan müşteriler içinde kanal bazında KVKK izni açık olanlar. */
function ConsentCard({ channels }) {
  const data = useStore();
  const rows = useMemo(() => CONSENT_CHANNELS.map((channel) => {
    const { eligible, excludedNoConsent } = campaignAudience(data, { consentChannel: channel, segment: 'Tüm müşteriler' });
    return { channel, granted: eligible.length, total: eligible.length + excludedNoConsent };
  }), [data]);

  return (
    <Card className={CARD}>
      <h2>KVKK yasal kanal erişimi</h2>
      <ul className="grid gap-5">
        {rows.map((row) => {
          const rate = row.total ? row.granted / row.total : 0;
          const conversion = channels.find((c) => c.channel === row.channel)?.conversion.value;
          return (
            <li key={row.channel} className="grid gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{CHANNEL_LABELS[row.channel]}</span>
                <span className="ok-badge">{conversion === null || conversion === undefined ? 'Henüz kampanya yok' : `Dönüşüm ${percent(conversion)}`}</span>
              </div>
              <p className="flex items-baseline justify-between gap-2 tabular-nums">
                <span><strong className="text-xl font-extrabold">{count(row.granted)}</strong> <span className="text-xs text-muted-foreground">/ {count(row.total)} izinli</span></span>
                <strong className="text-sm">{percent(rate)}</strong>
              </p>
              <div className="h-2.5 overflow-hidden rounded-full bg-foreground/8" role="meter" aria-label={`${CHANNEL_LABELS[row.channel]} izin oranı`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(rate * 100)}>
                <div className="h-full rounded-full bg-linear-to-r from-primary/65 to-primary" style={{ width: `${rate * 100}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-auto text-xs leading-5 text-muted-foreground">
        Güncel izin kayıtlarına göredir; anonimleştirilen müşteriler sayılmaz. Kampanyalar yalnız izni açık müşterilere hedeflenir.
      </p>
    </Card>
  );
}

function CampaignForm({ role, preset, onDone, onCancel }) {
  const data = useStore();
  const { run, notice, clear } = useAction(role);
  const [key] = useState(newIdempotencyKey);
  const [form, setForm] = useState({ name: '', consentChannel: 'sms', segment: AUDIENCE_SEGMENTS[0], budget: '0', ...preset });
  const set = (patch) => { clear(); setForm({ ...form, ...patch }); };
  const audience = useMemo(() => campaignAudience(data, form), [data, form]);

  const submit = (e) => {
    e.preventDefault();
    const { budget, ...rest } = form;
    const response = run(createCampaignSimulation, { ...rest, budgetKurus: parseTL(budget) ?? -1 }, 'Kampanya oluşturuldu', key);
    if (response.ok) {
      const { campaignId, targeted, excludedNoConsent } = response.data;
      onDone(`${campaignId}: ${targeted} izinli müşteri hedeflendi, ${excludedNoConsent} izinsiz müşteri elendi. Gerçek mesaj gönderilmedi.`);
    }
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      <label className="ok-field">Kampanya adı<input required value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <div className="ok-field-pair">
        <label className="ok-field">İzin kanalı
          <select value={form.consentChannel} onChange={(e) => set({ consentChannel: e.target.value })}>
            {CONSENT_CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABELS[c]}</option>)}
          </select>
        </label>
        <label className="ok-field">Hedef segment
          <select value={form.segment} onChange={(e) => set({ segment: e.target.value })}>
            {AUDIENCE_SEGMENTS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="ok-field">Bütçe (TL)<input inputMode="decimal" required value={form.budget} onChange={(e) => set({ budget: e.target.value })} /></label>
      </div>
      <p className="ok-note" role="status">
        KVKK izni açık: <strong>{audience.eligible.length}</strong> · İzinsiz olduğu için elenen: <strong>{audience.excludedNoConsent}</strong>
      </p>
      <p className="ok-muted">Kampanya taslağı izinli hedef kitleyi hesaplar; gönderim onayı olmadan dışarıya SMS veya e-posta iletilmez. RFM segmentleri yıl başından bu yana olan dönemle hesaplanır.</p>
      {notice}
      <div className="ok-actions">
        <Button type="submit" disabled={!audience.eligible.length}>Kampanyayı oluştur</Button>
        <Button variant="outline" onClick={onCancel}>Vazgeç</Button>
      </div>
    </form>
  );
}

function CampaignTab({ role, animate, preset, onPresetClose }) {
  const data = useStore();
  const finance = can(role, 'viewFinance');
  const [creating, setCreating] = useState(Boolean(preset));
  const close = () => { setCreating(false); onPresetClose(); };
  const [message, setMessage] = useState('');
  const { campaigns, channels, totals } = useMemo(() => computeCampaigns(data), [data]);
  const ratioText = (c) => `${c.converted} / ${c.sent}`;
  const channelColumns = [
    { key: 'channel', label: 'Kanal', render: (c) => CHANNEL_LABELS[c.channel] },
    { key: 'campaignCount', label: 'Kampanya', align: 'right' },
    { key: 'sent', label: 'Ulaşılan', align: 'right' },
    { key: 'converted', label: 'Dönüşen', align: 'right' },
    { key: 'conversion', label: 'Oran', align: 'right', render: (c) => percent(c.conversion.value) },
    ...(finance ? [{ key: 'netKurus', label: 'Net satış', align: 'right', render: (c) => formatTL(c.netKurus) }] : []),
    { key: 'totalCostKurus', label: 'Maliyet', align: 'right', render: (c) => formatTL(c.totalCostKurus) },
  ];

  return (
    <>
      <div>
        <Button onClick={() => { setMessage(''); setCreating(true); }}>
          <Plus className="size-3.5" aria-hidden="true" /> Yeni kampanya oluştur
        </Button>
      </div>
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Kampanya" value={totals.campaignCount} />
        <Stat label="Ulaşılan" value={totals.sent} hint="Kampanya başına benzersiz müşteri toplamı" />
        <Stat label="Etkileşen" value={totals.engaged} />
        <Stat label="Dönüşen" value={totals.converted} />
        <Stat label="Dönüşüm oranı" value={totals.conversion.value} format={PERCENT} hint={ratioText(totals)} />
        {finance
          ? <Stat label="Atfedilen net satış" value={money(totals.netKurus)} format={MONEY} />
          : <Stat label="Vazgeçen" value={totals.optedOut} />}
        <Stat label="Toplam maliyet" value={money(totals.totalCostKurus)} format={MONEY} hint={`Bütçe ${formatTL(totals.budgetKurus)} + indirim ${formatTL(totals.discountKurus)}`} />
        <Stat label="Dönüşüm başı maliyet" value={totals.costPerConversion === null ? 'Hesaplanamaz' : money(totals.costPerConversion)} format={MONEY} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <FunnelCard campaigns={campaigns} animate={animate} />
        <ConsentCard channels={channels} />
      </div>

      <Card className={CARD}>
        <h2>Kanal karşılaştırması</h2>
        <DataTable caption="Kanal karşılaştırması" columns={channelColumns} rows={channels} rowKey="channel" />
      </Card>

      <CampaignCharts campaigns={campaigns} finance={finance} animate={animate} />

      <Modal wide open={creating} title="Yeni kampanya oluştur" onClose={close}>
        {creating && <CampaignForm role={role} preset={preset} onCancel={close} onDone={(text) => { close(); setMessage(text); }} />}
      </Modal>
    </>
  );
}

export default function Marketing({ role, onNavigate, animate }) {
  const [tab, setTab] = useState('rfm');
  // Strateji kokpitinden gelen ön seçim: kampanya sekmesi modalı bununla açar.
  const [preset, setPreset] = useState(null);
  const buildCampaign = (next) => { setPreset(next); setTab('campaigns'); };
  return (
    <div className="ok-stack">
      <p className="text-sm text-muted-foreground">Müşteri segmentleri (RFM), elde tutma analizi ve KVKK izinli kampanya planları.</p>
      <Tabs label="Pazarlama analizleri" value={tab} onValueChange={setTab} tabs={[
        { id: 'rfm', label: 'Müşteri Segmentleri (RFM)', content: <RfmTab role={role} onNavigate={onNavigate} animate={animate} onBuildCampaign={buildCampaign} /> },
        { id: 'cohort', label: 'Kohort ve Elde Tutma', content: <CohortTab role={role} onNavigate={onNavigate} animate={animate} /> },
        { id: 'campaigns', label: 'KVKK İzinli Kampanyalar', content: <CampaignTab role={role} animate={animate} preset={preset} onPresetClose={() => setPreset(null)} /> },
      ]} />
    </div>
  );
}
