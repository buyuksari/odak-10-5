<div align="center">

<img src="assets/images/logo.png" alt="Odak 10,5 logosu" width="200">

# Odak 10,5

**Senin alanın. Senin ritmin.**

Bandırma için tasarlanan 7/24 çalışma kafesinin dijital platformu:<br>
**ziyaretçi sitesi · mobil uygulama · 3D mekân galerisi · rezervasyon sistemi · yönetici paneli · CRM**

**Canlı demo:** [Ziyaretçi sitesi](https://odak-10-5.vercel.app) · [Mobil uygulama (/app/)](https://odak-10-5.vercel.app/app/) · [Odak CRM (/crm/)](https://odak-10-5.vercel.app/crm/)

![HTML5](https://img.shields.io/badge/Ön_yüz-HTML_·_CSS_·_Vanilla_JS-0F3D6E)
![Node](https://img.shields.io/badge/Node.js-22.18+-1F5A48?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/CRM-React_19_·_Vite_8-0F3D6E?logo=react&logoColor=white)
![Three.js](https://img.shields.io/badge/3D-Three.js-333F4C?logo=threedotjs&logoColor=white)
![Vercel](https://img.shields.io/badge/Yayın-Vercel_·_Supabase-000000?logo=vercel&logoColor=white)
![Gemini](https://img.shields.io/badge/Yapay_zekâ-Gemini_3.5_Flash_Lite-4285F4?logo=googlegemini&logoColor=white)

[Proje](#proje) · [Ekranlar](#ekranlar) · [Özellikler](#özellikler) · [Mobil Uygulama](#mobil-uygulama-app) · [Mimari](#mimari) · [Rezervasyon](#rezervasyon-nasıl-çalışır) · [CRM](#odak-crm) · [Güvenlik](#güvenlik-ve-gizlilik) · [Çalıştırma](#çalıştırma) · [Testler](#testler) · [Yayın](#yayın-vercel--supabase) · [Kapsam](#kapsam-ve-sınırlar)

<br>

<img src="docs/readme/anasayfa.jpg" alt="Odak 10,5 ana sayfası: Odaklanmak için alan, üretmek için zaman" width="100%">

</div>

> [!NOTE]
> Odak 10,5 bir **üniversite ders projesidir**. İşletme henüz açılmamıştır; mekân görselleri ve videolar yapay zekâ destekli konsept tasvirleridir. Rezervasyonlar ve CRM verisi **sentetiktir**; gerçek rezervasyon kabulü ve gerçek müşteri verisi bulunmaz.

## Proje

Odak 10,5; üniversite öğrencilerine ve uzaktan çalışanlara bireysel ve grup çalışma alanını kahve deneyimiyle birleştiren, **3 katlı ve bahçeli** bir çalışma kafesi konseptidir. Mekân 7/24 açıktır, rezervasyon zorunlu değildir; isteyen en fazla dört saatlik yer ayırtabilir.

Bu depo, konseptin dijital tarafının tamamını tek yerde toplar:

| Parça | Ne yapar | Nerede |
|---|---|---|
| **Ziyaretçi sitesi** | Marka hikâyesi, ürün ve üyelik kataloğu, 3D mekân galerisi, iletişim | kök dizin (`*.html`, `css/`, `js/`) |
| **Mobil uygulama (`/app/`)** | Telefona kurulabilen PWA: rezervasyon, ODAK AI, kafe siparişi, şifreli dolap | `app/`, `backend/app-ai.mjs`, `backend/app-records.mjs` |
| **Rezervasyon sistemi** | Kapasiteye göre otomatik yer atama, onay akışı, e-posta, giriş kartı, yapay zekâ asistanı | `backend/`, `database/`, `api/`, `netlify/` |
| **Yönetici paneli** | Onay ve iptal, takvim, kapasite, işlem geçmişi, QR ile giriş doğrulama | `admin/` |
| **Odak CRM** | Müşteri 360°, satış, destek, pazarlama analitiği ve 3D dijital ikiz | `crm/` |

## Ekranlar

### Ziyaretçi sitesi

<table>
  <tr>
    <td width="50%"><img src="docs/readme/anasayfa-katlar.jpg" alt="Ana sayfada üç kat tanıtımı: Zemin kat, 1. kat ve 2. kat"><br><b>Üç kat, üç ritim</b>: sade kat vitrini; her katın rengi, kısa tanıtımı ve rezervasyon bağlantısı</td>
    <td width="50%"><img src="docs/readme/anasayfa-gece.jpg" alt="Ana sayfanın gece modu"><br><b>Gündüz ve gece modu</b>: tercih hatırlanır</td>
  </tr>
  <tr>
    <td><img src="docs/readme/kesfet.jpg" alt="Keşfet sayfası: ürün ve hizmet kartları"><br><b>Keşfet</b>: 3'lü yan yana kat karşılaştırması, destekleyici ürünler, kafe</td>
    <td><img src="docs/readme/hakkimizda.jpg" alt="Hakkımızda sayfası"><br><b>Hakkımızda</b>: marka hikâyesi ve işleyiş</td>
  </tr>
  <tr>
    <td><img src="docs/readme/galeri-3d.jpg" alt="3D mekân galerisi: cam cepheli, çatılı üç katlı maket ve bahçe"><br><b>3D mekân galerisi</b>: üç katlı bina maketi ve bahçe</td>
    <td><img src="docs/readme/galeri-3d-kat.jpg" alt="3D mekân galerisi: 1. katın açık izometrik görünümü"><br><b>Kat görünümü</b>: çatı kalkar; ortak masalar ve toplantı odaları görünür</td>
  </tr>
  <tr>
    <td><img src="docs/readme/rezervasyon.jpg" alt="Rezervasyon sayfası: klasik form ve Odak Asistanı seçimi"><br><b>Rezervasyon</b>: 6 sütunlu bento alan seçimi, canlı bilet özeti veya Odak Asistanı</td>
    <td><img src="docs/readme/iletisim.jpg" alt="İletişim sayfası"><br><b>İletişim</b></td>
  </tr>
</table>

### Ziyaretçi sitesi, mobil görünüm

<table>
  <tr>
    <td width="33%"><img src="docs/readme/anasayfa-mobil.jpg" alt="Ana sayfa mobil görünümü"><br><b>Ana sayfa</b></td>
    <td width="33%"><img src="docs/readme/kesfet-mobil.jpg" alt="Keşfet mobil görünümü"><br><b>Keşfet</b></td>
    <td width="33%"><img src="docs/readme/rezervasyon-mobil.jpg" alt="Rezervasyon mobil görünümü"><br><b>Rezervasyon</b></td>
  </tr>
</table>

Tasarım 320 piksele kadar duyarlıdır; mobil menü klavyeyle ve ekran okuyucuyla kullanılabilir.

### Mobil uygulama ekranları

<table>
  <tr>
    <td width="33%"><img src="docs/readme/app-anasayfa.jpg" alt="Mobil uygulama ana sayfası: hızlı işlemler ve canlı mekân durumu"><br><b>Ana Sayfa</b>: canlı müsaitlik ve hızlı işlemler</td>
    <td width="33%"><img src="docs/readme/app-ai.jpg" alt="ODAK AI ekranı: sesli ve yazılı asistan, odak araçları"><br><b>ODAK AI</b>: sesli/yazılı asistan ve odak araçları</td>
    <td width="33%"><img src="docs/readme/app-kafe.jpg" alt="Kafe ekranı: sadakat kartı ve self-servis menü"><br><b>Kafe</b>: sadakat kartı ve self-servis sipariş</td>
  </tr>
</table>

Masaüstü tarayıcıda uygulama bir akıllı telefon çerçevesi içinde ön izlenir; telefonda tam ekran açılır ve ana ekrana PWA olarak kurulabilir.

### Odak CRM ekranları

<table>
  <tr>
    <td width="50%"><img src="docs/readme/crm-yonetici-paneli.jpg" alt="CRM yönetici paneli: KPI kartları ve binanın 3D dijital ikizi"><br><b>Yönetici Paneli</b>: KPI'lar ve 3D dijital ikiz</td>
    <td width="50%"><img src="docs/readme/crm-katlar.jpg" alt="CRM katlar ve dolaplar ekranı"><br><b>Katlar & Dolaplar</b>: son gelen rezervasyonlar ve 3D bina</td>
  </tr>
  <tr>
    <td><img src="docs/readme/crm-musteriler.jpg" alt="CRM müşteriler ve 360 derece profil ekranı"><br><b>Müşteriler & 360°</b>: yolculuk grafiği ve aktivite</td>
    <td><img src="docs/readme/crm-pazarlama.jpg" alt="CRM pazarlama: ciroya göre Pareto 80/20 eğrisi ve %80 eşiği"><br><b>Pazarlama</b>: RFM segmentleri, Pareto 80/20, kohort</td>
  </tr>
  <tr>
    <td><img src="docs/readme/crm-satis.jpg" alt="CRM satış ve üyelikler ekranı"><br><b>Satış & Üyelikler</b>: son siparişler akışı</td>
    <td><img src="docs/readme/crm-destek.jpg" alt="CRM destek ve şikâyetler ekranı"><br><b>Destek & Şikâyetler</b>: yanıt ve çözüm süreleri</td>
  </tr>
</table>

## Özellikler

### Ziyaretçi sitesi
- **Yedi Türkçe sayfa:** Ana Sayfa, Hakkımızda, Keşfet, Galeri, Rezervasyon, İletişim, Gizlilik ve KVKK (`gizlilik.html`). Yüzen cam menü, klavyeyle kullanılabilir mobil menü ve **gündüz / gece modu**.
- **Yayın hazırlığı:** Özel `404.html`, Vercel adresine `canonical` bağlantıları, `sitemap.xml` ve `robots.txt`.
- **Sinematik hero:** Masaüstünde sessiz, durdurulabilir video; mobilde ve "hareketi azalt" tercihinde fotoğraf.
- **Ana sayfa:** Sade kat vitrini (`Zemin Kat`, `1. Kat`, `2. Kat`; her kat kendi renkli noktasıyla, seçilince fotoğraf ve kısa tanıtım değişir), tıklanabilir giriş paketleri (`rezervasyon.html?paket=...`) ve dikey ortalanmış **dijital QR giriş kartı** önizlemesi.
- **Keşfet:** Katlar için 3'lü yan yana mimari karşılaştırma kartları, destekleyici ürünler ve kafe deneyimi; kategori filtresi, erişilebilir detay pencereleri. Giriş paketleri 100–220 TL, haftalık paket 650 TL, aylık üyelik 1.950 TL, deneme 140 / 480 TL, şifreli dolap 350 TL; fiyatlar `js/business-pricing.js` içinde tek kaynaktan gelir.
- **3D mekân galerisi:** Three.js ile izometrik, üç katlı bina maketi (CRM dijital ikiziyle aynı kat modeli). `Bütün bina` görünümünde cam cephe, çatı ve ön bahçe; `Bahçe`, `Zemin kat`, `1. kat` veya `2. kat` seçilince çatı kalkar ve o katın açık planı görünür. Döndürme, yakınlaştırma, tepeden görünüm ve otomatik kat turu vardır. Seçim fotoğraf galerisini süzer; yandaki alan özeti seçili alanın fotoğrafını, adını ve `Rezervasyon Yap` bağlantısını gösterir. Fotoğraflar ayrıca alana göre filtrelenip tam ekran açılabilir.
- **Yerel fontlar** (Fraunces, Manrope), WebP görseller, tasarım belirteçleri (`css/tokens.css`) ve marka profili (`design-dna.json`).

### Mobil uygulama (/app/)
- **Kurulabilir PWA:** `manifest.json` ve sürüm damgalı `sw.js`; masaüstü tarayıcıda telefon çerçevesi ön izlemesi.
- **Görünüm:** 3 renk paleti (`ODAK İmza`, `Botanik`, `Kütüphane`) ve gündüz / gece / sistem teması.
- **Rezervasyon:** 5 alanda canlı müsaitlik ve etkileşimli kat haritası.
- **ODAK AI** (`gemini-3.5-flash-lite`): sesli ve yazılı sohbet; rezervasyon planı, kafe, Pomodoro ve fiyat kartları, yapay zekâ destekli çalışma programı.
- **Kafe ve dolap:** 5 damgalı sadakat kartı, self-servis sipariş, 60 PIN şifreli dolap kiralama.
- **CRM aktarımı:** Sipariş ve dolap kayıtları `/api/orders` ve `/api/lockers` ile Supabase'e yazılır, CRM bunları `/api/crm/orders` üzerinden canlı okur. Uygulama hesabı ve kişisel tercihler cihazda saklanır.

### Rezervasyon ve yönetim
- **İki yöntem:** **Klasik 4 adımlı rezervasyon** (6 sütunlu boşluksuz bento alan ızgarası, canlı bilet özeti, mobil uyumlu modern form) veya **Odak Asistanı** (`gemini-3.5-flash-lite`; ortalanmış editoryal sohbet, aşamalı beliren canlı plan kartı); ikisi aynı taslağı paylaşır.
- **Dijital QR giriş kartı:** Onaylanan rezervasyon için biniş kartı görünümü, tek tıkla manuel kod kopyalama ve `900×1260` yüksek çözünürlüklü PNG indirme.
- **Veritabanı garantili çakışma önleme:** İki kişi aynı anda aynı yeri isteyemez; son söz PostgreSQL'dedir.
- **Yönetici onayı:** Talepler `pending` olarak düşer; yönetici onaylar veya iptal eder, ziyaretçinin ekranı kısa aralıkla kendiliğinden güncellenir.
- **İsteğe bağlı KVKK kampanya izni:** Rezervasyonun iletişim adımında işaretlenir (`016_marketing_consent.sql`).
- **Markalı HTML e-postalar** (`backend/email-templates.mjs` + Gmail SMTP): `POST /api/contact` iletişim mesajı ve ziyaretçiye otomatik onay, anlık rezervasyon talebi, CRM **Onayla / Reddet** bildirimleri; onay e-postasında HMAC imzalı **`Dijital QR Giriş Kartını Aç →`** butonu.
- **Giriş doğrulama:** Yönetici panelinde QR veya manuel kod.
- **Yönetici paneli:** genel bakış, rezervasyon listesi ve filtreler, günlük/haftalık takvim, yer ve kapasite yönetimi, sistem ayarları, işlem geçmişi, yönetici hesapları.

### CRM özellikleri
- **7 ekran, %100 Türkçe arayüz:** Yönetici Paneli, Müşteriler (360°), Katlar, Rezervasyon & Dolaplar, Satış & Üyelikler, Destek & Şikâyetler, Pazarlama & Analitik, Yönetim & Sistem. Terimler Türkçedir: Aylık Düzenli Gelir, Abonelik Kayıp Oranı, Yanıt ve Çözüm Süreleri, Rol ve Yetki Matrisi, 16/16 Veri Sağlığı.
- **Uygulama ve site kayıtları:** `/app/` kafe siparişleri ve dolap kiralamaları `/api/crm/orders` ile canlı aktarılır (`017_app_records.sql`); rezervasyondaki kampanya izni (`016`) müşteri profiline işlenir.
- **Saate uyarlı 3D doluluk:** Demo günü içinde gerçek Türkiye saati izlenir; gece ve sabah saatlerinde 14:00 görünümü gösterilir.
- **Pareto 80/20:** Segmentler `Kişi Sayısı` veya `Ciro (TL)` üzerinden incelenir.
- **4 rol** (görevler ayrılığı ve KVKK maskeleme) ve veriden hesaplanan canlı KPI'lar.
- **Binanın 3D dijital ikizi:** kat seç, boş masaya tıkla, o kaynak seçili rezervasyon penceresi açılsın.
- **Web köprüsü:** Siteden gelen rezervasyonlar CRM'e akar; CRM'den yapılan onay/iptal siteye geri yazılır.
- **Tek tık web onay akışı:** Üst çubukta bekleyen talep hapı, sağdan açılan onay çekmecesi (`Onayla` / `Reddet`) ve canlı eşzamanlama.
- **Canlı akış kartları:** Katlar ekranında `Son Gelen Rezervasyonlar`, Satış ekranında `Son Siparişler Akışı` (`Son 5 | Son 10`) ve 8 hızlı satış kısayolu.
- **Hibrit Odak Asistanı:** Hızlı sayısal sorgular ve yetki kontrolleri yerel, deterministik motorda; açık uçlu strateji, yorum, öneri ve web rezervasyon önceliklendirme soruları sunucu tarafı `POST /api/crm/assistant` ile **Gemini (`gemini-3.5-flash-lite`)** tarafından yanıtlanır. Bağlam KVKK güvenli ve anonimleştirilmiştir (müşteri adı, telefon, e-posta gönderilmez); yönetici dışı rollerde finans alanları sunucuda temizlenir.

## Mimari

```mermaid
flowchart LR
    subgraph Tarayici["Tarayıcı"]
        S["Ziyaretçi sitesi<br>HTML · CSS · Vanilla JS"]
        A["Yönetici paneli<br>/admin/"]
        C["Odak CRM<br>React · /crm/"]
        M["Mobil uygulama (/app/)<br>PWA · Vanilla JS"]
    end

    subgraph Vercel["Vercel (statik dist/ + /api/index.mjs)"]
        R["api/index.mjs<br>netlify/functions/* işlevlerini saran<br>Web Fetch yönlendiricisi"]
        F1["/api/areas · availability · holds<br>reservations"]
        F2["/api/manage/*<br>yönetici"]
        F3["/api/assistant/*<br>asistan"]
        F4["/api/crm/*<br>CRM köprüsü"]
        F5["/api/contact<br>iletişim e-postası"]
        F6["/api/ai-chat · ai-plan · ai-transcribe<br>uygulama asistanı"]
        F7["/api/orders · /api/lockers<br>uygulama kayıtları"]
    end

    subgraph DB["PostgreSQL / Supabase"]
        P[("odak şeması<br>RLS · exclusion constraint<br>security definer işlevleri")]
        AU["Supabase Auth<br>JWT · TOTP"]
    end

    S --> R
    A --> R
    C --> R
    M --> R
    R --> F1 & F2 & F3 & F4 & F5 & F6 & F7
    F1 -->|odak_booking_writer| P
    F2 -->|odak_admin_bridge| P
    F4 -->|odak_admin_bridge| P
    F2 --- AU
    F3 -->|yalnız sunucuda| G["Gemini API<br>gemini-3.5-flash-lite"]
    F4 -->|anonim bağlam| G
    F5 --> E["Gmail SMTP"]
    F6 --> G
    F7 -->|odak_booking_writer| P
```

**Tasarım ilkeleri**

- **Sunucu, doğruluğun tek kaynağıdır.** Kapasite, çakışma, süre ve saat dilimi (Europe/Istanbul) kuralları tarayıcıda değil veritabanında uygulanır; tarayıcı yalnızca ön izleme yapar.
- **En az yetki.** Ziyaretçi, yönetici ve CRM köprüsü ayrı, dar yetkili veritabanı rolleriyle çalışır; tablolara doğrudan yazılmaz, yalnızca denetimli `security definer` işlevleri çağrılır.
- **İzinli yayın.** `dist/` klasörü yalnızca `backend/build-netlify.mjs` içindeki **izin listesindeki** dosyalardan üretilir; `.env`, testler, belgeler ve kaynak dosyaları yayına karışmaz.
- **Aynı kod, iki ortam.** `backend/` mantığı hem yerel Node sunucusunda (`local` kip, loopback + yerel PostgreSQL) hem Vercel üzerinde `api/index.mjs` aracılığıyla (`supabase` kip, TLS + JWT; `netlify/functions/*` işlevleri korunur) çalışır; kip karışırsa uygulama başlamaz.

## Rezervasyon nasıl çalışır

**İşletme kuralları:** 7/24 açık · rezervasyon en fazla **4 saat** (30 dakikalık adımlarla) · rezervasyon zorunlu değil.

| Alan | Kapasite | Not |
|---|---|---|
| Bahçe | 15 kişi | Açık hava ortak alan; sigara yalnızca burada |
| Kafe (zemin kat) | 30 kişi | Ortak kullanım; içecek satışı burada, tüketimi diğer alanlarda da mümkün |
| 1. kat toplantı odaları | 4 ayrı toplantı odası | Her biri 4–6 kişilik, ses yalıtımlı |
| 1. kat grup masaları | 5 masa × 6 kişi | Birlikte gelenler aynı masada kalır |
| 2. kat sessiz çalışma alanı | 40 tek kişilik masa | **Yalnızca bireysel**; ayrıca 60 kişisel şifreli eşya dolabı (aylık 350 TL) |

Kişi, kat ve saat seçilir; **masayı sistem seçer.** İstek kat, tarih/saat, süre, kişi sayısı ve tekrar anahtarıyla gelir; uygun yerler kapasite ve koda göre denenir.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> held: yer tutuldu (15 dk)
    held --> pending: talep gönderildi
    pending --> confirmed: yönetici onayı
    held --> cancelled: iptal
    pending --> cancelled: iptal
    confirmed --> cancelled: iptal
    held --> expired: süre doldu
    pending --> expired: onay süresi doldu
    cancelled --> [*]
    expired --> [*]
    confirmed --> [*]
```

- **Çifte rezervasyon imkânsızdır.** Aynı yer ve çakışan zaman aralığını (`tstzrange`, yarı açık `[başlangıç, bitiş)`) engelleyen **GiST exclusion constraint** son garantidir. Bir rezervasyonun bittiği anda yenisi başlayabilir; gece yarısını aşan kayıtlar doğru işlenir.
- **Kat kilidi.** Aynı katın işlemleri sıraya girer, farklı katlar birbirini beklemez. Onay ve iptal de aynı kilit sırasını kullandığından iki yönetici aynı kaydı aynı anda onaylayamaz (biri 200, diğeri 409 alır).
- **Idempotency.** Aynı anahtarla aynı istek ilk sonucu döndürür; aynı anahtarla farklı plan reddedilir.
- **Erişim belirteci.** Her rezervasyon, yalnızca o kaydın yoluna bağlı `HttpOnly` + `SameSite=Strict` çerezle sorgulanır; ziyaretçi başkasının kaydını göremez.
- **Canlı durum.** Onay/iptal ziyaretçinin ekranına 12 saniyelik kontrollü sorgulamayla yansır.
- **İletişim bilgisi ayrı tutulur:** olay geçmişinde ad, e-posta veya telefon bulunmaz.

### Odak Asistanı
Doğal dille ("yarın akşam 3 arkadaşla bahçede çalışmak istiyoruz" gibi) rezervasyon taslağı çıkaran sohbet arayüzü. Kapasiteyi ve atamayı **asistan değil veritabanı** belirler; asistan yalnızca uygunluğu sorgular ve taslağı klasik forma aktarır.

- Sağlayıcı seçilebilir: yerel sahte sağlayıcı (test) ve **Gemini** (`gemini-3.5-flash-lite`, function calling, sunucu tarafında).
- Modele ad, telefon, e-posta, bağlantı ve kimlik benzeri içerik **gitmez**; mesajlar süzülür (`backend/assistant-provider.mjs`).
- Kota ve bütçe, ayrı bir veritabanı defteriyle atomik olarak uygulanır (migration 010–012).
- **Canlı yayında Gemini ile çalışır;** kota ve bütçe sınırları, sunucu tarafı süzme ve erişim ayarları geçerlidir. Yerelde varsayılan olarak sahte sağlayıcı kullanılır.

### Bildirim ve giriş kartı
- Rezervasyon talebi alındığında işletmeye ve ziyaretçiye, CRM'den onay veya ret verildiğinde ziyaretçiye markalı HTML e-posta Gmail SMTP (`nodemailer`) ile gönderilir. İletişim formu `POST /api/contact` kullanır.
- Onay e-postasına, rezervasyon bitişine kadar geçerli **HMAC imzalı** bir giriş kartı bağlantısı eklenir. Yönetici panelinde bu kart QR tarayıcıyla (`jsQR`) ya da ayrı manuel kodla doğrulanır; doğrulama giriş kaydı oluşturmaz.

## Odak CRM

`crm/` klasörü bağımsız bir React uygulamasıdır ve yayında `/crm/` altında sunulur. İşletmenin ders için tasarlanmış **14 tablolu** veri modelini ve **sentetik bir yıllık veriyi** (aynı `seed` her zaman aynı veriyi üretir) kullanır:

| Veri | Adet | Veri | Adet |
|---|---:|---|---:|
| Müşteri | 800 | Rezervasyon | 1.260 |
| Sipariş | 2.600 | Üyelik | 1.021 |
| Sipariş kalemi | 3.855 | Dolap ataması | 183 |
| Destek talebi | 120 | Kampanya / olay | 8 / 1.057 |
| İzin kaydı / geçmişi | 2.400 / 2.512 | Denetim kaydı | 409 |

**Roller ve yetkiler**

| Yetki | İşletme Yöneticisi | Resepsiyon & Kafe | Destek & Üye İlişkileri | Pazarlama & Topluluk |
|---|:---:|:---:|:---:|:---:|
| Finans özeti, maskesiz kişisel veri, iade, silme/anonimleştirme | ✅ | — | — | — |
| Satış, rezervasyon ve müşteri yazma | ✅ | ✅ | — | — |
| Destek ve hizmet süresi yönetimi | ✅ | — | ✅ | — |
| Kampanya yönetimi | ✅ | — | — | ✅ |
| Yönetim & Sistem | ✅ | — | — | — |

**Öne çıkan mühendislik kararları**

- Tutarlar **kuruş cinsinden tamsayı**, tarihler ISO 8601; silme yerine **anonimleştirme**; durum ve izinler **eklemeli tarihçeyle** tutulur.
- Her yazma işlemi `idempotencyKey` ister; çift tıklama çift kayıt üretmez.
- KPI'lar sabit yazılmaz: net satış, aylık düzenli gelir, aktif/yeni müşteri, ortalama sipariş tutarı, tekrar alım oranı, gece payı, grup odası ve dolap doluluğu, abonelik kayıp oranı ve pasifleşme riski veriden hesaplanır. Formüller: [`crm/docs/kpi-sozlugu.md`](crm/docs/kpi-sozlugu.md).
- Pazarlamada 10 segmentli **RFM haritası**, kohort elde tutma ve yalnızca **KVKK izni olan** kitleye kampanya.
- **Odak Asistanı (CRM, hibrit):** sayısal sorgular ve yetki kontrolleri yerel motorda; açık uçlu sorular sunucu tarafında Gemini ile, anonimleştirilmiş bağlamla yanıtlanır (`Alt+A`). Ayrıca `Ctrl+K` komut paleti, gece teması ve yazdırma/PDF.
- JSON **yedek alma/geri yükleme** (şema ve veri kalitesi denetimli) ve 16 maddelik veri kalitesi denetimi.

**Web köprüsü.** Yayındaki `/api/crm/*` işlevi, imzalı bir oturum çerezi (`HttpOnly`, `SameSite=Strict`, 8 saat) arkasında sitenin gerçek rezervasyonlarını listeler; yalnızca yönetici ve resepsiyon rolü onay/iptal yapabilir, diğer roller iletişim bilgisini **maskeli** görür. CRM, çevrimiçi değilse sessizce yerel sentetik veriyle çalışmaya devam eder. Köprü **yalnızca barındırılan (Supabase) kipte** açıktır; yerel demo sunucusunda yoktur.

> [!IMPORTANT]
> CRM'in kendi verisi (`localStorage`, anahtar `odak_crm_v1`) ve giriş ekranındaki demo hesapları bir prototiptir; tarayıcıdaki oturum tek başına güvenlik sağlamaz. Sunucu tarafı yetki yalnızca köprü uçlarında vardır.

## Güvenlik ve gizlilik

| Katman | Önlem |
|---|---|
| Kimlik | Yönetici girişi: Supabase Auth + **TOTP (MFA)**; JWT `RS256/ES256`, issuer/audience/süre ve JWKS doğrulaması (`jose`) |
| Oturum | `HttpOnly` + `SameSite=Strict` (+ `Secure`) çerez; veritabanında yalnızca oturum değerinin **SHA-256 özeti** |
| CSRF | Yazma isteklerinde `Origin` zorunlu ve izinli köken denetimi |
| Veritabanı | Özel şema, varsayılan ret, **RLS**, yetkisiz roller için `revoke`, parametreli sorgular, ayrı `statement_timeout` |
| Hız sınırı | Dağıtık, veritabanı destekli (migration 009); yönetici girişi ve asistan için ayrı kotalar |
| Yayın | İzin listeli `dist/`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, kısıtlı `Permissions-Policy` |
| Gizlilik | Olay geçmişinde kişisel veri yok; asistan girdisi süzülür; `.env*` ve yerel kimlik bilgileri Git dışında |
| Karşılaştırma | Sırlar ve imzalar `timingSafeEqual` ile sabit sürede doğrulanır |

Üretimde `ODAK_TOKEN_SECRET` (64 hex), `ODAK_CRM_PASSWORD` ve veritabanı bağlantıları **mutlaka** Vercel ortam değişkeni olarak tanımlanmalı. Örnek şablon: [`.env.example`](.env.example) (`ODAK_CRM_PASSWORD` ve `GEMINI_API_KEY` şablonda yer almaz, ayrıca eklenir).

## Teknoloji

| Alan | Kullanılan |
|---|---|
| Site | HTML5, CSS3, Vanilla JavaScript (derleme adımı yok), Three.js 0.180, yerel Fraunces & Manrope |
| API | Node.js ≥ 22.18, `pg`, `jose`, `nodemailer`, `qrcode`, `jsqr`; Web `Request`/`Response` ile tek handler (yerel HTTP + Vercel işlevleri) |
| Veri | PostgreSQL 17 (yerel taşınabilir) / Supabase; `btree_gist`, RLS, `security definer` işlevleri, **`001–017` (18 migration dosyası)** |
| CRM | React 19, Vite 8, Tailwind CSS 4, Radix UI, ECharts 6, Recharts, Three.js, Motion |
| Test | `node:test`, Playwright (Chrome), PostgreSQL üzerinde gerçek yarış durumu testleri |
| Yapay zekâ | Gemini `gemini-3.5-flash-lite` (yalnız sunucu tarafında) |
| Yayın | Vercel (statik `dist/` + `api/index.mjs`), Supabase (PostgreSQL + Auth), Gmail SMTP |

## Klasör yapısı

```text
.
├── index.html · hakkimizda.html · kesfet.html · galeri.html · rezervasyon.html · iletisim.html · gizlilik.html
├── 404.html · robots.txt · sitemap.xml
├── css/ · js/ · assets/        # Stiller, ön yüz kodu, fontlar, görseller, videolar
├── app/                        # Mobil uygulama (PWA): index.html, manifest.json, sw.js, assets/
├── admin/                      # Yönetici paneli (HTML + panel.js, QR çözücü)
├── backend/                    # API, yönetici, asistan, bildirim, CRM köprüsü, yerel sunucu, yayın betiği
├── database/
│   ├── migrations/             # 001–017 (18 dosya): şema, kurallar, kotalar, CRM köprüsü, izin, uygulama kayıtları
│   ├── seed.sql                # Sentetik envanter (yerler ve kapasiteler)
│   └── tests/                  # API, yarış durumu, tarayıcı ve denetim testleri
├── api/index.mjs               # Vercel girişi: netlify/functions/* işlevlerini saran Web Fetch yönlendiricisi
├── netlify/functions/          # reservations · manage · assistant · crm-bridge · app-records
├── crm/                        # Odak CRM (React + Vite), kendi package.json'ı ve belgeleri
├── docs/                       # Mimari, veritabanı, API, panel, asistan, yayın ve denetim belgeleri
├── vercel.json                 # Derleme komutu, /api/* yönlendirmesi, güvenlik başlıkları
├── design-dna.json             # Yapılandırılmış marka profili
└── Yerel-Demo*.cmd / .vbs      # Windows tek tıkla yerel demo
```

## Çalıştırma

**Gereken:** Node.js 22.18+ · tam demo için Windows (taşınabilir PostgreSQL otomatik indirilir ve SHA-256 ile doğrulanır; Windows hizmeti kurulmaz).

### 1. Yalnızca site (derlemesiz)
```powershell
python -m http.server 8766 --bind 127.0.0.1
```
Yedi sayfa ve 3D galeri açılır; rezervasyon sayfası bu modda tarayıcı simülasyonuyla çalışır.

### 2. Tam demo: site + gerçek veritabanı + yönetici paneli
```powershell
npm ci
npm run demo
```
Windows'ta çift tıklamak yeterlidir: `Yerel-Demo.cmd` (geçici veritabanı, 8813) veya `Yerel-Demo-Otomatik.vbs` (kalıcı veri, sabit port 8814). Başlatma penceresi bağlantıları ve bu çalıştırmaya özel sentetik yönetici parolasını gösterir.

| Ekran | Adres (kalıcı demo) |
|---|---|
| Ana sayfa | http://127.0.0.1:8814/ |
| Rezervasyon | http://127.0.0.1:8814/rezervasyon.html |
| Yönetici paneli | http://127.0.0.1:8814/admin/ (`yonetici@example.invalid`) |

İki sekmede rezervasyon ve yönetici panelini açıp bir talep oluşturun, onaylayın; ziyaretçi ekranının kendiliğinden güncellendiğini görürsünüz. Ayrıntı: [`docs/local-demo-guide.md`](docs/local-demo-guide.md).

### 3. CRM
```powershell
cd crm
npm ci
npm run dev          # http://localhost:5173
```
Giriş ekranındaki dört demo hesabı (yönetici, resepsiyon, destek, pazarlama) sentetiktir; tanımları `crm/src/services/auth.js` içindedir.

## Testler

| Komut | Ne doğrular | Gereksinim |
|---|---|---|
| `npm --prefix crm run test:audit` | **10 senaryo:** veri kalitesi, ders KPI'ları, RBAC ve maskeleme, müşteri izolasyonu, dedup/idempotency/KVKK, rezervasyon ve dolap çakışması, sipariş/iade/fiyat sabitliği, SLA, RFM ve kohort, yedekleme | Node |
| `npm run test:api` | Rezervasyon API'si, kapasite, yarış durumu | PostgreSQL |
| `npm run test:integration` · `test:admin` | Chrome ile ziyaretçi ve yönetici akışları | PostgreSQL + Chrome |
| `npm run test:sync` | İki bağımsız tarayıcıda talep → onay → iptal eşzamanlaması | PostgreSQL + Chrome |
| `npm run test:booking-rules` · `test:email` · `test:audit` · `test:assistant` | Rezervasyon kuralları, e-posta bildirimleri, sistem denetimi, asistan | PostgreSQL |
| `node backend/build-netlify.mjs` | Yayın dizininin izinli dosyalardan oluştuğunu doğrular | Node |

## Yayın (Vercel + Supabase)

`vercel.json` derlemeyi tek komutta yapar:

```text
npm --prefix crm ci && npm --prefix crm run build && node backend/build-netlify.mjs
```

1. CRM derlenir (`crm/dist`, `base: './'` ile alt yola uyumlu).
2. `build-netlify.mjs` izinli site dosyalarını `dist/` altına kopyalar, CRM çıktısını `dist/crm/` altına ekler.
3. `vercel.json`, `/api/*` isteklerini `api/index.mjs` işlevine yönlendirir; bu işlev `netlify/functions` içindeki işlevleri tek Web Fetch yönlendiricisiyle sarar. Güvenlik başlıkları (`X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) aynı dosyada tanımlıdır.

**Ortam değişkenleri** ([`.env.example`](.env.example)): `ODAK_API_MODE=supabase`, `ODAK_ALLOWED_ORIGIN`, `ODAK_TOKEN_SECRET`, `ODAK_DATABASE_URL`, `ODAK_ADMIN_DATABASE_URL`, `ODAK_SUPABASE_URL`, `ODAK_CRM_PASSWORD`, e-posta için `ODAK_SMTP_HOST`, `ODAK_SMTP_PORT`, `ODAK_SMTP_USER`, `ODAK_SMTP_APP_PASSWORD`; mobil uygulama ve CRM asistanı için `GEMINI_API_KEY`; rezervasyon asistanının diğer ayarları örnek dosyada. Migration'lar sırayla uygulanır (`database/migrations/001…017`). Plan ve riskler: [`docs/deployment-plan.md`](docs/deployment-plan.md).

## Kapsam ve sınırlar

| Alan | Durum |
|---|---|
| Ziyaretçi sitesi, 3D galeri, klasik rezervasyon | ✅ Canlı Vercel yayınında çalışıyor |
| Mobil uygulama (`/app/`) | ✅ Canlı yayında; kurulabilir PWA |
| PostgreSQL / Supabase API ve QR giriş kartı | ✅ Canlı yayında çalışıyor |
| Gemini asistanları (rezervasyon, CRM, ODAK AI) | ✅ Canlı; anahtar yalnız sunucuda |
| CRM ve web köprüsü | ✅ Canlı; 16/16 veri sağlığı; köprü yalnızca barındırılan kipte |
| İletişim ve rezervasyon e-postaları | ✅ Canlı; markalı Gmail SMTP (yerelde iletişim formu e-posta taslağı açar) |
| Yönetici paneli (`/admin/`) | ✅ Yerel demoda çalışıyor |
| Canlı güvenlik doğrulaması (Supabase Auth/MFA/RLS, yük) | ⏳ Planlı |
| Ana sayfa arka plan videosu (`odak-hero.mp4`) | 🎬 Masaüstünde sessiz, durdurulabilir konsept hero döngüsü; mobilde görsel |

Ayrıntılı denetimler: [Sistem denetimi](docs/phase-2-audit.md) · [Kalite raporu](docs/quality-audit.md) · [Yayın öncesi denetim](docs/f305-prelaunch-audit.md) · [Gelecek geliştirmeler](docs/future-enhancements.md).

## Belgeler

| Konu | Belge |
|---|---|
| Mimari ve servis seçimi | [`docs/technical-architecture.md`](docs/technical-architecture.md) |
| Veritabanı tasarımı | [`docs/database-design.md`](docs/database-design.md) |
| Rezervasyon API'si | [`docs/reservation-api.md`](docs/reservation-api.md) |
| Yönetici paneli | [`docs/admin-panel.md`](docs/admin-panel.md) |
| Yapay zekâ asistanı | [`docs/ai-assistant-architecture.md`](docs/ai-assistant-architecture.md) · [`ai-assistant-gemini.md`](docs/ai-assistant-gemini.md) |
| E-posta | [`docs/email-integration.md`](docs/email-integration.md) |
| Tasarım sistemi | [`docs/design-system.md`](docs/design-system.md) |
| CRM veri modeli, KPI, site entegrasyonu | [`crm/docs/`](crm/docs/) |

## Marka

Renkler: **Lacivert** `#0F3D6E` · **Orman yeşili** `#1F5A48` · **Turuncu** (vurgu) `#EE5406`. Başlıklarda Fraunces, gövdede Manrope. Slogan: *Senin alanın. Senin ritmin.*

---

<div align="center">
<sub>Odak 10,5 · Bandırma · Üniversite ders projesi · Mekân görselleri yapay zekâ destekli konsept tasvirleridir.</sub>
</div>
