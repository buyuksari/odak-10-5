# Odak 10,5 yayınlama planı

**Durum** Faz 1 ve Faz 2’nin yerel geliştirmesi tamamlandı. Yerel sürüm `v2.0.0-local` ile kayıtlıdır. Canlı servis kurulumu ve canlı güvenlik testleri Faz 4 — Yayınlama kapsamındadır.
**Öncelikli platform** Netlify Free, Functions ve Forms. Rezervasyon verisi ve yönetici kimliği için Supabase PostgreSQL ve Auth. Ayrıntılar [teknik mimaride](technical-architecture.md).

## GitHub ve dağıtım

1. Mevcut kişisel GitHub deposu gizli kalır. Onay sonrası Netlify GitHub App’e yalnız odak-10-5 deposu izni verilir. İlk import dağıtım tetikleyebileceğinden bağlamadan önce hedef dal ve görünürlük kontrol edilir.
2. Yerelde altı HTML sayfası ve kullanılan CSS, JavaScript, görseller, fontlar, font lisansları, favicon ve yeni hero videosu için açık bir izin listesi hazırlanır. Build yalnız bu listedeki kaynakları ayrı bir yayın klasörüne kopyalar. Functions kaynakları ayrı dizinden paketlenir.
3. README, istemler, docs, testler, ekran görüntüleri, maketler, kullanılmayan arşiv medya, kaynak haritaları, .env, .git, .agents ve yerel ayarlar ziyaretçi çıktısına girmez. Dosya manifesti ve yasaklı yollar test edilir. Çıktı önce yerel sunucuda, yayın onayından sonra doğrudan HTTPS istekleriyle kontrol edilir.
4. Yerel test ve izinli deneme dağıtımından sonra gözden geçirilmiş üretim dalından otomatik dağıtım açılır. Ön izlemeler sentetik veriyle, üretim sırları ayrılmış halde çalışır. Free gizli proje erişimi hesap sahibiyle sınırlı olduğundan öğretmene açılacak ön izleme ayrıca planlanır. Herkese açık ön izlemelerde gerçek veri kullanılmaz.
5. İlk yayında Netlify HTTPS alt alan adı kullanılır. Güncel 300 kredi bütçesi takip edilir. Limit dolarsa ücretsiz planda site duraklayabilir. Ücretli plan veya otomatik kredi alımı ayrı onay gerektirir. Onaylanmış önceki Netlify dağıtımıyla geri dönüş ve DB migration geri yükleme planları ayrı sınanır.

## İletişim, rezervasyon ve veri

- Netlify Forms önerilen iletişim sağlayıcısı. F2.06 formu Netlify Forms ile uyumludur ve ön izleme kipindedir. Form algılama, honeypot, aydınlatma metni ve gerekiyorsa ek spam önlemi birlikte test edilir.
- İşletme Gmail hesabı belirlendikten sonra alıcı bildirimi doğrulanır. İzinli örnek mesajın Forms paneline ulaşması, Gmail teslimatı ve hata durumları ayrı kontrol edilir. [Kurulum ve doğrulama adımları](email-integration.md). Rezervasyon bildirimleri ayrıca onaylanacak Gmail API akışıdır.
- Rezervasyon API’si ile Supabase test verisi önce kapalı ortamda sınanır. Paralel çakışma testi, MFA, yönetici yetkileri ve silme/geri yükleme süreçleri kabulden geçer. İşletme faaliyete başlayana kadar sunucu gerçek ticari talep kabulünü kapalı tutar. Gerçek veri toplamadan önce KVKK ve sağlayıcı aktarım değerlendirmesi tamamlanır.
- Yayında masaüstü, telefon, tablet, Firefox ve Safari ile erişim, form klavye kullanımı, HTTPS, görünürlük, kaynak hataları, kota takibi ve özel dosyaların erişilemezliği kontrol edilir. 3D galeri ve dil modeli bu yayın kapsamının dışındadır. [Gelecek geliştirmeler](future-enhancements.md)

[GitHub bağlantısı](https://docs.netlify.com/build/git-workflows/repo-permissions-linking/) · [Proje görünürlüğü](https://docs.netlify.com/manage/security/secure-access-to-sites/project-visibility/) · [HTTPS](https://docs.netlify.com/manage/domains/secure-domains-with-https/https-ssl/) · [Netlify Forms](https://docs.netlify.com/manage/forms/submissions/)

## Faz 4 — Yayınlama geçidi
Gmail, Netlify ve Supabase hesaplarının oluşturulması, GitHub yetkilendirmesi, gerçek Supabase Auth/MFA kurulumu, Gmail sağlayıcı seçimi, OAuth ve teslimat doğrulaması Faz 4 kapsamındadır. Yerel ön izleme, taklit posta sağlayıcısı ve izole PostgreSQL ile sürer. Yayınlama kararı öncesinde [Faz 2 denetimindeki canlı ortam kontrolleri](phase-2-audit.md) tamamlanır.

## QR giriş sistemi ve migration 013

Yayın öncesi Supabase test ortamında eski migration'ların ardından `013_reservation_entry.sql` uygulanmalı. Migration, mevcut katılımcılara iki farklı opak rastgele anahtar ve katılımcı başına giriş zamanı ekler. Tablo erişim politikaları korunur. Ziyaretçi kart API'si mevcut rezervasyon erişim çereziyle çalışır; görevli doğrulaması ayrı, yetkili yönetici oturumu gerektirir. Doğrulama giriş kaydı oluşturmaz. Onay kısa ömürlü, yöneticiye ve koda bağlı bir kanıtla gider. PostgreSQL rezervasyon ve katılımcı satırlarını kilitleyerek iptal ve çift girişle yarışmayı engeller.

Giriş yalnızca onaylanmış rezervasyonun başlangıcı dahil ve bitişi hariç süre aralığında yapılır. Grup üyeleri bu ortak aralık içinde ayrı ayrı giriş yapabilir. QR doğrudan kişisel bilgi taşımaz. Dağıtımda yerel QR üreticisinin kilitli bağımlılıkları, yönetim tarayıcı okuyucusu ve lisansı dahil edilmeli. Kamera yalnızca izin verildiğinde açılır ve yayımdaki yönetim sayfası HTTPS üzerinde olmalıdır; manuel kod ayrı çalışır. Canlı Supabase Auth/MFA, kamera izni ve tarayıcı dağıtımı yayın öncesi gerçek cihazda sınanmalı. [Kamera güvenli bağlamı](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
