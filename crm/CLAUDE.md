# Odak 10,5 CRM — Proje Kuralları

## Proje Kimliği
- Marka: **Odak 10,5** (Bandırma'da 7/24 hedefli 3 katlı çalışma kütüphanesi & kafe; çalışma biçimine göre ayrıştırılmış odak deneyimi).
- Katlar (kanonik adlar):
  - `Zemin Kat - Kafe & Bahçe` (kod `ZK`, iç `floor: 1`): kafe, konuşmalı masalar, bahçe
  - `1. Kat - Üretim ve Sınav` (kod `K1`, iç `floor: 2`): yalıtımlı grup odaları, YKS/KPSS deneme oturumları
  - `2. Kat - Derin Odak` (kod `K2`, iç `floor: 3`): sessiz bireysel masalar, ücretli şifreli dolaplar
- Dil: Arayüz ve dokümantasyon tamamen Türkçe.

## Marka Renkleri ve İzole Tema
- Kanonik 5 renk: Turuncu `#EE5406`, Lacivert `#0F3D6E`, Krem `#E6DEC8`, Yeşil `#1F5A48`, Antrasit `#333F4C`.
- Tipografi: Başlıklar `Fraunces`, gövde `Manrope` (fallback `system-ui`).
- Tema izolasyonu: Tüm stiller `.odak-crm` kapsayıcısı ve `--odak-*` CSS değişkenleri içine izole edilir; global `body`/`html` stilleri bozulmaz (yapı, mevcut React web sitesine sonradan entegre edilebilir olmalı).

## Roller (4 İç Rol — RBAC)
- `İşletme Yöneticisi`: Tüm ekranlar, finansal KPI'lar, maskesiz müşteri verisi, sipariş iadesi, Yönetim & Sistem ekranı.
- `Resepsiyon & Kafe`: Günlük operasyon (Müşteriler, Katlar/Rezervasyon/Dolap, Satış/Üyelik, Destek talebi açma). Finans özetini göremez, iade yapamaz, destek talebini çözemez, telefon/e-posta maskeli (`05** *** ** 42`), kayıt silemez.
- `Destek & Üye İlişkileri`: Destek & Şikâyetler (talep açma ve SLA çözümü); Müşteriler (maskeli) ve Katlar/Dolaplar salt okunur. Satış, rezervasyon, dolap yazamaz.
- `Pazarlama & Topluluk`: Pazarlama & Analitik (RFM, Kohort, Kampanya) ve salt okunur, maskeli müşteri listesi. Yalnızca KVKK izni açık müşterilere kampanya hedefleyebilir; satış/rezervasyon değiştiremez.
- Müşteri/öğrenci bir CRM rolü değildir; web sitesinden `Kanal: Web` ile veri gönderir.

## 6+1 Ekran Mimarisi
1. Yönetici Paneli (Overview)
2. Müşteriler & 360°
3. Katlar, Rezervasyon & Dolaplar
4. Satış & Üyelikler (2 sekme: Günlük İşlemler / Abonelikler)
5. Destek & Şikâyetler
6. Pazarlama & Analitik (3 sekme: RFM 10'lu Harita / Kohort / Kampanyalar)
7. Yönetim & Sistem (yalnızca `Yönetici` rolünde görünür: RBAC matrisi, Audit Log, Veri Kalitesi, JSON Yedekleme)

## Veri Bütünlüğü, Muhasebe ve KVKK Kuralları
- Tarihler: Standart **ISO 8601** (UTC/offset tutarlı). Veri dönemi `2026-01-01` – `2026-12-31` (01.01–31.12.2026); varsayılan panel dönemi Aralık 2026.
- Para: Tüm tutarlar **kuruş cinsinden tamsayı (`integer`)** saklanır, arayüzde TL olarak biçimlendirilir.
- İşlem ayrımları: `completed`, `cancelled`, `refunded`, `partial_refund` ve rezervasyonda `no_show` ayrı tutulur. İptaller net satışa katılmaz; iade net gelirden düşülür; aynı iptal/iade iki kez düşülmez.
- Kayıp ayrımı: Abonelik iptali/yenilememe = **gerçek kayıp (churn)**; sözleşmesiz günlük/kafe müşterisinin uzun süre gelmemesi = **pasifleşme riski**.
- Güncel durum / tarihçe ayrımı: Durum ve KVKK izin değişiklikleri üzerine yazılmaz; eklemeli (`append-only`) tarihçe/AuditLog tutulur.
- Dedup & idempotency: Çift müşteri kaydı engellenir; yazma işlemlerinde `idempotencyKey` zorunludur.
- KVKK: Silme yerine **anonimleştirme** yapılır (kişisel alanlar maskelenir, geçmiş finansal kayıtlar bozulmaz). Gerçek kişisel veri üretilmez (`Müşteri 0001` vb.).
- KPI kuralı: Hiçbir KPI sabit (hardcoded) yazılmaz; tümü canlı veriden hesaplanır. Sıfıra bölme engellenir. Kapalı destek kayıtlarından memnuniyet puanı uydurulmaz.

## Mimari ve Kota Tasarrufu Kuralları
- Klasör yapısı:
  - `src/domain/`: şema, katalog, iş kuralları
  - `src/data/`: sentetik üretici
  - `src/services/`: site entegrasyon adaptörü & store
  - `src/components/`: ortak UI
  - `src/modules/`: ekranlar
  - `docs/`: dokümantasyon
- Yanıtlar kısa ve net olur.
- Önceki çalışan özellikler korunur; istenmeyen paket eklenmez.
