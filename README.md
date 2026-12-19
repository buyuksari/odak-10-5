# Odak 10,5

Odak 10,5, Bandırma’da açılması planlanan yeni nesil bir çalışma kafesi için geliştirilen web sitesi ve akıllı rezervasyon prototipidir. Proje, üniversite öğrencilerinin ve uzaktan çalışanların çalışma alanlarını, akademik destek hizmetlerini ve kahve deneyimini keşfedeceği bir ziyaretçi deneyimi tasarlamayı amaçlar.

**Senin alanın. Senin ritmin.**

## Mevcut özellikler

- Altı Türkçe sayfaya bağlı ortak üst menü ve altbilgi temeli.
- Özgün logodan türetilen şeffaf üst menü logosu ve favicon.
- Klavyeyle açılıp kapanabilen mobil menü ve etkin sayfa göstergesi.
- Masaüstünde sessiz, durdurulabilir hero videosu. Mobilde ve azaltılmış hareket tercihinde fotoğraf.
- Keşfet sayfasında dokuz ürün ve hizmet, kategori filtreleri ve erişilebilir detay pencereleri.
- Yerel PostgreSQL ile kapasiteye göre otomatik yer atama, katılımcı ve günlük tekrar kontrolü, geçici tutma ve rezervasyon durum sorgulama.
- Ayrı yönetici panelinde yetkili onay ve iptal, takvim, kapasite ayarları ve işlem geçmişi.
- İletişim ön izlemesi, Netlify Forms hazırlığı ve taklit sağlayıcıyla doğrulanmış e-posta kuyruğu.

## Teknolojiler ve yerel çalıştırma

Site HTML5, CSS3 ve Vanilla JavaScript ile geliştirilir. Marka fontları Fraunces ve Manrope yerelden sunulur. Fontların SIL Open Font License 1.1 metinleri [assets/fonts](assets/fonts/) klasöründedir. Statik ön izleme npm bağımlılığı veya derleme gerektirmez.

Tam rezervasyon ve yönetim demosu için Windows’ta Node.js 22.18 veya üstüyle önce `npm ci` çalıştırın. Ardından `Yerel-Demo.cmd` dosyasını açın veya `npm run demo` çalıştırın. Başlatma penceresi bağlantıları ve bu çalıştırmaya özel sentetik yönetici parolasını gösterir. Durdurmak için Ctrl+C kullanın. [Yerel demo rehberi](docs/local-demo-guide.md)

Python 3 kuruluysa proje klasöründe aşağıdaki komutu çalıştırın. Ardından [yerel ana sayfayı](http://127.0.0.1:8766/) açın. Sunucuyu durdurmak için terminalde Ctrl+C kullanın.

```powershell
python -m http.server 8766 --bind 127.0.0.1
```

## Klasör yapısı

```text
.
├── index.html
├── hakkimizda.html
├── kesfet.html
├── galeri.html
├── rezervasyon.html
├── iletisim.html
├── css/                # Ortak stiller ve tasarım değerleri
├── js/                 # Gezinme ve hero davranışları
├── assets/
│   ├── fonts/          # Yerel fontlar ve OFL lisansları
│   ├── images/         # Marka, hero, hikâye, ürün ve galeri görselleri
│   └── video/          # Sessiz hero videosu
├── admin/              # Yerel yönetim arayüzü
├── backend/            # API, yerel sunucu ve bildirim işleyicisi
├── database/           # PostgreSQL migration, sentetik envanter ve testler
├── netlify/functions/  # Yayın aşaması için hazırlanan bağdaştırıcılar
├── docs/               # Tasarım, mimari, kullanım ve denetim belgeleri
├── design-dna.json     # Yapılandırılmış marka profili
└── istemler.md         # Geliştirme istemleri ve medya kayıtları
```

## Geliştirme skill’leri

Skill kaynakları üçüncü taraf projelerdir. Yerel kurulumlar `.agents/skills/` altında tutulur. Projeyi geliştirmek için gerekiyorsa Codex’in `skill-installer` aracıyla tablodaki kaynak ve klasörü seçin, ilgili deponun lisansını inceleyin ve destek dosyalarını skill klasörüyle birlikte kurun. Çalışan yerel kopyaları yeniden kurmak gerekmez.

| Skill | Kaynak | Kaynak klasörü |
|---|---|---|
| Design DNA | [zanwei/design-dna](https://github.com/zanwei/design-dna) | Depo kökü |
| Taste Skill | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | `skills/taste-skill` |
| Frontend Design | [anthropics/skills](https://github.com/anthropics/skills) | `skills/frontend-design` |
| Scrollcraft | [nateherkai/scroll-craft](https://github.com/nateherkai/scroll-craft) | `plugins/nateherk-design/skills/scroll-craft` |
| Modern Web Guidance | [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) | `skills/modern-web-guidance` |
| UI UX Pro Max | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `.claude/skills/ui-ux-pro-max` |

Design DNA’nın görsel ölçüm betikleri Node.js ve Sharp kullanır. Scrollcraft’ın video ve tarayıcı doğrulaması için FFmpeg ve Playwright, Modern Web Guidance için Node.js, UI UX Pro Max’in yerel araması için Python gerekir. Taste Skill tarayıcı kontrolü yerel olarak elle çalıştırılır.

## İlerleme

| Aşama | İçerik | Durum |
|---|---|---|
| I01 | Tasarım sistemi ve altı sayfalık iskelet | Onaylandı |
| I02 | Masaüstü üst menü, logo, favicon ve şeffaf logo revizyonu | Onaylandı |
| I03 | Responsive gezinme ve mobil menü | Onaylandı |
| I04 | Sinematik hero ve çağrı bağlantıları | Onaylandı |
| I05 | Ana sayfa marka hikâyesi | Onaylandı |
| I06 | Keşfet, ürün ve hizmet kartları | Onaylandı |
| I07 | 4:3 mekân galerisi ve büyük görüntüleme | Onaylandı |
| I08 | Klasik rezervasyon ve kural tabanlı Odak Asistanı prototipi | Onaylandı |
| I09 | Ortak altbilgi, onaylı son yerleşim ve ana sayfa video revizyonu | Onaylandı |
| E01 | Hakkımızda ve marka manifestosu | Onaylandı |
| E02 | İletişim, ziyaretçi rehberi ve isteğe bağlı Formspree altyapısı | Onaylandı |
| I10 | Son kalite denetimi ve sürüm tutarlılığı | Tamamlandı |

**Faz 1 tamamlandı.** `v1.0.0-frontend` temel ön yüzün referans sürümüdür. Klasik rezervasyon ve ilk kural tabanlı Odak Asistanı simülasyon olarak çalışır. [I10 kalite raporu](docs/quality-audit.md) son testleri ve doğrulanmamış koşulları içerir.

**Faz 2 yerelde tamamlandı.** `v2.0.0-local` birleşik demo ve yerel sistem denetiminin referans sürümüdür.

| Aşama | Sonuç |
|---|---|
| F2.01 | Netlify ve Supabase teknik mimarisi onaylandı |
| F2.02–F2.02.1 | PostgreSQL modeli ve iş kuralları izole ortamda doğrulandı |
| F2.03–F2.04 | Rezervasyon API’si ve ziyaretçi entegrasyonu tamamlandı |
| F2.05–F2.05.1 | Yönetici paneli, eş zamanlı demo ve kapasite kuralları tamamlandı |
| F2.06 | İletişim ön izlemesi, Netlify Forms hazırlığı ve taklit e-posta kuyruğu tamamlandı |
| F2.07 | Yerel güvenlik ve sistem denetimi onaylandı. Açık yerel P0 veya P1 bulunmadı |

Canlı ortam güvenlik testleri henüz yapılmadı. Gerçek Supabase Auth/JWT/MFA/RLS, Netlify HTTPS ve formlar, üretim yükü, Gmail API/OAuth ve e-posta teslimatı Faz 4 kapsamındadır. [Faz 2 denetimi](docs/phase-2-audit.md) · [Yayınlama planı](docs/deployment-plan.md)

Aşamaların kapsamı ve kabul ölçütleri [istemler.md](istemler.md) dosyasındadır. İlk kayıt, hazırlık anındaki gerçek çalışma ağacını içerir. Geçmiş aşamalar için ayrı geriye dönük commit oluşturulmaz.

## Gerçekleştirilen testler

- **I01:** Chrome ve Playwright ile altı sayfa ve beş ekran genişliğinde 30 kombinasyon. Ortak kaynaklar, bağlantılar, 320 px taşma kontrolü ve temel klavye erişimi doğrulandı.
- **I02:** Altı sayfada dört genişlikte bağlantılar, logo oranı, favicon, etkin sayfa ve klavye odağı. Masaüstünde sabit üst menü ve kaydırma hedefinin görünürlüğü ölçüldü. Şeffaf logo revizyonu ayrıca üç genişlikte kontrol edildi.
- **I03:** Altı sayfa ve altı genişlikte 36 kombinasyon. Enter, Boşluk, Tab, Escape, odağın geri dönmesi, dış tıklama, ekran boyutu değişimi, JavaScript kapalı kullanım ve azaltılmış hareket doğrulandı.
- **I04:** Video oynatma, durdurma, devam ettirme, döngü ve fotoğraf yedeği tarayıcıda test edildi. Son kontrolde gerçek Fraunces Italic ve Manrope Medium, 44 × 44 px video kontrolü ve 320–1920 px aralığındaki sekiz test genişliği doğrulandı. Örneklenen görüntülerde en düşük kontrast başlıkta 4,56:1, buton metninde 8,18:1 ve konsept açıklamasında 6,48:1 ölçüldü. Parıltıları giderilmiş sessiz video kopyası 1920 × 1080 çözünürlüğü, 190 kareyi ve 7,916667 saniyelik görüntü süresini koruyor.

- **I05:** Hikâye görselinin 4:3 oranı, düz hero birleşimi, klavye ile CTA, tek seferlik kaydırma hareketi ve azaltılmış hareket davranışı tarayıcıda doğrulandı. Kitap ve fincan sembolünden üretilen şeffaf favicon altı sayfada kontrol edildi.

- **I06:** Dokuz görsel ve detay, dört filtre, Tab odağı, Escape ve dışarı tıklamayla kapanma, odağın dönüşü ve JavaScript kapalıyken katalog görselleri yeniden test edildi. Son yerleşim 320–1440 px aralığında beş genişlikte kontrol edildi.

- **I07:** Altı galeri görseli ve orijinal oranlı büyük görüntüleme, sayaç, gezinme ve kapatma kontrolleri, odağın dönüşü ve mobil görünüm 320–1440 px aralığında Chrome’da doğrulandı. Mimari maket fikri [I10 sonrası geliştirmeler](docs/future-enhancements.md) arasında kayıtlıdır.

- **I08:** Klasik form ve kural tabanlı sohbet 320–1440 px aralığında yeniden test edildi. Geçmiş zaman, kapasite, çakışma, alternatif, gece yarısı, yöntemler arası aktarım ve kişisel verinin kalıcı saklanmaması doğrulandı. [Doğal dil sınırları ve yer atama](docs/i08-yer-atama.md) belgelendi. Dil modeli entegrasyonu ertelendi.

- **I09:** Altı sayfada ortak footer bağlantıları, duyarlı yerleşim ve klavyeyle sayfa başına dönüş doğrulandı. Yeni 10 saniyelik, 1600 × 900, 30 FPS sessiz hero videosunun oynatma, durdurma, devam ve döngü işlevleri ile mobil fotoğraf ve azaltılmış hareket davranışı test edildi. Son footer revizyonu altı sayfada 320, 390, 768 ve 1440 px genişliklerde logo oranı, buton yüksekliği, yatay taşma ve klavyeyle sayfa başına dönüş açısından yeniden test edildi.

- **E01:** Dört konsept görselin yüklenmesi ve 4:3 oranı, üç kat, beş marka değeri, mobil taşma, azaltılmış hareket ve Keşfet bağlantısının klavyeyle kullanımı 320, 390, 768 ve 1440 px genişliklerde doğrulandı.

- **E02:** Dört alan, 1000 karakter sınırı, ön izleme ve sekiz SSS doğrulandı. Formspree yanıtları taklit edilerek başarılı ve hatalı akışlar test edildi. Canlı form adresi boş. [Yayınlama planı](docs/deployment-plan.md) ve [gelecek kapsamı](docs/future-enhancements.md) belgelendi.

## Sürüm akışı

1. Her geliştirme aşamasının kabul testlerini çalıştır ve sonuçları paylaş.
2. Aşama onayını bekle.
3. İlerleme tablosunu güncelle. Açıklayıcı Türkçe commit mesajıyla onaylı değişiklikleri kaydet.
4. Onaylanan değişiklikleri gizli GitHub deposundaki ilgili geliştirme dalına gönder. Faz 2 referansı `codex/faz-2` dalındadır. Commit ve sürüm bağlantısını paylaş.

## Ders projesi ve konsept medya

Bu çalışma bir üniversite ders projesidir. Mekân görselleri ve video yapay zekâ desteğiyle hazırlanmış konsept tasvirleridir. Kesin adres, iletişim bilgileri ve çalışma saatleri henüz belirlenmedi. Yerel demo sentetik rezervasyon kayıtları oluşturur ve iletişim ön izlemesi sunar. Ticari rezervasyon kabulü ve gerçek mesaj teslimatı kapalıdır.
