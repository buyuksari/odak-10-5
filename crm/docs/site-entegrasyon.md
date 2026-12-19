# Site Entegrasyonu

> **Önemli:** Bu sürüm bir prototiptir. Veri her ziyaretçinin **kendi tarayıcısında** (`localStorage`, anahtar `odak_crm_v1`) durur.
> Web formundan gönderilen kayıt, personelin bilgisayarındaki CRM'e **ulaşmaz**. Rol seçici bir güvenlik önlemi değildir.
> Canlıda gerçek kişisel veriyle kullanmadan önce 3. bölümü tamamlayın.

## 1. `/crm` rotası

1. Bu projenin `src/` klasörünü sitenin içine `src/odak-crm/` olarak kopyalayın (`main.jsx` gerekmez).
2. Bağımlılıklar (React 19 ile geliştirildi): `package.json` içindeki `dependencies` listesinin tamamı, ayrıca `tailwindcss` ve `@tailwindcss/vite`.
   Sitenin `vite.config.js` dosyasına `tailwindcss()` eklentisi ve `@` -> `./src/odak-crm` alias'ı eklenir
   (sitede `@` zaten kullanılıyorsa çakışır; `components/ui` içe aktarımları uyarlanmalıdır).
3. Rotayı tembel yükleyin; CRM yalnızca `/crm` açıldığında indirilir (örnek: `react-router`).

```jsx
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';

const OdakCrm = lazy(() => import('./odak-crm/index.js').then((m) => ({ default: m.OdakCrm })));

export default function SiteRoutes() {
  return (
    <Routes>
      {/* mevcut rotalar */}
      <Route path="/crm" element={<Suspense fallback={<p>Yükleniyor…</p>}><OdakCrm /></Suspense>} />
    </Routes>
  );
}
```

Ekran stilleri `.odak-crm` altında izoledir. **Ancak** `@import "tailwindcss"` genel Preflight sıfırlamasını da yükler
(`h1`, `button`, `img` vb. sitede de etkilenir) ve shadcn belirteçleri `:root` üzerinde tanımlıdır; siteye eklemeden önce
`odak-theme.css` içinde Preflight'ın çıkarılması değerlendirilmelidir. Tersi de geçerlidir:
sitenin genel `button`, `table`, `h1` gibi kuralları CRM içine sızabilir, `/crm` sayfasında kontrol edin.
CRM ekranları kendi iç durumunu kullanır; ekran başına ayrı URL yoktur.

## 2. Web formlarından veri gönderme (`Kanal: Web`)

```js
import { createCrmAdapter, store } from './odak-crm/index.js';

const crm = createCrmAdapter(store);
```

`idempotencyKey`, **form açılışında bir kez** üretilir; çift tıklama veya yeniden deneme ikinci kayıt açmaz.

```js
const customerKey = `web-musteri-${crypto.randomUUID()}`;
const customer = await crm.createCustomer(
  { fullName: 'Müşteri 9001', phone: '5000009001', email: 'musteri9001@ornek.invalid' },
  { idempotencyKey: customerKey },
);
if (!customer.ok) return showError(customer.error.message);
const { customerId } = customer.data; // aynı telefon/e-posta varsa mevcut kimlik + duplicate: true

const reservation = await crm.createReservation(
  {
    customerId,
    floor: 2,
    resourceType: 'grup_odasi', // masa | grup_odasi | deneme
    resourceId: 'K1-O01',       // floor 1: ZK-M01..12 · floor 2: K1-O01..04, K1-DNM01..30 · floor 3: K2-M01..40
    startsAt: '2026-12-31T18:00:00+03:00',
    endsAt: '2026-12-31T19:00:00+03:00',
  },
  { idempotencyKey: `web-rezervasyon-${crypto.randomUUID()}` },
);
// Dolu saat: { ok: false, error: { code: 'CONFLICT' } }

await crm.updateConsent(
  { customerId, consentChannel: 'sms', granted: true }, // sms | email | phone
  { idempotencyKey: `web-izin-${crypto.randomUUID()}` },
);
```

Sınırlar:

- Uygulama saati ve rezervasyonlar örnek veri dönemine (en geç `2026-12-31`) bağlıdır.
- Sentetik olmayan ad/telefon girilirse 1. veri kalitesi testi kalır ve o durumun yedeği geri yüklenemez.

## 3. Canlıya geçmeden sunucuya taşınması gerekenler

1. **Kimlik doğrulama:** `/crm` için personel girişi ve kısa ömürlü JWT (veya güvenli oturum çerezi). Rol, tokendan okunur; arayüzdeki rol seçici kaldırılır. Web formlarına hız sınırı ve bot koruması eklenir.
2. **Sunucu tarafı RBAC ve PII maskeleme:** Yetki kontrolü, maskeleme, anonimleştirme ve AuditLog sunucuda yapılır. Yetkisiz role maskesiz veri hiç gönderilmez.
3. **Veritabanı/API:** `localStorage` yerine PostgreSQL + API. `idempotencyKey` benzersiz kısıtı, rezervasyon/dolap çakışma kısıtı ve işlemler (transaction) veritabanında uygulanır; `store` arayüzü API istemcisiyle değiştirilir.
