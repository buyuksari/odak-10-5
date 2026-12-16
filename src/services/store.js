/**
 * Bellek içi store. Başlangıç verisi çalışma zamanında deterministik üretilir;
 * gerçek entegrasyonda aynı arayüzü bir sunucu API'si sağlayabilir.
 */
import { SCHEMA } from '../domain/schema.js';
import { CATALOG } from '../domain/catalog.js';
import { generateDataset } from '../data/generator.js';
import { advanceClock } from './clock.js';
import { clearState, loadState, saveState, STORAGE_KEY } from './persistence.js';

export function createStore(seed = {}) {
  let state = Object.fromEntries(Object.keys(SCHEMA).map((t) => [t, seed[t] ?? []]));
  if (!seed.Products) state.Products = [...CATALOG];
  const listeners = new Set();

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Değişiklikleri tek seferde uygular. changes: { Tablo: yeniDizi } */
    commit(changes) {
      for (const [table, rows] of Object.entries(changes)) {
        if (SCHEMA[table].appendOnly && !state[table].every((row, i) => rows[i] === row)) {
          throw new Error(`${table} append-only: mevcut kayıt değiştirilemez`);
        }
      }
      state = { ...state, ...changes };
      listeners.forEach((l) => l());
    },
    /** Yedekten yükleme / sıfırlama: append-only denetimi yerine tüm durum değiştirilir. */
    replaceState(next) {
      state = Object.fromEntries(Object.keys(SCHEMA).map((t) => [t, next[t] ?? []]));
      listeners.forEach((l) => l());
    },
  };
}

export const store = createStore(loadState() ?? generateDataset());

/** Yeniden açılışta saat, kayıtlı son işlemin gerisine düşmez. */
const syncClock = () => advanceClock(store.getState().AuditLogs.at(-1)?.at);
syncClock();

let saveFailed = false;
export const isSaveFailing = () => saveFailed;
let applyingExternal = false;
// İlk abone: ekranlar yeniden çizilmeden önce kaydedilir.
store.subscribe(() => {
  if (!applyingExternal && typeof window !== 'undefined') saveFailed = !saveState(store.getState());
});

/** Depoyu temizler ve seed 20261120 başlangıç verisine döner. */
export function resetStore() {
  applyingExternal = true;
  store.replaceState(generateDataset());
  applyingExternal = false;
  saveFailed = false;
  clearState();
}

// Diğer sekmedeki değişiklikler alınır; eski durumla üzerine yazılmaz.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    applyingExternal = true;
    store.replaceState(loadState() ?? generateDataset());
    syncClock();
    applyingExternal = false;
  });
}
