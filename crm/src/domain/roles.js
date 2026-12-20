export const ROLES = Object.freeze({
  ADMIN: 'İşletme Yöneticisi',
  OPS: 'Resepsiyon & Kafe',
  SUPPORT: 'Destek & Üye İlişkileri',
  MARKETING: 'Pazarlama & Topluluk',
});

export const ROLE_LIST = Object.freeze([ROLES.ADMIN, ROLES.OPS, ROLES.SUPPORT, ROLES.MARKETING]);

const { ADMIN, OPS, SUPPORT, MARKETING } = ROLES;

/** Ekran erişimi: 'full' | 'read' | (yok = erişim yok). */
export const SCREEN_ACCESS = Object.freeze({
  overview: { [ADMIN]: 'full', [OPS]: 'read' },
  customers: { [ADMIN]: 'full', [OPS]: 'full', [SUPPORT]: 'read', [MARKETING]: 'read' },
  floors: { [ADMIN]: 'full', [OPS]: 'full', [SUPPORT]: 'read' },
  sales: { [ADMIN]: 'full', [OPS]: 'full' },
  support: { [ADMIN]: 'full', [OPS]: 'full', [SUPPORT]: 'full' },
  marketing: { [ADMIN]: 'full', [MARKETING]: 'full' },
  admin: { [ADMIN]: 'full' },
});

export const PERMISSIONS = Object.freeze({
  viewFinance: [ADMIN],
  viewUnmaskedPii: [ADMIN],
  refundOrders: [ADMIN],
  deleteRecords: [ADMIN],
  writeOperations: [ADMIN, OPS],
  manageSupport: [ADMIN, SUPPORT],
  manageCampaigns: [ADMIN, MARKETING],
  manageSystem: [ADMIN],
});

export const PERMISSION_LABELS = Object.freeze({
  viewFinance: 'Finans özeti',
  viewUnmaskedPii: 'Maskesiz kişisel veri',
  refundOrders: 'Sipariş iadesi',
  deleteRecords: 'Kayıt silme / anonimleştirme',
  writeOperations: 'Satış, rezervasyon ve müşteri yazma',
  manageSupport: 'Destek ve hizmet süresi yönetimi',
  manageCampaigns: 'Kampanya yönetimi',
  manageSystem: 'Yönetim & Sistem',
});

export const can = (role, permission) => PERMISSIONS[permission]?.includes(role) ?? false;
export const screenAccess = (role, screenId) => SCREEN_ACCESS[screenId]?.[role] ?? null;
