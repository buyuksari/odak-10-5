# Faz 2.01 — Teknik mimari ve servis seçimi

**Araştırma tarihi** 8 Aralık 2026, Europe/Istanbul
**Referans** v1.0.0-frontend
**Durum** Uygulama onayı bekliyor.

## Mevcut sistem

Altı Türkçe sayfa ortak CSS ve Vanilla JavaScript kullanıyor. Statik ön yüz derlemesiz çalışıyor. Marka ve ortak gezinme, hero yedek görseli, Keşfet ve Galeri diyalogları, azaltılmış hareket, klasik form, ilk kural tabanlı Odak Asistanı ve yöntemler arası ortak taslak korunacak.

- **Rezervasyon** — js/reservation-data.js örnek yerleri kapasiteye göre eliyor, ilk çakışmasız kodu seçiyor. Yarı açık zaman aralığı bitiş anında başka rezervasyona izin veriyor. Alternatifler başka katı ve sonraki 24 saat içinde yarım saat adımlarını içeriyor. js/reservation.js atamaları sekme belleğinde tutuyor. Yenileme verileri siliyor ve iki cihaz birbirinin kaydını göremiyor. Sunucu kat, kişi, süre ve zamanı yeniden doğrulamalı. Cihaz saati yerine işletme saat dilimi ve sunucu saati esas alınmalı.
- **İletişim** — iletisim.html içinde Formspree adresi boş. js/contact.js yalnız biçimi doğrulanmış Formspree adresine bağlanıyor. Şu an form yerel ön izleme yapıyor. Türkçe doğrulama, sayaç, erişilebilir hata bildirimleri, bekleme ve tekrar deneme korunacak.
- **Belgeler** — README, istemler, I10 raporu, eski yayın planı ve gelecek planı incelendi. README’deki “iskelet” ifadesi ve gelecek belgesindeki E02/I10 ön koşulları tarihsel kalmış. Fiilî referans Faz 1 etiketi ve 67 Chrome kontrol grubudur. Safari, Firefox, gerçek mobil cihaz, canlı e-posta ve saha performansı doğrulanmayı bekliyor. [Faz 1 denetimi](quality-audit.md) · [Atama davranışı](i08-yer-atama.md)

## Karşılaştırma

| Teknoloji | Ücretsiz limit ve ödeme | Güvenlik ve bakım | Karar |
|---|---|---|---|
| Netlify Free ve Functions | 300 kredi/ay, bir eşzamanlı build, Functions varsayılan 1 GB ve 60 sn senkron sınır. 0 USD, kredi otomatik yüklenemez. | HTTPS, Git iş akışı, sunucu tarafı doğrulama. Trafik ve Functions ortak bütçeden. | Hosting ve rezervasyon API’si. |
| Netlify Forms | Kredi tabanlı planda gönderimler ücretsiz ve sınırsız. Site trafiği krediye tabi. | Akismet, honeypot, isteğe bağlı reCAPTCHA, panel ve e-posta bildirimi. Aynı Netlify hesabı. | İletişim için önerilir. |
| Formspree Free | 50 gönderim/ay, iki bildirim adresi, panelde son 30 gün. Free 0 USD. Fiyat sayfası kayıt sırasında kart şartını açıkça belirtmiyor. Personal 10 USD/ay. | Spam filtresi, honeypot ve reCAPTCHA. Ayrı hesap ve veri kopyası. 30 gün görünürlük silme süresi değildir. | Barındırmadan bağımsız iletişim alternatifi. |
| Supabase PostgreSQL ve Auth Free | İki aktif proje, proje başına 500 MB veritabanı, 50.000 MAU, 5 GB çıkış ve ayrı 5 GB önbellekli çıkış, 1 GB dosya depolama. Pro 25 USD/aydan başlar. | PostgreSQL işlemleri ve kısıtları, RLS, Auth ve TOTP. Bir hafta düşük etkinlikte duraklama riski. | Merkezi veri ve yönetici kimliği. |
| Firebase Spark | Kart gerekmez. Bir ücretsiz Firestore veritabanı, 1 GiB, 50.000 okuma, 20.000 yazma ve 20.000 silme/gün, 10 GiB çıkış/ay. | Auth ve Security Rules. Zaman aralıkları için slot belgeleri ve transaction ile daha karmaşık tasarım. Cloud Functions dağıtımı faturalı Blaze gerektirir. | İkinci tercih. |
| Netlify Database | Aynı Free kredi havuzu. Üç veritabanı, her birinde 20 dal, bir compute unit ve üç günlük planlı yedek saklama. Depolama şu an ücretsiz. | PostgreSQL tek sağlayıcıda. Yönetici kimliği ayrıca çözülür. Veritabanı site bütçesini paylaşır. | Tek sağlayıcı önceliği değişirse değerlendir. |
| Neon Free | Kart gerekmez. 1 GB ve 100 CU-saat/ay proje başına, 10 dal, 60.000 Auth MAU. | PostgreSQL ve Better Auth. Soğuk başlangıç ve yetki yönetimi ayrıca sınanır. | PostgreSQL yedeği. |

Netlify, kredi tabanlı Free planın ücret kesmeyeceğini açıkça belgeliyor. Supabase Free 0 USD, faturalandırma ve kart ücretli abonelik tarafında tarif ediliyor. Hesap açılış ekranları ve hesap bazlı doğrulama şartları bu aşamada denenmedi. Kart veya ücretli deneme talebi çıkarsa hesap sahibi değerlendirecek. Supabase Free kotaları aşılırsa ürüne bağlı kısıtlamalar beklenir. Veritabanı eşiğinde salt okunur modu ve bir haftalık düşük kullanımda duraklatma olasılığını hesaba kat. Spark kotasında ilgili hizmet kesilebilir, Cloud Billing hesabı bağlamak Blaze’a geçirir. [Netlify planları](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) · [Supabase planları](https://supabase.com/pricing) · [Supabase faturalandırma](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Supabase veritabanı boyutu](https://supabase.com/docs/guides/platform/database-size) · [Firebase](https://firebase.google.com/pricing) · [Firestore limitleri](https://firebase.google.com/docs/firestore/pricing) · [Blaze gereksinimi](https://firebase.google.com/docs/functions/faq-and-troubleshooting) · [Neon Free](https://neon.com/blog/neon-free-plan-1-gb-per-project) · [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/billing-and-usage/) · [Formspree planları](https://formspree.io/plans/)

## Netlify uygunluğu ve maliyet

**Öneri Netlify Free + Functions + Forms ve Supabase PostgreSQL/Auth Free.** Mevcut statik siteyi korur, sunucu ve veritabanına ayrı sorumluluk verir ve hosting için ikinci hizmet gerektirmez.

**Kişisel hesapta bulunan gizli GitHub deposu Free plana bağlanabilir.** Resmî kılavuz kişisel depoları destekliyor. Kuruluş hesabındaki gizli depo için ücretli plan kuralı ayrı. Netlify GitHub App’in erişimi yalnız mevcut depoyla sınırlandırılır. Git bağlantısı ve push otomatik build tetikleyebilir. İlk bağlantının dağıtım başlatabileceği hesaba katılarak görünürlük ve yayın sırası yapılandırılır. Ücretsiz netlify.app adresinde HTTPS hazırdır. Özel alan adı satın almak isteğe bağlıdır. Netlify CLI yerelde netlify dev ve Functions testi için kullanılabilir. Bu aşamada kurulum ve gerçek GitHub bağlantısı yapılmadı. [Git desteği](https://docs.netlify.com/build/git-workflows/overview/) · [GitHub App izinleri](https://docs.netlify.com/build/git-workflows/repo-permissions-linking/) · [Otomatik build](https://docs.netlify.com/build/configure-builds/stop-or-activate-builds/) · [HTTPS](https://docs.netlify.com/manage/domains/secure-domains-with-https/https-ssl/) · [CLI](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/)

300 aylık kredi ekip projeleri arasında ortak. Üretim deploy’u 15, 1 GB trafik 20, 10.000 web isteği 2 ve 1 GB-saat Functions 10 kredi. Ön izleme olayının dağıtım bedeli yok, trafik ve çalışan kaynaklar ölçülebilir. Örnek ayda 4 üretim deploy’u, 5 GB trafik, 20.000 istek ve 1 GB-saat Functions **174 kredi**. Bu koşullarda başlangıç ve aylık maliyet **0 USD**. Tek başına 15 GB trafik bütün kotayı tüketir. I10’da ilk sayfa yükü bazı örneklerde yaklaşık 4 MB olduğundan medya trafiği izlenecek. Limit tükenirse ekip projeleri ve dağıtımlar duraklar, ziyaretçiler kesinti ekranı görebilir. Free kota yenilenmesini bekler veya ücretli yükseltme açıkça seçilir. Netlify Personal 9 USD/ay, Pro 20 USD/aydan başlar. Özel alan adı, ücretli yedekler, Supabase Pro, e-posta sağlayıcısı veya yapay zekâ kullanımı ek maliyet oluşturabilir. Alarm ve kota takibiyle birlikte ücretli plan ve otomatik yükleme kapalı tutulacak. [Tarifeler](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/billing-faq-for-credit-based-plans/) · [Duraklayan projeler](https://docs.netlify.com/manage/accounts-and-billing/billing/resume-paused-projects/) · [Functions](https://docs.netlify.com/build/functions/configuration/)

## İletişim ve Gmail

Netlify, Supabase ve Odak 10,5 Gmail hesaplarının kurulumu, sağlayıcı yetkilendirmeleri, Gmail API/OAuth kararı ve gerçek teslimat doğrulaması Faz 4 — Yayınlama kapsamındadır. Faz 2’de yerel PostgreSQL, taklit posta ve izole tarayıcı testleri kullanılır.

İki servis de Gmail bildirimi ve panelden gönderi erişimi sağlar. Netlify Forms doğrulanmış ve spam kayıtlarını ayırır, Gmail alıcısı aboneliği teyit eder. Aynı hosting hesabı, ayrı gönderim kotasının olmaması ve daha az veri işleyen sağlayıcı nedeniyle Netlify Forms önerilir. Formspree bağımsız hosting gerektiğinde avantajlıdır. Geçişte tek servis etkinleşecek.

Form algılama açıldığında statik form tanımı, alan isimleri, honeypot, URL-encoded gönderim ve mevcut alan hata/ön izleme davranışları birlikte sınanır. Başarılı HTTP cevabı, panelde doğrulanmış kayıt ve Gmail teslimatı üç ayrı kontroldür. İstemci doğrulaması atlanabilir. Katı sunucu alan doğrulaması veya özel veri kuralı gerekirse Forms ile doğrudan gönderim yeniden değerlendirilir ve kontrollü Function seçeneğine geçilebilir. Dosya eki açılmaz. Panel, CSV ve Gmail kopyaları silme kapsamına girer. [Netlify Forms kotası](https://docs.netlify.com/manage/forms/usage-and-billing/) · [Panel ve silme](https://docs.netlify.com/manage/forms/submissions/) · [Spam koruması](https://docs.netlify.com/manage/forms/spam-filters/) · [Bildirimler](https://docs.netlify.com/manage/forms/notifications/) · [Formspree limitleri](https://help.formspree.io/articles/account-management/account-limits/) · [Formspree reCAPTCHA](https://help.formspree.io/articles/form-and-project-settings/recaptcha-settings) · [Formspree gizliliği](https://formspree.io/legal/privacy-policy/)

Rezervasyon bildirimleri işlemle aynı transaction içinde kuyruğa yazılır. Başlangıçta sahte gönderici kullanılır. Ayrı onayla Gmail API üzerinden yalnız işletme Gmail kutusuna kısa kayıt referansı ve durum gönderilebilir. Google Cloud projesi ve en dar gmail.send OAuth yetkisi gerekir. OAuth doğrulaması, test ortamı token süresi, kota ve teslimat ayrıca sınanır. Zaman aşımı belirsizse tekrar göndermeden önce inceleme, kesin hatalarda sınırlı yeniden deneme uygulanır. Supabase’in Auth SMTP’si ekip adresleriyle ve iki ileti/saatle sınırlı. Yönetici hesabı kontrollü açılır. Canlı e-posta tabanlı kurtarma gerekiyorsa sağlayıcısı ayrıca seçilir. [Gmail OAuth](https://developers.google.com/workspace/gmail/api/auth/web-server) · [Gmail kapsamları](https://developers.google.com/workspace/gmail/api/auth/scopes) · [Kotalar](https://developers.google.com/workspace/gmail/api/guides/quotas) · [Supabase Auth SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

## Mimari

    Gizli GitHub → Netlify build → izin listeli ziyaretçi dosyaları
    Ziyaretçi → Netlify HTTPS → /api/availability ve /api/reservations
                                       ↓ doğrulama ve hız sınırı
                                  Netlify Functions → Supabase PostgreSQL
    Yönetici → Supabase Auth ve TOTP → yönetim Functions → yetkili DB işlemleri
    İletişim → Netlify Forms → panel ve doğrulanmış Gmail alıcısı
    Rezervasyon → bildirim kuyruğu → ayrıca onaylanmış Gmail API

Functions, TLS ve havuzlu bağlantıyla, sınırlı roller ve parametreli sorgularla erişir. Yönetim uçları JWT imzasını, issuer, audience, süreyi, MFA seviyesini ve etkin rol üyeliğini doğrular. Çerezli oturumda HttpOnly, Secure, SameSite ve yazma işlemlerinde CSRF kontrolü uygulanır. Panelde kayıt ve doluluk görünümü, tarih/kat filtreleri, onay, iptal, kapasite yönetimi ve taleplerin incelenmesi olacak. Yetki, her sunucu işleminde doğrulanır ve kritik değişiklikler olay kaydına girer.

| Taslak tablo | İçerik |
|---|---|
| areas, places | Kat, yer kodu, etkinlik, pozitif kişi kapasitesi ve isteğe bağlı kat üst sınırı. |
| reservations | UUID, yer, başlangıç/bitiş timestamptz, kişi sayısı, durum, geçici tutma sonu, benzersiz tekrar anahtarı ve istek özeti. |
| reservation_contacts | Kayıt referansı, isim, tek iletişim kanalı ve gerekirse kısa not. Ayrı erişim ve silme. |
| admin_memberships, reservation_events | Auth kimliği, etkin rol, işlem ve durum geçmişi. Olaylarda iletişim bilgisi tutulmaz. |
| notification_outbox | Benzersiz olay/kanal çifti, durum, deneme sayısı ve bir sonraki deneme zamanı. |

**Çakışma garantisi.** Veritabanı, Europe/Istanbul girdisini mutlak zamana dönüştürüp yarı açık zaman aralığı olarak değerlendirir. Transaction uygun yerleri kapasite/koda göre sıralayıp bekleyen kayıt yazar. GiST exclusion constraint, btree_gist ile aynı yer kimliği ve çakışan tstzrange aralığının bekleyen/onaylı iki kayıtta birlikte oluşmasını engeller. İkinci aynı anda gelen işlem alternatifi sınırlı tekrar veya savepoint ile dener. Alternatif yoksa 409 döner. Bir kat toplam kapasitesi de tanımlanırsa kat satırı kilitlenir ve kişi toplamı aynı işlemde doğrulanır. Süresi geçmiş tutmalar açık durum değişikliğiyle serbest kalır. Onay süresi geçmiş tutmayı diriltmez. İptal yer açar. Aynı anahtarla aynı isteğin tekrarı ilk sonucu döndürür, değişik gövdeyle kullanım reddedilir. Uygunluk ön izlemesi yazma garantisi vermez. [PostgreSQL aralıkları ve exclusion constraint](https://www.postgresql.org/docs/current/rangetypes.html)

## Güvenlik, KVKK ve riskler

- Anonim API yalnız özet uygunluk ve talep alımı sunar. Özel şema, varsayılan ret, sınırlı grants ve erişime açık tablolarda RLS uygulanır. Geniş Supabase secret anahtarı RLS’yi atlayabildiğinden olağan iş akışında sınırlı DB rolleri tercih edilir. TOTP ve yönetici yetkisi her hassas uçta doğrulanır. [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Anahtarlar](https://supabase.com/docs/guides/getting-started/api-keys) · [MFA](https://supabase.com/docs/guides/auth/auth-mfa)
- Sırlar Netlify ortam değişkeninde ve güvenli yerel ortamda tutulur. Free planda Functions’a özel kapsam seçimine güvenilmez. Bu özellik Pro ve üzeri olarak belgeleniyor. Üretim sırrı ön izleme, log, Git, netlify.toml ve paketlenmiş ön yüze girmez. Build çıktısı ve kaynak haritaları denetlenir. Ortam ayrımı, rotasyon ve iptal planlanır. [Functions ortam değişkenleri](https://docs.netlify.com/build/functions/environment-variables/)
- Spam için boyut/şema kısıtı, kısa tarih ufku, dağıtık hız sınırı, yönetici giriş kotası ve idempotency uygulanır. Demo testlerinde sentetik kayıtlar kullanılır. Hizmet durursa form güvenli hata ve yeniden deneme gösterir, başarı uydurmaz. Supabase duraklaması için demo öncesi durum kontrolü ve ücretsiz yedekleme için erişimi sınırlı mantıksal dışa aktarım ile geri yükleme testi planlanır.
- Canlıdan önce veri sorumlusu, veri işleyenler ve alt işleyenler, amaç, hukuki sebep, aydınlatma, veri sahibi başvuruları ve yurt dışı aktarım koşulları incelenir. Netlify Functions varsayılan bölgesi Ohio olarak belgeleniyor. DB, form, spam ve Gmail akışlarının bölgeleri ayrı doğrulanır. Saklama süresi veri türü ve işlemenin amacıyla belirlenir. Silme işi DB, form paneli, e-posta, export, log ve yedek döngülerini kapsar. IP gibi güvenlik verileri en az süreyle ve sınırlı erişimle işlenir. AB bölgesi seçimi aktarım incelemesini ortadan kaldırmaz. [KVKK yurt dışı aktarımı](https://www.kvkk.gov.tr/Icerik/2053/Yurtdisina-Aktarim) · [6698 sayılı Kanun](https://kvkk.gov.tr/SharedFolderServer/CMSFiles/13711235-abb6-4b17-9a6b-0a68c1ad86c5.pdf) · [Functions çalışma bölgesi](https://docs.netlify.com/build/functions/configuration/)
- Ders projesinde çalışan altyapı sentetik veriyle doğrulanacak. Ticari kullanım kararı, veriler, çalışma saatleri ve işletme koşulları kesinleştikten sonra ayrı alınacak. Gerçek talepleri kapalı tutmak için sunucu tarafında ayrı çalışma modu kullanılacak. [Yayın planı](deployment-plan.md)

## Faz 2 sırası ve hesaplar

1. **F2.02 — Yerel veri modeli.** SQL migration, örnek kapasite, eşzamanlı iki DB bağlantısıyla çifte atama testi, gece yarısı, bitiş/başlangıç eşitliği, kat kapasitesi, iptal ve tekrar gönderim. Bu adım yerelde hazırlanabilir.
2. **API ve yönetim.** Functions, ayrı test/prod yapılandırması, Supabase Auth, TOTP, yönetim paneli ve yetkisiz erişim testleri. Süresi dolan tutmalar ve geçici kesinti testleri.
3. **İletişim ve bildirim.** Netlify Forms geçişi, önce taklit yanıtlar, sonra izinli test teslimatları. Gmail API bağlantısı gerekiyorsa ayrıca onay.
4. **Yayın hazırlığı.** Dosya izin listesi, hassas yolların 404 testi, güvenlik başlıkları, kota alarmları, geri yükleme ve gerçek cihaz testleri. Yayın ve gerçek ticari talep kabulü için ayrı onay.
5. **İleri özellikler.** Gemini/OpenAI ileride yalnız sunucuda, kişisel iletişim bilgisi hariç ve dil anlama amacıyla kullanılabilir. Kapasite ve atama DB’de kalır. 3D galeri isteğe bağlı yüklenen bağımsız ön yüz bileşeni olarak planlanabilir.

**Hesap sahibine düşen işlemler** Netlify/Supabase hesabını açmak veya doğrulamak, GitHub App’e yalnız ilgili depo yetkisini vermek, yönetici için TOTP’yi kaydetmek ve işletme Gmail bildirim aboneliğini doğrulamak. Rezervasyon için Gmail API seçilirse Google Cloud OAuth iznini vermek gerekir. Codex yerel kurulum, migration, test, yapılandırma ve onaylanan dağıtımı yapabilir. Sırlar sağlayıcı ekranına güvenli biçimde girilir.
