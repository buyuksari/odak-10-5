/**
 * Uygulama saati. Demo verisi 31.12.2026 gününe göre kurgulandığı için tarih bu güne sabittir;
 * günün saati ise gerçek (Türkiye) saatini izler. Böylece "şu an" doluluğu ve 3D kat görünümü
 * sunum anında gerçekten canlı davranır. Gerçek saat 12:00–21:30 arasındaysa o izlenir; gece ve
 * sabah saatlerinde (kurgulanmış doluluk planı dışında) ekran boş kalmasın diye 14:00 gösterilir.
 * Saat geri gitmez: yazma işlemleri son kaydın zamanına çekilir.
 */
import { DATA_PERIOD } from '../domain/constants.js';

const TZ = 3 * 3_600_000;
const DAY = 24 * 3_600_000;
const LIVE_DAY = Date.parse('2026-12-31T00:00:00+03:00');
const DATA_NOON = Date.parse('2026-12-31T12:00:00+03:00');

const LIVE_END = 21.5 * 3_600_000; // 21:30
const SHOWCASE = 14 * 3_600_000; // 14:00

let floor = DATA_NOON;

/** Gerçek Türkiye saatinin gün içindeki payı, demo gününe taşınmış. */
const liveMs = () => {
  const timeOfDay = (Date.now() + TZ) % DAY;
  // Demo günü planı gün içinde doludur; plan dışı saatlerde (gece, sabah) ekran boş kalmasın diye öğleden sonraya sabitlenir.
  return LIVE_DAY + (timeOfDay < DATA_NOON - LIVE_DAY || timeOfDay > LIVE_END ? SHOWCASE : timeOfDay);
};

export const toIso = (ms) => `${new Date(ms + TZ).toISOString().slice(0, 19)}+03:00`;
export function advanceClock(iso) {
  const target = Date.parse(iso ?? '');
  if (target > floor) floor = target;
}
export const appNow = () => toIso(Math.min(Math.max(floor, liveMs()), Date.parse(DATA_PERIOD.end)));
