# F2.06 — İletişim ve e-posta bildirimleri

Faz 4’te Gmail, Netlify ve Supabase hesapları açılacak. Gmail API sağlayıcı kararı, OAuth, Forms alıcı ayarı, bildirim işleyicisinin canlı yapılandırması ve gerçek teslimat doğrulaması bu aşamada ayrı ayrı onaylanacak.

**Araştırma tarihi** 11 Aralık 2026, Europe/Istanbul
**Durum** Yerel ön izleme ve taklit sağlayıcı testleri çalışıyor. Canlı gönderim ve sağlayıcı seçimi onay bekliyor.

## İletişim formu

iletisim.html statik olarak algılanabilen, adı iletisim olan bir Netlify formu içerir. form-name ve gizli bot-field ile ad soyad, e-posta, konu, mesaj alanları tanımlıdır. Mesaj sınırı 1000 karakterdir. Form alanlarında görünen etiketler, hata metinleri ve ön izleme korunur. Formspree gönderim kodu kaldırıldı. Netlify’a gönderim aynı kökene URL-encoded POST olarak tasarlandı. JavaScript devre dışıysa form alanları kapalıdır.

js/contact-settings.js içindeki contactFormMode başlangıçta preview. Ön izleme isteği hiçbir yere göndermez. Canlı mod için Netlify üretim dağıtımı, HTTPS ve Netlify’ın statik form işaretini işlemiş olması gerekir. Yerel sunucuda gönderim seçeneği çıkmaz. Gönderim sürerken düğmeler kilitlenir. Aynı taslağın sayfa içinden tekrar gönderilmesi engellenir. Kesin 4xx retlerden sonra düzeltme ve tekrar mümkündür. Ağ kesintisi, 5xx ve teslimatı belirsiz durumlar taslağı korur ve aynı taslağa otomatik tekrar yapmaz. Bu önlem sekmeler veya sayfa yenilemeleri arasında kesin tekillik sağlamaz. Netlify Forms bir uygulama düzeyi idempotency anahtarı sunmadığı için uçtan uca tekillik gerekiyorsa ek bir sunucu katmanı değerlendirilir.

HTTP başarısı form alımının kabul edildiğini gösterir. Panel kaydı, spam sınıflandırması ve Gmail teslimatı ayrı kontrollerdir. Formun bot tuzağı hazırlanmıştır. Netlify’ın Akismet filtresi dağıtımda işler. Ek CAPTCHA gerekiyorsa ayrı gizlilik ve erişilebilirlik incelemesi yapılır. [Netlify Forms kurulum ve AJAX](https://docs.netlify.com/manage/forms/setup/) · [Spam filtreleri](https://docs.netlify.com/manage/forms/spam-filters/) · [Kredi tabanlı form kullanımı](https://docs.netlify.com/manage/forms/usage-and-billing/)

## Hesap sahibi için kurulum

1. İleride Odak 10,5 Gmail hesabını oluştur ve hesabın sahibi olarak doğrulamayı tamamla. Yalnız herkesin görebileceği e-posta adresi contact-settings.js içindeki contactEmail alanına yazılır. Alan boşken sitede uydurma e-posta görünmez. Doldurulunca footer, İletişim sayfası ve rezervasyon iptal mesajı aynı değeri kullanır.
2. Yayın onayından sonra Netlify projesini kurup Forms bölümünde form algılamasını etkinleştir. İzin listeli çıktı ile yeniden dağıtım yap. iletisim adlı formun panelde algılandığını doğrula.
3. Netlify Forms bildirimlerinde e-posta bildirimi ekle, formu ve Odak 10,5 Gmail alıcısını seç. Alıcı kutusuna gelen doğrulama isteğini onayla. Netlify bu bildirimleri kendi gönderici adresinden gönderir. Gmail hesabının parolası gerekmez.
4. Kapalı bir deneme ortamında izinli örnek mesajla formun panelde doğrulanmış kayıt ürettiğini, Gmail gelen kutusu ve spam klasöründeki teslimatı ayrı kontrol et. Sonra canlı mod için contactFormMode değeri netlify olabilir. Sağlayıcıdan hata döndüğünde ve ağ kesildiğinde kullanıcı mesajlarını da kontrol et.
5. Rezervasyon otomasyonu için aşağıdaki sağlayıcı seçimini ayrıca onayla. Gmail API seçilirse Google Cloud projesini ve OAuth izin ekranını doğrula, hesap sahibi olarak yalnız gmail.send kapsamına izin ver. Gizli OAuth değerleri dağıtım ortamında tutulur. [Netlify form bildirimleri](https://docs.netlify.com/manage/forms/notifications/) · [Google OAuth](https://developers.google.com/identity/protocols/oauth2)

## Rezervasyon e-postası için seçenekler

| Yöntem | Ücretsiz kullanım ve gereksinim | İşletim ve risk |
|---|---|---|
| Gmail API | Ayrı alan adı gerektirmez. Kişisel Gmail’in kendi gönderim sınırı geçerlidir. Google yardımında günde 500 ileti eşiği yer alır. API ve kötüye kullanım sınırları ayrıca uygulanır. Bu temel Gmail API akışında ücretli posta servisi veya faturalandırma hesabı açılması önerilmiyor. | Netlify Function’dan HTTPS ile çağrılabilir. gmail.send hassas OAuth kapsamıdır. Harici Testing kipinde yenileme belirteci tipik olarak yedi günle sınırlıdır. Üretim OAuth durumu ve gerekirse Google doğrulaması teyit edilmelidir. Düşük hacimde uygun, inbox teslimatı garanti değildir. |
| Gmail SMTP ve TLS | Özel alan adı ve ücretli posta sistemi gerektirmeden kişisel Gmail sınırlarıyla çalışabilir. Google uygulama parolası iki adımlı doğrulama gerektirir ve bazı hesaplarda sunulmaz. | Sunucu tarafında TLS ve SMTP istemcisi gerekir. Kimlik bilgisi rotasyonu ve port çıkışını Netlify ortamında denemek gerekir. Uzun ömürlü uygulama parolası yerine dar kapsamlı API tercih edilir. |
| Brevo Free | Günde 300 gönderim, kart gerekmez. Gmail gibi genel bir gönderen alan adını DNS ile doğrulayamazsın. Doğrulanmış alan adıyla gönderim, teslimat için tercih edilir. | HTTPS API veya SMTP, ayrı hesap ve veri işleyen. Genel alan adı göndericisi değiştirilebilir, teslimat ve gönderen görünümü canlıda doğrulanmalı. |
| Resend Free | Ayda 3.000 ve günde 100 gönderim. Free Tier için fatura bilgisi gerekmez. Genel alıcılara kendi göndereninle ulaşmak için doğrulanmış alan adı gerekir. | HTTPS API, ayrı hesap ve veri işleyen. Alan adı varsa basit işletim. Kullanım kotası ve teslimat ayrıca ölçülür. |

**Öneri** Düşük hacimli ders projesinde Netlify Forms iletişim bildirimleri ve rezervasyonlar için aynı ayrı Gmail hesabı üzerinden Gmail API. Bu seçenek yeni alan adı satın almadan denenebilir. Kalıcı OAuth erişimi sağlanamazsa otomatik rezervasyon e-postalarını kapalı tutup daha sonra doğrulanmış alan adıyla işlem e-postası seçeneğini değerlendir. Kota, kötüye kullanım, geçici engel ve spam filtreleri nedeniyle durum ekranı resmi veri kaynağı olarak kalır. [Gmail gönderim limitleri](https://support.google.com/mail/answer/22839) · [Gmail API kapsamları](https://developers.google.com/workspace/gmail/api/auth/scopes) · [Google OAuth belirteç sınırları](https://developers.google.com/identity/protocols/oauth2) · [Gmail uygulama parolaları](https://support.google.com/accounts/answer/185833) · [Brevo ücretsiz plan](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) · [Brevo alan adı doğrulama](https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication) · [Resend fiyatlar](https://resend.com/pricing) · [Resend koşullar](https://resend.com/legal/terms-of-service) · [Resend alan adı](https://resend.com/docs/dashboard/domains/introduction)

## Bildirimler ve güvenilirlik

- İşletmeye yeni talep. Ziyaretçiye talebin alınması, onay, iptal ve yönetici onay süresinin dolması. Gönderilmemiş geçici tutmalar için posta oluşturulmaz. Yalnız başvuranın e-postası kullanılır. Başvuran telefonla kayıt olup aynı zamanda ikinci kanal olarak e-posta verirse bu adres kullanılabilir. İletişim adresi yoksa ziyaretçi posta görevi oluşmaz.
- PostgreSQL, rezervasyon olayından ayrık bir işlem içi kuyruk satırı yazar. Kuyrukta mesaj ve adres yoktur. Olay ve alıcı türü kombinasyonu benzersizdir. Ayrı rol kuyruk görevini kilitleyip teslim eder. İşleyici, yeni talepleri bulmanın yanında süresi dolmuş gönderilmiş talepleri de veritabanında geçirir. E-posta başarısızlığı rezervasyon kaydını geri almaz.
- Başarılı yanıt sent, açık gönderim reddi failed, ağ sonucu belirsizse review olarak saklanır. Bir işleyici yarıda kalıp processing kalırsa gönderildiğini varsayarak otomatik tekrar yapılmaz. Sonuç doğrulanır ve gerektiğinde yetkili işlem görür. Birden fazla işleyici aynı işi alamaz. Canlı sağlayıcı adaptörü, zamanlama, kuyruk gözlem ekranı ve yetkili tekrar akışı sağlayıcı onayından sonra ele alınır.
- Beş Türkçe metin ve mobil uyumlu HTML şablonu var. Referans, alan, İstanbul saatine göre başlangıç ve bitiş, kişi sayısı ve gerçek olay durumu kullanılır. Katılımcı adları, diğer adresler, erişim tokenları ve yönetici bilgileri şablona girmez. Bekleyen talep onaylanmış gibi sunulmaz.

## Dosyalar ve test

- iletisim.html, js/contact.js ve js/contact-settings.js — statik algılama, gönderim, adres ve yerel mod.
- Ortak footer, js/script.js ve js/reservation-rules.js — tek kamusal adres yapılandırması.
- database/migrations/008_notifications.sql ve backend/notifications.mjs — olay kuyruğu, kısıtlı rol, şablon, sağlayıcı arayüzü ve yalnız sentetik alıcı kabul eden taklit.
- database/tests/email-integration.test.mjs, backend/demo.mjs, package.json — izole yerel test.

**npm run test:email** ile Chrome ve PostgreSQL 17.12 üzerinde form alanları, 1000 karakter, ön izleme, tekrar tıklama, 429, kabul ve belirsiz ağ yanıtı sınandı. Netlify yanıtları testte taklit edildi. Yeni talep, yöneticiye bildirim, onay, iptal, sürenin dolması, telefona ek e-posta, e-postasız başvuran, eşzamanlı kuyruk alma ve e-posta hatasında rezervasyon durumunun korunması gerçek PostgreSQL ve taklit posta sağlayıcısıyla sınandı. [Diğer rezervasyon testleri](reservation-integration.md)

**npm run test:booking-rules** ve **npm run test:sync** geçti. Son iki oturumlu Chrome koşusunda yeni talep 11,10 sn, onay 0,32 sn, iptal 11,64 sn içinde ilgili ekranda göründü. Bu süreler tek koşu ölçümüdür.

F2.06 ön izlemesi 8792 portunda ayrı, geçici bir veritabanıyla açıldı. Önceki 8791 oturumu korunuyor. [İletişim ön izlemesi](http://127.0.0.1:8792/iletisim.html) · [Rezervasyon](http://127.0.0.1:8792/rezervasyon.html) · [Yönetim paneli](http://127.0.0.1:8792/admin/)

## Açık kontroller ve kişisel veriler

Canlı Netlify algılama, spam filtresi, Gmail alıcı doğrulaması, e-posta teslimatı, Google OAuth, canlı rol yönetimi ve planlanmış işleyici henüz denenmedi. Netlify panelinde ve Gmail kutusunda oluşabilecek kişisel veri kopyaları için erişim, saklama ve silme süreci yayın öncesi belirlenmeli. Harici posta hizmetinin alt işleyenleri, aktarım ve saklama koşulları değerlendirilmelidir. Üretim loglarında alıcı adresleri, gövdeler veya erişim belirteçleri bulunmamalı. Gönderim kabulü teslimatla aynı olay değildir.
# F4.02 Gmail SMTP doğrulaması

15 Aralık 2026’da Gmail SMTP, 465 numaralı portta sertifika doğrulamalı TLS üzerinden kimlik doğruladı. Gmail, işletme adresine gönderilen beş sentetik iletiyi kabul etti. Bunlar işletmeye yeni talep, ziyaretçiye talep alındı, onay, iptal ve süre dolumu iletileriydi. Gelen kutusunda görünmeleri ayrıca kontrol edilir.

Bildirim işlevi beş dakikalık Netlify zamanlamasıyla en fazla üç kuyruk kaydı işler. `ODAK_MAIL_ENABLED=true`, SMTP ve kısıtlı Supabase kuyruk bağlantısı sunucu ortamında tanımlanmalı. `ODAK_MAIL_PUBLIC_ORIGIN` ve `ODAK_ALLOWED_ORIGIN` aynı gerçek HTTPS origin olmalı. Canlı çalıştırmada TLS çıkışını 465 portunda, gerekiyorsa zorunlu STARTTLS ile 587 portunda ve işlevin çalışma süresi içinde doğrula. İşletme ticari rezervasyon kullanımını ayrıca onayladığında `ODAK_MAIL_TRADE_APPROVED` ayarlanır. SMTP profili yerel demo tarafından yüklenmez. [Nodemailer SMTP](https://nodemailer.com/smtp) · [Netlify Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/)

Onay e-postasındaki giriş kartı bağlantısı rezervasyon bitişine kadar geçerli, imzalı bir kart erişimi taşır. Tarayıcı bağlantının sonundaki işareti sunucuya ayrı bir POST isteğiyle iletir, adres çubuğundan kaldırır ve kartları ayrı cihazda açabilir. Bu erişim rezervasyon değiştirme veya yönetici işlemi yapma yetkisi vermez. İptal edilen ve süresi dolmuş kayıtların kartları açılmaz. Bağlantıyı yalnızca rezervasyondaki kişilerle paylaş.

İletişim formu yerelde ön izleme kipinde kalır. Netlify’da form algılama doğrulandıktan sonra `iletisim` formu için **Forms → Form notifications → Add notification → Email notification** seçilerek `bandirma.odak105@gmail.com` alıcı olarak tanımlanır. İzinli bir test mesajıyla hem Forms paneli hem Gmail teslimatı kontrol edilir. [Netlify Forms bildirimleri](https://docs.netlify.com/manage/forms/notifications/)
