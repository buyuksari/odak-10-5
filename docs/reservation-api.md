# F2.03 — Rezervasyon API’si

**Dal** `codex/faz-2`

**Durum** Yerel HTTP ve PostgreSQL doğrulandı. Faz 1 ön yüzü kendi simülasyonunu kullanıyor.

## API ne yapıyor?

API, tarayıcıdan gelen veriyi doğrulayan, yetkileri kontrol eden ve hangi veritabanı işleminin çağrılacağını belirleyen sunucu katmanıdır. Tarayıcı kat, tarih, saat, süre ve kişi sayısını gönderir. Masa seçimi SQL fonksiyonunda yapılır. PostgreSQL’in transaction ve GiST kısıtı, farklı cihazlardan gelen isteklerde de çakışmayı engeller.

    Ziyaretçi → aynı kökenli HTTP → ortak Request/Response işleyicisi
                                       ├─ sınırlı yer ayırma rolü → PostgreSQL
    Yönetici → doğrulanmış Auth JWT ────└─ ayrı yönetim rolü → üyelik kontrolü → PostgreSQL

Yerelde Node HTTP adaptörü aynı işleyiciyi çalıştırır. Netlify adaptörü modern Request/Response imzasını ve açık rota listesini kullanır. F2.03’te Netlify CLI veya uzak dağıtım gerekmedi. Yeni SQL fonksiyonları alan listesi, uygunluk, belirteç korumalı özet, tutma iptali ve yönetim rolü için dar girişler sağlar. Yönetim rolü doğrudan tablo erişimi almaz. [Netlify Functions API](https://docs.netlify.com/build/functions/api/)

## Uç noktalar

| Yöntem ve yol | İstek ve yetki | Başarılı yanıt |
|---|---|---|
| GET /api/areas | Gövde yok. Anonim erişim. | 200, etkin alanlar ve her alandaki en büyük etkin yer kapasitesi |
| POST /api/availability | Plan JSON’u. Anonim erişim. | 200, available true/false. Ön kontrol, yer garantisi yok. |
| POST /api/holds | Plan JSON’u ve 32 rastgele bayttan üretilmiş base64url Idempotency-Key. | 200, özet ve accessToken. Aynı anahtarla aynı plan mevcut kaydı döndürür. |
| DELETE /api/reservations/{reference} | Gövde yok. Bu kayda ait Bearer erişim belirteci. | 200, reference ve cancelled veya expired. Yalnız gönderilmemiş tutma iptali. |
| POST /api/reservations/{reference}/submit | Katılımcı dizisi içeren JSON ve bu kayda ait Bearer erişim belirteci. | 200, özet. pending, talebin yönetici onayını beklediğini gösterir. Süre dolmuşsa expired. |
| GET /api/reservations/{reference} | Gövde yok. Bu kayda ait Bearer erişim belirteci. | 200, kişisel bilgi içermeyen özet. |
| POST /api/admin/reservations/{reference}/confirm | Gövde yok. İmzalı Supabase JWT, authenticated ve aal2, etkin DB üyeliği. | 200, reference ve confirmed veya expired. |
| POST /api/admin/reservations/{reference}/cancel | Gövde yok. Onay ucuyla aynı yetki. | 200, reference ve cancelled veya expired. |

**Plan örneği** İstek alanları tam olarak aşağıdakiler. Türkiye saati, geçerli ISO tarihi ve HH:mm beklenir. Tarih en fazla yaklaşık 90 gün ilerde olabilir. Süre 30–480 dakika ve 30’un katı, kişi sayısı 1–12. PostgreSQL geçmiş başlangıç ve çalışma yeri kapasitesini tekrar kontrol eder. Masa kodu, durum veya fiyat kabul edilmez.

    {"area":"bir","date":"2026-12-10","time":"23:30","minutes":120,"party":6}

**İletişim örneği** İsim en çok 100 karakter. email basit adres biçiminde ve en çok 254 karakter. phone isteğe bağlı + ve 7–15 rakam. JSON istekleri en fazla 2048 bayt ve Content-Type application/json.

    {"participants":[{"name":"Sentetik Kişi","channel":"email","value":"test@example.invalid"}]}

**Özet örneği** Tarihler UTC ISO biçiminde döner. Arayüz bunları Europe/Istanbul saat diliminde göstermeli. expires_at, held ve pending için son işlem anıdır. Erişim belirteci yalnız tutma yanıtında ayrıca döner. Aşağıdaki örnek veri, aktif bir rezervasyon veya erişim bilgisi değildir.

    {"reference":"00000000-0000-4000-8000-000000000000","status":"pending","area":"bir","starts_at":"2026-12-10T20:30:00.000Z","ends_at":"2026-12-10T22:30:00.000Z","party_size":6,"expires_at":"2026-12-08T13:00:00.000Z"}

| HTTP | Anlam |
|---|---|
| 400 | Eksik, bilinmeyen veya hatalı biçimli alan, geçersiz JSON ya da tekrar anahtarı |
| 401 | Geçerli Bearer yok veya yönetici JWT doğrulanamadı |
| 403 | Yetkisiz köken, yönetici üyeliği yok veya MFA eksik |
| 404 | Alan veya kayıt bulunamadı. Yanlış belirteçle kayıt erişimi de aynı yanıtı döndürür. |
| 405 | Yöntem desteklenmiyor, Allow başlığı izinli yöntemleri verir |
| 409 | Uygun yer kalmadı, geçersiz durum geçişi veya farklı veriyle aynı anahtar kullanıldı |
| 413, 415 | Gövde fazla büyük veya medya türü desteklenmiyor |
| 422 | Geçmiş başlangıç veya kapasite yetersizliği |
| 429 | Hız sınırı, Retry-After ile |
| 503, 500 | Bağlantı/zaman aşımı sorunu veya beklenmeyen sunucu hatası |

    {"error":{"code":"no_available_place","message":"Bu aralıkta uygun yer kalmadı."}}

## Güvenlik ve çalışma ortamı

- Kullanıcıya verilen referans tek başına yetki sağlamaz. Tutma için istemci kriptografik rastgele Idempotency-Key üretir. Sunucu HMAC-SHA-256 ile ayrı erişim belirteci üretir. DB anahtarı belirtecin SHA-256 özetinden türetilir. Anahtar ve belirteçler URL’ye veya loga yazılmaz. İstemci tekrar anahtarını gizli tutar, aynı planı tekrar gönderirken yeniden kullanır. Yeni plan için yeni anahtar üretir. Anahtar döndürülürse önceden verilmiş erişim belirteçleri geçerli kalır, eski oluşturma isteklerinin aynı anahtarla kuyruğa alınması sürüm planı gerektirir.
- 15 dakikalık held ve 120 dakikalık pending ayarları korundu. Talep onaylanana kadar kesinleşmez. İptal ve süresi dolan kayıt uygunluğu serbest bırakır. Gerçek bir ticari işletme veya fiyat bilgisi etkinleştirilmedi.
- SQL değerleri parametreli. Etkin yönetici üyeliği PostgreSQL’de de kontrol edilir. Yönetim köprüsü ayrı bir bağlantıya verilir ve yalnız JWT doğrulayıcısını geçen kimliği alır. Tarayıcı doğrudan bu role erişmez. HTTPS Supabase JWKS için issuer, audience, imza, süre ve aal2 kontrol edilir. İmzalama anahtarı RS256 veya ES256 olmalı. Supabase’in eski simetrik imzalama modu bu tasarımın dışında. Yönetim kimlik doğrulaması yerel normal çalıştırmada varsayılan kapalıdır. [node-postgres parametreleri](https://node-postgres.com/features/queries) · [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa)
- Yanıtlar no-store. İzin verilmemiş Origin reddedilir. Programatik istemciler Origin olmadan çalışabilir. Tutma için dakikada IP başına altı, genel istek için doksan adet süreç içi sınır uygulanır. Sunucusuz örnekler arasında ortak sayaç değildir. Canlı onaydan önce dağıtık sınır, otomasyon engeli, zaman ufku ve aynı kullanıcı başına etkin tutma kotası birlikte tasarlanmalı. API, ham hata, SQL ayrıntısı veya kişisel bilgi loglamaz.
- Yerel mod yalnız loopback PostgreSQL adreslerine bağlanır. Supabase modu uzak bağlantıda sertifika doğrulamalı TLS kullanır ve ayrı yetki kapsamlı bağlantılar ister. Gerekirse doğrulanmış CA ortamdan sağlanır. Odak test verisi ve Auth taklidi canlı ortama taşınmaz. [node-postgres TLS](https://node-postgres.com/features/ssl)

## Paketler ve yerel çalıştırma

- **pg** bağlantı havuzu, SCRAM/TLS ve parametreli PostgreSQL sorguları. Alternatif olarak başka bir PostgreSQL sürücüsü kullanılabilir. CLI alt süreci sunucu ortamında havuz ve güvenli parametre desteğini zorlaştırır.
- **jose** imzalı Supabase JWT doğrulaması ve uzaktan JWKS. Alternatif Supabase SDK veya Auth ile doğrulama. Yalnız doğrulama gerektiğinden Supabase istemci SDK’sı eklenmedi.
- Node 22.18+ ve npm yeterli. Express, Netlify CLI ve ön yüz paketleri gerekmez. Kilit dosyası sürümleri sabitler. .env.example sır içermez, .env ve varyantları Git dışında tutulur.
- Yerel DB’de migration’lar sırayla uygulanır, örnek envanter için seed kullanılır. Uygulama bağlantısına yalnız odak_booking_writer yetkisi verilir. Yönetim bağlantısı ayrı ve isteğe bağlıdır. .env.example üzerinden .env hazırlanır, ODAK_TOKEN_SECRET için güvenli 32 baytlık rastgele hex değer üretilir. npm run api:dev loopback üzerinde varsayılan 8787’de çalışır. Hızlı kontrol GET /api/areas. Mevcut ön yüz için bu sunucuyu çalıştırma zorunluluğu yoktur.
- Atılabilir PostgreSQL’de PGHOST, PGPORT, PGDATABASE ve yetkili test kimliği tanımlanır. PGDATABASE odak_test_ ile başlamalı. Önce python database/tests/run.py, ardından npm run test:api çalıştırılır. Fixture, Auth rollerini yerelde taklit eder ve HTTP testleri için ayrı kısıtlı PostgreSQL kullanıcıları açılır.

## Test sonuçları

PostgreSQL 17.12 ve Node 26.14.0 ile mevcut SQL regresyonu ve HTTP entegrasyon grubu geçti. Entegrasyon grubu yerel HTTP sunucusuna istek yaptı. İzole PostgreSQL sunucusu testten sonra kapatıldı.

| Senaryo | Sonuç |
|---|---|
| Üç etkin alan, uygunluk, geçerli tutma ve talep | Geçti. Talep pending döndü. |
| Geçersiz veya eksik alan, yanlış e-posta, aşırı gövde, yöntem ve köken | Geçti. 400, 413, 405 ve 403 dönüşleri sınandı. |
| Geçmiş tarih, kapasite yetersizliği, dolu yer ve gece yarısı | Geçti. UTC yanıtı ve iki saatlik süre kontrol edildi. |
| Eşzamanlı iki farklı istemci | Geçti. Tek yer için bir 200 ve bir 409 döndü. Önceki SQL kilit testi de geçti. |
| Aynı planı ve formu tekrarlama, farklı veriyle aynı anahtar | Geçti. Yeni kayıt açılmadı, farklı istek 409 aldı. |
| Tutma iptali, tutma süresi ve yönetici onay süresi | Geçti. Süresi dolmuş taleplerin durumu expired döndü ve yer açıldı. |
| Referansla veya başka belirteçle okuma | Geçti. 401/404. Yetkili özet de iletişim bilgisi içermedi. |
| Yönetici onay ve iptal yetkisi | Taklit Auth ile geçti. Kimliksiz, yanlış, düşük MFA ve üye olmayan kimlik reddedildi. Etkin üyeyle onay ve iptal çalıştı. |
| Kapalı DB portu ve beklenmeyen DB hatası | Geçti. 503 ve 500, ayrıntısız Türkçe hata gövdesi. |

**Henüz doğrulanmamış koşullar** Gerçek Supabase JWT/JWKS anahtar ve TOTP akışı, canlı rol kurulumu, Supabase TLS/Supavisor ve barındırılan RLS. Netlify CLI, dağıtım ve çoklu örnek yük testi çalıştırılmadı. Kota tüketimi, yedekleme ve arka plan süre temizliği ayrıca değerlendirilecek.

## F2.04 için entegrasyon

Alan listesini okuyup ortak klasik/asistan taslağından planı göndermek, kriptografik tekrar anahtarını sürdürmek, tutma sonunu ve kalan süreyi erişilebilir göstermek, iletişimi yalnız submit’te iletmek ve pending/confirmed/expired ayrımını kullanıcıya açıkça göstermek gerekir. Simülasyon ve gerçek API modu açıkça ayrılır. Token oturum belleğinde tutulmalı ve yönetici işlemleri ziyaretçi akışına eklenmemeli. Kişisel veri veya ticari rezervasyon açılmadan önce canlı yetkilendirme, hız sınırı ve gizlilik kabul testleri yapılmalıdır.

## Katılımcılı talep gövdesi

Talep gönderimi, istekteki kişi sayısı kadar katılımcı içeren participants dizisi bekler. İlk katılımcı başvurandır. Öğe alanları name, channel, value ve isteğe bağlı alternate. alternate, ana kanal e-posta ise telefon, telefon ise e-postadır. Örnek: {"participants":[{"name":"Örnek Öğrenci","channel":"email","value":"ogrenci@example.invalid","alternate":"05550000000"}]}. Aynı istekte yinelenen değer 422, İstanbul takvim günlerinden herhangi birinde etkin başka talebe bağlı değer 409 döndürür. İptal ve süresi dolmuş talepler bu kontrolü engellemez. Katılımcı iletişimi ziyaretçi durum API’sinin yanıtında yer almaz.
