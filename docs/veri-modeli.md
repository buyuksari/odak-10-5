# Odak 10,5 CRM — Veri Modeli

Kaynak tanım: `src/domain/schema.js`. İş kuralları: `src/domain/rules.js`.

## ER Diyagramı

```mermaid
erDiagram
    Customers ||--o{ Orders : "verir"
    Orders ||--|{ OrderItems : "içerir"
    Products ||--o{ OrderItems : "satılır"
    Customers ||--o{ Memberships : "sahiptir"
    Products ||--o{ Memberships : "tanımlar"
    Orders |o--o{ Memberships : "başlatır"
    Memberships |o--o| Memberships : "yeniler"
    Customers ||--o{ Reservations : "yapar"
    Orders |o--o{ Reservations : "öder"
    Customers ||--o{ LockerAssignments : "kullanır"
    Orders |o--o{ LockerAssignments : "öder"
    Customers ||--o{ Interactions : "yaşar"
    Customers |o--o{ Tickets : "açar"
    Customers ||--o{ Consents : "verir"
    Customers ||--o{ ConsentHistory : "izin geçmişi"
    Campaigns ||--o{ CampaignEvents : "üretir"
    Customers ||--o{ CampaignEvents : "hedeflenir"
    Orders |o--o{ CampaignEvents : "dönüşüm"

    Customers { string customerId PK
        string fullName
        string phone
        string email
        string channel
        string status
        datetime createdAt }
    Products { string id PK
        string name
        string category
        int priceKurus
        string revenueType }
    Orders { string orderId PK
        string customerId FK
        string status
        array refunds
        datetime createdAt
        string idempotencyKey }
    OrderItems { string orderItemId PK
        string orderId FK
        string productId FK
        int quantity
        int unitPriceKurus
        int discountKurus }
    Memberships { string membershipId PK
        string customerId FK
        string productId FK
        string orderId FK
        string renewsMembershipId FK
        datetime startsAt
        datetime endsAt
        datetime cancelledAt
        string status }
    Reservations { string reservationId PK
        string customerId FK
        string orderId FK
        int floor
        string resourceType
        string resourceId
        datetime startsAt
        datetime endsAt
        string status }
    LockerAssignments { string assignmentId PK
        string customerId FK
        string orderId FK
        string lockerNo
        datetime startsAt
        datetime endsAt
        string status }
    Interactions { string interactionId PK
        string customerId FK
        string channel
        string type
        datetime occurredAt }
    Tickets { string ticketId PK
        string customerId FK
        string priority
        string status
        datetime openedAt
        datetime firstResponseAt
        datetime resolvedAt }
    Campaigns { string campaignId PK
        string name
        string consentChannel
        string segment
        string status
        int costKurus }
    CampaignEvents { string eventId PK
        string campaignId FK
        string customerId FK
        string orderId FK
        string type
        datetime occurredAt }
    Consents { string consentId PK
        string customerId FK
        string consentChannel
        bool granted
        datetime updatedAt }
    ConsentHistory { string historyId PK
        string customerId FK
        string consentChannel
        bool granted
        string source
        datetime changedAt }
    AuditLogs { string logId PK
        string actor
        string action
        string entity
        string entityId
        datetime at }
```

`AuditLogs` her tabloya `entity` + `entityId` ile mantıksal olarak bağlanır (fiziksel FK yoktur).

## Tablo Kuralları

| Tablo | Kural |
|---|---|
| Customers | Telefon (10 haneye indirgenmiş) veya e-posta eşleşirse yeni kayıt açılmaz. Silinmez, anonimleştirilir. |
| Products | 18 kalemlik katalog. `revenueType: deposit` gelir sayılmaz. |
| Orders | Durum: `completed / cancelled / refunded / partial_refund`. İptalden ayrıca iade düşülmez. Aynı `refundKey` bir kez sayılır. |
| OrderItems | Birim fiyat satış anında sabitlenir; `discountKurus` satır toplamına uygulanır. |
| Memberships | Yenileme yeni satırdır (`renewsMembershipId`). İptal/yenilememe = churn. |
| Reservations | Kat–kaynak uyumu: 1 ve 3 → `masa`, 2 → `grup_odasi`/`deneme`. Aynı kat + `resourceId` için `confirmed/completed` kayıtlar çakışamaz; uç uca saatler serbesttir. `no_show` ayrı raporlanır. |
| LockerAssignments | Dolaplar 2. kattadır (`floor: 3`); aynı dolaba tarih çakışan atama yapılamaz (`dataQuality.js` kontrol eder). |
| Interactions | Temas kaydı (kanal, tür, zaman). |
| Tickets | `urgent` kayıtlarda ilk yanıt ≤ 2 saat. `satisfactionScore` yalnızca müşteri verdiyse dolar. |
| Campaigns / CampaignEvents | Yalnızca ilgili kanalda izni açık, anonim olmayan müşteri hedeflenir. |
| Consents | Güncel izin; (`customerId`, `consentChannel`) tekildir. |
| ConsentHistory | Append-only; her izin değişikliği yeni satır. |
| AuditLogs | Append-only; yazma işlemleri kaydedilir. |

## Genel Kurallar

- Tarihler offset içeren ISO 8601'dir; iş günü/saat hesapları Europe/Istanbul (+03:00) üzerinden yapılır.
- Para alanları kuruş cinsinden tamsayıdır.
- Yazma işlemlerinde `idempotencyKey` zorunludur.

## Entegrasyon (`src/services/crmAdapter.js`)

`createCustomer`, `createReservation`, `updateConsent` — hepsi `Kanal: Web` ile yazar.

Bu adaptör bir **iskelettir**: veriyi bellekte tutar, idempotency kaydı sayfa yenilenince sıfırlanır. Canlıya alırken kimlik doğrulama, yetki, müşteri sahipliği kontrolü ve kalıcı idempotency sunucuda yapılmalıdır. Rol bazlı maskeleme de şu an yalnızca arayüz düzeyindedir.
