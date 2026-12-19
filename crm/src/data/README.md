# Sentetik veri

`generator.js` → `generateDataset(seed = 20261120)`: aynı seed her zaman aynı 14 tabloyu üretir. Dosyaya yazılmaz; `store.js` açılışta üretir. Denetim: `src/domain/dataQuality.js`.

Dönem 2026-01-01 – 2026-12-31. Tek istisna: `Memberships.endsAt` ve `LockerAssignments.endsAt` sözleşme bitişidir; dönem sonunda süren abonelikler için en fazla 30 gün ileriye uzanır.
