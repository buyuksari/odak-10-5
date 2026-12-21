/**
 * Uygulama saati. Demo verisi 31.12.2026 gününe göre kurgulandığı için tarih bu güne sabittir;
 * günün saati ise gerçek (Türkiye) saatini izler. Böylece "şu an" doluluğu ve 3D kat görünümü
 * sunum anında gerçekten canlı davranır. Saat hiçbir zaman geri gitmez: üretilen veri 12:00'ye
 * kadar kayıt içerdiğinden alt sınır 12:00'dir, yazma işlemleri son kaydın zamanına çekilir.
 */
import { DATA_PERIOD } from '../domain/constants.js';

const TZ = 3 * 3_600_000;
const DAY = 24 * 3_600_000;
const LIVE_DAY = Date.parse('2026-12-31T00:00:00+03:00');
const DATA_NOON = Date.parse('2026-12-31T12:00:00+03:00');

let floor = DATA_NOON;

/** Gerçek Türkiye saatinin gün içindeki payı, demo gününe taşınmış. */
const liveMs = () => LIVE_DAY + ((Date.now() + TZ) % DAY);

export const toIso = (ms) => `${new Date(ms + TZ).toISOString().slice(0, 19)}+03:00`;
export function advanceClock(iso) {
  const target = Date.parse(iso ?? '');
  if (target > floor) floor = target;
}
export const appNow = () => toIso(Math.min(Math.max(floor, liveMs()), Date.parse(DATA_PERIOD.end)));
