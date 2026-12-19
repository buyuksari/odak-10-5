# F2.04 — Rezervasyon arayüzü ve otomatik yer atama

**Dal** codex/faz-2
**Kapsam** Yerel teknik test. Ticari rezervasyon kabulü kapalı.

## İki çalışma biçimi

| Mod | Nasıl açılır | Verinin kaynağı |
|---|---|---|
| Faz 1 simülasyonu | rezervasyon.html | Var olan tarayıcı içi sentetik plan ve örnek yer kodları. |
| Yerel veritabanı testi | Yerel API sunucusunda rezervasyon.html?mod=veritabani | Aktif alanlar, uygunluk, otomatik atama, süre ve durum PostgreSQL’den gelir. |

Test modunda ağ veya veritabanı çalışmazsa mevcut form Türkçe hata ve yeniden deneme olanağı gösterir. Başarı ekranına ilerlemez. İlk Odak Asistanı aynı kurallarla alan önerir ve seçimi klasik forma aktarır. Önerinin uygunluğunu ancak kullanıcı tarih, saat ve kişi sayısıyla kontrolü başlatınca veritabanı belirler.

## Veri akışı ve kullanıcı deneyimi

1. Tarayıcı etkin alanları API’den alır. Aynı marka bileşenleri, dört form adımı, alan görselleri ve özet korunur.
2. Kullanıcı alan, Türkiye saatiyle başlangıç, süre ve kişi bilgilerini seçer. Uygunluk sorgusu ön kontroldür. Tarayıcıda başarı ancak PostgreSQL tutmayı onaylayıp yer kodu döndürdüğünde gösterilir.
3. Kullanıcı örnek iletişim bilgilerini girer, özeti inceler ve talebi gönderir. Çift tıklama engellenir. İletişim verisi yalnız talep gönderimi sırasında işlenir. Serbest metin notu, API sözleşmesinde karşılığı bulunmadığı ve veri minimizasyonu için test modunda gizlidir.
4. Talep sonrası açıkça yönetici onayı beklenir. Durumu güncelle düğmesi güncel sonucu getirir. Kullanıcı, gönderim öncesi tuttuğu yeri iptal edebilir. Gönderilen taleplerin iptali ve onayı yönetici yetkisi gerektirir.
5. Zaman veya kat düzenlemeye geri dönüldüğünde mevcut tutma önce sunucudan iptal edilir. İptal başarısızsa yeni tutma başlatılmaz ve mevcut plan ekranda kalır. Özetten yalnız iletişim adımına dönmek yeri bırakmaz.

## Süre ve erişim güvenliği

PostgreSQL 15 dakikalık geçici tutma ve 120 dakikalık onay bekleme varsayımlarını korur. Sayaç sunucudan gelen sona erme zamanı ile HTTP yanıtındaki sunucu zamanı arasındaki farktan hesaplanır. Sayfa açıkken geçen süre performans saatiyle izlenir, cihazın duvar saati kullanılmaz. Sıfırda talep düğmesi etkisizleşir ve durum yeniden sorulur. Ağ yoksa kalan süreye göre yeni başarı gösterilmez. Veritabanı her yazmada son kararı verir.

Yerel ön izleme adaptörü erişim belirtecini JavaScript yanıtından çıkarır. Belirteç, yalnız ilgili kayıt API yolu için kapsamlanan HttpOnly ve SameSite=Strict oturum çerezine konur. Çerezli yazma isteklerinde aynı Origin ayrıca zorunludur. sessionStorage yalnızca son kaydın referansını saklar. İsim, iletişim verisi ve erişim belirteci tarayıcı depolarına veya URL’ye yazılmaz. Yenileme sonrasında aynı sekme ve çerezle veritabanından durum ve süre yeniden yüklenir. Çerez veya oturum kapanırsa bu prototipte başka bir cihazdan kurtarma akışı yoktur. Yeni plan son görünüm referansını değiştirir. Tutma isteği gönderildikten sonra bağlantı koparsa aynı sekmede aynı plan için aynı tekrar anahtarı kullanılır. Sayfadan ayrılma veya yenileme sırasında yanıt hiç alınmamışsa görünmeyen tutma doğal süresi sonunda serbest kalır.

Yerel adaptör loopback ve yapılandırılmış Host ile çalışır. Kaynak kodu deposu, belgeler ve ortam dosyaları için statik rota yoktur. Canlı tarayıcı entegrasyonu için ayrı HTTPS, Secure çerez, oturum kurtarma, gerçek Supabase Auth ve RLS doğrulaması gerekir. Süreçler arası **dağıtık istek sınırı ve etkin tutma kotası yayın öncesi zorunlu**. Şu anda F2.03’ün süreç içi sınırı kullanılıyor.

## Değişen dosyalar ve tasarım

| Dosya | Değişiklik |
|---|---|
| rezervasyon.html, css/rezervasyon.css | Durum, süre, referans ve iptal için mevcut formda küçük ekler. |
| js/reservation-entry.js, js/reservation-live.js | Açık mod seçimi, API’li dört adım, güvenli yenileme ve asistan aktarımı. |
| backend/local.mjs, backend/preview.mjs | Aynı kökenli yerel HTTP, statik izin listesi ve oturum çerezi. |
| database/migrations/004_reservation_summary.sql | Yetkili özet için etkin yer kodu, süresi dolmuş veya iptal edilmiş yerler özette atanmış görünmez. |
| database/tests/reservation-browser.test.mjs, package.json, package-lock.json | Chrome entegrasyon testi, Playwright Core yalnız geliştirme bağımlılığı. |

Frontend Design rehberi mevcut form ritmini korumayı, Design DNA palet ve Fraunces/Manrope kullanımını, UI UX Pro Max klavye odağı ve hatadan sonra girdiyi korumayı yönlendirdi. Modern Web Guidance form doğrulamasını görünür alan hatalarıyla eşleştirmek ve durumları erişilebilir duyurmak için kullanıldı. Sayaç her saniye görsel olarak güncellenir, ekran okuyucunun canlı bölgesine her saniye gönderilmez. Fontların tarayıcıda gerçek yüklenmesi ayrıca sınandı.

## Gerçek yerel test sonuçları

Windows üzerinde taşınabilir PostgreSQL 17.12, Node HTTP ve kurulu Chrome ile SQL, API ve tarayıcı regresyonları geçti. PostgreSQL yalnız loopback üzerinde çalıştı ve koşu sonunda kapatıldı. Testler sentetik veri kullandı.

| Senaryo | Gözlem |
|---|---|
| Geçerli plan, otomatik atama, gece yarısı | G-02 veritabanından döndü. UTC saat dilimi ayarlı tarayıcıda özet Türkiye saatine göre ertesi gün bitişini gösterdi. |
| Tarih ve saat doğrulama, kapasite ve doluluk | Geçmiş tarih, boş saat, kapasite yetersizliği ve uygun yer bulunmaması ekranda ayrı bildirildi. |
| İki bağımsız tarayıcı oturumu | Aynı yer ve saatte veritabanında tek etkin tutma kaldı. Diğer oturumda yer bulunamadı. |
| Yenileme ve cihaz saati | Tutma kimliği ve veritabanındaki sona erme zamanı değişmedi. Tarayıcı Date.now değiştirilince sayaç sıfırlanmadı. Bekleyen talep de yenilemeden geri yüklendi. |
| Alan değişimi ve iptal | Önceki tutma iptal edilip yeni alan seçildi. Açık iptal işlemi durumu ve yeri güncelledi. |
| Sayaç, tutma ve onay süresi | Testte DB son zamanı kısaltıldı. Sayaç sıfıra geldi ve sunucudan expired alındı. Onay bekleyen talebin sona ermesi ayrıca doğrulandı. |
| Tekrar gönderim ve yönetici durumu | Çift tıklamada tek iletişim kaydı yazıldı. 120 dakikalık süre DB’den ölçüldü. Test yetkisiyle DB’de yapılan onay, durum güncellemesinde tarayıcıya yansıdı. |
| Ağ ve hizmet hataları | Tarayıcıda bağlantı kesintisi, DB bağlantı hatası ve sunucu hatası sınandı. Simülasyon sonucu gösterilmedi. |
| Çerez ve erişim | Bağımsız oturum başka kaydı açamadı. Çerez HttpOnly ve SameSite=Strict olarak doğrulandı. Tarayıcı depoları kişisel veri veya erişim belirteci içermedi. |
| Arayüz | 320, 390, 768 ve 1440 px Chrome görünümlerinde yatay taşma görülmedi. Odak Asistanı klavyeyle öneri verdi ve klasik forma aktarım gerçekleşti. |

**Canlı doğrulama bekleyenler** Netlify HTTPS, gerçek Supabase bağlantısı, gerçek yönetici JWT/TOTP ve RLS, dağıtık kota, Safari/Firefox, gerçek cihazlar ve ekran okuyucu. Yönetici durumu bu aşamada panel kullanılarak doğrulanmadı. Test işlemi yerel veritabanı işlevine sentetik bir yönetici kimliği bağladı.

Yerel tekrar için önce atılabilir bir PostgreSQL veritabanında python database/tests/run.py, ardından npm run test:api ve npm run test:integration çalıştırılır. Elle incelemek için .env.example ayarlarıyla yetkisi sınırlı yerel DB kullanıcı bağlantısı ve npm run api:dev kullanılır. Yerel adres varsayılan olarak 127.0.0.1:8787/rezervasyon.html?mod=veritabani.

Masaüstü ve mobil akışların sonuçları [son denetim raporunda](phase-2-audit.md) özetlenir.

## Paylaşımlı kapasite ve iletişim eşleştirmesi

Bahçe ve kafe, kişi bazında paylaşılan havuzlardır. Grup masası bir paylaşımlı havuzdur ve tek talepteki katılımcılar aynı masaya atanır. Toplantı odaları özel rezervasyona ayrılır. Sessiz katın 55 yeri bireyseldir. PostgreSQL, yer satırını kilitler ve istenen zaman aralığındaki her doluluk değişiminde kapasiteyi kontrol eder. Ayrık zaman aralıkları aynı anda dolu sayılmaz. İptal veya süre dolumu yalnız ilgili talebin kapasitesini boşaltır.

Telefon rakamları ve Türkiye ülke kodu karşılaştırma için standartlaştırılır. E-posta boşlukları kaldırılır ve harf büyüklüğü yok sayılır. Kullanıcı ikinci iletişim kanalını girerse her iki kanal da tüm katılımcılarla karşılaştırılır. Aynı kimlik anahtarını kullanan eşzamanlı talepler İstanbul takvim günleri bazında sıraya alınır. Bitiş anı hariçtir. Örneğin 23.00–03.00 iki günü, 23.00–00.00 yalnız ilk günü kapsar. İptal ve süresi dolmuş talepler yeni talebi engellemez. Kapasite tutma, iletişim bilgileriyle talep gönderilene kadar günlük kişi hakkını tüketmez.

Bu karşılaştırma kesin kimlik doğrulaması değildir. Bir kişi tamamen farklı iletişim bilgileri verirse bağlantı kurulamaz. SMS veya üyelik kullanılmaz. Katılımcı bilgileri yalnız yetkili yönetici detayında görünür. İptal mesajının varsayılan bağlantısı İletişim sayfasıdır. İleride doğrulanmış adres js/reservation-rules.js içindeki contactEmail sabitinden tanımlanabilir.
