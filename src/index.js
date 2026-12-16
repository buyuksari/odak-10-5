/**
 * Site entegrasyonu için tek giriş noktası (bkz. docs/site-entegrasyon.md).
 * `store`, <OdakCrm /> ekranlarının kullandığı ortak depodur; web formları da ona yazmalıdır.
 * Stiller OdakCrm ile birlikte gelir ve `.odak-crm` altında izoledir.
 */
export { default as OdakCrm } from './App.jsx';
export { createStore, store } from './services/store.js';
export { createCrmAdapter } from './services/crmAdapter.js';
export { generateDataset } from './data/generator.js';
