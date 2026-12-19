# F4.01 Supabase işletim notları

## Bağlantı ve yetki

15 Aralık 2026 tarihinde migration 001–013, Session pooler üzerinden önce geri alınan denemede, ardından tek işlemde uygulandı. Uygulama şemasındaki 17 tablonun tamamında RLS etkin. Migration ile yedekleme için 5432 numaralı Session pooler kullanılır. Ziyaretçi ve yönetici sunucu işlemleri 6543 numaralı Transaction pooler üzerinden sırasıyla `odak_visitor_login` ve `odak_admin_login` ile yürür. Bu giriş rollerinde yönetim ayrıcalıkları, RLS atlama, rol oluşturma ve veritabanı oluşturma yetkileri kapalıdır. Yalnızca mevcut `odak_booking_writer` ve `odak_admin_bridge` rollerinden ilgili olanını devralırlar. Bağlantılar sunucu sertifikasını ve ana makine adını doğrular. [Supabase bağlantı belgeleri](https://supabase.com/docs/guides/database/connecting-to-postgres)

Sunucu çalışma ayarları Git dışında tutulan `.env.supabase.runtime.local` dosyasındadır. Supabase Auth publishable anahtarı ayrı yerel profilde bulunur. Bu profiller yerel demoya yüklenmez. Üretim kurulumu sırasında ortam değişkenlerini sunucuda tanımla, gerçek HTTPS origin değerini kullan ve yayın öncesi yeniden doğrula.

## Envanter ve doğrulama

Kalıcı başlangıç envanteri 15 bahçe koltuğu, 30 kafe koltuğu, beş adet altı kişilik ortak masa, üç adet altı kişilik yapılandırılabilir toplantı odası ve 55 bireysel masadan oluşur. Takvim 7/24 açıktır. Bir rezervasyonun süresi en fazla 240 dakikadır. İki Transaction pooler bağlantısının aynı gece aralığında yarıştığı testte 15 kişilik talep kapasiteyi doldurdu ve ikinci işlem reddedildi. İki test isteğine ait kayıtlar temizlendi.

Yönetici olarak kullanılacak kişi Supabase Auth’da oluşturulur. Hesabına doğrulanmış TOTP faktörü kaydeder ve hesabın UUID’si yetkili kurulum sırasında `odak.admin_memberships` tablosuna eklenir. Uygulama Auth JWT imzasını JWKS üzerinden doğrular, ikinci faktör sonrasında `aal2` gerektirir ve etkin üyelik olmadan yönetici oturumu oluşturmaz. Üyelik kaldırılırsa mevcut oturum yönetici verisine erişemez. [Supabase TOTP belgeleri](https://supabase.com/docs/guides/auth/auth-mfa/totp)

Sentetik Auth hesabıyla gerçek JWT imzası, değiştirilmiş imzanın reddi, eksik TOTP ve üyelik reddi, yanlış origin reddi, gerçek TOTP ile giriş, güvenli oturum çerezi ve çıkıştan sonra çerezin reddi uygulama işleyicisinde doğrulandı. Geçici yönetici üyeliği ve test faktörü kaldırıldı. Bu kontrol uygulama işleyicisinin HTTPS kökenine göre ürettiği çerez başlıklarını kapsadı. Netlify üzerindeki tarayıcı oturumu yayın aşamasında sınanacak.

## Free plan ile yedek ve geri yükleme

- Uygulama şeması için PostgreSQL 17 araçlarıyla Session pooler üzerinden `pg_dump --format=custom --schema=odak --no-owner --exclude-table-data=odak.admin_sessions` kullan. CA ile `verify-full` uygula ve parolayı komut satırına yazma. Ardından `pg_restore --list` ile arşivi doğrula. Arşiv kişisel veri içerebileceğinden Git dışında ve şifreli saklanır.
- İlk şifreli arşiv Windows kullanıcı profilindeki `Odak105/supabase-backups` klasöründe. Windows DPAPI kullanıcı kapsamı aynı Windows hesabına bağlıdır. Cihaz kaybı senaryosu için ayrı ve erişimi kontrollü bir şifreli yedek saklanmalı, açma yöntemi sınanmalı.
- Arşiv kataloğu ve envanter veri girdisi `pg_restore --list` ile doğrulandı. İzole geri yükleme başlatılırken Windows üzerindeki `initdb` UTF-8 kodlama hatası verdi. Bu nedenle verinin ayrı bir veritabanına yüklenmesi henüz doğrulanmadı.
- Geri yüklemeyi yeni ve izole bir hedefte yap. PostgreSQL, `btree_gist`, gerekli roller ve Auth referansları hazır olmalı. Arşivi `pg_restore --exit-on-error --single-transaction --no-owner` ile yükle. Doğrulanmış roller yoksa yedeği uygulama verisi ve şema provası için `--no-acl` ile izole hedefe yükleyip erişim politikalarını ayrı kontrol et. Envanter sayıları, RLS, fonksiyon izinleri ve oturum yenileme davranışı doğrulandıktan sonra geçiş yap.
- Bu arşiv taşınabilir **uygulama şeması yedeğidir**. Yönetilen Supabase Auth kullanıcıları, MFA faktörleri ve proje ayarları için ayrı kurtarma planı gerekir. Kullanıcı UUID’leri Auth ile eşleşmeden üyelikleri geri yükleme. Başka bir projede aktif müşterilerle tam kurtarma öncesinde Auth ve proje ayarlarının taşınmasını ayrıca sına. [Supabase yedekleme belgeleri](https://supabase.com/docs/guides/platform/backups)
