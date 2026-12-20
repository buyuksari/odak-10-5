/**
 * Tarayıcı kalıcılığı ve JSON yedekleme.
 * localStorage yoksa (Node, SSR, gizli mod kısıtı) sessizce atlanır.
 */
import { SCHEMA, validateRecord } from '../domain/schema.js';
import { runDataQuality } from '../domain/dataQuality.js';
import { DEFAULT_SEED } from '../data/generator.js';
import { resourceIds } from '../domain/constants.js';
import { CATALOG } from '../domain/catalog.js';

export const STORAGE_KEY = 'odak_crm_v1';
const FORMAT = 'odak-crm-backup';
const VERSION = 2;

const defaultStorage = () => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

export function exportBackupJson(state, exportedAt = new Date().toISOString()) {
  const data = Object.fromEntries(Object.keys(SCHEMA).map((table) => [table, state[table]]));
  return JSON.stringify({ format: FORMAT, version: VERSION, exportedAt, seed: DEFAULT_SEED, data });
}

/** Biçim, 14 tablo ve şema denetimi. Başarılıysa yalnızca bilinen tabloları döndürür. */
function parseStructure(jsonText) {
  let backup;
  try {
    backup = JSON.parse(jsonText);
  } catch {
    return { ok: false, errors: ['Dosya geçerli bir JSON değil'] };
  }
  if (backup?.format !== FORMAT) return { ok: false, errors: ['Bu bir Odak CRM yedeği değil'] };
  if (backup.version !== VERSION) return { ok: false, errors: [`Desteklenmeyen yedek sürümü: ${backup.version}`] };

  const tables = Object.keys(SCHEMA);
  const missing = tables.filter((t) => !Array.isArray(backup.data?.[t]));
  if (missing.length) return { ok: false, errors: [`Eksik tablo: ${missing.join(', ')}`] };

  const errors = [];
  for (const table of tables) {
    for (const row of backup.data[table]) {
      if (!row || typeof row !== 'object') errors.push(`${table}: kayıt nesne değil`);
      else errors.push(...validateRecord(table, row));
      if (errors.length >= 5) return { ok: false, errors };
    }
  }
  if (errors.length) return { ok: false, errors };

  // Eski kaynak kodlu (ör. K3-M01) kayıtlar geçersizdir: açılışta temiz sentetik veriye düşülür.
  const unknown = backup.data.Reservations.find((r) => !resourceIds(r.floor, r.resourceType).includes(r.resourceId));
  if (unknown) return { ok: false, errors: [`Reservations: tanınmayan kaynak kodu ${unknown.resourceId} (${unknown.reservationId})`] };

  const data = Object.fromEntries(tables.map((t) => [t, backup.data[t]]));
  for (const table of tables.filter((t) => SCHEMA[t].appendOnly)) data[table].forEach(Object.freeze);
  return { ok: true, data };
}

/** İçe aktarma denetimi: yapı + şema + 16 veri kalitesi testi. Store'a dokunmaz. */
export function validateAndParseBackup(jsonText) {
  const parsed = parseStructure(jsonText);
  if (!parsed.ok) return parsed;
  let failed;
  try {
    failed = runDataQuality(parsed.data).filter((r) => r.status !== 'PASS');
  } catch (error) {
    return { ok: false, errors: [`Kalite testleri çalıştırılamadı: ${error.message}`] };
  }
  return failed.length
    ? { ok: false, errors: failed.map((r) => `Test ${r.id} (${r.name}): ${r.actual} · ${r.sample}`) }
    : parsed;
}

export function saveState(state, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, exportBackupJson(state));
    return true;
  } catch {
    return false; // kota dolu veya erişim engelli
  }
}

/** Kayıt yoksa, bozuksa veya uyumsuzsa null (çağıran temiz sentetik veriye düşer). */
export function loadState(storage = defaultStorage()) {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    const parsed = text ? parseStructure(text) : null;
    if (!parsed?.ok) return null;
    // Eski tarayıcı kaydında eksik katalog ürünleri sona eklenir.
    const existingIds = new Set(parsed.data.Products.map((p) => p.id));
    const missing = CATALOG.filter((p) => !existingIds.has(p.id));
    if (missing.length) parsed.data.Products = [...parsed.data.Products, ...missing.map((p) => ({ ...p }))];
    return parsed.data;
  } catch {
    return null;
  }
}

export function clearState(storage = defaultStorage()) {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // erişim yoksa temizlenecek kayıt da yoktur
  }
}
