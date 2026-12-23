<div align="center">

<img src="docs/screenshots/logo-kart.png" alt="Odak 10,5 logosu" width="240">

# Odak 10,5 CRM

**Bandırma'da 7/24 hedefli, 3 katlı çalışma kütüphanesi & kafe için CRM prototipi**

Müşteriler, rezervasyonlar, dolaplar, satışlar, destek ve pazarlama analitiği tek panelde.

**Canlı demo:** [odak-10-5.vercel.app/crm](https://odak-10-5.vercel.app/crm/)

![React](https://img.shields.io/badge/React-19-0F3D6E?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-EE5406?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-1F5A48?logo=tailwindcss&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-3D_ikiz-333F4C?logo=threedotjs&logoColor=white)

[Ekranlar](#ekranlar) · [Kurulum](#kurulum) · [Roller](#roller-ve-yetkiler) · [Mimari](#mimari) · [Belgeler](#belgeler)

<br>

<img src="docs/screenshots/yonetici-paneli.png" alt="Yönetici Paneli: KPI kartları, binanın 3D dijital ikizi ve gelir dağılımı" width="100%">

</div>

> [!NOTE]
> Bu bir **prototiptir**. Temel veri sentetiktir ve tarayıcıda (`localStorage`) saklanır; barındırılan kipte web sitesi rezervasyonları ile mobil uygulama kayıtları sunucudan eklenir. Demo giriş hesapları ve tarayıcıdaki oturum bir güvenlik önlemi değildir. Web köprüsü ve Gemini asistanı yalnızca barındırılan (Vercel + Supabase) kipte, sunucu tarafı yetkiyle çalışır.

## Öne çıkanlar

- **3D dijital ikiz:** Üç kat, rezerve saat payıyla birlikte döndürülebilir bir bina modelinde; 2D görünüm de var.
- **3D'den tıkla–rezerve et:** Bir kat seçilince boş masa, grup odası ve bahçe masası üzerine gelince ad, bölge ve durum rozeti çıkar; dolu kaynakta müşteri ve saat aralığı görünür. Boş kaynağa tıklamak, o kaynak seçili Yeni rezervasyon penceresini açar (yazma yetkisi gerekir). Pencerede canlı koltuk haritası ve seçim özeti bulunur.
- **Canlı KPI'lar:** Net satış, Aylık Düzenli Gelir, Abonelik Kayıp Oranı, aktif müşteri, gece payı ve doluluk veriden hesaplanır; hiçbiri sabit yazılmaz.
- **%100 Türkçe terminoloji:** Aylık Düzenli Gelir, Yanıt ve Çözüm Süreleri, Rol ve Yetki Matrisi gibi tüm başlıklar ve etiketler Türkçedir.
- **16/16 Veri Sağlığı:** Yönetim & Sistem ekranındaki 16 maddelik veri kalitesi denetimi canlı hesaplanır.
- **Tek tık web rezervasyon onayı:** Üst çubukta bekleyen talep hapı ve sağdan açılan onay çekmecesi (`Onayla` / `Reddet`); sonuç siteye geri yazılır.
- **Canlı akışlar:** Katlar ekranında `Son Gelen Rezervasyonlar`, Satış ekranında `Son Siparişler Akışı` (`Son 5 | Son 10`) ve 8 hızlı satış kısayolu.
- **Müşteri 360°:** Sipariş, rezervasyon, abonelik, destek ve izin geçmişi tek profilde.
- **Pazarlama analitiği:** 10 segmentli RFM haritası, kohort elde tutma ve yalnızca KVKK izinli kitleye kampanya.
- **Odak Asistanı (hibrit):** Sayısal sorgular ve yetki kontrolleri yerel, deterministik motorda; açık uçlu strateji, yorum ve web rezervasyon önceliklendirme soruları sunucu tarafı `POST /api/crm/assistant` ile **Gemini (`gemini-3.5-flash-lite`)** tarafından yanıtlanır (`Alt+A`). Bağlam KVKK güvenli ve anonimleştirilmiştir (ad, telefon, e-posta gönderilmez); yönetici dışı rollerde finans alanları sunucuda temizlenir.
- **Mobil uygulama eşitlemesi:** `/app/` kafe siparişleri ve dolap kiralamaları `/api/crm/orders` ile CRM'e aktarılır.
- **Kampanya izni eşleştirmesi:** Web rezervasyonunda verilen isteğe bağlı izin (`016`) müşteri profiline işlenir.
- **Saate uyarlı 3D doluluk:** Demo günü içinde gerçek Türkiye saati izlenir; gece ve sabah saatlerinde 14:00 gösterilir.
- **Pareto 80/20:** Segment konsantrasyonu `Kişi Sayısı` veya `Ciro (TL)` üzerinden.
- **Hızlı erişim:** `Ctrl+K` komut paleti, gündüz/gece teması, PDF / yazdırma.

## Ekranlar

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/musteriler.png" alt="Müşteri yolculuğu grafiği ve günlük aktivite takvimi"><br><b>Müşteriler &amp; 360°</b></td>
    <td width="50%"><img src="docs/screenshots/katlar.png" alt="Son gelen rezervasyonlar tablosu, 3D kat görünümü ve doluluk kartları"><br><b>Katlar, Rezervasyon &amp; Dolaplar</b></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/satis.png" alt="Satış özeti, son siparişler akışı ve aylık düzenli gelir trendi"><br><b>Satış &amp; Üyelikler</b></td>
    <td><img src="docs/screenshots/destek.png" alt="Yanıt ve çözüm süreleri, kategori dağılımı ve destek kayıtları"><br><b>Destek &amp; Şikâyetler</b></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/pazarlama.png" alt="RFM segment haritası ve segment aksiyonları"><br><b>Pazarlama &amp; Analitik</b></td>
    <td><img src="docs/screenshots/yonetim.png" alt="Rol ve Yetki Matrisi"><br><b>Yönetim &amp; Sistem</b></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/katlar-3d-rezerve.png" alt="Zemin Kat 3D görünümünde boş bahçe masası üzerinde Rezervasyon aç rozeti" width="70%"><br><b>3D'den tıkla–rezerve et</b></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/gece-temasi.png" alt="Yönetici Paneli gece temasında" width="70%"><br><b>Gece Odak teması</b></td>
  </tr>
</table>

## Bina

| Kat | Kod | Kullanım |
|---|---|---|
| 2. Kat - Derin Odak | `K2` | Sessiz bireysel masalar, ücretli şifreli dolaplar |
| 1. Kat - Üretim ve Sınav | `K1` | Yalıtımlı grup odaları, YKS/KPSS deneme oturumları |
| Zemin Kat - Kafe & Bahçe | `ZK` | Kafe, konuşmalı masalar, bahçe |

## Kurulum

Gereken: [Node.js](https://nodejs.org) `20.19+` veya `22.12+`.

```bash
git clone https://github.com/buyuksari/odak-10-5.git
cd odak-10-5/crm
npm install
npm run dev
```

Uygulama `http://localhost:5173` adresinde açılır.

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusu |
| `npm run build` | Üretim derlemesi (`dist/`) |
| `npm run preview` | Derlemeyi yerelde açar |
| `npm run test:audit` | Uçtan uca denetim: veri kalitesi, KPI, RBAC, KVKK, çakışma ve yedekleme senaryoları |

## Roller ve yetkiler

| Yetki | İşletme Yöneticisi | Resepsiyon & Kafe | Destek & Üye İlişkileri | Pazarlama & Topluluk |
|---|:---:|:---:|:---:|:---:|
| Finans özeti | ✅ | — | — | — |
| Maskesiz kişisel veri | ✅ | — | — | — |
| Sipariş iadesi | ✅ | — | — | — |
| Kayıt silme / anonimleştirme | ✅ | — | — | — |
| Satış, rezervasyon ve müşteri yazma | ✅ | ✅ | — | — |
| Destek ve hizmet süresi yönetimi | ✅ | — | ✅ | — |
| Kampanya yönetimi | ✅ | — | — | ✅ |
| Yönetim & Sistem | ✅ | — | — | — |

Görevler ayrılığı: Resepsiyon talep açar ama çözmez ve iade yapamaz; Destek talepleri çözer, Katlar ve Müşteriler ekranlarını salt okunur görür.

## Veri ve KVKK ilkeleri

- Tutarlar **kuruş cinsinden tamsayı**, tarihler **ISO 8601**.
- Silme yerine **anonimleştirme**; geçmiş finansal kayıtlar bozulmaz.
- Durum ve izin değişiklikleri **eklemeli tarihçe** ile tutulur.
- Yazma işlemlerinde `idempotencyKey` zorunludur; çift kayıt engellenir.
- Abonelik kaybı (churn) ile günlük müşterinin pasifleşme riski ayrı ölçülür.

## Mimari

```mermaid
flowchart LR
    G[data/generator<br>sentetik veri] --> S[services/store]
    W[Web formları<br>crmAdapter] --> S
    S <--> L[(localStorage)]
    S --> D[domain<br>kurallar ve KPI]
    D --> M[modules<br>7 ekran]
    C[components<br>ortak arayüz] --> M
```

```text
src/
├── domain/      şema, katalog, iş kuralları, KPI ve analitik
├── data/        sentetik veri üretici
├── services/    store, kalıcılık, site adaptörü, asistan
├── lib/         küçük yardımcılar
├── components/  ortak arayüz ve 3D bina
├── modules/     ekranlar
└── styles/      .odak-crm altında izole tema
```

Teknolojiler: React 19, Vite 8, Tailwind CSS 4, Radix UI, Three.js, ECharts, Recharts, Motion.

## Belgeler

- [KPI sözlüğü](docs/kpi-sozlugu.md)
- [Veri modeli ve ER diyagramı](docs/veri-modeli.md)
- [Web sitesine entegrasyon](docs/site-entegrasyon.md)

## Canlıya geçmeden önce

Gerçek kişisel veriyle kullanmadan önce sunucu tarafında kimlik doğrulama, yetki kontrolü, maskeleme ve veritabanı gerekir. Ayrıntılar: [site entegrasyonu, 3. bölüm](docs/site-entegrasyon.md).
