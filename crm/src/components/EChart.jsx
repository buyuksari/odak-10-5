/**
 * Modüler ECharts sarmalayıcısı. Yalnız lazy yüklenen ekranlardan import edilmelidir;
 * App/kabuk import ederse echarts ana pakete girer.
 *
 * <EChart option={...} height={280} label="Grafiğin açıklaması" onChartClick={(params) => ...} />
 */
import { useEffect, useRef, useState } from 'react';
import { init, use } from 'echarts/core';
import {
  CalendarComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, PolarComponent,
  TooltipComponent, VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { cn } from '@/lib/utils';

use([
  CanvasRenderer, TooltipComponent, GridComponent, LegendComponent, VisualMapComponent, PolarComponent, CalendarComponent,
  MarkAreaComponent, MarkLineComponent,
]);

// Grafik türleri ayrı parçadadır: tek parça 500 kB uyarı sınırını aşardı.
let charts;
const loadCharts = () => {
  charts ??= import('echarts/charts').then(({ BarChart, FunnelChart, HeatmapChart, LineChart, SankeyChart, ScatterChart, SunburstChart, TreemapChart }) => {
    use([SankeyChart, TreemapChart, SunburstChart, ScatterChart, BarChart, LineChart, HeatmapChart, FunnelChart]);
  });
  // İndirme başarısız olursa sonraki grafik yeniden dener.
  charts.catch(() => { charts = undefined; });
  return charts;
};

/** Canvas CSS değişkeni okuyamaz; renkler çizim anında çözülüp ECharts temasına aktarılır. */
function readTheme(el) {
  const style = getComputedStyle(el);
  const v = (name) => style.getPropertyValue(name).trim();
  const text = v('--foreground');
  const muted = v('--muted-foreground');
  const line = v('--border');
  const axis = {
    axisLine: { lineStyle: { color: line } },
    axisTick: { show: false },
    axisLabel: { color: muted },
    splitLine: { lineStyle: { color: line } },
  };
  return {
    color: [v('--grafik-1'), v('--grafik-2'), v('--grafik-3'), muted],
    backgroundColor: 'transparent',
    textStyle: { fontFamily: style.fontFamily, color: text },
    categoryAxis: axis,
    valueAxis: axis,
    timeAxis: axis,
    logAxis: axis,
    legend: { textStyle: { color: muted } },
    tooltip: { backgroundColor: v('--popover'), borderColor: line, textStyle: { color: text } },
    visualMap: { textStyle: { color: muted } },
    calendar: {
      itemStyle: { color: 'transparent', borderColor: line },
      splitLine: { lineStyle: { color: line } },
      dayLabel: { color: muted },
      monthLabel: { color: muted },
      yearLabel: { color: muted },
    },
  };
}

/** Uygulama teması (<html> veya .odak-crm üzerinde) ve yazdırma görünümü değişince artar. */
function useThemeVersion(ref) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((n) => n + 1);
    const observer = new MutationObserver(bump);
    observer.observe(document.documentElement, { attributeFilter: ['data-odak-theme'] });
    const root = ref.current?.closest('.odak-crm');
    if (root) observer.observe(root, { attributeFilter: ['data-theme'] });
    const print = window.matchMedia('print');
    print.addEventListener('change', bump);
    return () => {
      observer.disconnect();
      print.removeEventListener('change', bump);
    };
  }, [ref]);
  return version;
}

export default function EChart({ option, height = 280, onChartClick, label, animate = 'auto', className, style, instanceRef }) {
  const ref = useRef(null);
  const chart = useRef(null);
  const click = useRef(onChartClick);
  const theme = useThemeVersion(ref);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    loadCharts().then(() => alive && setReady(true), () => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    click.current = onChartClick;
  }, [onChartClick]);

  // Tema değişince örnek yeniden kurulur (ECharts temayı yalnız init sırasında alır).
  useEffect(() => {
    if (!ready) return undefined;
    const el = ref.current;
    const instance = init(el, readTheme(el), { renderer: 'canvas' });
    chart.current = instance;
    // Etiket biçimleyicisi yerleşim ölçüsünü okuyabilsin diye örnek dışarı verilir.
    if (instanceRef) instanceRef.current = instance;
    instance.on('click', (params) => click.current?.(params));
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => instance.resize());
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      chart.current = null;
      if (instanceRef) instanceRef.current = null;
      instance.dispose();
    };
  }, [theme, ready, instanceRef]);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    chart.current?.setOption({ ...option, animation: animate !== false && !reduced && option?.animation !== false }, { notMerge: true });
  }, [option, theme, ready, animate]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      className={cn('w-full min-w-0', onChartClick && 'cursor-pointer', className)}
      style={{ height, ...style }}
    />
  );
}
