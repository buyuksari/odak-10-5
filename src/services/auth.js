import { ROLES } from '../domain/roles.js';

const SESSION_KEY = 'odak-crm:session';
const PW = 'Odak105!';

/** Demo personel hesapları (gerçek kişi değildir; yalnız sentetik veri). */
export const DEMO_ACCOUNTS = Object.freeze([
  { email: 'yonetici@odak105.com', password: PW, name: 'Kerem Büyüksarı', role: ROLES.ADMIN, defaultScreen: 'overview' },
  { email: 'resepsiyon@odak105.com', password: PW, name: 'Selin Kaya', role: ROLES.OPS, defaultScreen: 'floors' },
  { email: 'destek@odak105.com', password: PW, name: 'Ege Demir', role: ROLES.SUPPORT, defaultScreen: 'support' },
  { email: 'pazarlama@odak105.com', password: PW, name: 'Zeynep Arslan', role: ROLES.MARKETING, defaultScreen: 'marketing' },
]);

/** Depolar kapalıysa oturum yalnız bellekte tutulur. */
let memorySession = null;

const toUser = ({ email, name, role }) => ({ email, name, role });

/** Başarılıysa herkese açık kullanıcı bilgisini (şifresiz), değilse null döndürür. */
export function authenticate(email, password) {
  const key = String(email ?? '').trim().toLowerCase();
  const account = DEMO_ACCOUNTS.find((a) => a.email === key && a.password === password);
  return account ? toUser(account) : null;
}

const stores = () => [() => localStorage, () => sessionStorage];

export function readSession() {
  for (const get of stores()) {
    try {
      // Kayıt bilinen hesaplarla doğrulanır; elle değiştirilmiş rol kabul edilmez.
      const account = DEMO_ACCOUNTS.find((a) => a.email === JSON.parse(get().getItem(SESSION_KEY))?.email);
      if (account) return toUser(account);
    } catch {
      // Depo erişilemez; sıradakine geçilir.
    }
  }
  return memorySession;
}

export function saveSession(user, remember) {
  memorySession = toUser(user);
  try {
    stores()[remember ? 0 : 1]().setItem(SESSION_KEY, JSON.stringify(memorySession));
    stores()[remember ? 1 : 0]().removeItem(SESSION_KEY);
  } catch {
    // Bellek içi oturumla devam edilir.
  }
}

export function clearSession() {
  memorySession = null;
  for (const get of stores()) {
    try {
      get().removeItem(SESSION_KEY);
    } catch {
      // Yok sayılır.
    }
  }
}

export const defaultScreenForRole = (role) => DEMO_ACCOUNTS.find((a) => a.role === role)?.defaultScreen ?? 'overview';

/** Sunucu oturumu (ana site köprüsü). Sunucu yoksa ya da hata verirse sessizce yok sayılır. */
async function postRemote(path, body) {
  try {
    const response = await fetch(`../api/crm/${path}`, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export const loginRemote = (email, password) => postRemote('login', { email, password });
export const logoutRemote = () => postRemote('logout');
