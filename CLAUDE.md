# Odak 10,5 — Proje devri

Bu klasör yürürlükteki Odak 10,5 üniversite ders projesidir. Bandırma için planlanan çalışma kafesinin ziyaretçi sitesi, rezervasyon prototipi ve yönetici panelini içerir. Marka sloganı “Senin alanın. Senin ritmin.” Kullanıcıyla Türkçe iletişim kur, tercihlerini koru ve küçük değişiklikleri yerinde uygula.

## Güncel yapı

- Altı ziyaretçi sayfası: `index.html`, `hakkimizda.html`, `kesfet.html`, `galeri.html`, `rezervasyon.html`, `iletisim.html`.
- Yönetici paneli: `admin/index.html`, `admin/panel.js`, `admin/panel.css`, `admin/panel-revizyon.css`.
- HTML, CSS ve Vanilla JavaScript. Yerel Fraunces ve Manrope fontları, WebP mekân görselleri ve MP4 videolar. Ortak tasarım `css/style.css`, `css/tokens.css`, `css/odak-revizyon.css`; gündüz varsayılan, kullanıcının seçebildiği gece modu `css/gece-modu.css`.
- 3D galeri: `js/galeri-bina.js`, `js/galeri-crm-maket.js` (kaynağı `crm/src/visitor-maket.js`), yerel Three.js kaynakları. Kat seçimi, bahçe, otomatik tur, fotoğraf filtreleme, tam ekran fotoğraflar ve sağ rezervasyon paneli korunmalı. Bahçe binanın yanlarına ve arkasına uzanıyor, arka tarafta dört masa ve sekiz sandalye var. Yürüyüş yolları açık kalmalı.
- Rezervasyon ve asistan: `js/reservation*.js`, `js/assistant.js`, `backend/api.mjs`, `backend/assistant*.mjs`, `backend/admin.mjs`, `backend/entry-pass.mjs`. Gerçek Gemini pilotu, klasik rezervasyon, kapasite/yer atama, yönetici onayı/iptali ve QR giriş akışı mevcut.
- Node.js 22.18+ ve PostgreSQL. Üretimde Supabase, Netlify Functions ve Gmail SMTP. `database/migrations`, `database/seed.sql`, `netlify/functions` temel kaynaklar. Güvenli yayımlama dizini `dist` yalnız `backend/build-netlify.mjs` içindeki izinli dosyalardan oluşturulur.

## Yerel çalışma

- Güncel kalıcı demo: `Yerel-Demo-Otomatik.vbs` (Windows); gerekirse `wscript.exe Yerel-Demo-Otomatik.vbs --open`. Başlatıcı mevcut PostgreSQL verisini kullanır ve Gemini yapılandırmasını yerelden yükler. Sabit port 8814.
- Ana sayfa: http://127.0.0.1:8814/ — yönetici: http://127.0.0.1:8814/admin/ — rezervasyon: http://127.0.0.1:8814/rezervasyon.html.
- Yerel yönetici hesabı `yonetici@example.invalid`. Parola `.env.demo-admin.local` dosyasında; kullanıcı kendi bilgisayarında güvenli biçimde erişebilir. Üretim yöneticisi Supabase Auth ve MFA kullanır.
- Eski `Yerel-Demo.cmd` ayrı 8813 demosunu çalıştırır. Güncel kalıcı veriyi kullanmak için 8814 başlatıcısını tercih et; yeni port veya ikinci sunucu oluşturma. Kod değişikliği sunucu modüllerini etkiliyorsa mevcut kalıcı başlatıcıyı güvenli biçimde yeniden başlat; veri dizinini silme.
- `npm ci` yalnız bağımlılıklar gerektiğinde; `node backend/build-netlify.mjs` güvenli yayın dizinini doğrular. `package.json` içindeki test komutlarını ve `database/tests` dosyalarını incele; testlerde sentetik veri kullan. Bir değişikliği ilgili normal kullanıcı akışında doğrula.

## İşletme ve güvenlik

- 7/24 açık, rezervasyon en fazla dört saat, rezervasyon zorunlu değil. Bahçe 15, kafe 30, beş adet altı kişilik ortak grup masası (30 kişilik deneme/grup oturumu), dört yalıtımlı toplantı odası (4–6 kişilik), 40 sessiz bireysel masa ve 60 şifreli dolap. Sayılar CRM ile eşleşir (`crm/src/domain/constants.js` içindeki `CAPACITY`); ziyaretçi sitesi, seed ve CRM aynı kalmalı, değiştirirken üçünü birlikte güncelle. Sabit giriş paketleri ve üyelik ücretleri mevcut veri kaynaklarında. Bahçe dışında sigara içilmez; içecek satışı kafede, tüketimi diğer alanlarda da mümkün. Birinci kat bireysel veya grupla sesli çalışma ve toplantı odaları; ikinci kat sessiz çalışma.
- Yeni işletme adresi `odak3550@gmail.com`. `js/contact-settings.js` ortak iletişim adresi; yerel SMTP bildirim alıcısı güncellendi. Yeni hesabın SMTP uygulama şifresi henüz girilmedi, eski SMTP gönderen hesabı halen yapılandırılmış olabilir. Yeni hesap için uygulama şifresini kullanıcı güvenli yerel dosyaya girmeli; test etmeden otomatik gönderimin çalıştığını iddia etme.
- `.env*` (örnek dosya hariç), yerel kimlik bilgileri, API anahtarları, Git geçmişindeki şifreler, yedekler ve gerçek kişisel veriler paylaşılmamalı veya loglanmamalı. Sırları yalnız gereken sunucu işlemlerinde kullan. Yönetici yetkileri, RLS ve JWT/MFA kontrolleri, güvenli QR bağlantıları ve mevcut minimum yetkili veritabanı rolleri korunmalı.
- Git deposu özel. Gizli yapılandırmayı veya geçici belgeleri commit/push etme. Değişikliklerden önce `git status` ve `git diff` ile mevcut kullanıcı işini kontrol et, gerekirse ayrı kontrol noktası oluştur. Kullanıcının isteği olmadan ana dala birleştirme, canlı dağıtım, ödeme veya hesap açma yapma.

## Devam eden işler

- Dal `codex/claude-tam-revizyon`. Claude öncesi tasarım kontrol noktası `de4508f`, Claude görsel revizyonu `0ab988a`. Son yerel değişiklikler bu devirle ayrıca kaydedilecek. Eski tasarım istenirse sonraki işlerin korunmasını sağlayarak ilgili kontrol noktasından geri dön.
- Kullanıcı ana sayfa için kendi tanıtım videosunu hazırlayıp gönderecek; beğenilmeyen geçici montaj (`odak-tanitim.mp4`) silindi. Video geldiğinde güvenli yayın listesine (`backend/build-netlify.mjs`) ve `backend/preview.mjs` iznine ekle, özgün dosyayı koru.
- İletişim formu yerelde e-posta uygulamasında taslak açıyor; Netlify üretim derlemesinde form işleme modu hazırlanmış durumda. Gerçek canlı form teslimatını ve yeni Gmail SMTP hesabını ayrıca doğrula.
- Güncel yayın Vercel üzerinde: `https://odak-10-5.vercel.app/` (CRM `/crm/`, API `api/index.mjs`, ayarlar `vercel.json`; GitHub `buyuksari/odak-10-5`). Eski Netlify adresi `odak105.netlify.app` güncel değil, kaynak olarak kullanma. 21 Aralık 2026 kontrolünde Vercel yayını açıktı ama o günkü yerel değişiklikleri içermiyordu. Kullanıcı ücretsiz çözüm istiyor. Son revizyonlar yerel ortamda, yayımlanmadan önce test edilmesi gerekiyor. Üretimde herkese açık Gemini erişimi sağlayıcı koşulları doğrulanmadan etkinleştirilmemeli.
- Grup arkadaşının CRM sistemi daha sonra bağlanacak. Önce CRM kaynaklarını ve API sözleşmesini incele; mevcut rezervasyon ve yönetici verilerini koruyarak entegrasyon yap. Sunum öncelikli.

## Ek referanslar

`README.md` ve `docs/design-system.md`, `docs/technical-architecture.md`, `docs/reservation-api.md`, `docs/admin-panel.md`, `docs/supabase-integration.md`, `docs/email-integration.md`, `docs/deployment-plan.md`, `docs/ai-assistant-gemini.md` geçmiş tasarım ve teknik kararları içerir. Daha eski belgelerdeki port, e-posta veya model bilgileri güncel kaynak koduyla karşılaştırılmalıdır.
