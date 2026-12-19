# Odak 10,5 — Web sitesi istemleri

Ders öncesi hazırlık dosyası. Kodlama derste, aşağıdaki sırayla yapılır. Bu dosya tek seferde bütün siteyi geliştirme talimatı değildir. Her istemi ortak kurallarla birlikte ayrı ayrı uygula ve sonucu incele.

## Marka kimliği

Odak 10,5, üniversite öğrencileri, sınava hazırlanan bireyler ve uzaktan çalışanlar için konforlu, verimli ve rezervasyon destekli çalışma alanlarını nitelikli kahve deneyimiyle bir araya getiren yeni nesil bir study cafe işletmesidir. Bandırma'da açılması planlanmaktadır; 7/24 hizmet hedefi kesinleşmiş çalışma saati değildir.

**Slogan:** Senin alanın. Senin ritmin.

**Görsel yön:** Cinematic Academic Editorial — Contemporary & Immersive. Sinematik, gösterişli, dengeli, özgün. Modern, samimi, huzurlu, motivasyonel, dinamik.

| Renk | HEX | Rol |
|---|---|---|
| Deep Navy | #0F3D6E | Ana vurgu |
| Forest Green | #1F5A48 | Yumuşak vurgu |
| Warm Cream | #E6DEC8 | Açık zemin |
| Charcoal | #333F4C | Koyu metin |
| Vibrant Orange | #EE5406 | Dekoratif ikincil vurgu |

Başlık Fraunces (Georgia yedek), gövde Manrope (Arial yedek). Türkçe karakter desteği. Turuncuyu düşük kontrastlı küçük metinlerde kullanma.

Sayfalar: index.html, hakkimizda.html, kesfet.html, galeri.html, rezervasyon.html, iletisim.html.

## Ortak kısıtlar ve skill kuralları — her geliştirme istemine ekle

- Önce docs/design-system.md, css/tokens.css ve ilgili HTML dosyalarını oku; I01'de yoksa oluştur.
- Klasik çok sayfalı HTML5/CSS3/Vanilla JavaScript sitesi (MPA). SPA, React, Vue, Next.js, Tailwind yok. Yalnız ilgili aşamayı geliştir; çalışan bölümleri koru.
- Renk, font, boşluk, radius değerleri merkezi tokenlardan alınsın. Semantik HTML, görünür klavye odağı, prefers-reduced-motion, anlamlı alt metinler, gerçek bağlantılar. 320px'te yatay taşma yok.
- Normal metin kontrastı en az 4,5:1; büyük metin en az 3:1. Görsel gösterişi tipografi, ölçek, fotoğraf, kompozisyon ve kontrollü hareketle sağla; hazır şablon görünümünden, neon, rastgele gradient, yoğun glassmorphism ve ağır gölgelerden kaçın.
- Ziyaretçiye gösterilen tüm içerik Türkçe olsun. Resmî marka sloganı yalnızca “Senin alanın. Senin ritmin.” biçiminde kullanılsın. Teknik terimler, kod tanımlamaları ve İngilizce medya üretim istemleri korunabilir. Doğrulanmamış işletme bilgileri açık yer tutucu; AI görselleri konsept olarak etiketle. Gerçek rezervasyon veya mesaj gönderimi yok; kişisel veri saklama veya dışarı gönderme yok.
- Kurulu skill'ler: Design DNA, Taste Skill (design-taste-frontend), Frontend Design, Scrollcraft (scroll-craft), Modern Web Guidance, UI UX Pro Max. .agents/skills altındaki SKILL.md dosyalarını incele. Sadece adı geçen skill'leri kullan; Modern Web Guidance ile ilgili API/CSS desteğini kontrol et. Öncelik: istem kısıtları > design-system.md ve design-dna.json > Taste Skill > Frontend Design/Scrollcraft. UI UX Pro Max danışmandır; paleti/fontları değiştirmez.
- Harici animasyon kütüphanesi (GSAP, Lenis vb.) ekleme. CSS ve IntersectionObserver gibi yerel yöntemleri kullan; JavaScript yoksa temel içerik görünür kalsın. Önce kısa uygulama planı göster.
- Sonda değişen dosyalar, ne/neden/nasıl yapıldığı, kullanılan skill'in karara etkisi, doğrulanan/doğrulanamayan kabul kriterleri, gerçek test kanıtları. Test edilmeyeni başarılı gösterme. Kod yorumları ve açıklamalar öğretici Türkçe.

### Görsel kalite ve içerik kuralları

Bu kuralları sonraki tüm geliştirme aşamalarında uygula.

- Genel yapay zekâ tasarım klişelerinden ve hazır şablon görünümünden kaçın.
- Her başlığın üzerine küçük boyutlu, tamamı büyük harfle yazılmış etiket ekleme. Etiketleri içerikte bir işlevi olduğunda kullan.
- Gereksiz dekoratif çizgiler, noktalar, yıldızlar, parıltılar ve geometrik süslemeler ekleme.
- Başlıkların sonunda gereksiz noktalama işaretleri kullanma. Resmî marka sloganını birebir koru: “Senin alanın. Senin ritmin.”
- Kısa, noktalı ve üç parçalı pazarlama sloganlarını tekrarlama. Her bölüme şiirsel veya soyut ad verme. Gerektiğinde açık ve işlevsel Türkçe başlıklar kullan.
- Bölümleri yalnızca anlamlı bir sıra olduğunda numaralandır. Yuvarlatılmış kartları, içeriklerin gruplandırılması işe yaradığında kullan.
- Yalnızca Fraunces ve Manrope font ailelerini kullan. Fraunces Italic’i seçili başlıklardaki editoryal vurguyla sınırlandır.
- Aynı kompozisyonu tüm sayfalara uygulama. Yerleşimi her sayfanın amacına ve içeriğine göre kur.
- Kullanıcıya fayda sağlamayan animasyon ve dekoratif efektlerden kaçın.
- Özgün marka kimliğini görsel, tipografi, boşluk ve kompozisyonla kur. Profesyonel, sinematik ve gösterişli tasarım hedefini koru.
- Türkçe metinler doğal, anlaşılır ve işletmeye özgü olsun.
- Yapay zekâ destekli konsept görsel açıklamalarını ve ders projesi bilgilendirmelerini koru.

## I01 — Tasarım sistemi ve proje iskeleti
**C — Bağlam:** Kıdemli UI/UX tasarımcısı, sanat yönetmeni ve frontend mimarı olarak Odak 10,5 için temel altyapıyı kur. Logo assets/images/logo.png; mevcut medya ve skill'leri incele.

**O — Amaç:** docs/design-system.md, design-dna.json, css/tokens.css, css/style.css, js/script.js ve altı bağımsız HTML iskeleti oluştur. 8px boşluk sistemi, 1200px maksimum içerik grid'i, tam genişlikte sinematik bölümler, radius, gölge, hareket, responsive kurallar ve ortak header/footer temeli tanımla. Sayfa bağlantıları gerçek .html hedefleri olsun.

**S — Üslup:** Marka paleti, Fraunces/Manrope, clamp() tipografi, asimetrik editoryal yerleşim, lacivert/krem bölüm ritmi; rezervasyon ve iletişim daha sade. 

**T — Ton:** Samimi ve öğretici Türkçe; karar gerekçelerini anlat.

**A — Kitle:** Öğrenciler, uzaktan çalışanlar, mobil/masaüstü/yardımcı teknoloji kullanıcıları ve web öğrenen öğrenciler.

**R — Çıktı:** Plan, tasarım belgeleri, CSS/JS, altı HTML iskeleti, klasör ağacı ve test raporu. Skill: Design DNA, Taste Skill, UI UX Pro Max. Yalnız iskelet; medya dosyalarını koru, hero veya formu henüz geliştirme. Kabul: altı lang=tr sayfa, ortak CSS/JS, gerçek linkler, merkezi tokenlar, ana vurgu/zemin kontrastı ≥4,5:1, 320px'te taşma ve konsol hatası yok.

## I02 — Header, navbar ve orijinal logo
**C:** I01 hazır; ortak masaüstü navigasyonu geliştir.

**O:** Solda logo (index.html), Ana Sayfa, Hakkımızda, Keşfet, Galeri, İletişim; sağda Rezervasyon Yap (rezervasyon.html). Sticky header ve scroll-padding-top. Her sayfada tek aria-current=page; rezervasyon sayfasında CTA aktif. Orijinali koru, boş kenarları kırpılmış oranı korunmuş assets/images/logo-header.webp kopyası ve 512×512 favicon.png üret; tüm sayfalara ekle. Logo alt='Odak 10,5', bağlantı erişilebilir isimli; gerçek width/height.

**S:** Krem zemin, lacivert/antrasit metin, aktif bağlantıda turuncu ince çizgi; lacivert CTA/krem yazı. Manrope 16–17px, header 80–90px, logo 48–56px masaüstü/40px mobil, CTA en az 44px; ince sınır, görünür focus.

**T:** Rafine, açık Türkçe. **A:** İlk ziyaretçiler, klavye ve ekran okuyucu kullanıcıları.

**R:** Plan, semantik header > a.brand + nav + CTA, CSS, logo/favicon, altı sayfaya uygulama, test. Skill: Frontend Design, Design DNA. Mobil açılır menü I03'e kalsın; logoyu yeniden çizme/renklendirme. Kabul: aynı header, doğru linkler, tek aktif bağlantı, sticky başlıkları örtmez, 1024px ve üzeri tek satır, konsol hatası yok.

## I03 — Responsive navbar ve mobil menü
**C:** Masaüstü header hazır. **O:** 980px ve altında logo solda, gerçek button.menu-toggle sağda; type=button, aria-controls=primary-navigation, aria-expanded. Başlangıç kapalı (JS yoksa linkler erişilebilir). Tıkla aç/kapat, Escape ile kapanıp odağı düğmeye döndür, dış tıklamayla kapan, masaüstüne geçince sıfırla. Kapalı linkler odak almasın; aria-expanded görünürlükle eşleşsin. Linkler dikey, rezervasyon CTA sonda.

**S:** Tam genişlikte krem panel, lacivert metin, turuncu aktif çizgi, CTA lacivert/krem, her bağlantı ≥48px, Menü etiketi ve aria-hidden hamburger. Geçiş ≤200ms; azaltılmış harekette yok. **T:** Öğretici Türkçe. **A:** Telefon/tablet ve yardımcı teknoloji kullanıcıları.

**R:** Altı sayfa HTML, mobil CSS, js/script.js içinde setOpen(open), testler. Skill: Frontend Design, Modern Web Guidance. Disclosure deseni; role=menu/menuitem yok. Masaüstünü değiştirme. Kabul: 390px aç/kapat, Escape/odak, dış tıklama, Tab sırası, JS olmadan linkler, 320px taşma yok.

## I04 — Sinematik hero ve CTA
**C:** Header ve mobil menü hazır. Yalnız index.html hero. Medya: assets/images/odak-hero-desktop.webp, odak-hero-mobile.webp, assets/video/odak-hero.mp4.

**O:** main#ana-icerik içinde section.home-hero aria-labelledby=home-hero-title. Dekoratif picture (767px ve altı mobil source), img alt boş, gerçek width/height, fetchpriority=high, lazy yok. Video 768px ve üstü fotoğraf üzerinde yaklaşık .55 opacity, muted/loop/playsinline/autoplay, erişilebilir durdur/oynat; azaltılmış harekette ve hata halinde fotoğraf. Mobilde video yükleme/oynatma yok. Fotoğraf temel LCP adayı kalsın; ölçerek doğrula.

Üst etiket: Bandırma’nın Yeni Nesil Çalışma Kafesi Konsepti

H1: Odaklanmak için alan. Üretmek için zaman.

Açıklama: Bireysel ve grup çalışma alanlarını kahve deneyimiyle birleştiren, 7/24 hizmet vermesi planlanan yeni nesil çalışma merkezi.

CTA: Rezervasyon Yap → rezervasyon.html; Çalışma Alanlarını Keşfet → kesfet.html.

**S:** Tam genişlik, metin solda görsel sağda, koyu lacivert/antrasit okunabilir overlay. min-height clamp(620px,78svh,760px), içerik 1200px. Fraunces clamp(3.2rem,6vw,6rem), mobil clamp(2.75rem,10vw,4rem), başlık line-height yaklaşık 1; açıklama en fazla 540px, line-height 1.7. Mobil görsel üstte, metin ve alt alta tam genişlik CTA altta; CTA ≥48px. Krem birincil CTA/lacivert metin, krem çerçeveli ikincil. Kısa sıralı metin girişi, ince turuncu çizgi, tek sakin kaydırma geçişi; videoyu yakınlaştırma. 320px'te başlık sığmazsa akışkan ölçeği güvenli biçimde küçült.

**T:** Şiirsel ama açık; öğretici Türkçe. **A:** İlk kez gelen ziyaretçi. **R:** HTML/CSS/JS, medya kontrolü, kontrast, ekran testleri. Skill: Taste Skill, Frontend Design, Scrollcraft, Modern Web Guidance. Header ve diğer sayfalara dokunma; tek h1, doğru CTA, görünür odak, video kontrolü ve reduced-motion, 320/390px taşma yok. Eksik dosyayı raporla.

## I05 — Marka hikâyesi
**C:** Ana sayfa hero hazır. assets/images/hikaye.webp kullan.

**O:** Hero hemen altında section aria-labelledby. Üst etiket BİZİM HİKÂYEMİZ; slogan Senin alanın. Senin ritmin.; h2 Bir masadan çok daha fazlası.

Her insanın farklı bir çalışma ritmi olduğuna inanıyoruz. Kimi sessizlikte odaklanır, kimi birlikte üretmekten ilham alır. Odak 10,5 fikri, bu farklı ihtiyaçlara tek bir çatı altında cevap verme düşüncesinden doğdu.

Bireysel çalışma alanlarından grup çalışma ortamlarına, kahve molalarından akademik destek hizmetlerine kadar öğrenmeyi ve üretmeyi destekleyen bir deneyim tasarlıyoruz. Çünkü doğru çalışma ortamı, yalnızca bir masa ve sandalyeden ibaret değildir.

CTA Hikâyemizi Keşfet → hakkimizda.html.

**S:** 5/7 sütun, solda orijinal 4:3 oranlı fotoğraf, kompozisyonu bu orana göre kur ve yüzleri kesme; sağda metin ≤60ch, mobil fotoğraf üstte. Krem zemin, lacivert başlık, yeşil üst etiket, ince turuncu geometrik vurgu. Fotoğraf maskesi ve metnin sırayla bir kez belirmesi; animasyonsuz erişim. **T:** Samimi; uydurma başarı/kuruluş iddiası yok. **A:** Marka kültürünü merak edenler.

**R:** HTML/CSS, alt metin, kaydırma ekran görüntüleri, test. Skill: Scrollcraft, Taste Skill. Yalnız hikâye, hero/header korunsun; görsel eksikse açık yer tutucu. Kabul: h1→h2, doğru CTA, anlamlı alt, mobil taşma yok.

## I06 — Keşfet: ürün ve hizmet kartları
**C:** kesfet.html; 9 görsel assets/images/urunler/ altında.

**O:** H1 Kendi ritmini keşfet. Üst etiket SENİN ALANIN. SENİN RİTMİN. Açıklama: Çalışma biçimine uygun alanları, öğrenmeyi destekleyen hizmetleri ve kahve deneyimini keşfet. js/urunler-data.js tek veri dizisi: id, kategori, ad, kısa/uzun açıklama, içerik, not, görsel, alt metin, fiyat yer tutucu.

| Kod | Kategori | Ad | Açıklama / içerik | Dosya |
|---|---|---|---|---|
| G01 | Katlar | Zemin Kat — Sosyal Alan | Kahve molaları, sosyalleşme, rahat çalışma; kafe, oturma alanı ve bahçe konsepti | g01-zemin-kat.webp |
| G02 | Katlar | Birinci Kat — Grup Çalışma Alanı | Birlikte öğrenme ve proje; grup masaları, ortak çalışma | g02-birinci-kat.webp |
| G03 | Katlar | İkinci Kat — Sessiz Çalışma Alanı | Bireysel odaklanma; bölmeli çalışma masaları | g03-ikinci-kat.webp |
| G04 | Destekleyici Ürünler | Giriş Paketleri | Farklı erişim seçenekleri; süre, kapsam, ücret kesinleşmedi | g04-giris-paketleri.webp |
| G05 | Destekleyici Ürünler | Deneme Paketleri | Deneme kitapçığı, optik form, sınav materyalleri | g05-deneme-paketleri.webp |
| G06 | Destekleyici Ürünler | Kişisel Dolaplar | İkinci katta planlanan kişisel eşya dolapları; elektronik kilit konsepti | g06-kisisel-dolaplar.webp |
| G07 | Kafe Deneyimi | Sıcak İçecekler | Kahve ve çay seçenekleri | g07-sicak-icecekler.webp |
| G08 | Kafe Deneyimi | Soğuk İçecekler | Buzlu kahveler, limonata ve diğer seçenekler | g08-soguk-icecekler.webp |
| G09 | Kafe Deneyimi | Yiyecek ve Atıştırmalıklar | Sandviç, kruvasan, kurabiye, brownie konsepti | g09-atistirmaliklar.webp |

Tümü + üç kategori button filtreleri aria-pressed; başlangıç 9, kategori 3 kart. article, 4:3 görsel (oran bozulmasın, kaynak farklıysa kontrollü ön izleme veya boşluk), gerçek width/height, aşağıdaki görseller lazy; kategori, ad, kısa açıklama, gerçek Detayları Gör button. Kart fareyle de açılabilsin. Yerel dialog/showModal, aria-labelledby, büyük görsel, açıklama, içerik, not, fiyat yer tutucu; katlar Rezervasyon Yap, diğerleri Bilgi Al → iletisim.html. Alerjenler kesinleşmedi notu. Kapat ×, Escape, backdrop; odak geri döner, arka plan kaymaz, Tab dialog içinde.

**S:** Kompakt lacivert giriş, krem katalog, 01/02/03 editoryal kategori ritmi; 3/2/1 sütun, tutarlı kartlar, ince sınırlar, hover en fazla %4 (destekleyen cihazlarda). Dialog ≤880px, masaüstü görsel/metin, mobil üst üste; koyu backdrop, 200ms fade/scale, azaltılmış harekette yok.

**T:** Kısa fayda odaklı, kesin olmayan fiyat/menü/kapasite iddiası yok. **A:** Hizmetleri araştıran ziyaretçiler.

**R:** kesfet.html, js/urunler-data.js, js/urunler.js, CSS, ekran ve klavye testleri. Skill: Frontend Design, Taste Skill, Modern Web Guidance. Kabul: 9 kart, filtre, bütün dialog kontrolleri ve odak, doğru linkler/görseller, mobil taşma ve konsol hatası yok.

## I07 — Sinematik ve etkileşimli galeri (revize)
**C:** galeri.html; altı konsept görsel. Bir Masadan Daha Fazlası — Mekânın Ritmi. Eşit kart grid'i yerine özgün dijital mimari sergi.

**O:** Üst etiket ODAK DENEYİMİ; h1 Her köşede başka bir ritim. Açıklama: Odaklanacağın, üreteceğin ve kendine zaman ayıracağın alanları keşfet.

assets/images/galeri/ altında sırasıyla:
- galeri-01.webp: Dış cephe — Her şey bir adımla başlar. Tam genişlik.
- galeri-02.webp: Zemin kat — Mola ver. Yeniden başla. Fotoğraf solda, metin sağda.
- galeri-03.webp: Birinci kat — Fikirler birlikte büyür. Ters editoryal düzen.
- galeri-04.webp: İkinci kat — Sessizliğin gücü. Tam genişlik, büyük tipografi.
- galeri-05.webp: Kahve hazırlama — Kahvenin ritmi.
- galeri-06.webp: Bahçe — Bir nefeslik alan. Son iki görsel asimetrik bento kompozisyon.

Her görsel gerçek button ile yerel dialog/showModal açsın; tam orijinal oran, başlık, açıklama, önceki/sonraki, 01 / 06 sayaç, kapat, sağ/sol klavye okları, Escape; odak tetikleyiciye geri, arka plan kaydırma kilidi ve modal odak. Görünür not: Bu galeride yer alan görseller, Odak 10,5 işletme konseptini temsil etmek amacıyla yapay zekâ desteğiyle hazırlanmıştır.

**S:** Sinematik scroll + magazine + bento. Büyük görsel, bölüm numaraları, krem/lacivert geçiş, ince turuncu çizgiler; kontrollü maske, 1–2 görselde hafif parallax, tekrar etmeyen giriş; doğal scroll. Tablet sadeleşir, mobil tek sütun doğal sıra. Tam görsel büyük pencerede görünür. İkinci standart galeri yok.

**T:** Davetkâr, kısa. **A:** Mekânı keşfeden öğrenciler/çalışanlar. **R:** galeri.html, js/gallery.js, CSS, alt metinler, ekran ve scroll testleri. Skill: Frontend Design, Scrollcraft, Taste Skill, Modern Web Guidance. Kabul: 6 görsel, özgün kompozisyon, tüm görseller klavyeyle açılır, oklar/Escape/sayaç/odak doğru, mobil taşma yok, reduced-motion, konsept notu. Otomatik carousel veya harici lightbox yok.

## I08 — Akıllı rezervasyon deneyimi
**C:** rezervasyon.html; yalnız ön yüz, sunucu/veritabanı/AI API yok. Kendi Ritmini Bul — Kendi çalışma alanını bul.

**O:** H1 Çalışma ritmini sen belirle. Açıklama: Çalışma ritmine uygun alanı seç, zamanını belirle ve kendi çalışma planını oluştur. İki yöntem: Kendim Seçmek İstiyorum / Odak Asistanı ile Planla; tek ortak geçici durum, seçimler yöntem değiştirince korunur.

Klasik akış: (1) G01–G03 fotoğraflı kat seçimi (zemin sosyal, 1 grup, 2 sessiz); masa seçtirme, sistem atar. (2) Tarih, başlangıç saati, çalışma süresi, kişi sayısı; geçmiş tarih/saat engelle, 24 saat demo, gece yarısı aşımını doğru hesapla; kapasite/süre sınırları yapılandırılabilir sentetik değerler. (3) Ad soyad, e-posta veya telefon, isteğe bağlı not; görünür label, required. (4) Özet, önceki adıma dön/düzenle; Rezervasyon Ön İzlemesini Oluştur.

Asistan: Kural tabanlı olduğunu açıkça belirt. Merhaba! Ben Odak Asistanı. Bugün nasıl bir çalışma planın var? Bireysel sessiz → 2. kat, grup → 1. kat, kahve/sosyal → zemin; kararsıza ek soru. Neden önerdiğini açıkla, kullanıcı değiştirebilsin. Tarih/saat/süre/kişi bilgilerini alıp klasik forma aktar. İstediği zaman yöntem değiştir.

Otomatik atama: Sentetik masa kodları, alan kapasitesi, örnek doluluk aralıkları. Tarih, süre, kişi ve alan uygunluğunu, zaman çakışmasını kontrol et; aynı girdi aynı sonuç. Yer yoksa alternatif alan/zaman öner. Canlı müsaitlik iddiası yok. Masaüstünde sağda anlık çalışma planı özeti, mobilde form altında. Başlangıç/bitiş tarih-saat, süre, kişi, alan, örnek yer kodu.

Doğrulama: HTML5 + açık Türkçe alan hataları, aria-describedby, aria-live, ilk hataya odak. Boş alan, geçersiz e-posta/telefon, geçmiş tarih/saat, geçersiz kişi/süre, kapasite. Sonuç: Çalışma planınız oluşturuldu. Bu bir ders projesi simülasyonudur; gerçek rezervasyon yapılmamıştır. Düzenle ve yeni plan seçenekleri. Kişisel veri saklama/gönderme yok.

**S:** Premium dijital ürün, kompakt sinematik giriş, fotoğraflı seçim, belirgin seçili durum, aşama göstergesi, iki bölümlü form/özet, sohbet arayüzü, ≥48px alanlar, mobil tek sütun. Zarif adım geçişi, işlevi geciktirme.

**T:** Yardımcı, kısa, dürüst. **A:** Bireysel ve grup çalışma alanı arayanlar. **R:** rezervasyon.html, CSS, js/reservation.js, js/validation.js, js/assistant.js, sentetik veri, test. Skill: Frontend Design, UI UX Pro Max, Taste Skill, Modern Web Guidance. Kabul: iki yöntem senkronize, geçmiş engeli, gece yarısı, çakışma, kapasite, alternatif, özet ve ön izleme, erişilebilir hatalar, klavye, gizlilik, 320/390px taşma yok. Ödeme/SMS/e-posta yok.

## I09 — Sinematik footer
**C:** Altı sayfada ortak kapanış. Orijinal assets/images/logo.png.

**O:** Son Bir Mola. Büyük iki satırlı slogan: Senin alanın. Senin ritmin. Rezervasyon Yap CTA. Dört mantıksal bilgi grubu: (1) logo + Çalışma alanlarını, öğrenme deneyimini ve kahve kültürünü bir araya getiren yeni nesil çalışma kafesi konsepti. Bandırma, Balıkesir. (2) Header sırasıyla altı gerçek link. (3) Adres/telefon/e-posta henüz belirlenmedi. (4) 7/24 hizmet hedefi, kesin saatler belirlenmedi, sosyal medya yakında (sahte link yok). Koyu zeminde logo krem plaka üzerinde, oran/rengi korunmuş, ana sayfaya link. Alt satır © Odak 10,5 · Üniversite ders projesi; konsept görseller ve gerçek rezervasyon olmadığı notu; erişilebilir Yukarı Dön.

**S:** Lacivert zemin krem metin, büyük Fraunces slogan, ince turuncu çizgi, asimetrik bilgi yerleşimi, marka alanı daha geniş, tablet 2/mobil 1 sütun; metin ≥15px, kontrast ≥4,5:1. İsteğe bağlı düşük opaklıklı büyük ODAK 10,5 dekoru; bir kez çalışan kontrollü giriş.

**T:** Samimi, öğretici. **A:** Sayfa sonunda iletişim ve gezinme arayanlar. **R:** footer HTML/CSS/JS, altı sayfaya aynı entegrasyon, test/ekran görüntüsü. Skill: Frontend Design, Design DNA, Taste Skill, Scrollcraft, Modern Web Guidance. Kabul: aynı footer, doğru Türkçe slogan, gerçek linkler, logo kontrastı, Yukarı Dön, görünür odak, mobil taşma yok; sahte bilgi yok.

## E01 — Hakkımızda ve marka manifestosu
**C:** hakkimizda.html; ana sayfa hikâyesinden bağımsız. **O:** Üst etiket BİZ KİMİZ? H1 Herkesin çalışma ritmi farklıdır. Alt metin Biz de bu farklılıklara yer açmak için yola çıktık. Slogan Senin alanın. Senin ritmin.

Kuruluş hikâyesi — Bir masadan daha fazlası: Üniversite öğrencilerinin, sınava hazırlanan bireylerin ve uzaktan çalışanların her zaman ihtiyaçlarına uygun çalışma ortamlarına ulaşamadığını gözlemledik. Geleneksel kafelerin sosyal atmosferi ile kütüphanelerin sessiz çalışma düzeni arasında farklı ihtiyaçlara cevap verebilecek bir alan tasarlamak istedik. Odak 10,5 fikri, insanların kendi çalışma ritimlerini belirleyebilecekleri, öğrenebilecekleri, üretebilecekleri ve gerektiğinde mola verebilecekleri bir ortam oluşturma düşüncesinden doğdu. hikaye.webp kullan.

Üç farklı kat. Tek bir ortak amaç: 01 Yenilen (zemin sosyal/kahve), 02 Birlikte üret (birinci kat grup/proje), 03 Odaklan (ikinci kat bireysel/sessiz). G01–G03 görselleri, farklı ölçekler.

Misyon: Öğrencilerin ve çalışanların farklı ihtiyaçlarına uygun, erişilebilir, konforlu ve verimli çalışma alanları tasarlayarak öğrenme ve üretme süreçlerini desteklemek.

Vizyon: Çalışma alanı, kahve kültürü ve dijital rezervasyon deneyimini bir araya getiren yenilikçi study cafe modeliyle çalışma kültürüne yeni bir yaklaşım kazandırmak.

Değerler: Erişilebilirlik (farklı ihtiyaçlara ulaşılabilir deneyim), Konfor (fiziksel/zihinsel rahatlık), Verimlilik (odak ve üretim), Topluluk (birlikte öğrenme), Yenilikçilik (dijital çözümler). Kurucu ekip yalnız doğrulanmış isim/rol/portre varsa; yoksa açık eksiklik veya gizli bölüm. CTA Kendi ritmini keşfetmeye hazır mısın? Çalışma Alanlarını Keşfet → kesfet.html; Rezervasyon Yap → rezervasyon.html.

**S:** Büyük manifesto, sinematik fotoğraf, asimetrik editoryal bölümler, lacivert/yeşil/krem ritim, kontrollü maskeler, mobil doğal sıra; standart misyon/vizyon kartlarına sıkıştırma. **T:** Öğrenci odaklı, gerçek olmayan başarı iddiası yok. **A:** Ziyaretçiler, iş ortakları, öğretim elemanı.

**R:** Tam hakkimizda.html, CSS/animasyon, ekip bilgisi kontrolü, ekran ve erişilebilirlik testleri. Skill: Frontend Design, Taste Skill, Scrollcraft, Design DNA, Modern Web Guidance. Kabul: hikâye, üç kat, misyon/vizyon/değerler, doğru CTA/görsel/alt, Türkçe slogan, 320/390px taşma yok, reduced-motion, header/footer korunur.

## E02 — İletişim ve ziyaretçi rehberi
**C:** iletisim.html, gerçek adres/telefon/e-posta/sosyal medya kesinleşmedi.

**O:** Üst etiket İLETİŞİM & ZİYARETÇİ REHBERİ. H1 Bir kahveyle başlayan fikirler. Açıklama Soruların, önerilerin ve yeni fikirlerin için buradayız. Buluşma noktamız: galeri-01.webp konsept dış cephe, Bandırma/Balıkesir, kesin adres/telefon/e-posta henüz belirlenmedi, 7/24 hedef, sosyal medya yakında. Sahte harita yok.

Bize yaz: görünür label/required, ad soyad, e-posta, konu (Genel bilgi, Çalışma alanları, Rezervasyon sistemi, Giriş ve deneme paketleri, Kişisel dolaplar, İş birliği ve öneriler, Diğer), mesaj (1000 karakter demo sınırı, sayaç). Mesajı Ön İzle. Boş/geçersiz alan, karakter sınırı kontrolü, Türkçe hata, aria-describedby/aria-live, ilk hataya odak. Ön izleme: Mesaj ön izlemeniz oluşturuldu. Bu site bir üniversite ders projesidir; mesajınız herhangi bir kişi veya kuruma gönderilmemiştir. Düzenle/temizle; kişisel veri saklama/gönderme yok.

Yayın için isteğe bağlı Formspree bağlantısı hazırla. Onaylanmış form adresi boşken yalnızca ön izleme çalışır. Bağlantı tanımlandığında kullanıcı ön izlemeden açıkça gönderir. Yükleniyor, servis kabulü ve hata durumlarını göster. Honeypot ve alan doğrulaması kullan. Kişisel verinin Formspree tarafından işleneceğini belirt. Alıcı Gmail adresi Formspree panelinde doğrulanır. Hesap oluşturma, yayınlama ve gerçek gönderim ayrı onayla yapılır.

Aklına takılanlar — erişilebilir details/summary veya button accordion, çoklu açılabilir:
1. Odak 10,5 nedir? Bandırma'da planlanan çalışma alanı, akademik destek ve kafe konsepti.
2. Hangi alanı seçmeliyim? Zemin sosyal, birinci grup, ikinci sessiz.
3. Rezervasyon gerekiyor mu? Destekli model planlanıyor; zorunluluk ve giriş koşulları kesinleşmedi.
4. Gece açık olacak mı? 7/24 hedef, kesin saatler belirlenmedi.
5. Masamı seçebilir miyim? Alan/zaman seçilir, sistem uygun yer atar.
6. Giriş paketleri nasıl çalışacak? Süre/kapsam/ücret henüz kesinleşmedi.
7. Kişisel eşyalarımı bırakabilir miyim? İkinci katta dolaplar planlanıyor, koşullar belirlenmedi.
8. Gerçek rezervasyon yapabilir miyim? Hayır, ders projesi simülasyonu.

Hızlı bağlantılar: Çalışma Alanlarını Keşfet → kesfet.html; Mekânı Keşfet → galeri.html; Çalışma Planını Oluştur → rezervasyon.html.

**S:** Asimetrik fotoğraf/bilgi ve form, lacivert/yeşil/krem, büyük tipografi, ≥48px form alanları, ince çizgiler, kontrollü giriş, mobil tek sütun. **T:** Dürüst, samimi, yardımsever. **A:** Bilgi ve iş birliği arayan ziyaretçiler.

**R:** iletisim.html, CSS, js/contact.js, sayaç, ön izleme, FAQ, test ve ekran görüntüleri. Skill: Frontend Design, Taste Skill, UI UX Pro Max, Scrollcraft, Modern Web Guidance. Kabul: eksiksiz sayfa, 8 soru, klavye ve form doğrulaması, gerçek gönderim yok, doğru bağlantılar, Türkçe slogan, 320/390px taşma yok.

## I10 — Kalite denetimi (en son)
**C:** Altı sayfa ve tüm bileşenler hazır. Kıdemli QA, UI/UX, erişilebilirlik ve frontend uzmanı olarak incele.

**O:** Aşağıdaki denetimleri yap, en küçük gerekli düzeltmeleri uygula ve yeniden test et.
- Altı lang=tr HTML, özgün title/meta description, boş sayfa yok (özellikle Hakkımızda/İletişim), bütün link/CSS/JS/medya/favicon yolları.
- Marka DNA/tokenlar, Fraunces/Manrope, palet, Türkçe slogan (eski İngilizce slogan kalmasın), görsel tutarlılık, hazır şablon ve gereksiz tekrarlar.
- Header/footer ortak, tek doğru aria-current, sticky, mobil aç/kapat/Escape/dış tıklama/odak/aria-expanded/resize/JS yokken linkler.
- Hero picture ve LCP, video durdur/oynat, sessiz döngü, fallback, reduced-motion, CTA ve kontrast; hikâye animasyonu ve link.
- 9 hizmet, 4 filtre/aria-pressed, doğru veri, dialog aç/kapat/×/Escape/backdrop/odak/Tab. Galeri 6 fotoğraf, özgün düzen, büyük görünüm, sayaç, oklar/Escape/odak, konsept notu.
- Rezervasyon iki yöntem, senkronizasyon, geçmiş tarih/saat, boş/geçersiz iletişim alanları, kişi/süre sınırı, gece yarısı, çakışma, kapasite, yer bulunamaması, alternatif, tutarlı atama, anlık özet, ön izleme ve düzenleme. Kalıcı veri ve dış istek yok. İletişim formu sayaç/hata/ön izleme, FAQ ve hiçbir gerçek gönderim yok.
- 320,390,768,1024,1440,1920px ekranlarda taşma, okunabilirlik, görsel oranı, modal, form ve boşluk. WCAG 2.2 AA uygulanabilir kontroller: semantik, başlık, label, alt, ARIA, klavye, focus, kontrast, dokunma, reduced-motion. Otomatik test tam uyumluluk kanıtı değildir.
- Konsol/ağ hataları, dosya boyutları, lazy loading, LCP/CLS gerçek ölçümleri, hareket performansı, gereksiz bağımlılık. Sahte puan üretme.
- Görsel özgünlük: hero ilk izlenim, galeri mimari yolculuk, rezervasyon ürün kalitesi, animasyon anlamı ve denge. P0 kritik, P1 yüksek, P2 orta, P3 düşük bulgular; büyük değişiklikleri ayrı öneri olarak bırak.

**S:** Tasarım sistemini ve özgün kompozisyonları koru; yeniden tasarlama. **T:** Eleştirel, dürüst, teknik ve öğretici Türkçe. **A:** Proje ekibi ve öğretim elemanı.

**R:** docs/quality-audit.md: her kontrolde beklenen, gözlem, yöntem, önem, neden, düzeltme, yeniden test, kanıt, Başarılı/Başarısız/Doğrulanamadı. Ekran görüntüleri, değişen dosya/satır aralıkları, kalan öneriler. Skill: Taste Skill preflight, Design DNA token denetimi, Scrollcraft ekran/scroll/reduced-motion, Modern Web Guidance (kurulu sürüm destekliyorsa legacy-scan; komutu doğrula), UI UX Pro Max, Frontend Design küçük görsel iyileştirmeler. Kabul: bilinen kritik hatalar giderilmiş, doğrulanamayanlar ayrı, tüm değişiklikler belgeli. Çalışan özellikleri bozma; yeni kütüphane veya gerçek backend yok.

---

# Medya üretim istemleri ve dosya kayıtları

Bu bölüm, önceki tasarım kararları ve mevcut medya adlarına göre yeniden düzenlenmiş istemleri içerir; her aracın geçmişte kullanılan son kelimesi kelimesine istemi veya video üretim sürümü doğrulanmış değildir. Mevcut onaylanan görselleri yeniden üretmek gerekmez. G01–G03 ve GAL01–GAL04 için mevcut konsept görseller yeniden kullanılmıştır; aşağıdaki satırlar bunların tasarım/uyarlama tarifleridir, yeni üretim kaydı değildir. Görseller konsept amaçlıdır. Dosya boyutu ve gerçek piksel ölçülerini yerel klasörde doğrula.

## H01 — Masaüstü hero
Dosya: assets/images/odak-hero-desktop.webp. 16:9, hedef 2400×1350 (1600×900 alternatif), WebP, mümkünse 300 KB altında.

SUBJECT: Cinematic editorial photograph of a premium study café in Bandırma, Turkey. Natural wooden study desk with books, an open notebook, pencil, coffee and a small plant.
COMPOSITION: Place the main objects on the right third. Leave the left half dark, calm and empty for the headline and two buttons.
LIGHT: Soft natural window light mixed with warm interior lighting, realistic shadows and subtle steam.
BACKGROUND: Softly blurred contemporary academic café interior, warm wooden furniture.
COLOR: Deep navy #0F3D6E, forest green #1F5A48, warm cream #E6DEC8, charcoal #333F4C, orange #EE5406 as small accents; natural materials.
CAMERA: 35 mm lens, approximately 30-degree angle, f/2.8, realistic depth of field.
FORMAT: 16:9 landscape, photorealistic, high detail.
NEGATIVE: No text, watermark, clutter in the left half, harsh highlights, neon, warped furniture or artificial plastic appearance.

## H02 — Mobil hero
Dosya: assets/images/odak-hero-mobile.webp. 4:5 portrait, WebP.

SUBJECT: Same premium study café workspace, wooden desk, books, notebook, pencil, coffee and plant as H01.
COMPOSITION: Vertical composition, main objects in the upper half; bottom approximately 45% calm and dark for readable headline and stacked CTAs. Maintain visual continuity with H01.
LIGHT: Warm natural window light and subtle interior lighting.
BACKGROUND: Softly blurred academic café interior.
COLOR: Same Odak 10,5 brand palette and natural tones.
CAMERA: 35 mm, approximately 30-degree angle, f/2.8.
FORMAT: 4:5 portrait, photorealistic.
NEGATIVE: No text, watermark, clutter in the lower area, distorted objects, neon or harsh contrast.

## V01 — Hero arka plan videosu
Dosya: assets/video/odak-hero.mp4. Onaylı video 16:9, 1080p H.264 ve 190 karedir. Görüntü akışının süresi 7,916667 saniye olarak korunmuştur. Sesli kaynak dosyanın toplam süresi 7,93 saniyeydi. Ses kanalı kaldırılmış kaynağı sessiz döngüde kullan ve görüntü süresini koru. Aşağıdaki metin son tasarım niyetini yansıtır, kullanılan son üretim isteminin birebir kaydı değildir.

Create a cinematic, seamless-loop background video using the Odak 10,5 study café hero image as the visual reference. Preserve the original composition, furniture, stationery, lighting and colors. Keep the camera locked in place: no zoom, pan, dolly or shake. The notebook pages may turn naturally and quickly without clipping through the stationary pencil; keep the pencil physically consistent and in place. Plant leaves move very gently. If steam is visible, make it extremely subtle and realistic, never resembling cigarette smoke. Keep movement concentrated in the right part of the frame and the left half calm for text. Warm natural light, premium academic café editorial aesthetic. No cuts, text, logo overlays, watermark, flicker, warped objects or audio. Match the first and last frame as closely as possible.

## G01–G09 — Ürün ve hizmet görselleri
Dosyalar: assets/images/urunler/; mevcut 4:3, 1024×768 WebP görselleri koru. Yapay çözünürlük artırma veya yeni görsel üretme. İlk üç görsel mekân içi çekim, kalanlar ürün/hizmet çekimi olduğundan lens ve kompozisyon fiziksel konuya göre uyarlanmıştır; aynı marka kimliği ve ışık dili ortak kalır.

### Ortak STYLE LOCK
Premium photorealistic editorial photography for Odak 10,5 study café. Contemporary academic café atmosphere, natural wooden furniture, soft natural window light, warm interior lighting, realistic shadows, slightly muted brand palette (#0F3D6E, #1F5A48, #E6DEC8, #333F4C, #EE5406). Clean composition, natural materials, realistic scale. Interior shots: 35 mm eye-level architectural photography. Product shots: 50 mm lens, 45-degree angle, shallow depth of field, subject clearly visible. 4:3 landscape. No watermarks, distorted objects, clutter, neon or invented readable prices. Do not invent logos; use supplied original logo only when explicitly required.

Aşağıdaki her SUBJECT satırını ortak STYLE LOCK ile birlikte kullan:

- **G01 — g01-zemin-kat.webp (mevcut görsel):** Welcoming ground-floor social study café, warm wooden tables, comfortable seating, coffee atmosphere and subtle orange accents. Preserve the approved architectural reference.
- **G02 — g02-birinci-kat.webp (mevcut görsel):** First-floor collaborative study space, group tables, forest-green accents, practical shared work areas. Preserve the approved architectural reference.
- **G03 — g03-ikinci-kat.webp (mevcut görsel):** Second-floor quiet individual study area, navy details, divided desks, focused academic atmosphere. Preserve the approved architectural reference.
- **G04 — g04-giris-paketleri.webp:** Premium conceptual access-package cards in navy, cream and forest green, arranged on a natural wooden study desk. Use the supplied logo if needed; avoid invented package prices, durations or benefits. Cards are conceptual, not confirmed physical products.
- **G05 — g05-deneme-paketleri.webp:** One premium exam booklet on a natural wooden desk with an optical answer sheet, pencil and eraser. Navy, cream and forest-green cover, readable Turkish title 'Deneme Sınavı'; no AYT label, no cup. Use the supplied Odak 10,5 logo when appropriate. Warm café background softly blurred.
- **G06 — g06-kisisel-dolaplar.webp:** Modern personal storage lockers planned for the second floor, navy and neutral finishes, realistic electronic lock detail, consistent with the approved quiet-study interior. No claims about actual availability.
- **G07 — g07-sicak-icecekler.webp:** Premium hot beverage composition with cappuccino, espresso and tea, natural wooden table, realistic ceramic cups or appropriate takeaway presentation, warm café atmosphere.
- **G08 — g08-soguk-icecekler.webp:** Three refreshing drinks: iced latte, lemonade and iced americano. Realistic glass, ice and condensation, clean wooden tabletop, warm café setting.
- **G09 — g09-atistirmaliklar.webp:** A balanced premium café snack composition featuring a croissant, cookies, sandwich and brownie, warm wood and simple ceramic serving pieces, appetizing natural textures.

## GAL01–GAL06 — Galeri görselleri
Dosyalar assets/images/galeri/galeri-01.webp … galeri-06.webp. Geniş açılı 16:9 kaynak görselleri koru. Galeri sayfasında özgün asimetrik yerleşim, büyük görüntülemede orijinal oran.

Ortak stil: Photorealistic cinematic architectural editorial photography for Odak 10,5, contemporary academic café, warm natural light, natural wood, consistent brand palette, realistic furniture and architectural proportions, 35 mm eye-level perspective, 16:9 landscape. No watermark, invented prices, distorted geometry or inconsistent branding.

- GAL01 (mevcut görsel): Approved exterior of the three-floor study café concept in Bandırma; preserve original façade and signage.
- GAL02 (mevcut görsel): Ground-floor social café and relaxed work area; preserve architectural identity.
- GAL03 (mevcut görsel): First-floor group study area, shared tables and forest-green accents; preserve architectural identity.
- GAL04 (mevcut görsel): Second-floor quiet study area, individual workstations and navy accents; preserve architectural identity.
- GAL05: Coffee preparation and service counter, espresso machine, warm wooden materials, consistent approved café architecture, realistic details; no invented readable menu prices. Mevcut görselde menü fiyatları varsa bunların temsili olduğunu belirt veya daha sonra düzelt.
- GAL06: Inviting outdoor garden study area with wooden tables, greenery, comfortable seating, natural daylight and consistent café architecture.

## Hikâye görseli
Dosya: assets/images/hikaye.webp. Mevcut 1200×900 görseli 4:3 oranında kullan. Aşağıdaki İngilizce istem geçmiş üretim niyetini kaydeder.

Create a premium photorealistic editorial photograph for the Odak 10,5 brand story. Four university-age students collaborating naturally around a wooden study table, with notebooks and study materials, in a contemporary academic café. Warm natural window light, relaxed productive atmosphere, navy, forest green and cream accents with subtle orange details. Candid rather than posed, natural expressions and realistic hands. Composition suitable for a portrait 4:5 display area without cutting faces. No text, watermark, exaggerated expressions or artificial appearance. Fictional students; do not present as actual customers or founders.

## Logo ve son hazırlık denetimi
Orijinal logo assets/images/logo.png; yeniden üretme. Beklenen medya: 2 hero + 9 ürün/hizmet + 6 galeri + 1 hikâye = 18 görsel, ayrıca logo ve 1 video.

Codex'e ders öncesi yalnızca şu denetimi yaptır: Odak 10.5 proje klasöründeki altı skill'i, 18 görseli, logo ve videoyu dosya yollarıyla doğrula; istemler.md içinde 10 zorunlu ve 2 ek CO-STAR istemi, medya kayıtları ve Türkçe sloganı kontrol et. Eksik dosya, yanlış ad, boyut/format ve tutarsızlıkları raporla. Henüz kodlama yapma, hiçbir dosyayı değiştirme.
