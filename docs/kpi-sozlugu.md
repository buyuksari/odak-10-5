# Odak 10,5 CRM — KPI Sözlüğü

Genel: Tüm KPI'lar canlı veriden hesaplanır; payda 0 ise sonuç `—` gösterilir. Varsayılan dönem Aralık 2026. Tutarlar kuruş.

## A. Dersin 8 KPI'ı

Geçerli sipariş: durumu `cancelled` veya `refunded` olmayan sipariş (`completed`, `partial_refund`).

| # | KPI | Formül |
|---|---|---|
| 1 | Net Satış Geliri | Σ geçerli siparişlerin satır toplamı − iade; depozito ve iptal hariç |
| 2 | Geçerli Sipariş Sayısı | İptal ve tam iade dışındaki sipariş sayısı |
| 3 | Aktif Müşteri Sayısı | Dönemde ≥1 geçerli siparişi olan benzersiz `customerId` |
| 4 | Yeni Müşteri Sayısı | Tüm geçmişteki ilk geçerli siparişi seçili döneme düşen benzersiz müşteri |
| 5 | Ortalama Sipariş Tutarı (AOV) | Net Satış ÷ Geçerli Sipariş Sayısı |
| 6 | Tekrar Satın Alma Oranı | Dönemde ≥2 geçerli siparişi olan müşteri ÷ Aktif Müşteri |
| 7 | Açık Destek Talebi Sayısı | **Dönem sonu kesiti:** dönem bitişine kadar açılmış, `open` veya `in_progress` kayıt (varsayılan dönemde güncel durumla aynıdır) |
| 8 | Ortalama Çözüm Süresi (saat) | Ortalama (`resolvedAt − openedAt`); yalnızca `resolvedAt` dolu kayıtlar |

`customerId` taşımayan (anonim kafe) siparişler 1, 2 ve 5'e girer; müşteri sayan KPI'lara girmez.

## B. Odak 10,5'e özel

| KPI | Formül |
|---|---|
| MRR | Dönem sonunda aktif, yinelenen (`recurring`) üyeliklerin aylık net bedeli: Aylık Standart Üyelik + Aylık Şifreli Dolap. Haftalık ve 15 günlük paketler ile depozito hariç. |
| Gece Payı (23.00–07.00) | Yerel saati 23.00–07.00 olan giriş rezervasyonu/satışı ÷ tüm giriş rezervasyonu/satışı. Gece Geçişi net satışı ayrıca raporlanır. |
| Grup Odası Doluluğu | Σ dolu oda-saat (`confirmed` + `completed`) ÷ (oda sayısı × 14 × gün). Payda işletme penceresidir: `09.00–23.00`, günde 14 saat. |
| Dolap Doluluğu | Aktif atama dolap-gün ÷ (toplam dolap × gün) |
| Kafe Ek Satış Oranı | Kafe ürünü içeren giriş/oda/üyelik müşterisi-günü ÷ tüm giriş/oda/üyelik müşterisi-günü |
| Abonelik Churn | Dönemde biten ya da iptal edilip `renewsMembershipId` ile 7 gün içinde yenilenmeyen abonelik ÷ dönem başında aktif abonelik |
| Pasifleşme Riski | Aboneliği hiç olmayan ve son işlemi 30 günden eski müşteri ÷ aboneliği olmayan müşteri. **Churn'e eklenmez.** |

Destek ek göstergesi — Acil SLA uyumu: ilk yanıtı ≤ 2 saat olan acil kayıt ÷ süresi dolmuş veya yanıtlanmış acil kayıt.

## Varsayımlar (değiştirilebilir)

- Yenileme tolerans süresi: 7 gün. Pasifleşme eşiği: 30 gün.
- İade, siparişin oluştuğu döneme yazılır.
- Kapasite (`CAPACITY`, `src/domain/constants.js`): 2. Kat (`floor: 3`) 40 rezervasyonlu sessiz masa ve 60 şifreli dolap; 1. Kat (`floor: 2`) 4 yalıtımlı grup odası ve 30 kişilik deneme sınavı oturumu.

## Uygulama notları (`src/domain/kpis.js`)

- Abonelik Churn: payda dönem başında aktif abonelikler; pay, bunlardan yenileme zinciri dönem içinde kopanlardır (oran %100'ü aşmaz).
- Kanal filtresi sipariş, rezervasyon, abonelik ve dolaba (sipariş kanalı) uygulanır; destek talebi ve pasifleşme riski kanaldan bağımsızdır.
- Önceki dönem veri başlangıcından (2026-01-01) önceye taşıyorsa kıyas gösterilmez.
- Kısmi iade, sipariş kalemlerine satır tutarıyla orantılı dağıtılır (kuruş kaybı olmadan).
