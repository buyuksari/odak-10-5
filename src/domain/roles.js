export const ROLES = Object.freeze({
  ADMIN: 'Yönetici',
  OPS: 'Operasyon & Resepsiyon',
  MARKETING: 'Pazarlama & Topluluk',
});

export const ROLE_LIST = Object.freeze([ROLES.ADMIN, ROLES.OPS, ROLES.MARKETING]);

const { ADMIN, OPS, MARKETING } = ROLES;

/** Ekran erişimi: 'full' | 'read' | (yok = erişim yok). */
export const SCREEN_ACCESS = Object.freeze({
  overview: { [ADMIN]: 'full', [OPS]: 'read' },
  customers: { [ADMIN]: 'full', [OPS]: 'full', [MARKETING]: 'read' },
  floors: { [ADMIN]: 'full', [OPS]: 'full' },
  sales: { [ADMIN]: 'full', [OPS]: 'full' },
  support: { [ADMIN]: 'full', [OPS]: 'full' },
  marketing: { [ADMIN]: 'full', [MARKETING]: 'full' },
  admin: { [ADMIN]: 'full' },
});

export const PERMISSIONS = Object.freeze({
  viewFinance: [ADMIN],
  viewUnmaskedPii: [ADMIN],
  deleteRecords: [ADMIN],
  writeOperations: [ADMIN, OPS],
  manageCampaigns: [ADMIN, MARKETING],
  manageSystem: [ADMIN],
});

export const PERMISSION_LABELS = Object.freeze({
  viewFinance: 'Finans özeti',
  viewUnmaskedPii: 'Maskesiz kişisel veri',
  deleteRecords: 'Kayıt silme / anonimleştirme',
  writeOperations: 'Satış ve rezervasyon yazma',
  manageCampaigns: 'Kampanya yönetimi',
  manageSystem: 'Yönetim & Sistem',
});

export const can = (role, permission) => PERMISSIONS[permission]?.includes(role) ?? false;
export const screenAccess = (role, screenId) => SCREEN_ACCESS[screenId]?.[role] ?? null;
