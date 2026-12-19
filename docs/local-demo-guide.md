# F2.05.1 — Birleşik yerel demo

**Güncel başlatıcı.** `Yerel-Demo.cmd` dosyasını çift tıklayın. Başlatıcı 8813 portundaki Odak demosunu yeniden kullanır veya yerel PostgreSQL ile birlikte başlatır. Sunucu hazır olduğunda rezervasyon sayfası tarayıcıda açılır. Açılan terminal demo boyunca açık kalmalıdır. Bilgisayar yeniden başlatılırsa bağlantıyı açmadan önce başlatıcıyı tekrar çalıştırın. Git dışında tutulan .env.gemini.local dosyası Gemini pilotunu seçer. Dosya yoksa varsa yerel Groq profili kullanılır. İkisi de bulunamazsa taklit sağlayıcı açıkça etiketlenir.

## Aç ve dene

Bu çalışma yalnızca kendi bilgisayarında çalışır. Odak 10,5 henüz faaliyete geçmediği için denemelerde gerçek kişisel bilgi yerine örnek veri kullan.

1. Proje klasöründeki **Yerel-Demo.cmd** dosyasına çift tıkla. Açılan pencereyi demo boyunca açık tut. İlk çalıştırmada resmî taşınabilir PostgreSQL arşivi gerekirse indirilir ve SHA-256 doğrulanır. Windows hizmeti kurulmaz.
2. **Rezervasyon** sayfasını ve **Yönetim** panelini iki sekmede aç. Otomatik güncellemeyi izlemek için ekranları yan yana görünür tutabilir veya yönetim ekranını ayrı tarayıcı penceresine alabilirsin.
3. Yönetim paneline **yonetici@example.invalid** hesabıyla gir. Başlatma penceresindeki yerel demo parolasını kullan. Parola bu proje klasöründe Git dışında saklanır ve sonraki açılışlarda aynı kalır. Site yayını veya gerçek yönetici hesapları için geçerli değildir.
4. Rezervasyon sayfasında **Yerel veritabanı testi** yazdığını kontrol et. Bir kat, gelecekteki bir tarih ve saat, süre ve kişi sayısı seç. Yeri ayır. Örnek kişi adı olarak **Örnek Öğrenci**, e-posta olarak **ogrenci@example.invalid** gir. Özeti inceleyip talebi gönder. Odak Asistanı ile ilerliyorsan sohbet kartında planı onayla, katılımcı bilgilerini gir ve doğrudan talebi gönder. Klasik formu tekrar doldurman gerekmez.
5. Yönetim genel bakışında **Onay bekliyor** sayısına ve **Yaklaşan rezervasyonlar** listesine bak. Normalde sonraki sorguda görünür. Gerekirse **Yenile** düğmesini kullan.
6. Kayıt detayını aç ve talebi onayla. Ziyaretçi ekranında **Test rezervasyonu onaylandı** yazısını bekle veya **Durumu güncelle** düğmesine bas. İptali de aynı şekilde gözleyebilirsin.

| Ekran | Adres |
|---|---|
| Ana sayfa | [http://127.0.0.1:8813/](http://127.0.0.1:8813/) |
| Rezervasyon | [http://127.0.0.1:8813/rezervasyon.html](http://127.0.0.1:8813/rezervasyon.html) |
| Yönetim | [http://127.0.0.1:8813/admin/](http://127.0.0.1:8813/admin/) |

Tek komut kullanmak istersen proje klasöründe **node backend/launch-demo.mjs** aynı işi yapar. Test modu ve eski statik bağlantılar farklıdır. Tarayıcıda 8766 veya önceki 8790 bağlantıları yerine bu tablodaki adresleri kullan.

## Durdur ve temizle

Başlatma penceresinde **Ctrl+C** tuşlarına bas. Pencere kapanmadan önce sunucunun ve PostgreSQL’in durmasını bekle. Demo bu çalıştırmaya ait geçici veritabanını siler. Örnek envanterle temiz bir denemeye dönmek için dosyayı yeniden aç. Önceki proje dosyaları, Git ve diğer veritabanları bu işlemden etkilenmez. Pencere zorla kapanırsa temizleme tamamlanmayabilir. Proje klasöründen veri silmeye çalışma.

Otomatik testler **npm run test:sync** ile ayrı bir PostgreSQL çalışma klasöründe başlar. Test kayıtları açık inceleme demosuna yazılmaz. Test ve inceleme yalnız taşınabilir ikili dosya önbelleğini paylaşır.

## Neden ilk açılışta eşzamanlılık görünmüyordu?

8766 portu statik sunucuydu. Sayfaları açsa da /api/areas isteğinde 404 döndürüyordu. Önceki 8790 sunucusu yönetici API’sine ve yerel PostgreSQL’e erişiyordu. O sunucuda ziyaretçi bağlantısı özel mod parametresi olmadan tarayıcı simülasyonunu açıyordu. Bu iki yoldan oluşturulan örnek kayıt veritabanına ulaşmadığı için panelde görünmüyordu.

Birleşik sunucu 8813’de ziyaretçi HTML’sini, yönetim panelini ve iki API yolunu aynı kökende sunuyor. Rezervasyon sayfasını veritabanı kipinde sunucu işaretliyor. Ziyaretçi ve yönetim ayrı, dar yetkili DB rolleriyle aynı PostgreSQL veritabanını kullanıyor. Çerezlerin yolları ayrıdır. Yönetim oturumu ziyaretçi kaydını okumak için erişim belirteci yerine geçmez.

## Güncelleme yöntemi

Supabase Realtime, uzak sağlayıcı ve kanal yetkisi gerektirir. SSE/WebSocket yerelde hızlı olsa da uzun açık bağlantılar, yeniden bağlanma ve dağıtım uyumu ekler. Bu aşamada mevcut HTTP API ile **12 saniyelik kontrollü sorgulama** kullanılıyor. Panel yalnız genel bakış, rezervasyonlar ve takvimi otomatik günceller. Açık detay veya odaklanan kayıt eylemi sırasında arayüz yerinden oynamaz. Ziyaretçi yalnız bekleyen/onaylı talebinin durumunu sorgular. Gizli sekmelerde otomatik sorgu gönderilmez ve sekme tekrar görünür olunca kontrol yapılabilir. Son başarılı güncelleme ve manuel yenileme düğmesi ekranda bulunur. Güncellemeler anlık bağlantı değildir. Yayında aktif oturum başına üst sınır, dağıtık istek sınırlaması ve daha seyrek sorgu aralığı yeniden değerlendirilmeli. [Sayfa Görünürlüğü API’si](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) · [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes) · [Netlify kredi modeli](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/billing-faq-for-credit-based-plans/)

## Test ve teslim

Chrome ve izole PostgreSQL 17.12 üzerindeki uçtan uca testte iki bağımsız tarayıcı oturumu kullanıldı. Aynı saat için çakışan talep reddedildi ve veritabanında tek etkin kayıt kaldı. Yönetici iptalinden sonra aynı saat yeniden ayrılabildi. Veritabanında onay ve iptal olayları doğrulandı. Yönetici oturumu ziyaretçi kaydına, ziyaretçi oturumu yönetim verilerine erişemedi. Yönetim görünümünde 320, 390, 768, 1024 ve 1440 px genişliklerde yatay taşma görülmedi.

| Önceki oturumdaki ölçüm | Ekrana yansıma |
|---|---:|
| Yeni talebin yönetimde görünmesi | 11,18 sn |
| Yönetici onayının ziyaretçide görünmesi | 0,36 sn |
| Yönetici iptalinin ziyaretçide görünmesi | 11,64 sn |

Ölçümler tek koşuya ait. Gecikme, işlemin 12 saniyelik sorgu döngüsünün hangi anına denk geldiğine bağlı. En son sürümün sonuçları [Faz 2 denetimine](phase-2-audit.md) kaydedildi.

Yönetici panelinde orijinal logo, kompakt giriş, parola göster/gizle, ikonlu yan gezinme, yönetici oturum bilgisi, özet kartları, doluluk çubukları ve metinli durum etiketleri kullanıldı. Frontend Design ve Design DNA form/yönetim hiyerarşisi ile marka tokenlarını yönlendirdi. UI UX Pro Max görünür yükleme ve durum geri bildirimi için kullanıldı. Modern Web Guidance arka planda gereksiz çalışmayı önleme ilkesine rehberlik etti.

**Yayın öncesi** Gerçek Supabase Auth, TLS/Netlify çerezleri, dağıtık kota, yayın trafiği, Firefox/Safari ve ekran okuyucu henüz doğrulanmadı. Demo hesap sağlayıcısı Netlify çalışma kipinde kapalıdır. Bu rehberdeki parola gerçek hesap veya veritabanı parolası değildir.

## Yönetim hesabı ve sohbetten rezervasyon

Demo parolası önceden her başlatmada yeniden üretiliyordu. Başlatıcı açık sunucuyu yeniden kullandığında güncel parola da gösterilmiyordu. Parola artık bu çalışma klasörünün Git dışında tutulan yerel ayar dosyasında aynı kalıyor. Yönetim oturumu, kimlik doğrulama ve yetkilendirme akışları korunuyor. Chrome’da yanlış parola 401, doğru parola, yenileme sonrası oturum, çıkış sonrası 401 ve ayar dosyasına HTTP 404 doğrulandı.

Gemini'nin doğrulanmış taslağı sohbet kartında gün ve saat, alan, süre ve kişi sayısıyla sunuluyor. Kullanıcı onayından sonra mevcut API uygunluğu yeniden denetliyor ve geçici yeri ayırıyor. AI yönteminde katılımcı adımından doğrudan talep gönderiliyor. Klasik form ayrı kaldı ve katılımcı bilgileri model isteğine eklenmiyor.

Gerçek Gemini ve Chrome'da kahveyle sessiz alanda çalışma, altı kişilik özel oda, alan/saat değişikliği ve gece rezervasyonu doğrulandı. Alan/saat değişikliği ve 23.00–02.00 planı iki ayrı ziyaretçi oturumunda talep ve yönetici onayı aşamalarını tamamladı. İlk kahve denemesi, sonradan katılım ve tek mesaj denemelerinde modelin açık süreyi tekrar sorduğu veya taslağa aktaramadığı görüldü. Odaklı kahve ve toplantı odası tekrarı geçti. 320, 390 ve 1440 px'de yatay taşma görülmedi. Taklit ağ kesintisinde mesaj korundu, yeni sohbet uyarısı reddedildiğinde silinmedi. Klasik rezervasyon kuralları regresyonu ve on hedefli test geçti.
