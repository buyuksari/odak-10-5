# I10 — Kalite ve erişilebilirlik denetimi

**Tarih** 8 Aralık 2026
**Kapsam** Altı ziyaretçi sayfasının Faz 1 referans sürümü. E02 ve I10 değişiklikleri ile onaylı ilk Odak Asistanı, v1.0.0-frontend sürümüne dahil.
**Ortam** Windows, Chrome 158, Playwright Core, yerel statik sunucu. Denetim mevcut bağımlılıklarla yapıldı.

## Sonuç ve yöntem

Altı sayfa 320, 360, 390, 768, 980, 1024, 1440 ve 1920 CSS px genişliklerde kontrol edildi. Sayfa testi dil, başlık, açıklama, tek H1, benzersiz kimlikler, görünür alan etiketleri, yatay taşma, metin kesilmesi, favicon yanıtı, resim çözme, navigasyon ve konsol/ağ hatalarını kapsıyor. Keşfet ve Galeri pencereleri her genişlikte açılarak ekran sınırları doğrulandı. Ekran görüntülerindeki masaüstü ve mobil yerleşimler görsel olarak incelendi.

Normalize edilmiş header HTML’i altı sayfada eşleşti. Her sayfada tek doğru aria-current var. Footer HTML’i altı sayfada aynı. Orijinal footer logosu, header logosu ve sembol faviconu ölçü ve kaynak kontrollerinden geçti. Görünür H1 ve gövde yazıları sırasıyla Fraunces ve Manrope kullanıyor. Türkçe slogan tüm ortak altbilgilerde aynı. Ziyaretçi metinlerinde taranan eski İngilizce sloganlar veya MOLO kalıntısı bulunmadı. Konsept ve simülasyon uyarıları ile henüz açıklanmayan hizmet bilgileri bilinçli olarak korunuyor.

| İşlev | Doğrulama |
|---|---|
| Ortak gezinme | Klavyeyle mobil menüyü açma, Escape ile kapama ve odağı geri verme. Dış tıklama, ekran genişliği geçişi, masaüstü sabit başlık ve JavaScript kapalıyken menü bağlantıları. |
| Ana sayfa | 1600 × 900, 10 saniyelik yeni video otomatik ve sessiz oynadı. Enter ile durdu, Boşluk ile devam etti, son kareden başa döndü. Engellenen video isteğinde masaüstü fotoğrafı, mobilde mobil fotoğraf kullanıldı. Azaltılmış harekette video kaynağı kaldırıldı. Hikâyemizi Keşfet bağlantısı Hakkımızda’ya ulaştı. |
| Keşfet | Dokuz kart ve dört filtre. Tek doğru aria-pressed. Dokuz ayrıntı açıldı. Escape, kapatma düğmesi ve dış tıklama işlendi. Shift+Tab döngüsü, kapanışta odağın dönüşü ve kategoriye göre CTA hedefleri doğrulandı. |
| Galeri | Altı kaynak görsel, sayaç, önceki/sonraki düğmeleri ve sağ/sol ok tuşları çalıştı. Orijinal büyük görsel oranı, Escape ve tetikleyiciye odak dönüşü doğrulandı. |
| Rezervasyon | Boş ve geçmiş girişler, geçersiz iletişim, kapasite yetersizliği, sentetik doluluk ve alternatif saat çalıştı. 23.30’da başlayan iki saatlik plan 01.30’da bitti. S-01 doluyken S-02 atandı. İlk sürümdeki kat önerisi ve klasik forma aktarım çalıştı. Sonuç gerçek rezervasyon yapılmadığını belirtti. |
| İletişim | Dört zorunlu alan ve 1000 karakter sınırı, sayaç ve ön izleme doğrulandı. Sekiz SSS maddesi Enter ve Boşluk ile açılıp kapandı. Adres boşken dış gönderim yok. Tarayıcı tarafından kesilen taklit Formspree yanıtlarında kabul ve kota hatası kontrol edildi. |

## Bulgular

Ölçek: **P0** kritik güvenlik veya çalışmayı durduran hata, **P1** önemli işlev, **P2** kullanılabilirlik veya tasarım, **P3** küçük iyileştirme. Son denetimde açık P0 veya P1 bulgusu kalmadı. İlk denetimdeki P1 sürüm farkı Faz 1 kapsamında kapatıldı.

| Önem ve özellik | Beklenen | Gerçek gözlem ve neden | Düzeltme ve dosya | Yeniden test |
|---|---|---|---|---|
| **P1 — Yayın sürümünde Odak Asistanı** | Yayına hazırlanacak sürümde onaylı ilk asistan yer alır. | Yerel denetim ilk sürümle yapıldı. E02 gönderimi yalnız E02’yi kapsadığı için uzak main daha önceki gelişmiş sohbet revizyonunu içeriyor. | Faz 1 kaydı ilk sürümü ve I10 düzeltmelerini birlikte içeriyor. İlgili alanlar: rezervasyon.html satır 54–133, js/assistant.js satır 1–15, js/reservation.js satır 190–234. | Kat önerisi, klasik forma aktarım ve otomatik yer atama son koşuda geçti. Uzak main ve sürüm etiketi aynı commit’i gösteriyor. **Kapalı.** |
| **P2 — Rezervasyon açılışında yerleşim kayması** | Form betiği hazır olduğunda alt içerik aşağı sıçramaz. | İlk masaüstü örneğinde CLS 0,1428. Sayfa ilk çizimde formu akıştan çıkaran hidden durumuyla açılıyordu. | Form için ilk çizimde alan ayrıldı. Betik hazır olana kadar inert ve görünmez, bilgilendirme akış dışı. rezervasyon.html satır 53–55, css/rezervasyon.css satır 19–23, js/reservation.js satır 230–234. | Son normal CLS ve 650 ms gecikmeli yeniden test aşağıda. JavaScript kapalıyken bilgi görünür ve form odak alamaz. |
| **P2 — Logo maliyeti ve ilk yükleme** | Sayfalar ihtiyaç duyduğu medya ile açılır. | Orijinal footer logosu 1.769.521 bayt. Lazy loading olsa da tarayıcının ön yükleme mesafesine girince indirilir. Bazı yerel ilk yüklemelerde toplam aktarım yaklaşık 4 MB oldu. | Orijinal logo kullanımını korumak için dosyada değişiklik yapılmadı. Altbilgi gösterimi css/footer.css satır 97–111. Yayın öncesi onaylı bir türev veya dağıtım düzeyinde önbellek değerlendirilebilir. | Ekran ölçüleri ve kaynak yüklemesi geçti. Bant genişliği maliyeti açık. |
| **P2 — Mobil sayfa uzunluğu** | Ana içeriğe ve sonraki bağlantılara kolay erişilir. | Keşfet ve Galeri’de tek sütun, görsel oranları ve ortak altbilgi nedeniyle kaydırma mesafesi uzuyor. Görseller kesilmedi ve metinde taşma görülmedi. | Mevcut düzen korundu. css/urunler.css katalog yerleşimi, css/galeri.css satır 17–53, css/footer.css satır 81–94. | 320–390 px kontrolleri geçti. Bu görünüm onaylı tasarımın bir tercihi olarak kayıtlı. |
| **P3 — Hata renk tokenı** | Aynı hata rengi ortak kaynaktan yönetilir. | İletişim ve rezervasyon kuralları aynı değeri ayrı ayrı tanımlıyordu. | Ortak --renk-hata tanımlandı. css/tokens.css satır 3–9, css/iletisim.css satır 115–122 ve 248–252, css/rezervasyon.css satır 76–77. | Renk değeri değişmedi. Boş ve geçersiz giriş testleri tekrar geçti. |
| **P3 — Tekrarlı stil ve kapatma örüntüsü** | Ortak stiller ve davranışlar kolay takip edilir. | css/style.css satır 338–350 eski footer taban düzenini içeriyor. css/footer.css satır 1–11 yeni ortak düzeni tanımlıyor. Modern Web Guidance, js/gallery.js satır 40 ve js/urunler.js satır 68 için deklaratif kapatma önerdi. | Taşmayı önleyen footer katmanı ve mevcut tarayıcı uyumlu dialog kapatma dinleyicileri korundu. | Altbilgi ve iki dialog regresyonu geçti. Tarama 9 JS dosyasında iki öneri, 8 CSS dosyasında sıfır bulgu üretti. |
| **P3 — Yayın paketinde kullanılmayan video** | Yalnızca kullanılan medya yayınlanır. | Depoda 6.139.822 baytlık odak-hero-temiz.mp4 arşiv kopyası bulunuyor. Altı sayfanın ve ziyaretçi CSS/JS kaynaklarının hiçbirinde çağrılmıyor. | Dosya ve Git geçmişi korundu. Yayın listesine yalnız yeni odak-hero.mp4 alınmalı. index.html satır 45–51. | Yerel isteklerde yeni sürümlü kaynak kullanıldı. Dağıtım paketi bu aşamada oluşturulmadı. |

## WCAG 2.2 AA kapsamındaki kontroller

Başlık ve yer işaretleri, form etiketleri ve hata ilişkileri, alternatif metinlerin varlığı ve örneklerin anlamı, görünür klavye odağı, aktif navigasyon, menü ve pencere odak geri dönüşü, filtre durumları ve azaltılmış hareket kontrol edildi. Ölçülen görünür ana buton ve SSS hedeflerinde 24 CSS px altı değer saptanmadı. Bu tarama tüm bağlantıların hedef alanlarını ve WCAG istisnalarını tek tek sertifikalandırmaz.

Yeni videoda 768, 980 ve 1440 px genişliklerde 0, 2, 5, 8 ve 9,96 saniyelerde işlenmiş video karesi ve arka plan pikselleri karşılaştırıldı. Örneklenen en düşük kontrastlar büyük başlıkta **3,51:1**, açıklamada **4,68:1**, rezervasyon bağlantısında **8,18:1**, Keşfet bağlantısında **11,20:1** ve konsept notunda **8,06:1**. Bu karelerde metin türüne göre 3:1 ve 4,5:1 eşikleri karşılandı. Hareketli içerik için ölçüm örneklemedir. WCAG gereklilikleri ve istisnaları için [W3C WCAG 2.2](https://www.w3.org/TR/wcag/).

## Performans ve medya

Tarayıcı PerformanceObserver, Navigation Timing ve Resource Timing kullanıldı. Her satır yeni bir yerel Chrome sayfasında, kullanıcı etkileşimi öncesi yaklaşık bir saniyelik gözlem penceresindeki tek ölçümdür. Aktarım MB değeri ilk gözlemde istenen kaynakları içerir. Tarayıcı lazy yükleme eşiği ve zamanlaması sonuçları değiştirebilir. CLS en yüksek kayma oturum penceresidir. FCP ilk içerik çizimi, LCP en büyük içerik çizimidir.

| Sayfa | Genişlik (px) | LCP (ms) | CLS | FCP (ms) | Aktarım (MB) |
|---|---:|---:|---:|---:|---:|
| Ana sayfa | 390 | 120 | 0,0000 | 120 | 3,51 |
| Hakkımızda | 390 | 96 | 0,0000 | 96 | 1,67 |
| Keşfet | 390 | 104 | 0,0000 | 88 | 1,80 |
| Galeri | 390 | 104 | 0,0000 | 92 | 2,33 |
| Rezervasyon | 390 | 80 | 0,0000 | 80 | 3,28 |
| İletişim | 390 | 104 | 0,0000 | 92 | 1,24 |
| Ana sayfa | 1440 | 128 | 0,0013 | 128 | 4,08 |
| Hakkımızda | 1440 | 100 | 0,0003 | 100 | 3,44 |
| Keşfet | 1440 | 112 | 0,0333 | 96 | 4,16 |
| Galeri | 1440 | 100 | 0,0002 | 92 | 4,10 |
| Rezervasyon | 1440 | 100 | 0,0003 | 100 | 3,28 |
| İletişim | 1440 | 108 | 0,0035 | 108 | 3,01 |

Son koşuda 67/67 kontrol grubu geçti. Rezervasyon sayfasında 1440 px örneğinin CLS sonucu 0,1428’den 0,0003 değerine düştü.
Rezervasyon betiği 650 ms geciktirildiğinde gözlenen kaymaların toplamı 0,0003 oldu.

Görsel envanteri 19 WebP dosyada toplam **3,17 MB**. Yeni H.264 MP4 **565.007 bayt**, 1600 × 900, 30 FPS ve sessiz. Üç yerel font toplam **940 KB**. İki PNG toplam **1,96 MB**. İlk görünümdeki görseller için uygun öncelik ve boyut bildirimleri, ekran aşağısındaki katalog/galeri görselleri için lazy yükleme kullanılıyor. Logo ve video kaynaklarında dosya boyutu ile gerekli kalite dengesi yayın öncesi ayrıca ölçülmeli. Yerel sonuçlar gerçek internet yayınının ağ gecikmesi, CDN davranışı veya sahadaki Core Web Vitals değerleri yerine geçmez.

## Güvenlik ve yayın hazırlığı

- GitHub deposunun gizli olduğu doğrulandı. E02 commit’i 6cb6c32 gizli main dalında. I10 ve ilk Odak Asistanı Faz 1 sürüm kaydına dahil edildi.
- Altı HTML, ziyaretçi CSS ve JavaScript dosyalarında bilinen API anahtarı, özel anahtar ve kişisel mutlak yol kalıpları tarandı. Eşleşme bulunmadı. Takip edilen dosya adlarında .env veya anahtar uzantısı saptanmadı. Bu tarama Git geçmişindeki her blobu ve gizli hesap ayarlarını kapsamaz.
- Yerel rezervasyon ve iletişim kodunda kalıcı tarayıcı saklama API’si çağrısı bulunmadı. Testte localStorage ve sessionStorage boş kaldı. Rezervasyon atamaları açık sekmenin belleğinde. Formspree adresi boş, bağlantı ve alıcı Gmail yapılandırılmadı. Taklit servis testinde gerçek sağlayıcıya veri ulaşmadı.
- Gerçek rezervasyon servisi, veritabanı ve dil modeli bağlantısı yerel sitede etkin değil. Yayınlama planı altı sayfa ve kullanılan kaynakların ayrılmasını, proje kökü, belgeler ve özel dosyaların hariç tutulmasını öngörüyor. Gerçek çıktı manifesti ve uzak erişim denetimi yayın adımına ait. [Yayınlama planı](deployment-plan.md)

## Skill katkıları

- **Taste Skill** masaüstü ve mobil tam sayfa görsel kontrolünde kenarları, metin yoğunluğunu, tekrarları ve yerleşim kusurlarını gözden geçirme ölçütleri verdi. Mevcut Playwright ile bu projeye ait kabul denetimi çalıştırıldı.
- **Design DNA** marka tokenlarını, Fraunces ve Manrope rollerini, paleti ve ortak sloganı karşılaştırmaya rehberlik etti.
- **Scrollcraft** hero hareketinin kontrolünü, statik fotoğraf yedeğini, azaltılmış hareketi ve hikâyenin kaydırma akışını değerlendirmeye yardımcı oldu.
- **Modern Web Guidance** erişilebilirlik, performans ve form denetimi başlıklarına rehberlik etti. Kurulu legacy-scan JS ve CSS üzerinde çalıştırıldı ve önerileri elle sınıflandırıldı.
- **UI UX Pro Max** görünür odak, klavye, dokunma hedefleri, alan etiketleri ve hata durumları için kontrol ölçütleri sağladı.

## Doğrulanamayan koşullar

- Ekran okuyucuyla canlı dinleme, yüksek kontrast modları, gerçek mobil donanım ve Safari ve Firefox davranışı ayrıca doğrulanmalı. Denetim ortamında Firefox çalıştırılabilir dosyası bulunmadı. Otomatik ve görsel Chrome testleri tam WCAG uyumluluk garantisi vermez.
- Yayındaki URL, cihazlar arası gerçek ağ erişimi, saha LCP/CLS/INP değerleri ve gerçek internet bağlantısındaki medya davranışı ölçülmedi. Tek yerel örnekten INP değeri türetilmedi.
- Canlı Formspree ve Gmail teslimatı, yayın çıktısının özel dosyalara karşı dışarıdan denetlenmesi, gerçek rezervasyon ve veritabanı işlevleri uygulanmadı veya doğrulanmadı.
- Sürüm kaydı doğrulandı. Yayın çıktısı oluşturulmadı.

## Kanıt ve ekran görüntüleri

[Test betiği](../tests/quality-audit.cjs) · [İlk ölçüm](i10/baseline.json) · [Son test sonuçları](i10/results.json) · [Videolu hero](i10/index-video-1440.jpg)

| Sayfa | Masaüstü | Mobil |
|---|---|---|
| Ana sayfa | [1440 px](i10/index-1440.jpg) | [390 px](i10/index-390.jpg) |
| Hakkımızda | [1440 px](i10/hakkimizda-1440.jpg) | [390 px](i10/hakkimizda-390.jpg) |
| Keşfet | [1440 px](i10/kesfet-1440.jpg) | [390 px](i10/kesfet-390.jpg) |
| Galeri | [1440 px](i10/galeri-1440.jpg) | [390 px](i10/galeri-390.jpg) |
| Rezervasyon | [1440 px](i10/rezervasyon-1440.jpg) | [390 px](i10/rezervasyon-390.jpg) |
| İletişim | [1440 px](i10/iletisim-1440.jpg) | [390 px](i10/iletisim-390.jpg) |
