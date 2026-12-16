/**
 * Uygulama saati. Veri dönemi 31.10.2026'da bittiği için yazma işlemleri dönem sonu
 * gününe (12:00) sabitlenir ve gerçek geçen süre kadar ilerler; dönemi aşmaz.
 */
import { DATA_PERIOD } from '../domain/constants.js';

let base = Date.parse('2026-10-31T12:00:00+03:00');
const LOADED = Date.now();
const TZ = 3 * 3_600_000;

export const toIso = (ms) => `${new Date(ms + TZ).toISOString().slice(0, 19)}+03:00`;
export function advanceClock(iso) {
  const target = Date.parse(iso ?? '') - (Date.now() - LOADED);
  if (target > base) base = target;
}
export const appNow = () => toIso(Math.min(base + (Date.now() - LOADED), Date.parse(DATA_PERIOD.end)));
