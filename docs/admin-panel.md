# F2.05 — Güvenli yönetici paneli

**Dal** codex/faz-2
**Kapsam** Yerel PostgreSQL ve sentetik yönetici hesabı. Onay veya iptal test kaydını değiştirir.

## Ekranlar ve veri akışı

- **Giriş ve çıkış** E-posta ve parola ile giriş. Barındırılan sağlayıcı için kayıtlı TOTP faktörüne yönelik ayrı doğrulama adımı var. Kullanıcı kaydı ve faktör kaydı ekranı bu panele dahil değil. Çıkış DB oturumunu siler, çerezleri geçersiz kılar.
- **Genel bakış** Bugünkü talepler İstanbul gününde gönderilenlerdir. Durum sayaçları bütün kayıtlar üzerinden ve süre dolumu hesaba katılarak ayrı hesaplanır. Yaklaşan liste ilk sekiz bekleyen veya onaylı kaydı gösterir. Kat doluluğu ekranda yazılı İstanbul saatinde, zaman aralığı o anı içeren etkin tutma, bekleyen veya onaylı kayda ayrılmış **yer sayısı / aktif yer sayısı**. Yer başına kişi kapasitesi ayrı envanter bilgisidir.
- **Rezervasyonlar** Tarih, kat, yer, durum ve referans filtreleri. Referans girilirse tarih aralığından bağımsız arama yapılır, diğer seçili filtreler geçerli kalır. Detay ve iletişim yalnız yetkili oturumla yüklenir. Onay ve iptal için ikinci bir onay adımı var. Yerel ziyaretçi ekranı aynı kayıt kimliği için durum güncellemesiyle sonucu alır.
- **Takvim** Türkiye saatiyle başlangıç sırasına göre günlük veya yedi günlük görünüm. Gece yarısını aşan kayıt iki günün listesinde de görünür. Açıklamalı durumlar renkten bağımsız. Mobilde satırlar alan etiketleriyle listeye dönüşür.
- **Alan ve kapasite** Aktif/pasif yerler, yeni yer, yer kodu, kişi kapasitesi ve kat bakım durumu. Aktif tutması, bekleyen veya gelecekteki onaylı rezervasyonu olan yerde kod değişikliği, kapasite azaltma ve pasifleştirme engellenir. Kat bakımına geçiş aynı kayıtları gözetir. Silme işlemi bulunmaz.
- **Sistem ayarları** Geçici tutma 1–60, yönetici onay süresi 1–10.080 dakika. Başlangıç değerleri 15 ve 120. Değişiklik bundan sonra oluşturulan tutma veya gönderilen taleplerde kullanılır. Önceden kaydedilmiş bitiş saatleri korunur.
- **İşlem geçmişi** Rezervasyon kararları, yer ekleme/düzenleme, kat durumu ve ayar değişikliğinde zaman, aktör UUID’si, olay türü ve hedef kaydedilir. İletişim bilgisi, parola, token veya oturum özeti gösterilmez.

    /admin/ → /api/manage → sunucu oturumu ve etkin yönetici üyeliği
                                  ↓ kısıtlı yönetim rolü
                           PostgreSQL işlevleri ve olay kayıtları
                                  ↓
      ziyaretçi durum sorgusu → aynı rezervasyonun güncel sonucu

## API

Tüm yollar /api/manage ile başlar. Başarılı çağrılar 200 JSON döndürür. Yazma isteklerinde aynı Origin zorunludur. Oturum ve hata yanıtları önbelleğe alınmaz.

| Yöntem ve yol | İstek ve yanıt |
|---|---|
| POST /login, POST /mfa | E-posta/parola, gerekirse altı haneli TOTP. Başarıda erişim belirteci yerine oturum çerezi. |
| GET /session, POST /logout | Geçerli oturumu sorgula veya iptal et. |
| GET /overview | İstanbul günündeki talepler, durum sayaçları, doluluk ve yaklaşan kayıtlar. |
| GET /reservations | date, days (1/7), area, place, status ve reference filtreleri. En fazla 250 kayıt. |
| GET /reservations/{reference} | Yetkili kayıt detayı ve varsa iletişim bilgileri. |
| POST /reservations/{reference}/confirm, /cancel | Durumu transaction içinde değiştirir ve sonucu döndürür. |
| GET /inventory | Katları ve çalışma yerlerini listeler. |
| POST /places, PATCH /places | Yer ekleme ve kod, kapasite, etkinlik bilgisi güncelleme. |
| PATCH /areas | Katın aktif veya bakımda olması. |
| GET /settings, PUT /settings | Süre ayarlarını okuma ve değiştirme. |
| GET /history | Son 100 yönetim olayı. |

400 alan hatası, 401 eksik veya süresi bitmiş oturum, 403 yetki veya köken reddi, 404 görünür kayıt yok, 409 durum/kapasite çakışması, 429 hız sınırı, 500/503 hizmet hatası. API, e-posta veya SQL ayrıntısını hatada açığa çıkarmaz.

## Yetki ve veritabanı

- 005_admin_panel.sql oturum özetleri ve yönetim olayları için iki RLS etkin tablo ekler. Yönetim işlevlerine yalnız odak_admin_bridge rolü erişir. Anonim, authenticated ve ziyaretçi yazma rolü bu işlevlere erişemez. Etkin üyelik oturum sorgusunda ve yönetim işleminde tekrar kontrol edilir.
- Sunucunun rastgele oturum değerinin yalnız SHA-256 özeti veritabanına yazılır. HttpOnly, SameSite=Strict ve barındırılan kipte Secure çerez kullanılır. Oturum en fazla 30 dakika ve sağlayıcı erişim süresine bağlıdır. Çıkış sunucu kaydını siler. Üyeliği kapatmak bir sonraki isteği engeller.
- Yerel sağlayıcı yalnız loopback, local kip, example.invalid test e-postası ve açık sentetik ayarlarla çalışır. Netlify işlevi local kipte kapalıdır. Barındırılan akış Supabase parola uç noktası, doğrulanmış TOTP faktörü ve imzalı JWT denetimi kullanacak şekilde hazırlandı. TOTP aşamasındaki kısa ömürlü veri şifreli HttpOnly çerezde saklanır. İmzalı erişim belirteci doğrulaması ile yerel parola taklidi farklı sağlayıcılardır.
- Onay, iptal ve envanter değişiklikleri rezervasyonların da kilitlediği kat satırını kullanır. İki yönetici aynı kaydı aynı anda onaylamaya çalıştığında ilki başarılı olur, ikincisi geçersiz geçişle reddedilir. İletişim detayları liste ve takvim yanıtında bulunmaz.
- CSRF için Origin denetimi ve Strict çerez. XSS yüzeyini azaltmak için değerler textContent üzerinden yazılır. SQL değerleri parametrelidir, işlem adı API ve SQL’de sınırlandırılır. Canlı HTTPS üzerinde CSP, tıklama kaçırmaya karşı frame-ancestors, güvenlik başlıkları, dağıtık saldırı/kota önlemleri, oturum iptali ve gerçek MFA akışı ayrıca doğrulanacak.

## Tasarım ve skill katkıları

Frontend Design ziyaretçi sayfasının sinematik dilini yönetim ekranına taşımadan sade bir veri hiyerarşisi kurmaya yardımcı oldu. Design DNA Fraunces başlık, Manrope gövde ve mevcut renk tokenlarını korudu. UI UX Pro Max mobil liste, hedef boyutu ve durum mesajları için kullanıldı. Modern Web Guidance tablo başlıklarını, mobil etiketleri ve semantik öğeleri kontrol etmek için kullanıldı.

## Gerçek testler

PostgreSQL 17.12, yerel HTTP ve Chrome ile yönetim akışı sınandı. İlk koşuda yönetim test verisi önceki ziyaretçi senaryosunun zamanına denk geldi. Yönetim testleri farklı bir tarihe taşındı. İlk giriş denemelerinde Headers değerleri ve birden fazla Set-Cookie yerel HTTP adaptöründe kayboluyordu. Başlıklar korunacak şekilde düzeltildi. Son yönetim testinde aşağıdaki kontroller geçti.

| Test | Sonuç |
|---|---|
| Giriş, yanlış parola, etkin olmayan üyelik ve çerez | Sentetik hesapla geçti. Sağlayıcı barındırılan kipte yerel kimliği kabul etmedi. |
| Oturum süresi ve çıkış | Süresi dolan DB oturumu tekrar girişe yönlendirdi. Çıkış sonrası eski çerez reddedildi. |
| Liste, referans filtresi ve iletişim detayı | Yetkili kayıt gösterildi. Yetkisiz ziyaretçi detay alamadı. |
| Onay, iptal, süresi dolmuş kayıt ve eşzamanlı onay | Ziyaretçi aynı kaydın yeni durumunu aldı. İki onaydan biri 200, diğeri 409. Süresi dolan kayıt onaylanmadı. |
| Envanter ve ayarlar | Yer ekleme/düzenleme geçti. Etkin kaydı olan yerin azaltılması ve katın bakıma alınması reddedildi. Ayarlar yazıldı, mevcut bitiş saati korundu, geçersiz süre reddedildi. |
| Geçmiş, CSRF ve hata | Yönetim olayları oluştu. Farklı Origin yazma isteği reddedildi. Gerçek DB giriş hatası ayrıntısız 500 döndürdü. |
| Takvim ve responsive düzen | Haftalık listede gece yarısını aşan rezervasyon iki gün görünür oldu. 320, 390, 768, 1024, 1440 px genişliklerinde yatay taşma görülmedi. Mobil menü Enter ve Escape ile sınandı. |

**Canlı doğrulama bekleyenler** Supabase parola/TOTP, gerçek imzalı JWT, barındırılan RLS, Netlify güvenlik başlıkları ve çerez davranışı, sağlayıcı iptalinin panel oturumuna zamanında yansıması, dağıtık hız sınırı, gerçek cihazlar, Firefox/Safari ve ekran okuyucu. Yoğun veride 250 kayıt üstü için sayfalama değerlendirilmeli. Geçmiş yer kodu ayrı bir anlık görüntü olarak saklanmadığından, geçmiş kayıtlar yerin güncel kodunu gösterebilir.

## Ön izleme

Yerel sentetik panel: http://127.0.0.1:8790/admin/
E-posta: yonetici@example.invalid
Yerel demo parolası yalnızca çalışan ön izleme oturumunda tanımlanır.

Masaüstü ve mobil yönetici ekranları yerel test çıktısı olarak üretilir. [Son denetim sonuçları](phase-2-audit.md)
