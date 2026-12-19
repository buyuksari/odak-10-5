# F2.02.1 — Veritabanı tasarımı ve PostgreSQL doğrulaması

**Dal** codex/faz-2
**Ön yüz referansı** v1.0.0-frontend (bc1db80)
**Ortam** Windows üzerinde taşınabilir PostgreSQL 17.12 ve sentetik testler

## Tasarım

Mevcut js/reservation-data.js örnek kat ve yerleri kapasiteye göre eliyor ve ilk çakışmasız yeri buluyor. js/reservation.js sonucu sekme belleğinde saklıyor. Veritabanı tasarımı bu davranışı merkezi kayda taşıyor. Aynı işlemi birden fazla bağlantı kullandığında yer ayrımını PostgreSQL yönetir. Klasik form ve ilk kural tabanlı asistanın kodu değişmedi. Alternatif saat ve kat önerisinin API’ye taşınması sonraki aşamaya ait.

    AREAS 1 ── N PLACES 1 ── N RESERVATIONS
                                   ├── 0..1 RESERVATION_CONTACTS
                                   └── N RESERVATION_EVENTS
    AUTH.USERS 1 ── 0..1 ADMIN_MEMBERSHIPS
    AUTH.USERS 1 ── N RESERVATION_EVENTS (aktör isteğe bağlı)

Bir yer, bir rezervasyona bütünüyle ayrılan masa veya çalışma noktasıdır. Kapasite o yerin alabileceği en büyük grup sayısıdır. Bir grubu birden fazla masaya bölme veya bir masayı farklı talepler arasında paylaşma bu modelde kapsam dışıdır. Kat toplamı etkin yerlerden türetilir. Bunlardan bağımsız bir bina/kat üst sınırı onaylanırsa ileride kat kilidi altında ayrıca uygulanmalıdır.

## Veri sözlüğü

| Tablo | Sütunlar ve anlamları |
|---|---|
| areas | id integer identity PK, code benzersiz kısa text, name text, floor_number smallint, active boolean. Zemin 0, birinci 1, ikinci 2. |
| places | id integer identity PK, area_id integer FK, code benzersiz text, capacity smallint 1–12, active boolean. |
| reservation_settings | Tek etkin satır, checkout_minutes ve approval_minutes. Varsayılanlar 15 ve 120 dakika. Ayarlar veritabanı operatörüne açık. Süre değişiklikleri yeni geçişlere uygulanır. |
| reservations | id UUID PK, request_id benzersiz UUID, place_id integer FK, starts_at ve ends_at timestamptz, party_size smallint 1–12, status enum, created_at, hold_until ve submitted_at timestamptz. submitted_at yalnız talep gönderildiğinde değer alır. Başlangıç kayıt anından sonra olmalı. Süre 30–480 dakika aralığında ve 30’un katı. |
| reservation_contacts | reservation_id UUID PK ve FK, full_name text, channel text (email veya phone), contact_value text. Tek iletişim kanalı. E-posta biçim denetimi, telefon için isteğe bağlı + ve 7–15 rakam. Kayıt silinirse iletişim satırı da silinir. |
| admin_memberships | user_id UUID PK ve auth.users FK, active boolean. Yönetim rolü sağlayıcı hesabının varlığına ve etkin üyeliğe bağlı. |
| reservation_events | id bigint identity PK, reservation_id UUID FK, from_status ve to_status enum, actor_id UUID nullable FK, occurred_at timestamptz. Kullanıcı silindiğinde aktör boşaltılır. |

Örnek envanter Z-01/02 için 2 ve 4, G-01/02 için 4 ve 6, S-01/02 için 1 ve 1 kişidir. Bunlar işletme kapasitesi veya çalışma saatleri olarak kullanılmaz. Envanter farklılaşırsa üretim verileri ayrı migration ve doğrulama ile değiştirilir.

## Yer atama ve işlem geçmişi

1. İstek masayı veya çalışma noktasını seçmez. Kat, yerel tarih/saat, süre, kişi sayısı ve tekrar anahtarı alınır. İstanbul yerel zamanı PostgreSQL tarafından timestamptz değerine dönüştürülür. 23.30’da başlayan iki saatlik plan ertesi gün 01.30’da biter.
2. Tekrar anahtarı ve kat satırı transaction kapsamında kilitlenir. Uygun yerler kapasite, ardından kod sırasına göre denenir. Aynı yaratma isteği aynı kaydı verir. Aynı anahtarın farklı bir planla kullanılması reddedilir.
3. İlk işlem yalnız geçici tutma ve olay kaydını yazar. Kullanıcı tamamlarken ayrı gönderim işlevi tutmanın plan kimliğini ve sunucuya ait gizli tekrar anahtarını doğrular. İletişim satırı, yeni süre, durum ve olay birlikte kaydedilir. Aynı bilgilerin tekrar gönderimi mevcut durumu döndürür. Değişik iletişim bilgileriyle tekrar gönderim reddedilir.
4. Aynı yer kimliği ve kesişen tstzrange değerini birlikte engelleyen GiST exclusion constraint son garantidir. Aralık [başlangıç, bitiş) olduğu için bir kaydın tam bitişinde yenisi başlayabilir. Aynı kat işlemleri sıraya girer. Farklı katlar bağımsız işlem yapabilir.

| Başlangıç | İşlem | Sonuç ve kapasite |
|---|---|---|
| Yeni plan | Otomatik atama | held. Kullanıcının işlemi tamamlaması için varsayılan 15 dakika. |
| held | Kullanıcı talebi gönderir | pending. Yönetici onayı için gönderimden itibaren varsayılan 120 dakika. |
| pending | Yetkili onay | confirmed. Başlangıç–bitiş aralığı ayrılmış kalır. |
| held, pending veya confirmed | Yetkili iptal | cancelled. Yer aynı işlemde serbest kalır. |
| Süresi geçmiş held veya pending | Sonraki atama veya durum değerlendirmesi | expired. Yer serbest kalır, kayıt yeniden onaylanamaz. |

Geçici ve onay süreleri rezervasyonun başlangıcından ileri taşamaz. 15 dakika kullanıcıya formu tamamlama süresi, 120 dakika ise öğrenci projesi için değiştirilebilir onay varsayımıdır. Gerçek işletme yanıt taahhüdü değildir. Aynı kattaki sonraki başarılı atama, süresi dolan satırları günceller ve eski durumuyla olay geçmişine yazar. Başarısız işlemin temizliği geri alınır ve sonraki istekte tekrar denenir. Arka plan temizleme işi bu aşamada eklenmedi. Liste ve uygunluk uçları süreyi dikkate almalı. [PostgreSQL aralık türleri](https://www.postgresql.org/docs/current/rangetypes.html)

## Erişim, saklama ve silme

- odak özel şeması Data API’nin açık şema listesine eklenmemeli. Anonim rol şemaya erişemez. authenticated rolünün okuma yetkisini RLS, etkin yönetici üyeliği ve aal2 MFA koşulu ile filtreler. Üye olmayan kullanıcı için rezervasyon ve iletişim satırları görünmez. Yönetici bile tablolara doğrudan INSERT, UPDATE veya DELETE yapamaz. Durum değişikliği denetimli işlev ve işlem geçmişiyle yapılır.
- odak_booking_writer giriş yapamayan yetki rolüdür. Yalnız yer tutma ve talep gönderme işlevlerini çağırabilir, tablolardan veri okuyamaz. Sonraki aşamada Netlify Function’a kısa kapsamlı ayrı DB kimliği tanımlanacak. Parola veya Supabase secret tarayıcıya, Git’e, test çıktısına ve loga gitmez. Sunucu, PostgreSQL hata ayrıntılarını ziyaretçiye iletmeden güvenli yanıt koduna dönüştürür.
- Görevleri ayırmak için kullanıcı kimliği Auth’ta, rezervasyon ve iletişim özel şemada, olay geçmişi iletişim alanları olmadan tutulur. Yetkili silme işi saklama sonu gelen iletişim satırını ayrı kaldırabilir. Artık gerekli olmayan rezervasyon silinirse iletişim ve olay kayıtları FK ile birlikte gider. Saklama süreleri ve istisnalar canlı kullanım öncesi onaylanacak. Yedek, e-posta ve dışa aktarımlar da silme sürecine dahil edilecek. Bu aşamada gerçek kişisel veri veya otomatik silme görevi yok. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

## PostgreSQL 17.12 gerçek test sonuçları

Bilgisayarda kullanılabilir PostgreSQL, Docker veya kurulu WSL bulunmadı. PostgreSQL’in Windows sayfasının yönlendirdiği EDB taşınabilir ZIP arşivi indirildi, resmî SHA-256 özetiyle doğrulandı ve kullanıcı geçici dizinine açıldı. Her koşu için yeni cluster ve ayrı sentetik veritabanı oluşturuldu. Sunucu yalnız 127.0.0.1 üzerinde, geçici bir portta ve rastgele parola ile SCRAM kullanarak çalıştı. Koşu bitince kapatıldı. Windows hizmeti veya kalıcı PATH ayarı oluşturulmadı. [PostgreSQL Windows arşivi](https://www.postgresql.org/download/windows/) · [EDB ikili dosyaları](https://www.enterprisedb.com/download-postgresql-binaries)

| Senaryo | Gözlem | Sonuç |
|---|---|---|
| Migration, seed, ilişki ve kapasite kısıtları | İki migration uygulandı. Geçersiz kat FK’sı ve sıfır kapasite reddedildi. | Geçti |
| Otomatik atama ve yetersiz kapasite | Altı kişiye G-02 atandı. İki kişiye tek kişilik sessiz yer atanmadı. | Geçti |
| Aynı masaya çakışma | Atama fonksiyonu çakışmayı reddetti. Doğrudan INSERT de GiST kısıtından geçemedi. | Geçti |
| Paralel iki rezervasyon | A bağlantısı G-02’yi açık işlemde tuttu. B kilit zaman aşımına düştü. A commit ettikten sonra B yeniden denedi ve no_available_place aldı. | Geçti |
| Eşit bitiş-başlangıç ve gece yarısı | 23.30–01.30 girişinin ertesi güne taşması ve aynı yerin 01.30’dan itibaren yeniden ayrılması doğrulandı. | Geçti |
| Geçmiş tarih | Geçmiş gün reddedildi. | Geçti |
| Geçici tutma ve süresinin dolması | İlk kayıtta 15 dakikalık süre ve iletişim satırının yokluğu doğrulandı. Süresi geçmiş yer yeniden atanabildi ve held → expired olayı oluştu. | Geçti |
| Talep ve yönetici onayı | Ayar 45 dakikaya çekildiğinde pending süresi 45 dakika oldu. Pending yer tuttu. Onay süre dolmadan çalıştı, süresi dolmuş onay expired döndürdü. | Geçti |
| Geçersiz geçiş, yanlış anahtar ve tekrar istek | Gönderilmemiş tutma onaylanmadı. Yanlış anahtar reddedildi. Aynı plan ve aynı gönderim tekrarı yeni kayıt üretmedi. | Geçti |
| İptal | Onaylı kaydın iptalinden sonra aynı yer aynı zaman aralığında tekrar atanabildi. | Geçti |
| Yetkisiz erişim ve iletişim | Anonim şema erişimi yok. Üye olmayan authenticated iletişim/rezervasyon okuyamıyor ve yazamıyor. Servis rolü iletişimi doğrudan okuyamıyor. Taklit aal1 onay veremedi, etkin yönetici ve taklit aal2 gerekli erişimi aldı. | Yerel PostgreSQL’de geçti |

İlk tam PostgreSQL koşusunda SQL yürütme hatası veya başarısız assertion görülmedi. Bu aşamada yapılan değişiklikler durumları, iki ayrı süreyi ve iletişim kaydının zamanını ayrıştırdı. Önceki aşamanın çalıştırılmamış sonuçları yukarıdaki gerçek koşuyla güncellendi.

## Açık riskler ve doğrulanmamış davranışlar

- Auth fixture yalnız PostgreSQL’deki auth.uid ve auth.jwt çağrılarını taklit eder. Gerçek Supabase JWT imzası, token yenileme/iptali, TOTP kayıt ve kurtarma, barındırılan rollerin sahipliği ve PostgREST üzerinden RLS kapsamı doğrulanmadı.
- Geçici tutma anahtarının tahmin edilemezliği, kullanıcı oturumuna bağlanması, hız sınırı ve dokunulmamış bir tutmayı kötüye kullanarak kapasiteyi tüketmeye karşı API önlemleri sonraki aşamanın kabul şartlarıdır.
- Uzun süreli yük ve farklı katlarda eşzamanlı işlemler stres testine girmedi. Zamanlanmış temizlik, veri silme, bildirim ve üretim maliyetleri bu doğrulamanın dışındadır.

Tekrar çalıştırmak için yalnız yerel ve boş bir odak_test_ veritabanına işaret eden PGHOST, PGPORT, PGUSER ve PGDATABASE sağlanır. Yetkili test kullanıcısı ve btree_gist içeren psql ile python database/tests/run.py çalıştırılır. Test aracı Auth taklidini yalnız atılabilir veritabanına uygular.
